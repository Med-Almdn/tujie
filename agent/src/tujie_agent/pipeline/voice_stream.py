"""Helpers for a voice clip that is still being made (the tutor's lesson, pipeline/early_voice.py):
its WAV header, and a guess of how long a text takes to say."""

from __future__ import annotations

import struct

from tujie_agent.contracts import Language

SPEECH_MS_PER_CHAR: dict[Language, int] = {"zh": 195, "en": 76}
"""How long the cloud voice takes per character (measured 2026-12-08), to guess where each
element starts in a clip that is still being made."""


def wav_stream_header(sample_rate: int) -> bytes:
    """The header of a 16-bit mono WAV whose length is not known yet: players read on until the
    data stops."""
    fmt = struct.pack("<IHHIIHH", 16, 1, 1, sample_rate, sample_rate * 2, 2, 16)
    return (
        b"RIFF"
        + struct.pack("<I", 0x7FFF_FFFF)
        + b"WAVEfmt "
        + fmt
        + b"data"
        + struct.pack("<I", 0x7FFF_FFF0)
    )


def estimated_ms(text: str, language: Language) -> int:
    return len(text) * SPEECH_MS_PER_CHAR[language]
