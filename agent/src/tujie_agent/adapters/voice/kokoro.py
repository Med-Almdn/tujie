"""Speech out on this computer: Kokoro (multi-lingual v1.0) through sherpa-onnx, on the CPU.

A natural voice with no key and no network: Chinese and English (and the two mixed in one
sentence). The model loads on first use (or at warm-up) and stays loaded; each narration
sentence is made in a worker thread and returned as a WAV clip. Kokoro reports no word timings,
so they are estimated from the clip's length, as for the other natural voices.
"""

from __future__ import annotations

import asyncio
import io
import re
import threading
import wave
from pathlib import Path
from typing import Any

import numpy as np

from tujie_agent.adapters.voice.numbers import spoken_numbers
from tujie_agent.adapters.voice.speech import estimate_words
from tujie_agent.contracts import Language
from tujie_agent.pipeline.errors import ModelTimeoutError, ModelUnavailableError
from tujie_agent.ports.voice import OnPcm, SpeechClip

# The full build first: on CPUs without fast int8 it is ~4x quicker than the int8 build.
MODEL_FILES = ("model.onnx", "model.int8.onnx")
NEEDED = ("voices.bin", "tokens.txt", "espeak-ng-data")
LEXICONS = ("lexicon-us-en.txt", "lexicon-zh.txt")
# Made from lexicon-us-en.txt on first load: the regular forms it lacks ("makes", "molecules",
# "arrived", "that's"). Without them Kokoro silently skips the word. The version in the name
# rebuilds it when the rules change.
EXTRA_LEXICON = "lexicon-forms-en.v1.txt"
RULE_FSTS = ("date-zh.fst", "phone-zh.fst", "number-zh.fst")

# Speaker ids in kokoro-multi-lang-v1_0 (voices in alphabetical order).
DEFAULT_VOICES: dict[str, int] = {"zh": 47, "en": 3}  # zf_xiaoxiao, af_heart


def _model_file(folder: Path) -> Path | None:
    for name in MODEL_FILES:
        if (folder / name).is_file():
            return folder / name
    return None


def kokoro_available(model_dir: str | Path) -> bool:
    """Whether the model's files are there (see scripts/download_kokoro.py)."""
    folder = Path(model_dir).expanduser()
    return _model_file(folder) is not None and all((folder / n).exists() for n in NEEDED)


def to_wav(samples: np.ndarray, sample_rate: int) -> bytes:
    """Float samples in [-1, 1] → a 16-bit mono WAV file."""
    pcm = (np.clip(samples, -1.0, 1.0) * 32767).astype("<i2")
    out = io.BytesIO()
    with wave.open(out, "wb") as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(sample_rate)
        file.writeframes(pcm.tobytes())
    return out.getvalue()


# ---- words the lexicon lacks -------------------------------------------------------------------

SIBILANT = {"s", "z", "ʃ", "ʒ", "ʧ", "ʤ"}
VOICELESS = {"p", "t", "k", "f", "θ"}


def _plural(phones: str) -> str:
    last = phones.split()[-1]
    return phones + (" ᵻ z" if last in SIBILANT else " s" if last in VOICELESS else " z")


def _past(phones: str) -> str:
    last = phones.split()[-1]
    if last in {"t", "d"}:
        return phones + " ᵻ d"
    return phones + (" t" if last in VOICELESS | {"s", "ʃ", "ʧ"} else " d")


def word_forms(word: str, phones: str) -> list[tuple[str, str]]:
    """The regular -s, 's, -ed and -ing forms of a base word, with their pronunciations."""
    forms: list[tuple[str, str]] = []
    consonant_y = len(word) > 2 and word.endswith("y") and word[-2] not in "aeiou"
    if word.endswith(("s", "x", "z", "ch", "sh")):
        forms.append((word + "es", _plural(phones)))
    elif consonant_y:
        forms.append((word[:-1] + "ies", _plural(phones)))
    else:
        forms.append((word + "s", _plural(phones)))
    forms.append((word + "'s", _plural(phones)))
    if word.endswith("e"):
        forms.append((word + "d", _past(phones)))
    elif consonant_y:
        forms.append((word[:-1] + "ied", _past(phones)))
    else:
        forms.append((word + "ed", _past(phones)))
    if word.endswith("e") and not word.endswith(("ee", "ye", "oe", "ie")):
        forms.append((word[:-1] + "ing", phones + " ɪ ŋ"))
    elif not word.endswith("ie"):
        forms.append((word + "ing", phones + " ɪ ŋ"))
    return forms


def build_forms(lexicon: Path, target: Path) -> None:
    """Writes the forms lexicon.txt lacks (see word_forms) next to it."""
    entries: dict[str, str] = {}
    for line in lexicon.read_text(encoding="utf-8").splitlines():
        word, _, phones = line.partition(" ")
        if word and phones:
            entries.setdefault(word, phones)
    extra: dict[str, str] = {}
    for word, phones in entries.items():
        if len(word) < 3 or not word.isalpha() or not word.islower():
            continue
        for form, sound in word_forms(word, phones):
            if form not in entries and form not in extra:
                extra[form] = sound
    temp = target.with_suffix(".tmp")
    temp.write_text("".join(f"{w} {p}\n" for w, p in extra.items()), encoding="utf-8")
    temp.replace(target)


ACRONYM = re.compile(r"\b([A-Z]{2,6})(s?)\b")
WORD = re.compile(r"[A-Za-z][A-Za-z']*")
CAMEL = re.compile(r"[A-Z]?[a-z]+|[A-Z]+(?![a-z])")
LETTERS_THEN_CAPS = re.compile(r"[a-z]{1,2}[A-Z]{2,5}s?")  # mRNA, tRNAs


def split_compound(word: str, known: set[str] | frozenset[str]) -> list[str] | None:
    """2 or 3 known words that make up `word` ("softmax": soft max, "kilojoules": kilo
    joules), fewest parts first, then the longest first part; None if there are none. Parts are
    3+ letters: shorter ones match almost anything and read as noise."""

    def parts(rest: str, left: int) -> list[str] | None:
        if len(rest) >= 3 and rest in known:
            return [rest]
        if left == 1:
            return None
        for cut in range(len(rest) - 3, 2, -1):
            head = rest[:cut]
            if head in known and (tail := parts(rest[cut:], left - 1)) is not None:
                return [head, *tail]
        return None

    for most in (2, 3):
        found = parts(word.lower(), most)
        if found is not None and len(found) > 1:
            return found
    return None


def mend_word(word: str, known: set[str] | frozenset[str]) -> str:
    """A word the lexicon lacks, said with words it has: Kokoro skips unknown words silently."""
    if len(word) < 3 or word.lower() in known or word in known:
        return word
    bare = word.strip("'")
    if bare != word:
        return mend_word(bare, known)
    if LETTERS_THEN_CAPS.fullmatch(word):
        plural = word.endswith("s")
        return " ".join(word.removesuffix("s") if plural else word) + ("'s" if plural else "")
    pieces = CAMEL.findall(word)
    if len(pieces) > 1 and "".join(pieces) == word:  # AlexNet, ImageNet, RoBERTa
        return " ".join(mend_word(piece, known) for piece in pieces)
    if word.isupper() and len(word) <= 6:
        return " ".join(word)
    found = split_compound(word, known)
    return " ".join(found) if found else word


def speakable(
    text: str, known: set[str] | frozenset[str] = frozenset(), language: str = "zh"
) -> str:
    """Kokoro reads a few symbols badly: say them as words. An acronym it does not know
    ("UDP") is spelled out letter by letter, and an unknown compound is said in its known parts
    ("softmax": soft max), or it would be skipped."""
    # Its lexicon knows "we'll", not "we’ll": a curly apostrophe made it skip the whole word.
    for curly in "’‘ʼ":
        text = text.replace(curly, "'")
    for symbol, word in (("→", ", "), ("≈", " about "), ("×", " times "), ("%", " percent")):
        text = text.replace(symbol, word)
    if language == "en":
        text = spoken_numbers(text)  # its model reads a digit in English text in Chinese
    if known:

        def spell(match: re.Match[str]) -> str:
            letters, plural = match.group(1), match.group(2)
            if (letters + plural).lower() in known:
                return match.group(0)
            return " ".join(letters) + ("'s" if plural else "")

        text = ACRONYM.sub(spell, text)
        text = WORD.sub(lambda match: mend_word(match.group(0), known), text)
    return " ".join(text.split())


async def _hand(on_pcm: OnPcm, pcm: bytes, rate: int) -> None:
    await on_pcm(pcm, rate)


class KokoroTts:
    def __init__(
        self,
        model_dir: str | Path,
        *,
        voices: dict[str, int] | None = None,
        speed: float = 1.0,
        num_threads: int = 4,
        timeout_s: float = 20.0,
        max_parallel: int = 3,
    ) -> None:
        self._dir = Path(model_dir).expanduser()
        # On a laptop CPU one sentence takes about as long as it lasts (9 s for 6 s of speech,
        # Dec 12). Seven at once (the narrator's early reads and its clips) each passed the time
        # limit and the Windows voice spoke instead: at most `max_parallel` are made at once, and
        # a clip's time limit starts when its turn comes, not while it waits.
        self._max_parallel = max_parallel
        self._turns: asyncio.Semaphore | None = None
        self._voices = {**DEFAULT_VOICES, **(voices or {})}
        self._speed = speed
        self._threads = num_threads
        self._timeout = timeout_s
        self._tts: Any = None
        self._known: set[str] = set()
        self._lock = threading.Lock()

    def _load(self) -> Any:
        with self._lock:
            if self._tts is None:
                import sherpa_onnx  # type: ignore[import-untyped]

                model = _model_file(self._dir)
                if model is None:
                    raise ModelUnavailableError(f"no Kokoro model in {self._dir}")
                folder = self._dir
                english = folder / LEXICONS[0]
                if english.is_file() and not (folder / EXTRA_LEXICON).is_file():
                    build_forms(english, folder / EXTRA_LEXICON)
                names = (*LEXICONS, EXTRA_LEXICON)
                lexicons = [str(folder / n) for n in names if (folder / n).is_file()]
                for path in lexicons[:1] + lexicons[2:]:  # the English ones
                    with open(path, encoding="utf-8") as file:
                        self._known.update(line.split(" ", 1)[0] for line in file)
                fsts = [str(folder / n) for n in RULE_FSTS if (folder / n).is_file()]
                config = sherpa_onnx.OfflineTtsConfig(
                    model=sherpa_onnx.OfflineTtsModelConfig(
                        kokoro=sherpa_onnx.OfflineTtsKokoroModelConfig(
                            model=str(model),
                            voices=str(folder / "voices.bin"),
                            tokens=str(folder / "tokens.txt"),
                            data_dir=str(folder / "espeak-ng-data"),
                            dict_dir=str(folder / "dict") if (folder / "dict").is_dir() else "",
                            lexicon=",".join(lexicons),
                        ),
                        num_threads=self._threads,
                        provider="cpu",
                    ),
                    rule_fsts=",".join(fsts),
                    max_num_sentences=1,
                )
                if not config.validate():
                    raise ModelUnavailableError(f"the Kokoro files in {folder} are incomplete")
                self._tts = sherpa_onnx.OfflineTts(config)
            return self._tts

    def warm_up(self) -> None:
        """Loads the model and says a sentence in each language, unheard: the first sentences
        after loading are made about twice as slowly, which would make the voice cut out."""
        tts = self._load()
        for language, text in (
            ("en", "Let's take this slowly, one step at a time."),
            ("zh", "我们一步一步来看。"),
        ):
            tts.generate(text, sid=self._voices[language], speed=self._speed)

    def _speak(self, text: str, language: Language) -> SpeechClip:
        tts = self._load()
        sid = self._voices.get(language, self._voices["en"])
        audio = tts.generate(speakable(text, self._known, language), sid=sid, speed=self._speed)
        samples = np.asarray(audio.samples, dtype=np.float32)
        if samples.size == 0:
            raise ModelUnavailableError("Kokoro made no audio")
        rate = int(audio.sample_rate)
        duration = round(samples.size * 1000 / rate)
        return SpeechClip(
            audio=to_wav(samples, rate),
            mime_type="audio/wav",
            duration_ms=duration,
            words=estimate_words(text, duration),
        )

    def _speak_stream(
        self,
        text: str,
        language: Language,
        on_pcm: OnPcm,
        loop: asyncio.AbstractEventLoop,
        stop: threading.Event,
    ) -> SpeechClip:
        """Like `_speak`, but hands each sentence's audio to `on_pcm` as soon as it is made."""
        tts = self._load()
        sid = self._voices.get(language, self._voices["en"])
        rate = int(tts.sample_rate)

        def chunk(samples: Any, _progress: float) -> int:
            if stop.is_set():
                return 0
            pcm = (np.clip(np.asarray(samples, dtype=np.float32), -1.0, 1.0) * 32767).astype("<i2")
            # Wait for it to be taken, so the pieces stay in order.
            asyncio.run_coroutine_threadsafe(_hand(on_pcm, pcm.tobytes(), rate), loop).result()
            return 1

        audio = tts.generate(
            speakable(text, self._known, language), sid=sid, speed=self._speed, callback=chunk
        )
        samples = np.asarray(audio.samples, dtype=np.float32)
        if samples.size == 0:
            raise ModelUnavailableError("Kokoro made no audio")
        duration = round(samples.size * 1000 / rate)
        return SpeechClip(
            audio=to_wav(samples, rate),
            mime_type="audio/wav",
            duration_ms=duration,
            words=estimate_words(text, duration),
        )

    def _turn(self) -> asyncio.Semaphore:
        if self._turns is None:
            self._turns = asyncio.Semaphore(self._max_parallel)
        return self._turns

    async def synthesize_stream(self, text: str, language: Language, on_pcm: OnPcm) -> SpeechClip:
        async with self._turn():
            return await self._stream(text, language, on_pcm)

    async def synthesize(self, text: str, language: Language) -> SpeechClip:
        async with self._turn():
            return await self._whole(text, language)

    async def _stream(self, text: str, language: Language, on_pcm: OnPcm) -> SpeechClip:
        """Speaks sentence by sentence: the first one plays while the rest are still being made.
        The time limit grows with the text (Kokoro on a laptop CPU can be slower than speech)."""
        stop = threading.Event()
        loop = asyncio.get_running_loop()
        limit = self._timeout + 0.4 * len(text)
        try:
            return await asyncio.wait_for(
                asyncio.to_thread(self._speak_stream, text, language, on_pcm, loop, stop),
                timeout=limit,
            )
        except TimeoutError as error:
            stop.set()
            raise ModelTimeoutError("Kokoro timed out") from error
        except asyncio.CancelledError:
            stop.set()  # the thread finishes its sentence, then makes no more
            raise
        except (ModelUnavailableError, ModelTimeoutError):
            raise
        except Exception as error:
            raise ModelUnavailableError(f"Kokoro: {error}") from error

    async def _whole(self, text: str, language: Language) -> SpeechClip:
        try:
            return await asyncio.wait_for(
                asyncio.to_thread(self._speak, text, language),
                timeout=self._timeout + 0.4 * len(text),
            )
        except TimeoutError as error:
            raise ModelTimeoutError("Kokoro timed out") from error
        except (ModelUnavailableError, ModelTimeoutError):
            raise
        except Exception as error:
            raise ModelUnavailableError(f"Kokoro: {error}") from error
