"""The screen eval: 53 screenshots a graduate student might select, sent to a running agent
exactly as the app sends a dragged box, scored and reported.

    uv run --no-sync python evals/screen/run.py collect <label> [--only id,id] [--language en|zh]
    uv run --no-sync python evals/screen/run.py judge <label>            # needs OPENDEV_API_KEY
    uv run --no-sync python evals/screen/run.py report <label> [<baseline label>]

The dataset (evals/screen/dataset/) and its generator come from the heyilias/Tujie eval: paper
paragraphs, equations, results tables, code, charts and social posts, in English and Chinese,
rendered from text with Pillow (build_dataset.py), each with a label: its kind, its language,
the exact text drawn on it and the key terms a good explanation mentions.

`collect` records what the learner sees and hears and when: the first board, the first sound,
the end. `report` scores it with no model (success, speed, cost, key-term coverage, answer
language, OCR accuracy); `judge` adds the tutor eval's rubric scores (evals/tutor/rubric.md,
the same judge as the tutor eval). Answers go to evals/screen/results/<label>/<id>.json.
The agent is TUJIE_AGENT (default http://127.0.0.1:8765); the token is TUJIE_TOKEN.
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import importlib.util
import json
import re
import sys
import time
import unicodedata
from collections.abc import Iterable, Mapping, Sequence
from pathlib import Path
from statistics import mean, median
from typing import Any

import httpx
import websockets
from rapidfuzz.distance import Levenshtein

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from screen_eval.dataset import DATASET_DIR, Label, load_dataset  # noqa: E402


def _tutor_eval() -> Any:
    """The tutor eval's runner (its env(), what_was_shown(), judge_one(), CRITERIA)."""
    spec = importlib.util.spec_from_file_location("tutor_run", HERE.parent / "tutor" / "run.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


tutor = _tutor_eval()
AGENT: str = tutor.AGENT
RESULTS = HERE / "results"
TIMEOUT_S = 180.0

# ---------------------------------------------------------------- collect


def explain_body(label: Label, language: str | None) -> dict[str, Any]:
    """The app's request for a dragged box: the crop only (no clipboard text), read by OCR."""
    image = (DATASET_DIR / label.image).read_bytes()
    body: dict[str, Any] = {
        "screen_rect": label.screen_rect,
        "crop_png_base64": base64.b64encode(image).decode(),
        "document_hint": f"tujie-screen-eval/{label.id}",  # one document per item
    }
    if language:
        body["language_override"] = language
    return body


async def ask(label: Label, token: str, language: str | None) -> dict[str, Any]:
    """One screenshot through the agent; never raises (a failure is in `end`)."""
    answer: dict[str, Any] = {
        "id": label.id,
        "input": {"selected_on_screen": label.source_text, "kind": label.kind},
        "times_s": {},
        "audio_ms": 0,
    }
    started = time.perf_counter()

    def mark(name: str) -> None:
        answer["times_s"].setdefault(name, round(time.perf_counter() - started, 2))

    try:
        async with asyncio.timeout(TIMEOUT_S):
            async with httpx.AsyncClient(timeout=30) as http:
                response = await http.post(
                    f"{AGENT}/explain",
                    json=explain_body(label, language),
                    headers={"X-TuJie-Token": token},
                )
            if response.status_code != 200:
                answer["end"] = {
                    "code": f"http_{response.status_code}",
                    "message": response.text[:200],
                }
                return answer
            accepted = response.json()
            ws_url = AGENT.replace("http", "ws", 1) + f"{accepted['stream_path']}?token={token}"
            async with websockets.connect(ws_url, max_size=None) as ws:
                async for message in ws:
                    event = json.loads(message)
                    kind = event["event"]
                    if kind == "lesson_plan":
                        mark("plan")
                        answer["lesson"] = {k: event.get(k) for k in ("title", "goal", "boards")}
                        answer["lesson_boards"] = answer.get("lesson_boards") or {}
                        source = event.get("source") or {}
                        if source.get("text"):
                            answer["source_text"] = source["text"]
                    elif kind == "lesson_board":
                        mark("first_board")
                        if event.get("complete"):
                            answer["lesson_boards"][str(event["index"])] = event["board"]
                    elif kind == "spec_final":  # a profile without lessons: still scored
                        mark("first_board")
                        answer["spec"] = event["spec"]
                    elif kind == "script":
                        answer["script"] = event["segments"]
                    elif kind == "audio":
                        mark("first_sound")
                        if not event.get("streaming"):
                            answer["audio_ms"] += event.get("duration_ms") or 0
                    elif kind in ("done", "error"):
                        mark("end")
                        answer["end"] = {
                            k: event.get(k)
                            for k in ("code", "message", "total_ms", "total_cost_cny")
                        }
                        break
    except TimeoutError:
        answer["end"] = {"code": "timeout", "message": f"no done or error within {TIMEOUT_S:g} s"}
    except (httpx.HTTPError, OSError, ValueError, websockets.WebSocketException) as error:
        answer["end"] = {"code": "client", "message": f"{type(error).__name__}: {error}"}
    answer.setdefault("end", {"code": "client", "message": "the stream closed before done"})
    return answer


def collect(run_label: str, only: set[str] | None, language: str | None) -> None:
    out = RESULTS / run_label
    out.mkdir(parents=True, exist_ok=True)
    token = tutor.env("TUJIE_TOKEN")
    for label in load_dataset():
        if only and label.id not in only:
            continue
        target = out / f"{label.id}.json"
        if target.exists():
            continue
        answer = asyncio.run(ask(label, token, language))
        target.write_text(json.dumps(answer, ensure_ascii=False, indent=1), encoding="utf-8")
        score = score_item(label, answer)
        print(
            f"{label.id:<26} {'ok ' if score['ok'] else 'BAD'} "
            f"board {_s(score['first_board_s'])} sound {_s(score['first_sound_s'])} "
            f"end {_s(score['total_s'])} terms {score['coverage']:.0%} "
            f"{answer['end'].get('code') or ''}",
            flush=True,
        )


# ---------------------------------------------------------------- score (no model)

_PUNCT = str.maketrans({"“": '"', "”": '"', "‘": "'", "’": "'", "–": "-", "—": "-", "−": "-"})
_ID = re.compile(r"^[eb]\d+$")


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFKC", text).translate(_PUNCT).lower()
    return re.sub(r"\s+", " ", text).strip()


def char_accuracy(hypothesis: str, reference: str) -> float:
    """1 - character error rate, whitespace ignored (OCR line breaks differ from the layout)."""
    ref = re.sub(r"\s+", "", unicodedata.normalize("NFKC", reference).translate(_PUNCT))
    hyp = re.sub(r"\s+", "", unicodedata.normalize("NFKC", hypothesis).translate(_PUNCT))
    if not ref:
        return 1.0 if not hyp else 0.0
    return max(0.0, 1.0 - Levenshtein.distance(hyp, ref) / len(ref))


def term_found(term: str, text: str) -> bool:
    """`term` in `text`, from a word boundary when it starts with a letter or digit (a stem such
    as "normaliz" matches "normalization"); Chinese terms match anywhere."""
    needle = normalize(term).replace("-", " ")
    haystack = normalize(text).replace("-", " ")
    if not needle:
        return False
    prefix = r"(?<![0-9a-z])" if needle[0].isascii() and needle[0].isalnum() else ""
    return re.search(prefix + re.escape(needle), haystack) is not None


def coverage(groups: Sequence[Sequence[str]], text: str) -> tuple[float, list[str]]:
    """Share of key-term groups with a synonym in `text`, and the missing ones."""
    if not groups:
        return 1.0, []
    missing = [group[0] for group in groups if not any(term_found(t, text) for t in group)]
    return 1 - len(missing) / len(groups), missing


def _strings(value: Any) -> Iterable[str]:
    if isinstance(value, str):
        if not _ID.match(value):
            yield value
    elif isinstance(value, list):
        for item in value:
            yield from _strings(item)
    elif isinstance(value, dict):
        for key, item in value.items():
            if key not in ("id", "anchors", "quote", "points", "path"):
                yield from _strings(item)


def boards_of(answer: Mapping[str, Any]) -> list[Mapping[str, Any]]:
    written = answer.get("lesson_boards") or {}
    return [written[k] for k in sorted(written, key=int)]


def spoken(answer: Mapping[str, Any]) -> list[str]:
    said = [beat.get("say", "") for b in boards_of(answer) for beat in b.get("beats") or []]
    return said or [s.get("say", "") for s in answer.get("script") or []]


def explanation_text(answer: Mapping[str, Any]) -> str:
    """What the lesson says in its own words: titles, goal, the boards' text and the narration."""
    lesson = answer.get("lesson") or {}
    parts = [str(lesson.get("title") or ""), str(lesson.get("goal") or "")]
    for board in boards_of(answer):
        parts += [str(board.get("title") or "")]
        parts += list(_strings(board.get("blocks") or []))
    parts += list(_strings(answer.get("spec") or {}))
    parts += spoken(answer)
    return "\n".join(p for p in parts if p)


def language_of(texts: Iterable[str]) -> str | None:
    text = "".join(texts)
    letters = [ch for ch in text if ch.isalpha()]
    if not letters:
        return None
    cjk = sum(1 for ch in letters if "一" <= ch <= "鿿")
    return "zh" if cjk / len(letters) > 0.3 else "en"


def score_item(label: Label, answer: Mapping[str, Any]) -> dict[str, Any]:
    end = answer.get("end") or {}
    times = answer.get("times_s") or {}
    planned = len((answer.get("lesson") or {}).get("boards") or [])
    written = len(boards_of(answer))
    has_answer = written > 0 or bool(answer.get("spec"))
    complete = (written >= planned) if planned else has_answer
    cover, missing = coverage(label.key_terms, explanation_text(answer))
    language = language_of(spoken(answer))
    ocr = None
    if label.ocr_scored and answer.get("source_text"):
        ocr = round(char_accuracy(answer["source_text"], label.source_text), 3)
    return {
        "id": label.id,
        "kind": label.kind,
        "language": label.language,
        "ok": not end.get("code") and has_answer and complete,
        "error": end.get("code"),
        "boards_planned": planned,
        "boards_written": written,
        "first_board_s": times.get("first_board"),
        "first_sound_s": times.get("first_sound"),
        "total_s": times.get("end"),
        "cost_cny": end.get("total_cost_cny"),
        "coverage": round(cover, 3),
        "missing_terms": missing,
        "answer_language": language,
        "language_ok": language == label.language if language else None,
        "ocr_accuracy": ocr,
        "spoken_s": round((answer.get("audio_ms") or 0) / 1000, 1),
    }


def scores_of(run_label: str) -> list[dict[str, Any]]:
    out = RESULTS / run_label
    result = []
    for label in load_dataset():
        path = out / f"{label.id}.json"
        if path.exists():
            result.append(score_item(label, json.loads(path.read_text(encoding="utf-8"))))
    return result


def _values(scores: Sequence[Mapping[str, Any]], key: str) -> list[float]:
    return [float(s[key]) for s in scores if s.get(key) is not None]


def _p90(values: Sequence[float]) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    position = (len(ordered) - 1) * 0.9
    low = int(position)
    high = min(low + 1, len(ordered) - 1)
    return ordered[low] + (ordered[high] - ordered[low]) * (position - low)


def summarize(scores: Sequence[Mapping[str, Any]]) -> dict[str, float | None]:
    def rate(key: str) -> float | None:
        flags = [s[key] for s in scores if s.get(key) is not None]
        return sum(1 for f in flags if f) / len(flags) if flags else None

    def avg(key: str) -> float | None:
        values = _values(scores, key)
        return mean(values) if values else None

    def med(key: str) -> float | None:
        values = _values(scores, key)
        return median(values) if values else None

    return {
        "items": len(scores),
        "success": rate("ok"),
        "first_board_s_median": med("first_board_s"),
        "first_board_s_p90": _p90(_values(scores, "first_board_s")),
        "first_sound_s_median": med("first_sound_s"),
        "first_sound_s_p90": _p90(_values(scores, "first_sound_s")),
        "total_s_median": med("total_s"),
        "boards_mean": avg("boards_written"),
        "cost_cny_mean": avg("cost_cny"),
        "coverage_mean": avg("coverage"),
        "language_ok": rate("language_ok"),
        "ocr_accuracy_mean": avg("ocr_accuracy"),
    }


# ---------------------------------------------------------------- judge (the tutor rubric)


def judge(run_label: str) -> None:
    out = RESULTS / run_label
    path = out / "judge.json"
    verdicts: dict[str, Any] = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    for label in load_dataset():
        answer_path = out / f"{label.id}.json"
        if not answer_path.exists() or (label.id in verdicts and "error" not in verdicts[label.id]):
            continue
        answer = json.loads(answer_path.read_text(encoding="utf-8"))
        if not boards_of(answer) and not answer.get("spec"):
            verdicts[label.id] = {"error": "no answer to judge"}
        else:
            verdicts[label.id] = tutor.judge_one(answer)
        path.write_text(json.dumps(verdicts, ensure_ascii=False, indent=1), encoding="utf-8")
        print(label.id, verdicts[label.id], flush=True)


def judge_averages(run_label: str) -> dict[str, float] | None:
    path = RESULTS / run_label / "judge.json"
    if not path.exists():
        return None
    good = [v for v in json.loads(path.read_text(encoding="utf-8")).values() if "error" not in v]
    if not good:
        return None
    result = {c: round(mean(float(v[c]) for v in good), 2) for c in tutor.CRITERIA}
    result["overall"] = round(mean(result[c] for c in tutor.CRITERIA), 2)
    return result


# ---------------------------------------------------------------- report


def _s(value: float | None) -> str:
    return "-" if value is None else f"{value:.1f}s"


def _fmt(key: str, value: float | None) -> str:
    if value is None:
        return "-"
    if key in ("success", "coverage_mean", "language_ok", "ocr_accuracy_mean"):
        return f"{value:.0%}"
    if key.endswith("_s_median") or key.endswith("_s_p90"):
        return f"{value:.1f} s"
    if key == "cost_cny_mean":
        return f"{value:.3f}"
    if key == "items":
        return str(int(value))
    return f"{value:.2f}"


NAMES = {
    "items": "Items",
    "success": "Success (a complete lesson, no error)",
    "first_board_s_median": "First board, median",
    "first_board_s_p90": "First board, p90",
    "first_sound_s_median": "First sound, median",
    "first_sound_s_p90": "First sound, p90",
    "total_s_median": "Whole lesson, median",
    "boards_mean": "Boards per lesson",
    "cost_cny_mean": "Cost per selection (CNY)",
    "coverage_mean": "Key terms covered",
    "language_ok": "Answered in the selection's language",
    "ocr_accuracy_mean": "OCR accuracy (text items)",
}


def report(run_label: str, baseline: str | None) -> None:
    scores = scores_of(run_label)
    if not scores:
        raise SystemExit(f"no answers in {RESULTS / run_label}")
    now = summarize(scores)
    before = summarize(scores_of(baseline)) if baseline else None
    head = f"| Metric | {run_label} |" + (f" {baseline} |" if before else "")
    lines = [
        f"# Screen eval: {run_label}",
        "",
        f"{now['items']} screenshots from evals/screen/dataset, sent as dragged boxes.",
        "",
        head,
        "|---|---|" + ("---|" if before else ""),
    ]
    for key, name in NAMES.items():
        row = f"| {name} | {_fmt(key, now[key])} |"
        if before:
            row += f" {_fmt(key, before[key])} |"
        lines.append(row)

    judged = judge_averages(run_label)
    if judged:
        judged_before = judge_averages(baseline) if baseline else None
        lines += ["", f"Judge ({tutor.JUDGE_MODEL}, the tutor rubric, 1-5):", ""]
        lines += [
            "| Criterion | Score |" + (f" {baseline} |" if judged_before else ""),
            "|---|---|" + ("---|" if judged_before else ""),
        ]
        for c in (*tutor.CRITERIA, "overall"):
            row = f"| {c} | {judged[c]} |"
            if judged_before:
                row += f" {judged_before.get(c, '-')} |"
            lines.append(row)

    lines += ["", "## By kind", "", "| Kind | Items | Success | First sound | Terms | Language |"]
    lines.append("|---|---|---|---|---|---|")
    for kind in sorted({s["kind"] for s in scores}):
        group = summarize([s for s in scores if s["kind"] == kind])
        lines.append(
            f"| {kind} | {group['items']} | {_fmt('success', group['success'])} | "
            f"{_fmt('first_sound_s_median', group['first_sound_s_median'])} | "
            f"{_fmt('coverage_mean', group['coverage_mean'])} | "
            f"{_fmt('language_ok', group['language_ok'])} |"
        )

    lines += [
        "",
        "## Items",
        "",
        "| Item | OK | Boards | First board | First sound | End | Terms | Missing | Lang | OCR |",
        "|---|---|---|---|---|---|---|---|---|---|",
    ]
    for s in scores:
        ocr = "-" if s["ocr_accuracy"] is None else f"{s['ocr_accuracy']:.0%}"
        lang = (
            "-"
            if s["language_ok"] is None
            else ("ok" if s["language_ok"] else s["answer_language"])
        )
        lines.append(
            f"| {s['id']} | {'yes' if s['ok'] else s['error'] or 'no'} | "
            f"{s['boards_written']}/{s['boards_planned']} | {_s(s['first_board_s'])} | "
            f"{_s(s['first_sound_s'])} | {_s(s['total_s'])} | {s['coverage']:.0%} | "
            f"{', '.join(s['missing_terms'])} | {lang} | {ocr} |"
        )
    text = "\n".join(lines) + "\n"
    (RESULTS / run_label / "report.md").write_text(text, encoding="utf-8")
    print("\n".join(lines[: 8 + len(NAMES)]))


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawTextHelpFormatter
    )
    parser.add_argument("command", choices=("collect", "judge", "report"))
    parser.add_argument("label")
    parser.add_argument("baseline", nargs="?")
    parser.add_argument("--only", help="comma-separated item ids")
    parser.add_argument("--language", choices=("en", "zh"), help="override the answer language")
    args = parser.parse_args()
    if args.command == "collect":
        only = set(args.only.split(",")) if args.only else None
        collect(args.label, only, args.language)
    elif args.command == "judge":
        judge(args.label)
    else:
        report(args.label, args.baseline)


if __name__ == "__main__":
    main()
