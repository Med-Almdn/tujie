"""English numbers, spelled out for the voice.

Kokoro's multilingual model reads a digit in the middle of English text in Chinese ("3 is a prime
number" came out as "三 is a prime number"), so before an English line is spoken its numbers are
written as words: 25% → "twenty-five percent", 3.14 → "three point one four"."""

from __future__ import annotations

import re

_ONES = [
    "zero",
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "eleven",
    "twelve",
    "thirteen",
    "fourteen",
    "fifteen",
    "sixteen",
    "seventeen",
    "eighteen",
    "nineteen",
]
_TENS = ["_", "_", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"]
_SCALES = ((10**12, "trillion"), (10**9, "billion"), (10**6, "million"), (10**3, "thousand"))
_ORDINAL = {
    "one": "first",
    "two": "second",
    "three": "third",
    "five": "fifth",
    "eight": "eighth",
    "nine": "ninth",
    "twelve": "twelfth",
}
_NUMBER = re.compile(
    r"(?<![\w.])(-)?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(st|nd|rd|th)?(?![\w])|(\d+)"
)
_SUPER = {"²": " squared", "³": " cubed"}


def _below_thousand(n: int) -> str:
    if n < 20:
        return _ONES[n]
    if n < 100:
        tens, ones = divmod(n, 10)
        return _TENS[tens] + (f"-{_ONES[ones]}" if ones else "")
    hundreds, rest = divmod(n, 100)
    return f"{_ONES[hundreds]} hundred" + (f" {_below_thousand(rest)}" if rest else "")


def words(n: int) -> str:
    """A whole number in English words (to the trillions; larger ones are read digit by digit)."""
    if n >= 10**15:
        return " ".join(_ONES[int(d)] for d in str(n))
    if n < 1000:
        return _below_thousand(n)
    parts: list[str] = []
    for size, name in _SCALES:
        count, n = divmod(n, size)
        if count:
            parts.append(f"{_below_thousand(count)} {name}")
    if n:
        parts.append(_below_thousand(n))
    return " ".join(parts)


def _ordinal(text: str) -> str:
    head, _, last = text.rpartition(" ")
    if "-" in last:
        first, _, last = last.rpartition("-")
        head = f"{head} {first}-".strip() if head else f"{first}-"
        joined = True
    else:
        joined = False
    last = _ORDINAL.get(last) or (last[:-1] + "ieth" if last.endswith("y") else last + "th")
    return (head + last) if joined else (f"{head} {last}".strip())


def spoken_numbers(text: str) -> str:
    """`text` with its numbers spelled out in English."""
    for symbol, word in _SUPER.items():
        text = text.replace(symbol, word)

    def spell(match: re.Match[str]) -> str:
        if match.group(5) is not None:  # a digit run glued to letters or dots ("x2", "v1.2.3")
            return f" {words(int(match.group(5)))} "
        sign, whole, decimals, ordinal = match.group(1, 2, 3, 4)
        out = words(int(whole.replace(",", "")))
        if decimals:
            out += " point " + " ".join(_ONES[int(d)] for d in decimals)
        if ordinal:
            out = _ordinal(out)
        return ("minus " if sign else "") + out

    return _NUMBER.sub(spell, text)
