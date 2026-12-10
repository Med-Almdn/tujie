"""Speech in on this computer: SenseVoice-Small (int8) through sherpa-onnx, on the CPU.

No key, no network, and the voice never leaves the laptop. Chinese and English (also Cantonese,
Japanese, Korean), with the language found on its own; a 5 s question takes well under a second.
The recorder's webm/opus is turned into 16 kHz mono PCM by ffmpeg. The model loads on first use
and stays loaded.
"""

from __future__ import annotations

import asyncio
import shutil
import subprocess
import threading
from pathlib import Path
from typing import Any

import numpy as np

from tujie_agent.contracts import Language
from tujie_agent.language import detect_language
from tujie_agent.pipeline.errors import ModelTimeoutError, ModelUnavailableError
from tujie_agent.ports.voice import AsrEngine

SAMPLE_RATE = 16_000
MODEL_FILE = "model.int8.onnx"
TOKENS_FILE = "tokens.txt"
# Audio on stdin; 16 kHz mono 16-bit PCM on stdout.
_FFMPEG_ARGS: tuple[str, ...] = ("-nostdin", "-loglevel", "error", "-i", "pipe:0")
_FFMPEG_ARGS += ("-f", "s16le", "-ac", "1", "-ar", str(SAMPLE_RATE), "pipe:1")


def sensevoice_available(model_dir: str | Path) -> bool:
    """Whether the model's files are there and ffmpeg can be found."""
    folder = Path(model_dir).expanduser()
    return (
        (folder / MODEL_FILE).is_file()
        and (folder / TOKENS_FILE).is_file()
        and shutil.which("ffmpeg") is not None
    )


def decode_to_pcm(audio: bytes, timeout_s: float) -> np.ndarray:
    """Any audio ffmpeg reads → 16 kHz mono float32 samples in [-1, 1]."""
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg is None:
        raise ModelUnavailableError("ffmpeg is not installed: local speech in needs it")
    try:
        done = subprocess.run(
            [ffmpeg, *_FFMPEG_ARGS],
            input=audio,
            capture_output=True,
            timeout=timeout_s,
            check=False,
        )
    except subprocess.TimeoutExpired as error:
        raise ModelTimeoutError("ffmpeg timed out reading the recording") from error
    if done.returncode != 0:
        message = done.stderr.decode(errors="replace").strip()[:200]
        raise ModelUnavailableError(f"ffmpeg could not read the recording: {message}")
    return np.frombuffer(done.stdout, dtype=np.int16).astype(np.float32) / 32768.0


class SenseVoiceAsr:
    def __init__(
        self, model_dir: str | Path, *, num_threads: int = 4, timeout_s: float = 15.0
    ) -> None:
        self._dir = Path(model_dir).expanduser()
        self._threads = num_threads
        self._timeout = timeout_s
        self._recognizer: Any = None
        self._lock = threading.Lock()

    def _load(self) -> Any:
        with self._lock:
            if self._recognizer is None:
                import sherpa_onnx  # type: ignore[import-untyped]

                self._recognizer = sherpa_onnx.OfflineRecognizer.from_sense_voice(
                    model=str(self._dir / MODEL_FILE),
                    tokens=str(self._dir / TOKENS_FILE),
                    num_threads=self._threads,
                    use_itn=True,  # punctuation and numbers as digits
                    language="auto",
                )
            return self._recognizer

    def warm_up(self) -> None:
        """Loads the model now, so the first question is as fast as the rest."""
        self._load()

    def _recognise(self, audio: bytes) -> str:
        samples = decode_to_pcm(audio, self._timeout)
        if samples.size < SAMPLE_RATE // 10:  # under 0.1 s: nothing was said
            return ""
        recognizer = self._load()
        stream = recognizer.create_stream()
        stream.accept_waveform(SAMPLE_RATE, samples)
        recognizer.decode_stream(stream)
        return str(stream.result.text).strip()

    async def transcribe(self, audio: bytes, mime_type: str) -> tuple[str, Language]:
        del mime_type  # ffmpeg reads the container itself
        try:
            text = await asyncio.wait_for(
                asyncio.to_thread(self._recognise, audio), timeout=self._timeout
            )
        except TimeoutError as error:
            raise ModelTimeoutError("SenseVoice timed out") from error
        except (ModelUnavailableError, ModelTimeoutError):
            raise
        except Exception as error:
            raise ModelUnavailableError(f"SenseVoice: {error}") from error
        return text, detect_language(text)


class FallbackAsr:
    """Speech in from the first engine, or the second when the first fails."""

    def __init__(self, primary: AsrEngine, backup: AsrEngine) -> None:
        self._primary = primary
        self._backup = backup

    async def transcribe(self, audio: bytes, mime_type: str) -> tuple[str, Language]:
        try:
            return await self._primary.transcribe(audio, mime_type)
        except (ModelUnavailableError, ModelTimeoutError):
            return await self._backup.transcribe(audio, mime_type)
