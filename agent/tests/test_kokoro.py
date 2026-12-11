"""The offline Kokoro voice: files, WAV output and what it is given to say."""

from __future__ import annotations

import io
import wave
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from tujie_agent.adapters.voice.kokoro import (
    KokoroTts,
    build_forms,
    kokoro_available,
    speakable,
    to_wav,
    word_forms,
)
from tujie_agent.pipeline.errors import ModelUnavailableError


def test_the_model_is_found_only_with_all_its_files(tmp_path: Path) -> None:
    assert not kokoro_available(tmp_path)
    for name in ("model.int8.onnx", "voices.bin", "tokens.txt"):
        (tmp_path / name).write_bytes(b"x")
    assert not kokoro_available(tmp_path)
    (tmp_path / "espeak-ng-data").mkdir()
    assert kokoro_available(tmp_path)


def test_samples_become_a_16_bit_mono_wav() -> None:
    data = to_wav(np.array([0.0, 0.5, -2.0], dtype=np.float32), 24_000)
    with wave.open(io.BytesIO(data)) as file:
        assert (file.getnchannels(), file.getsampwidth(), file.getframerate()) == (1, 2, 24_000)
        frames = np.frombuffer(file.readframes(3), dtype="<i2")
    assert frames.tolist() == [0, 16383, -32767]


def test_symbols_are_said_as_words() -> None:
    assert speakable("温度 → 气压  ≈ 3×") == "温度 , 气压 about 3 times"
    assert speakable("50%") == "50 percent"
    assert speakable("We’ll see why it’s squared") == "We'll see why it's squared"


class _Audio:
    def __init__(self, samples: list[float]) -> None:
        self.samples = samples
        self.sample_rate = 1000


class _Engine:
    sample_rate = 1000

    def __init__(self) -> None:
        self.calls: list[tuple[str, int]] = []

    def generate(self, text: str, sid: int, speed: float, callback: Any = None) -> _Audio:
        self.calls.append((text, sid))
        if callback is not None:  # two sentences, handed over one at a time
            for _ in range(2):
                callback(np.full(1000, 0.1, dtype=np.float32), 0.5)
        return _Audio([0.1] * 2000 if text else [])


async def test_each_language_has_its_voice_and_the_clip_its_length() -> None:
    tts = KokoroTts("unused", voices={"zh": 47, "en": 3})
    engine = _Engine()
    tts._tts = engine  # the model, already loaded
    clip = await tts.synthesize("Lift beats weight.", "en")
    await tts.synthesize("升力大于重力。", "zh")
    assert [sid for _, sid in engine.calls] == [3, 47]
    assert clip.mime_type == "audio/wav"
    assert clip.duration_ms == 2000
    assert clip.words  # estimated timings, so the glass can follow the voice


async def test_no_audio_is_an_unavailable_voice_so_the_backup_speaks() -> None:
    tts = KokoroTts("unused")
    tts._tts = _Engine()
    with pytest.raises(ModelUnavailableError):
        await tts.synthesize("", "en")


async def test_streaming_hands_over_each_sentence_in_order() -> None:
    tts = KokoroTts("unused")
    tts._tts = _Engine()
    pieces: list[tuple[int, int]] = []

    async def on_pcm(pcm: bytes, rate: int) -> None:
        pieces.append((len(pcm), rate))

    clip = await tts.synthesize_stream("One. Two.", "en", on_pcm)
    assert pieces == [(2000, 1000), (2000, 1000)]  # 1000 16-bit samples each
    assert clip.duration_ms == 2000


def test_regular_forms_get_the_ending_sound_english_gives_them() -> None:
    forms = dict(word_forms("make", "m A k"))
    assert forms["makes"] == "m A k s"  # after a voiceless sound: s
    assert forms["maked"] == "m A k t"  # a regular past; real irregulars are in the lexicon
    assert forms["making"] == "m A k ɪ ŋ"
    assert dict(word_forms("box", "b ɑ k s"))["boxes"] == "b ɑ k s ᵻ z"  # after s: ᵻz
    assert dict(word_forms("need", "n i d"))["needed"] == "n i d ᵻ d"  # after d: ᵻd
    carry = dict(word_forms("carry", "k ɛ ɹ i"))
    assert carry["carries"] == "k ɛ ɹ i z" and carry["carried"] == "k ɛ ɹ i d"
    assert dict(word_forms("that", "ð æ t"))["that's"] == "ð æ t s"


def test_only_forms_the_lexicon_lacks_are_written(tmp_path: Path) -> None:
    lexicon = tmp_path / "lexicon.txt"
    lexicon.write_text("make m A k\nmakes m A k s\nUSA j u ɛ s A\n", encoding="utf-8")
    build_forms(lexicon, tmp_path / "forms.txt")
    written = dict(
        line.split(" ", 1)
        for line in (tmp_path / "forms.txt").read_text(encoding="utf-8").splitlines()
    )
    assert "makes" not in written and written["making"] == "m A k ɪ ŋ"
    assert not any(word.lower().startswith("usa") for word in written)  # not a lowercase word


def test_unknown_acronyms_are_spelled_and_known_ones_kept() -> None:
    assert speakable("TCP vs UDP", {"tcp"}) == "TCP vs U D P"
    assert speakable("two ACKs", {"tcp"}) == "two A C K's"
    assert speakable("UDP") == "UDP"  # without a word list nothing is spelled


def test_a_word_the_voice_lacks_is_said_in_parts_it_knows() -> None:
    from tujie_agent.adapters.voice.kokoro import mend_word

    known = {"soft", "max", "kilo", "joules", "back", "propagation", "image", "net", "the", "it"}
    assert mend_word("softmax", known) == "soft max"
    assert mend_word("Kilojoules", known) == "kilo joules"
    assert mend_word("backpropagation", known) == "back propagation"
    assert (
        mend_word("ImageNet", known) == "image net" or mend_word("ImageNet", known) == "Image Net"
    )
    assert mend_word("mRNA", known) == "m R N A"
    assert mend_word("'it'", known) == "it"
    assert mend_word("the", known) == "the"
    assert mend_word("Odoacer", known) == "Odoacer"  # nothing to split: left as it is
    assert speakable("Softmax uses kilojoules", known | {"uses"}) == "soft max uses kilo joules"
