"""Speech out through the gateway (qwen3-tts-flash): estimated word timings, the request, and
the fallback to the local voice. No network."""

from __future__ import annotations

import io
import wave

import httpx
import pytest

from tujie_agent.adapters.voice import FakeTts, FallbackTts, GatewayTts, estimate_words
from tujie_agent.pipeline.errors import ModelUnavailableError


def _wav(ms: int) -> bytes:
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(16000)
        wav.writeframes(b"\x00\x00" * (16 * ms))
    return buffer.getvalue()


def test_word_times_cover_the_clip_in_order() -> None:
    text = "First, chlorophyll absorbs light. Then sugar."
    words = estimate_words(text, 4000)
    assert [text[w.start : w.end] for w in words] == [
        "First,", "chlorophyll", "absorbs", "light.", "Then", "sugar.",
    ]  # fmt: skip
    times = [w.ms for w in words]
    assert times == sorted(times) and times[0] >= 100 and times[-1] < 4000
    # A long word takes longer to say than a short one ("chlorophyll" vs "absorbs"), and a full
    # stop adds a pause ("light." vs "Then").
    assert times[2] - times[1] > times[3] - times[2]
    assert times[4] - times[3] > times[5] - times[4]


def test_each_chinese_character_is_a_word() -> None:
    text = "光合作用，分两步。"
    words = estimate_words(text, 3000)
    assert "".join(text[w.start : w.end] for w in words) == "光合作用分两步"
    assert all(w.end - w.start == 1 for w in words)


def test_nothing_to_time_in_silence() -> None:
    assert estimate_words("……", 2000) == ()
    assert estimate_words("hello", 50) == ()


async def test_asks_for_the_language_s_voice_and_returns_a_timed_wav() -> None:
    sent: dict[str, object] = {}

    def handle(request: httpx.Request) -> httpx.Response:
        sent["url"] = str(request.url)
        sent["body"] = request.read()
        return httpx.Response(200, content=_wav(1500))

    tts = GatewayTts(
        base_url="https://gateway.test/v1",
        api_key="k",
        model="qwen3-tts-flash",
        voices={"zh": "Cherry", "en": "Katerina"},
        transport=httpx.MockTransport(handle),
    )
    clip = await tts.synthesize("Light splits water.", "en")

    assert sent["url"] == "https://gateway.test/v1/audio/speech"
    body = sent["body"]
    assert isinstance(body, bytes) and b'"Katerina"' in body and b'"wav"' in body
    assert clip.mime_type == "audio/wav" and clip.duration_ms == 1500
    assert len(clip.words) == 3


async def test_a_reply_that_is_not_audio_is_an_error() -> None:
    tts = GatewayTts(
        base_url="https://gateway.test/v1",
        api_key="k",
        model="m",
        voices={"zh": "Cherry", "en": "Katerina"},
        transport=httpx.MockTransport(lambda _: httpx.Response(200, json={"error": "x"})),
    )
    with pytest.raises(ModelUnavailableError):
        await tts.synthesize("hi", "en")


async def test_the_local_voice_speaks_when_the_cloud_one_fails() -> None:
    backup = FakeTts()
    clip = await FallbackTts(FakeTts(fail=True), backup).synthesize("你好", "zh")
    assert clip.audio
    assert backup.calls == [("你好", "zh")]


def test_a_streamed_wav_with_a_placeholder_size_gets_its_real_length() -> None:
    from tujie_agent.adapters.voice.speech import clean_wav

    good = _wav(800)
    data = good.find(b"data")
    streamed = good[: data + 4] + bytes([255, 255, 255, 127]) + good[data + 8 :]  # size unknown
    audio, ms = clean_wav(streamed)
    assert ms == 800
    with wave.open(io.BytesIO(audio)) as wav:
        assert wav.getnframes() == 16 * 800
    assert clean_wav(b"not audio") == (b"", 0)


async def test_qwen_voice_joins_the_streamed_chunks_into_one_timed_wav() -> None:
    import base64
    import json

    from tujie_agent.adapters.voice import QwenTts

    sent: dict[str, object] = {}
    chunk = base64.b64encode(b"\x01\x00" * 12_000).decode()  # 0.5 s at 24 kHz

    def handle(request: httpx.Request) -> httpx.Response:
        sent["url"] = str(request.url)
        sent["sse"] = request.headers.get("x-dashscope-sse")
        sent["body"] = json.loads(request.read())
        events = [{"output": {"audio": {"data": chunk}}}] * 2 + [{"output": {"audio": {}}}]
        stream = "".join(f"id:{i}\ndata:{json.dumps(e)}\n\n" for i, e in enumerate(events))
        return httpx.Response(200, text=stream, headers={"content-type": "text/event-stream"})

    tts = QwenTts(
        base_url="https://dashscope.aliyuncs.com/compatible-mode/v1",
        api_key="k",
        model="qwen3-tts-flash",
        voices={"zh": "Cherry", "en": "Katerina"},
        transport=httpx.MockTransport(handle),
    )
    clip = await tts.synthesize("光合作用", "zh")

    assert sent["url"] == (
        "https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation"
    )
    assert sent["sse"] == "enable"
    assert sent["body"] == {
        "model": "qwen3-tts-flash",
        "input": {"text": "光合作用", "voice": "Cherry", "language_type": "Chinese"},
    }
    assert clip.duration_ms == 1000
    with wave.open(io.BytesIO(clip.audio)) as wav:
        assert (wav.getframerate(), wav.getnframes()) == (24_000, 24_000)
    assert len(clip.words) == 4


async def test_qwen_voice_refusal_is_unavailable() -> None:
    from tujie_agent.adapters.voice import QwenTts

    tts = QwenTts(
        base_url="https://dashscope.aliyuncs.com/compatible-mode/v1",
        api_key="k",
        model="qwen3-tts-flash",
        voices={"zh": "Cherry", "en": "Katerina"},
        transport=httpx.MockTransport(lambda _: httpx.Response(401, text="bad key")),
    )
    with pytest.raises(ModelUnavailableError):
        await tts.synthesize("hi", "en")
