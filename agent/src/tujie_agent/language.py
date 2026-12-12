"""Language helpers shared by the router and the voice adapters.

The answer follows the question's language, English by default. Graduate students write
Chinese questions full of English terms ("这里的 self-attention 为什么要除以 sqrt(d_k)?"), so a
question is weighed by words, not letters: each Chinese character counts as one, and each
English word counts as one, however long it is.
"""

from __future__ import annotations

import re

from tujie_agent.contracts import Language

_LATIN_WORD = re.compile(r"[A-Za-z]+")
ZH_SHARE = 0.3
"""Chinese characters must make up this share of the weighed units for the text to be Chinese."""


def _is_cjk(ch: str) -> bool:
    return "一" <= ch <= "鿿"


def cjk_ratio(text: str) -> float:
    """The share of letters that are Chinese characters."""
    letters = [ch for ch in text if ch.isalpha()]
    if not letters:
        return 0.0
    return sum(1 for ch in letters if _is_cjk(ch)) / len(letters)


def zh_share(text: str) -> float:
    """Chinese characters / (Chinese characters + English words)."""
    cjk = sum(1 for ch in text if _is_cjk(ch))
    words = len(_LATIN_WORD.findall(text))
    return cjk / (cjk + words) if cjk + words else 0.0


def detect_language(text: str, default: Language = "en") -> Language:
    """'zh' if Chinese carries the text (English terms inside it don't change that), 'en' if
    English does, `default` when there are no letters at all."""
    if not any(ch.isalpha() for ch in text):
        return default
    return "zh" if zh_share(text) >= ZH_SHARE else "en"


# "explain in Chinese", "用英文讲", "answer in English please": the learner says which language.
_VERB_EN = r"(?:in|into|using|use|speak|answer in|reply in)"
_VERB_ZH = r"(?:用|以|讲|说|写|译成|翻译成|翻成|改成|换成|切换到|切换成)"
_ASKED: tuple[tuple[Language, re.Pattern[str]], ...] = (
    (
        "zh",
        re.compile(
            rf"\b{_VERB_EN}\s+(?:simplified\s+)?(?:chinese|mandarin)\b|\bchinese\s+please\b", re.I
        ),
    ),
    ("en", re.compile(rf"\b{_VERB_EN}\s+english\b|\benglish\s+please\b", re.I)),
    (
        "zh",
        re.compile(
            rf"{_VERB_ZH}\s*(?:简体)?(?:中文|汉语|汉字|普通话|国语)|(?:中文|汉语|普通话)(?:回答|讲解|解释|讲|说)"
        ),
    ),
    ("en", re.compile(rf"{_VERB_ZH}\s*(?:英文|英语)|(?:英文|英语)(?:回答|讲解|解释|讲|说)")),
)


def asked_language(text: str | None) -> Language | None:
    """The language the learner asked for in words ("explain in Chinese", "用英文讲"), if any.
    When they name both ("translate this into Chinese, then say it in English"), the last counts."""
    if not text:
        return None
    best: tuple[int, Language] | None = None
    for language, pattern in _ASKED:
        for match in pattern.finditer(text):
            if best is None or match.start() >= best[0]:
                best = (match.start(), language)
    return best[1] if best else None
