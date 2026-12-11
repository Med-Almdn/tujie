"""Speaking while the answer is written: complete elements, the growing clip, its starts."""

from __future__ import annotations

from tujie_agent.contracts import AudioEvent, Language
from tujie_agent.pipeline.early_voice import LEAD_MS, EarlyVoice, ready_lines
from tujie_agent.pipeline.events import EventBus
from tujie_agent.pipeline.spec_json import take_narration
from tujie_agent.ports.voice import OnPcm, SpeechClip


def test_an_element_is_ready_once_the_next_one_has_started() -> None:
    elements = [{"id": "e1", "say": "one"}, {"id": "e2", "say": "tw"}]
    assert ready_lines(elements) == [("e1", "one")]
    assert ready_lines([{"id": "e1", "say": "one"}]) == []
    assert ready_lines(None) == []


def test_spoken_lines_are_taken_out_of_the_elements() -> None:
    data = {"elements": [{"id": "e1", "label": "x", "say": "hi", "board": {"lines": ["a"]}}]}
    drafts = take_narration(data)
    assert drafts == [{"element_id": "e1", "say": "hi", "board": {"lines": ["a"]}}]
    assert data["elements"] == [{"id": "e1", "label": "x"}]


class _Repo:
    def __init__(self) -> None:
        self.streamed = bytearray()
        self.whole: bytes | None = None

    def open_stream(self, header: bytes, mime_type: str) -> str:
        return "clip1"

    def append(self, audio_id: str, data: bytes) -> None:
        self.streamed.extend(data)

    def finish(self, audio_id: str, whole: bytes | None) -> None:
        self.whole = whole

    def put(self, audio: bytes, mime_type: str) -> str:
        return "x"


class _Voice:
    """1000 samples per line at 1000 Hz: each line lasts exactly one second."""

    async def synthesize_stream(self, text: str, language: Language, on_pcm: OnPcm) -> SpeechClip:
        await on_pcm(b"\x00\x00" * 1000, 1000)
        return SpeechClip(audio=b"", mime_type="audio/wav", duration_ms=1000, words=())

    async def synthesize(self, text: str, language: Language) -> SpeechClip:
        raise AssertionError("streamed only")


async def test_lines_grow_one_clip_and_each_element_starts_where_its_line_does() -> None:
    bus = EventBus()
    seen: list[AudioEvent] = []

    async def keep(event: object) -> None:
        if isinstance(event, AudioEvent):
            seen.append(event)

    bus.subscribe(keep)
    repo = _Repo()
    voice = EarlyVoice("r1", bus, _Voice(), repo, "en")  # type: ignore[arg-type]
    voice.say("e1", "First idea.")
    voice.say("e1", "said twice")  # once per element
    voice.say("e2", "Second idea.")
    clip = await voice.result()

    assert clip is not None
    assert clip.sections == [("e1", 0), ("e2", 1000)]
    assert clip.duration_ms == 2000
    assert len(repo.streamed) == 4000 and repo.whole is not None
    assert all(e.streaming and e.url == "/audio/clip1" for e in seen)
    assert [s.element_id for s in seen[-1].sections] == ["e1", "e2"]


class _SlowStart:
    """Speaks each line as four 1-second pieces, so playback could start after the first."""

    async def synthesize_stream(self, text: str, language: Language, on_pcm: OnPcm) -> SpeechClip:
        for _ in range(4):
            await on_pcm(b"\x00\x00" * 1000, 1000)
        return SpeechClip(audio=b"", mime_type="audio/wav", duration_ms=4000, words=())

    async def synthesize(self, text: str, language: Language) -> SpeechClip:
        raise AssertionError("streamed only")


async def test_the_app_hears_of_a_clip_only_once_its_lead_is_made() -> None:
    bus = EventBus()
    made_when_told: list[int] = []
    repo = _Repo()
    voice = EarlyVoice("r1", bus, _SlowStart(), repo, "en")  # type: ignore[arg-type]

    async def keep(event: object) -> None:
        if isinstance(event, AudioEvent):
            made_when_told.append(voice._now_ms())

    bus.subscribe(keep)
    voice.say("e1", "A long first line.")
    voice.say("e2", "Another.")
    await voice.result()
    assert made_when_told[0] >= LEAD_MS  # not after the first second
    assert len(made_when_told) == 2  # then once more when e2 starts


async def test_a_lesson_voice_breathes_before_a_board_and_after_each_beat() -> None:
    repo = _Repo()
    voice = EarlyVoice(  # type: ignore[arg-type]
        "r1", EventBus(), _Voice(), repo, "en", lead_ms=700, beat_pause_ms=450
    )
    voice.say("e1", "First idea.")
    voice.say("e2", "Second idea.")
    clip = await voice.result()

    assert clip is not None
    # 0.7 s lead, 1 s line, 0.45 s pause, 1 s line, 0.45 s pause
    assert clip.sections == [("e1", 700), ("e2", 2150)]
    assert clip.duration_ms == 3600


async def test_a_check_in_is_silent_after_its_question_so_the_learner_can_guess() -> None:
    repo = _Repo()
    voice = EarlyVoice(  # type: ignore[arg-type]
        "r1", EventBus(), _Voice(), repo, "en", beat_pause_ms=450, think_ms=6000
    )
    voice.say("e1", "What happens? Take a moment to think.")  # the question block
    voice.say("e2", "Here is the answer.")
    voice.say("e3", "And why.")
    clip = await voice.result()

    assert clip is not None
    # 1 s and 0.45 s of pause, then 6 s of thinking before the answer; no gap before the next
    assert clip.sections == [("e1", 0), ("e2", 7450), ("e3", 8900)]


async def test_a_lesson_voice_waits_its_turn_while_an_answer_is_voiced() -> None:
    import asyncio

    turn = asyncio.Event()  # an answer is being voiced
    repo = _Repo()
    voice = EarlyVoice("r1", EventBus(), _Voice(), repo, "en", turn=turn)  # type: ignore[arg-type]
    voice.say("e1", "First idea.")
    await asyncio.sleep(0.05)
    assert repo.streamed == bytearray()  # nothing made while it waits
    turn.set()
    clip = await voice.result()
    assert clip is not None and clip.sections == [("e1", 0)]
