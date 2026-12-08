"""Clips streamed while they are made: readers get the bytes so far, then the rest as it comes."""

from __future__ import annotations

import asyncio

from tujie_agent.adapters.storage import InMemoryAudio


async def _read_all(audio: InMemoryAudio, audio_id: str) -> bytes:
    live = audio.live(audio_id)
    assert live is not None
    chunks, mime_type = live
    assert mime_type == "audio/wav"
    return b"".join([chunk async for chunk in chunks])


async def test_a_reader_gets_what_was_sent_and_waits_for_the_rest() -> None:
    audio = InMemoryAudio()
    audio_id = audio.open_stream(b"HEAD", "audio/wav")
    audio.append(audio_id, b"one")
    assert audio.get(audio_id) is None  # not finished: served live

    reader = asyncio.create_task(_read_all(audio, audio_id))
    await asyncio.sleep(0)
    audio.append(audio_id, b"two")
    await asyncio.sleep(0)
    audio.finish(audio_id, b"WHOLE")
    assert await reader == b"HEADonetwo"

    # Finished: later requests (a replay) get the whole clip with its exact header.
    assert audio.live(audio_id) is None
    assert audio.get(audio_id) == (b"WHOLE", "audio/wav")


async def test_a_clip_that_failed_part_way_keeps_what_was_sent() -> None:
    audio = InMemoryAudio()
    audio_id = audio.open_stream(b"HEAD", "audio/wav")
    audio.append(audio_id, b"part")
    audio.finish(audio_id, None)
    assert audio.get(audio_id) == (b"HEADpart", "audio/wav")
    audio.append(audio_id, b"late")  # ignored once finished
    assert audio.get(audio_id) == (b"HEADpart", "audio/wav")
