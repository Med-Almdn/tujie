"""Speaking while the answer is still being written (the `one` profile).

The filler writes each element with its spoken line. As soon as an element is complete (the next
one has started), its line goes to the voice, and the voice adds it to one clip that is played
while it grows: the first sentence is heard while the rest of the answer is still arriving.

Each element's start in the clip is exact (the audio made before it). `narrate` publishes the
finished clip; if the voice failed before any sound was handed over, there is no early clip and
`narrate` speaks the script as usual.
"""

from __future__ import annotations

import asyncio
import contextlib
import io
import itertools
import wave
from dataclasses import dataclass

from tujie_agent.contracts import AudioEvent, ClipSection, Language
from tujie_agent.pipeline.errors import TuJieError
from tujie_agent.pipeline.events import EventBus
from tujie_agent.pipeline.steps.narrate import MAX_SEGMENT_CHARS
from tujie_agent.pipeline.steps.script import short_say
from tujie_agent.pipeline.voice_stream import estimated_ms, wav_stream_header
from tujie_agent.ports.storage import AudioRepo
from tujie_agent.ports.voice import StreamingTts

# How much of a clip is made before the app starts playing it (see EarlyVoice._announced).
LEAD_MS = 2500


@dataclass(frozen=True)
class EarlyClip:
    audio_id: str
    duration_ms: int
    sections: list[tuple[str, int]]
    """Each spoken element's id and when its line starts in the clip (ms)."""
    chars: int


def _wav_frames(data: bytes) -> tuple[bytes, int]:
    with wave.open(io.BytesIO(data)) as file:
        return file.readframes(file.getnframes()), file.getframerate()


def _wav(pcm: bytes, rate: int) -> bytes:
    out = io.BytesIO()
    with wave.open(out, "wb") as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(rate)
        file.writeframes(pcm)
    return out.getvalue()


class EarlyVoice:
    def __init__(
        self,
        request_id: str,
        bus: EventBus,
        tts: StreamingTts,
        audio: AudioRepo,
        language: Language,
        *,
        board_id: str | None = None,
        shorten: bool = True,
        lead_ms: int = 0,
        beat_pause_ms: int = 0,
        think_ms: int = 0,
        turn: asyncio.Event | None = None,
    ) -> None:
        # A lesson board's clip names its board, and says its lines whole (they are written
        # to be spoken); the one-board answer shortens each line as before.
        self._board_id = board_id
        self._shorten = shorten
        # Pacing: silence before the clip's first word (a breath between boards) and after each
        # line (a beat: one idea, then a moment to take it in).
        self._lead_ms = lead_ms
        self._beat_pause_ms = beat_pause_ms
        # A check-in board: after the first block's lines (the question), a silence long enough
        # for the learner to think and guess before the answer is said (and written).
        self._think_ms = think_ms
        # Waited for before each line, when set: another voice goes first meanwhile.
        self._turn = turn
        self._request_id = request_id
        self._bus = bus
        self._tts = tts
        self._audio = audio
        self._language = language
        self._queue: asyncio.Queue[tuple[str, str] | None] = asyncio.Queue()
        self._said: set[str] = set()
        # The clip being made: its id once the first sound arrives, its rate, audio and starts.
        self._live: str | None = None
        self._rate = 0
        self._pcm = bytearray()
        self._sections: list[tuple[str, int]] = []
        # The app is told the clip exists only once LEAD_MS of it is made (or a line is done):
        # the local voice is barely faster than speech, so playing from its first sentence
        # lets the player catch up with it and the voice cuts out mid-sentence.
        self._announced = False
        self._task = asyncio.create_task(self._run())

    @property
    def said(self) -> frozenset[str]:
        """The elements whose lines were queued so far."""
        return frozenset(self._said)

    def say(self, element_id: str, text: object) -> None:
        """Queues an element's spoken line (once per element)."""
        raw = str(text or "").strip()
        line = (short_say(raw)[:MAX_SEGMENT_CHARS] if self._shorten else raw) if raw else ""
        if element_id in self._said or not line:
            return
        self._said.add(element_id)
        self._queue.put_nowait((element_id, line))

    def close(self) -> None:
        """No more lines: the clip ends after the queued ones."""
        self._queue.put_nowait(None)

    def cancel(self) -> None:
        self._task.cancel()

    async def result(self) -> EarlyClip | None:
        """The finished clip, or None if nothing was spoken (then `narrate` speaks as usual)."""
        self.close()
        try:
            return await self._task
        except asyncio.CancelledError:
            return None

    async def _publish(
        self, audio_id: str, duration_ms: int, sections: list[tuple[str, int]]
    ) -> None:
        await self._bus.publish(
            AudioEvent(
                event="audio",
                request_id=self._request_id,
                element_id=sections[0][0],
                url=f"/audio/{audio_id}",
                duration_ms=duration_ms,
                part="say",
                sections=[ClipSection(element_id=e, ms=ms) for e, ms in sections],
                streaming=True,
                board_id=self._board_id,
            )
        )

    def _now_ms(self) -> int:
        return round(len(self._pcm) / 2 * 1000 / self._rate) if self._rate else 0

    async def _add(self, data: bytes, sample_rate: int, element_id: str, line: str) -> None:
        """Appends audio to the clip; the first audio of a line marks where its element starts."""
        if self._live is None:
            self._rate = sample_rate
            self._live = self._audio.open_stream(wav_stream_header(sample_rate), "audio/wav")
            self._silence(self._lead_ms)
        if sample_rate != self._rate:
            return  # a different voice mid-clip: skip what cannot be joined
        start = self._now_ms()
        self._audio.append(self._live, data)
        self._pcm.extend(data)
        if not self._sections or self._sections[-1][0] != element_id:
            # This element's line has started: tell the app, so the board follows.
            self._sections.append((element_id, start))
            if self._announced:
                await self._announce(line)
        elif not self._announced and self._now_ms() >= LEAD_MS:
            await self._announce(line)

    def _silence(self, ms: int) -> None:
        """Appends `ms` of silence (16-bit mono) to the clip being made."""
        if self._live is None or ms <= 0:
            return
        quiet = bytes(round(self._rate * ms / 1000) * 2)
        self._audio.append(self._live, quiet)
        self._pcm.extend(quiet)

    async def _announce(self, line: str) -> None:
        assert self._live is not None
        self._announced = True
        guess = self._now_ms() + estimated_ms(line, self._language)
        await self._publish(self._live, guess, self._sections)

    async def _speak(self, element_id: str, line: str) -> bool:
        """Says one line into the clip; False if the voice failed (the clip then stops)."""
        heard = False

        async def on_pcm(data: bytes, sample_rate: int) -> None:
            nonlocal heard
            heard = True
            await self._add(data, sample_rate, element_id, line)

        try:
            clip = await self._tts.synthesize_stream(line, self._language, on_pcm)
        except TuJieError:
            if self._live is not None and not self._announced:
                await self._announce(line)
            return False  # keep what was said; the rest is shown without a voice
        if not heard:
            # The backup voice made the line at once, without streaming it.
            frames, sample_rate = _wav_frames(clip.audio)
            if self._live is None or sample_rate != self._rate:
                return False
            await self._add(frames, sample_rate, element_id, line)
        if self._live is not None and not self._announced:
            await self._announce(line)  # a short first line: play it now it is whole
        return True

    async def _run(self) -> EarlyClip | None:
        chars = 0
        first: str | None = None
        previous: str | None = None
        while (item := await self._queue.get()) is not None:
            element_id, line = item
            first = first or element_id
            if self._think_ms and previous == first and element_id != first:
                self._silence(self._think_ms)
            previous = element_id
            if self._turn is not None:
                await self._turn.wait()
            if not await self._speak(element_id, line):
                break
            chars += len(line)
            self._silence(self._beat_pause_ms)
        if self._live is None:
            return None
        self._audio.finish(self._live, _wav(bytes(self._pcm), self._rate))
        return EarlyClip(
            audio_id=self._live, duration_ms=self._now_ms(), sections=self._sections, chars=chars
        )


def ready_lines(elements: object) -> list[tuple[str, object]]:
    """(id, say) of the elements that are complete: every one followed by another that has
    started (the last one is complete only when the whole answer is)."""
    if not isinstance(elements, list):
        return []
    out: list[tuple[str, object]] = []
    for element, following in itertools.pairwise(elements):
        if isinstance(element, dict) and isinstance(following, dict) and "id" in following:
            out.append((str(element.get("id", "")), element.get("say")))
    return out


async def stop(voice: EarlyVoice | None) -> None:
    if voice is not None:
        voice.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await voice.result()
