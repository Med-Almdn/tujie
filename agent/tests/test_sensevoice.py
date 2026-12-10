"""Speech in on this computer (SenseVoice through sherpa-onnx): the wiring, with no model loaded."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np
import pytest

from tujie_agent.adapters.voice import FakeAsr, FallbackAsr, SenseVoiceAsr, sensevoice_available
from tujie_agent.adapters.voice import sensevoice as module
from tujie_agent.config import Settings
from tujie_agent.contracts import Language
from tujie_agent.pipeline.errors import ModelTimeoutError, ModelUnavailableError


class _Result:
    def __init__(self, text: str) -> None:
        self.text = text


class _Stream:
    def __init__(self, text: str) -> None:
        self.result = _Result(text)
        self.samples: Any = None

    def accept_waveform(self, rate: int, samples: Any) -> None:
        assert rate == module.SAMPLE_RATE
        self.samples = samples


class _Recognizer:
    def __init__(self, text: str) -> None:
        self.text = text
        self.streams: list[_Stream] = []

    def create_stream(self) -> _Stream:
        self.streams.append(_Stream(self.text))
        return self.streams[-1]

    def decode_stream(self, stream: _Stream) -> None:
        pass


def _asr(monkeypatch: pytest.MonkeyPatch, text: str, seconds: float = 2.0) -> SenseVoiceAsr:
    samples = np.zeros(int(module.SAMPLE_RATE * seconds), dtype=np.float32)
    monkeypatch.setattr(module, "decode_to_pcm", lambda audio, timeout_s: samples)
    asr = SenseVoiceAsr("unused")
    asr._recognizer = _Recognizer(text)
    return asr


async def test_reads_the_text_and_finds_its_language(monkeypatch: pytest.MonkeyPatch) -> None:
    assert await _asr(monkeypatch, " 为什么需要光？ ").transcribe(b"OPUS", "audio/webm") == (
        "为什么需要光？",
        "zh",
    )
    assert await _asr(monkeypatch, "Why light?").transcribe(b"OPUS", "audio/webm") == (
        "Why light?",
        "en",
    )


async def test_a_click_without_speech_is_empty(monkeypatch: pytest.MonkeyPatch) -> None:
    asr = _asr(monkeypatch, "should not run", seconds=0.05)
    text, _ = await asr.transcribe(b"OPUS", "audio/webm")
    assert text == ""
    assert asr._recognizer.streams == []


async def test_runtime_errors_become_model_unavailable(monkeypatch: pytest.MonkeyPatch) -> None:
    asr = _asr(monkeypatch, "x")

    def broken() -> Any:
        raise RuntimeError("onnx exploded")

    asr._recognizer.create_stream = broken
    with pytest.raises(ModelUnavailableError, match="onnx exploded"):
        await asr.transcribe(b"OPUS", "audio/webm")


def test_missing_model_files_are_not_available(tmp_path: Path) -> None:
    assert not sensevoice_available(tmp_path)


class _Failing:
    def __init__(self, error: Exception) -> None:
        self.error = error

    async def transcribe(self, audio: bytes, mime_type: str) -> tuple[str, Language]:
        raise self.error


@pytest.mark.parametrize("error", [ModelUnavailableError("x"), ModelTimeoutError("x")])
async def test_the_backup_answers_when_the_local_engine_fails(error: Exception) -> None:
    backup = FakeAsr("from the cloud", "en")
    assert await FallbackAsr(_Failing(error), backup).transcribe(b"A", "audio/webm") == (
        "from the cloud",
        "en",
    )
    assert backup.calls == [(b"A", "audio/webm")]


async def test_the_backup_is_not_called_when_the_local_engine_works() -> None:
    backup = FakeAsr("cloud")
    assert await FallbackAsr(FakeAsr("local", "en"), backup).transcribe(b"A", "audio/webm") == (
        "local",
        "en",
    )
    assert backup.calls == []


def test_without_the_model_local_falls_back_to_the_cloud(
    settings: Settings, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from tujie_agent.adapters.voice import TranscriptionAsr
    from tujie_agent.container import real_adapters

    voice = settings.voice.model_copy(update={"asr_api": "local", "sensevoice_dir": str(tmp_path)})
    local = settings.model_copy(update={"voice": voice})
    monkeypatch.setattr(
        "tujie_agent.container._provider_url_and_key", lambda s, p: ("https://x.test/v1", "k")
    )
    assert isinstance(real_adapters(local).asr, TranscriptionAsr)
