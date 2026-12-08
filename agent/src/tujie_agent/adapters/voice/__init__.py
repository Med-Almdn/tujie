"""Voice adapters: Windows voices and DashScope CosyVoice (speech out); Qwen ASR or any
OpenAI transcription endpoint (speech in); plus fakes."""

from tujie_agent.adapters.voice.dashscope import CosyVoiceTts, QwenAsr, QwenTts, pcm_to_wav
from tujie_agent.adapters.voice.fake import FakeAsr, FakeTts
from tujie_agent.adapters.voice.speech import FallbackTts, GatewayTts, estimate_words
from tujie_agent.adapters.voice.transcribe import TranscriptionAsr
from tujie_agent.adapters.voice.windows import WindowsTts, windows_voices_available

__all__ = [
    "CosyVoiceTts",
    "FakeAsr",
    "FakeTts",
    "FallbackTts",
    "GatewayTts",
    "QwenAsr",
    "QwenTts",
    "TranscriptionAsr",
    "WindowsTts",
    "estimate_words",
    "pcm_to_wav",
    "windows_voices_available",
]
