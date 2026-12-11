"""Alibaba Bailian (DashScope) voice adapters.

- CosyVoiceTts: text to speech over the DashScope duplex WebSocket (run-task, continue-task,
  finish-task). Asks for 16-bit mono PCM and wraps it in a WAV header, so the duration is exact.
- QwenTts: qwen3-tts-flash text to speech over the native API, streamed (SSE).
- QwenAsr: speech to text with a Qwen ASR model over the OpenAI-compatible endpoint, which takes
  the recording as a base64 data URI (no file upload, no public URL).

Both need DASHSCOPE_API_KEY. Neither is exercised by the tests (they need the network); the
fakes in fake.py stand in for them.
"""

from __future__ import annotations

import base64
import json
import struct
import uuid
from typing import Any

import httpx
from websockets.asyncio.client import connect
from websockets.exceptions import WebSocketException

from tujie_agent.adapters.tls import tls
from tujie_agent.contracts import Language
from tujie_agent.language import detect_language
from tujie_agent.pipeline.errors import ModelTimeoutError, ModelUnavailableError
from tujie_agent.ports.voice import OnPcm, SpeechClip

WS_URL = "wss://dashscope.aliyuncs.com/api-ws/v1/inference"


def pcm_to_wav(pcm: bytes, sample_rate: int, channels: int = 1, bits: int = 16) -> bytes:
    block = channels * bits // 8
    header = b"RIFF" + struct.pack("<I", 36 + len(pcm)) + b"WAVE"
    header += b"fmt " + struct.pack(
        "<IHHIIHH", 16, 1, channels, sample_rate, sample_rate * block, block, bits
    )
    return header + b"data" + struct.pack("<I", len(pcm)) + pcm


class CosyVoiceTts:
    def __init__(
        self,
        *,
        api_key: str,
        model: str,
        voices: dict[Language, str],
        sample_rate: int = 22050,
        timeout_s: float = 10.0,
        url: str = WS_URL,
    ) -> None:
        self._api_key = api_key
        self._model = model
        self._voices = voices
        self._rate = sample_rate
        self._timeout = timeout_s
        self._url = url

    def _message(self, action: str, task_id: str, payload: dict[str, Any]) -> str:
        header = {"action": action, "task_id": task_id, "streaming": "duplex"}
        return json.dumps({"header": header, "payload": payload}, ensure_ascii=False)

    async def synthesize(self, text: str, language: Language) -> SpeechClip:
        task_id = uuid.uuid4().hex
        run = {
            "task_group": "audio",
            "task": "tts",
            "function": "SpeechSynthesizer",
            "model": self._model,
            "parameters": {
                "text_type": "PlainText",
                "voice": self._voices[language],
                "format": "pcm",
                "sample_rate": self._rate,
            },
            "input": {},
        }
        pcm = bytearray()
        try:
            async with connect(
                self._url,
                additional_headers={"Authorization": f"bearer {self._api_key}"},
                max_size=None,
                open_timeout=self._timeout,
            ) as ws:
                await ws.send(self._message("run-task", task_id, run))
                started = False
                while True:
                    frame = await _recv(ws, self._timeout)
                    if isinstance(frame, bytes):
                        pcm.extend(frame)
                        continue
                    event = json.loads(frame).get("header", {})
                    name = event.get("event")
                    if name == "task-started" and not started:
                        started = True
                        await ws.send(
                            self._message("continue-task", task_id, {"input": {"text": text}})
                        )
                        await ws.send(self._message("finish-task", task_id, {"input": {}}))
                    elif name == "task-finished":
                        break
                    elif name == "task-failed":
                        raise ModelUnavailableError(
                            f"CosyVoice: {event.get('error_code')} {event.get('error_message')}"
                        )
        except (OSError, WebSocketException) as error:
            raise ModelUnavailableError(f"CosyVoice: {error}") from error
        if not pcm:
            raise ModelUnavailableError("CosyVoice returned no audio")
        duration_ms = int(len(pcm) / (self._rate * 2) * 1000)
        return SpeechClip(pcm_to_wav(bytes(pcm), self._rate), "audio/wav", duration_ms)


async def _recv(ws: Any, timeout_s: float) -> str | bytes:
    import asyncio

    try:
        frame: str | bytes = await asyncio.wait_for(ws.recv(), timeout=timeout_s)
    except TimeoutError as error:
        raise ModelTimeoutError("CosyVoice took too long") from error
    return frame


class QwenAsr:
    def __init__(self, *, base_url: str, api_key: str, model: str, timeout_s: float = 15.0) -> None:
        self._base_url = base_url.rstrip("/")
        self._api_key = api_key
        self._model = model
        self._timeout = timeout_s

    async def transcribe(self, audio: bytes, mime_type: str) -> tuple[str, Language]:
        data_uri = f"data:{mime_type.split(';')[0]};base64,{base64.b64encode(audio).decode()}"
        payload = {
            "model": self._model,
            "messages": [
                {
                    "role": "user",
                    "content": [{"type": "input_audio", "input_audio": {"data": data_uri}}],
                }
            ],
            "stream": False,
        }
        try:
            async with httpx.AsyncClient(verify=tls(), timeout=self._timeout) as client:
                response = await client.post(
                    f"{self._base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {self._api_key}"},
                    json=payload,
                )
        except httpx.TimeoutException as error:
            raise ModelTimeoutError(f"{self._model} timed out") from error
        except httpx.HTTPError as error:
            raise ModelUnavailableError(f"{self._model}: {error}") from error
        if response.status_code >= 400:
            raise ModelUnavailableError(
                f"{self._model}: HTTP {response.status_code} {response.text[:200]}"
            )
        text = str(response.json()["choices"][0]["message"].get("content") or "").strip()
        return text, detect_language(text)


QWEN_TTS_PATH = "/api/v1/services/aigc/multimodal-generation/generation"
QWEN_TTS_RATE = 24_000
"""qwen3-tts streams 16-bit mono PCM at 24 kHz."""
_LANGUAGE_TYPE = {"zh": "Chinese", "en": "English"}


async def _drop(_pcm: bytes, _rate: int) -> None:
    """For a plain synthesize: nobody listens while the clip is made."""


def native_host(base_url: str) -> str:
    """The DashScope host of a compatible-mode URL (the native API lives under /api/v1)."""
    return base_url.split("/compatible-mode")[0].split("/api/v1")[0].rstrip("/")


class QwenTts:
    """qwen3-tts-flash called directly at DashScope, streamed (SSE): the PCM chunks are joined
    into one WAV, so the duration is exact. Measured 2026-12-08: a 4 s sentence is ready in
    1.5-3 s, against 5-7 s through the OpenDev gateway. No word timings: they are estimated."""

    def __init__(
        self,
        *,
        base_url: str,
        api_key: str,
        model: str,
        voices: dict[Language, str],
        timeout_s: float = 10.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._url = native_host(base_url) + QWEN_TTS_PATH
        self._api_key = api_key
        self._model = model
        self._voices = voices
        self._timeout = timeout_s
        self._transport = transport

    async def synthesize(self, text: str, language: Language) -> SpeechClip:
        return await self.synthesize_stream(text, language, _drop)

    async def synthesize_stream(self, text: str, language: Language, on_pcm: OnPcm) -> SpeechClip:
        from tujie_agent.adapters.voice.speech import estimate_words

        payload = {
            "model": self._model,
            "input": {
                "text": text,
                "voice": self._voices[language],
                "language_type": _LANGUAGE_TYPE[language],
            },
        }
        headers = {"Authorization": f"Bearer {self._api_key}", "X-DashScope-SSE": "enable"}
        pcm = bytearray()
        sent = 0  # bytes of `pcm` already handed to on_pcm (always whole 16-bit samples)
        try:
            async with (
                httpx.AsyncClient(
                    verify=tls(), timeout=self._timeout, transport=self._transport
                ) as client,
                client.stream("POST", self._url, headers=headers, json=payload) as response,
            ):
                if response.status_code >= 400:
                    body = (await response.aread())[:200].decode(errors="replace")
                    raise ModelUnavailableError(
                        f"{self._model}: HTTP {response.status_code} {body}"
                    )
                async for line in response.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    event = json.loads(line[5:])
                    audio = (event.get("output") or {}).get("audio") or {}
                    if audio.get("data"):
                        pcm += base64.b64decode(audio["data"])
                        ready = len(pcm) - len(pcm) % 2
                        if ready > sent:
                            await on_pcm(bytes(pcm[sent:ready]), QWEN_TTS_RATE)
                            sent = ready
        except httpx.TimeoutException as error:
            raise ModelTimeoutError(f"{self._model} took too long") from error
        except (httpx.HTTPError, json.JSONDecodeError) as error:
            raise ModelUnavailableError(f"{self._model}: {error}") from error
        if len(pcm) < 2:
            raise ModelUnavailableError(f"{self._model}: no audio in the reply")
        pcm = pcm[: len(pcm) - len(pcm) % 2]
        duration = round(len(pcm) / 2 * 1000 / QWEN_TTS_RATE)
        return SpeechClip(
            audio=pcm_to_wav(bytes(pcm), QWEN_TTS_RATE),
            mime_type="audio/wav",
            duration_ms=duration,
            words=estimate_words(text, duration),
        )
