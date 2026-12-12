"""Voice adapters: Windows voices and DashScope CosyVoice (speech out); SenseVoice on this
computer, Qwen ASR or any OpenAI transcription endpoint (speech in); plus fakes."""

from tujie_agent.adapters.voice.chain import TtsChain
from tujie_agent.adapters.voice.dashscope import CosyVoiceTts, QwenAsr, QwenTts, pcm_to_wav
from tujie_agent.adapters.voice.edge import EdgeTts, edge_available
from tujie_agent.adapters.voice.fake import FakeAsr, FakeTts
from tujie_agent.adapters.voice.kokoro import KokoroTts, kokoro_available
from tujie_agent.adapters.voice.sensevoice import FallbackAsr, SenseVoiceAsr, sensevoice_available
from tujie_agent.adapters.voice.speech import FallbackTts, GatewayTts, estimate_words
from tujie_agent.adapters.voice.speech_api import SpeechApiTts
from tujie_agent.adapters.voice.transcribe import TranscriptionAsr
from tujie_agent.adapters.voice.windows import WindowsTts, windows_voices_available

__all__ = [
    "CosyVoiceTts",
    "EdgeTts",
    "FakeAsr",
    "FakeTts",
    "FallbackAsr",
    "FallbackTts",
    "GatewayTts",
    "KokoroTts",
    "QwenAsr",
    "QwenTts",
    "SenseVoiceAsr",
    "SpeechApiTts",
    "TranscriptionAsr",
    "TtsChain",
    "WindowsTts",
    "edge_available",
    "estimate_words",
    "kokoro_available",
    "pcm_to_wav",
    "sensevoice_available",
    "windows_voices_available",
]
