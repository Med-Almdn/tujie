"""Voice adapters (speech to text, text to speech). Real ones (DashScope ASR/TTS) come later."""

from tujie_agent.adapters.voice.fake import FakeAsr

__all__ = ["FakeAsr"]
