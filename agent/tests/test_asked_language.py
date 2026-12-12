"""The answer's language: the question's own, unless the learner names one."""

from __future__ import annotations

import pytest

from tujie_agent.language import asked_language, detect_language


@pytest.mark.parametrize(
    ("text", "language"),
    [
        ("Explain attention in Chinese", "zh"),
        ("explain this in English please", "en"),
        ("请用英文讲一下这个", "en"),
        ("用中文解释 softmax", "zh"),
        ("What is TCP? Answer in Mandarin", "zh"),
        ("translate this into Chinese, then say it in English", "en"),
        ("用英语回答", "en"),
        ("切换成中文", "zh"),
    ],
)
def test_the_language_named_in_the_question_is_used(text: str, language: str) -> None:
    assert asked_language(text) == language


@pytest.mark.parametrize(
    "text", ["What is a prime number?", "什么是质数？", "Why is the sky blue", "", None]
)
def test_no_language_named_means_the_question_decides(text: str | None) -> None:
    assert asked_language(text) is None


def test_the_question_language_is_detected() -> None:
    assert detect_language("What is a prime number?") == "en"
    assert detect_language("什么是质数？") == "zh"
