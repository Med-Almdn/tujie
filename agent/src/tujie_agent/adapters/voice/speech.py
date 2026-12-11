"""Speech out over the standard OpenAI speech endpoint (`/audio/speech`), e.g. qwen3-tts-flash on
the OpenDev gateway: natural voices, but no word timings, so they are estimated from the clip's
length. And a fallback: when the cloud voice fails, the local one speaks instead."""

from __future__ import annotations

import io
import re
import wave
from collections.abc import Mapping

import httpx

from tujie_agent.adapters.tls import tls
from tujie_agent.contracts import Language
from tujie_agent.pipeline.errors import ModelTimeoutError, ModelUnavailableError, TuJieError
from tujie_agent.ports.voice import OnPcm, SpeechClip, SpokenWord, StreamingTts, TtsEngine

# A Chinese character is one syllable; a Latin letter is about a third of one.
_CJK = re.compile(r"[\u3400-\u9fff\uf900-\ufaff]")
_TOKEN = re.compile(r"[\u3400-\u9fff\uf900-\ufaff]|[^\s\u3400-\u9fff\uf900-\ufaff]+")
_PAUSE = {",": 3.0, "，": 3.0, "、": 2.0, ";": 4.0, "；": 4.0, ":": 3.0, "：": 3.0}
_STOP = 6.0  # . 。 ! ？ and the like
LEAD_MS = 120
"""Most voices start with a short silence."""


def _weight(token: str) -> float:
    if _CJK.fullmatch(token):
        return 3.0
    letters = sum(ch.isalnum() for ch in token)
    return max(letters, 1) * 1.0


def _pause_after(token: str) -> float:
    last = token[-1]
    if last in _PAUSE:
        return _PAUSE[last]
    return _STOP if last in ".。!！?？" else 0.0


def estimate_words(text: str, duration_ms: int) -> tuple[SpokenWord, ...]:
    """When each word starts, spread over the clip by how long words and pauses take to say."""
    tokens = [(m.start(), m.end(), m.group()) for m in _TOKEN.finditer(text)]
    tokens = [t for t in tokens if any(ch.isalnum() or _CJK.match(ch) for ch in t[2])]
    if not tokens or duration_ms <= LEAD_MS:
        return ()
    costs = [_weight(word) + _pause_after(word) for _, _, word in tokens]
    unit = (duration_ms - LEAD_MS) / sum(costs)
    words: list[SpokenWord] = []
    at = float(LEAD_MS)
    for (start, end, _), cost in zip(tokens, costs, strict=True):
        words.append(SpokenWord(ms=round(at), start=start, end=end))
        at += cost * unit
    return tuple(words)


def clean_wav(audio: bytes) -> tuple[bytes, int]:
    """The clip as a WAV whose header gives its real length, and that length in ms; (b"", 0) if
    it is not a WAV. Some voices stream a WAV with a placeholder size, so the frames are counted
    from the bytes that actually follow the header."""
    try:
        with wave.open(io.BytesIO(audio)) as wav:
            channels, width, rate = wav.getnchannels(), wav.getsampwidth(), wav.getframerate()
    except (wave.Error, EOFError):
        return b"", 0
    start = audio.find(b"data")
    if start < 0 or not rate or not channels or not width:
        return b"", 0
    pcm = audio[start + 8 :]
    pcm = pcm[: len(pcm) - len(pcm) % (channels * width)]
    out = io.BytesIO()
    with wave.open(out, "wb") as wav:
        wav.setnchannels(channels)
        wav.setsampwidth(width)
        wav.setframerate(rate)
        wav.writeframes(pcm)
    return out.getvalue(), round(len(pcm) / (channels * width) * 1000 / rate)


class GatewayTts:
    """Speaks through an OpenAI-compatible `/audio/speech` endpoint; satisfies TtsEngine."""

    def __init__(
        self,
        *,
        base_url: str,
        api_key: str,
        model: str,
        voices: Mapping[Language, str],
        timeout_s: float = 10.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._api_key = api_key
        self._model = model
        self._voices = dict(voices)
        self._timeout = timeout_s
        self._transport = transport

    async def synthesize(self, text: str, language: Language) -> SpeechClip:
        payload = {
            "model": self._model,
            "voice": self._voices[language],
            "input": text,
            "response_format": "wav",
        }
        try:
            async with httpx.AsyncClient(
                verify=tls(), timeout=self._timeout, transport=self._transport
            ) as client:
                response = await client.post(
                    f"{self._base_url}/audio/speech",
                    headers={"Authorization": f"Bearer {self._api_key}"},
                    json=payload,
                )
        except httpx.TimeoutException as error:
            raise ModelTimeoutError(f"{self._model} took too long") from error
        except httpx.HTTPError as error:
            raise ModelUnavailableError(f"{self._model}: {error}") from error
        if response.status_code >= 400:
            raise ModelUnavailableError(
                f"{self._model}: HTTP {response.status_code} {response.text[:200]}"
            )
        audio, duration = clean_wav(response.content)
        if duration <= 0:
            raise ModelUnavailableError(f"{self._model}: the reply is not a WAV clip")
        return SpeechClip(
            audio=audio,
            mime_type="audio/wav",
            duration_ms=duration,
            words=estimate_words(text, duration),
        )


class FallbackTts:
    """The cloud voice first; the local voice when it fails, so the narration never goes silent."""

    def __init__(self, primary: TtsEngine, backup: TtsEngine) -> None:
        self._primary = primary
        self._backup = backup

    async def synthesize(self, text: str, language: Language) -> SpeechClip:
        try:
            return await self._primary.synthesize(text, language)
        except TuJieError:
            return await self._backup.synthesize(text, language)

    async def synthesize_stream(self, text: str, language: Language, on_pcm: OnPcm) -> SpeechClip:
        """Streams the cloud voice when it can; if it fails before any audio was handed over,
        the local voice speaks the whole clip instead (returned without streaming). A failure
        part way is raised: the start of the clip has already been heard."""
        heard = False

        async def relay(pcm: bytes, rate: int) -> None:
            nonlocal heard
            heard = True
            await on_pcm(pcm, rate)

        try:
            if isinstance(self._primary, StreamingTts):
                return await self._primary.synthesize_stream(text, language, relay)
            return await self._primary.synthesize(text, language)
        except TuJieError:
            if heard:
                raise
            return await self._backup.synthesize(text, language)
