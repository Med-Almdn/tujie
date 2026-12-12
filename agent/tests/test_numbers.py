"""English numbers are spelled out before Kokoro says them (it read "3" in Chinese)."""

from __future__ import annotations

from tujie_agent.adapters.voice.kokoro import speakable
from tujie_agent.adapters.voice.numbers import spoken_numbers, words


def test_whole_numbers_become_words() -> None:
    assert words(0) == "zero"
    assert words(21) == "twenty-one"
    assert words(101) == "one hundred one"
    assert words(1001) == "one thousand one"
    assert words(250_000) == "two hundred fifty thousand"
    assert words(1_000_000) == "one million"


def test_a_sentence_keeps_its_words_and_loses_its_digits() -> None:
    assert spoken_numbers("3 is a prime number") == "three is a prime number"
    assert spoken_numbers("pi is 3.14") == "pi is three point one four"
    assert spoken_numbers("25 of 1,000,000") == "twenty-five of one million"
    assert (
        spoken_numbers("the 1st and 21st, then 12th") == "the first and twenty-first, then twelfth"
    )
    assert spoken_numbers("-5 degrees") == "minus five degrees"
    assert spoken_numbers("n² and n³") == "n squared and n cubed"
    assert spoken_numbers("x2").split() == ["x", "two"]


def test_english_lines_are_spelled_and_chinese_ones_are_left_alone() -> None:
    assert speakable("50%", language="en") == "fifty percent"
    assert speakable("4 × 5", language="en") == "four times five"
    assert speakable("50%", language="zh") == "50 percent"
