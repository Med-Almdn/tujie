"""Speech in over the OpenAI transcription endpoint (whisper-1 on the gateway), no network."""

from __future__ import annotations

import httpx
import pytest

from tujie_agent.adapters.voice import TranscriptionAsr
from tujie_agent.pipeline.errors import ModelUnavailableError


def _asr(handler: httpx.MockTransport) -> TranscriptionAsr:
    return TranscriptionAsr(
        base_url="https://gateway.test/v1/", api_key="k", model="whisper-1", transport=handler
    )


async def test_sends_the_recording_as_a_file_and_reads_the_text() -> None:
    seen: dict[str, object] = {}

    def handle(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["auth"] = request.headers["authorization"]
        seen["body"] = request.read()
        return httpx.Response(200, json={"text": " 举个例子 "})

    text, language = await _asr(httpx.MockTransport(handle)).transcribe(
        b"OPUS", "audio/webm;codecs=opus"
    )

    assert (text, language) == ("举个例子", "zh")
    assert seen["url"] == "https://gateway.test/v1/audio/transcriptions"
    assert seen["auth"] == "Bearer k"
    body = seen["body"]
    assert isinstance(body, bytes)
    assert b'filename="speech.webm"' in body and b"whisper-1" in body and b"OPUS" in body


async def test_a_refusal_is_reported_as_unavailable() -> None:
    asr = _asr(httpx.MockTransport(lambda _: httpx.Response(503, text="busy")))
    with pytest.raises(ModelUnavailableError):
        await asr.transcribe(b"x", "audio/webm")
