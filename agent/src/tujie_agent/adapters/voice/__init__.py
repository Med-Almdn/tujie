"""Voice adapters: DashScope CosyVoice (speech out) and Qwen ASR (speech in), plus fakes."""

from tujie_agent.adapters.voice.dashscope import CosyVoiceTts, QwenAsr, pcm_to_wav
from tujie_agent.adapters.voice.fake import FakeAsr, FakeTts

__all__ = ["CosyVoiceTts", "FakeAsr", "FakeTts", "QwenAsr", "pcm_to_wav"]
