"""The tutor eval: run the 20 cases through a running agent, score them, write a report.

    uv run --no-sync python evals/tutor/run.py collect <label>   # needs the agent running
    uv run --no-sync python evals/tutor/run.py judge <label>     # needs OPENDEV_API_KEY
    uv run --no-sync python evals/tutor/run.py report <label> [<baseline label>]

Answers go to evals/tutor/results/<label>/<case>.json, scores to scores.json, the report to
report.md. The judge is a different model family from the one that writes the answers.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import sys
import time
import urllib.request
from pathlib import Path
from statistics import mean
from typing import Any

import httpx
import websockets
import yaml

HERE = Path(__file__).parent
REPO = HERE.parents[2]
AGENT = os.environ.get("TUJIE_AGENT", "http://127.0.0.1:8765")
JUDGE_MODEL = os.environ.get("TUJIE_JUDGE_MODEL", "gemini-3.1-pro-preview")
JUDGE_URL = "https://api.openai-next.com/v1/chat/completions"
CRITERIA = (
    "depth",
    "example",
    "visual_value",
    "visual_correct",
    "beyond_screen",
    "voice_human",
    "pace",
)


def env(name: str) -> str:
    if os.environ.get(name):
        return os.environ[name]
    for line in (REPO / ".env").read_text(encoding="utf-8").splitlines():
        if line.startswith(f"{name}="):
            return line.split("=", 1)[1].strip()
    raise SystemExit(f"{name} is not set")


def cases() -> list[dict[str, Any]]:
    return yaml.safe_load((HERE / "cases.yaml").read_text(encoding="utf-8"))["cases"]


def learner_input(case: dict[str, Any]) -> dict[str, Any]:
    shown: dict[str, Any] = {}
    if case.get("fixture"):
        source = REPO / "contracts" / "fixtures" / "sources" / f"{case['fixture']}.json"
        shown["selected_text"] = json.loads(source.read_text(encoding="utf-8"))["text"]
    if case.get("question"):
        shown["question"] = case["question"]
    return shown


async def ask(case: dict[str, Any]) -> dict[str, Any]:
    """One case through the agent: what the learner would see and hear."""
    token = env("TUJIE_TOKEN")
    shown = learner_input(case)
    body = {"screen_rect": [100, 100, 900, 500], "question": shown.get("question")}
    if "selected_text" in shown:
        body["clipboard_text"] = shown["selected_text"]
    request = urllib.request.Request(
        f"{AGENT}/explain",
        json.dumps(body).encode(),
        {"Content-Type": "application/json", "X-TuJie-Token": token},
    )
    started = time.time()
    accepted = json.load(urllib.request.urlopen(request, timeout=30))
    answer: dict[str, Any] = {"input": shown, "spec": None, "script": [], "audio_ms": 0}
    ws_url = AGENT.replace("http", "ws", 1) + f"{accepted['stream_path']}?token={token}"
    async with websockets.connect(ws_url, max_size=None) as ws:
        while True:
            event = json.loads(await ws.recv())
            kind = event["event"]
            if kind == "audio" and "first_sound" not in answer:
                answer["first_sound"] = round(time.time() - started, 1)
            if kind == "spec_final":
                answer["spec"] = event["spec"]
            elif kind == "lesson_plan":
                answer["lesson"] = {k: event[k] for k in ("title", "goal", "boards")}
                answer["lesson_boards"] = {}
            elif kind == "lesson_board" and event.get("complete"):
                answer["lesson_boards"][str(event["index"])] = event["board"]
            elif kind == "script":
                answer["script"] = event["segments"]
            elif kind == "audio" and not event.get("streaming"):
                answer["audio_ms"] += event.get("duration_ms") or 0
            elif kind in ("done", "error"):
                answer["end"] = {
                    k: event.get(k) for k in ("code", "message", "total_ms", "total_cost_cny")
                }
                break
    answer["seconds"] = round(time.time() - started, 1)
    return answer


def what_was_shown(answer: dict[str, Any]) -> dict[str, Any]:
    """The answer as the learner meets it, for the judge (boards, visuals, narration)."""
    if answer.get("lesson"):
        lesson = answer["lesson"]
        written = answer.get("lesson_boards") or {}
        boards = [written[k] for k in sorted(written, key=int)]
        return {
            "title": lesson["title"],
            "goal": lesson["goal"],
            "board_count": len(boards),
            "boards": [
                {
                    "title": b["title"],
                    "purpose": b["purpose"],
                    "blocks": [
                        {k: v for k, v in block.items() if v and k != "id"} for block in b["blocks"]
                    ],
                }
                for b in boards
            ],
            "narration": [beat["say"] for b in boards for beat in b["beats"]],
            "spoken_seconds": round(answer.get("audio_ms", 0) / 1000, 1),
        }
    spec = answer.get("spec") or {}
    boards = None
    if boards is None:
        boards = [
            {
                "blocks": [
                    {k: v for k, v in (segment.get("board") or {}).items() if v}
                    for segment in answer.get("script", [])
                ]
            }
        ]
    return {
        "title": spec.get("title"),
        "summary": spec.get("summary"),
        "visual_type": spec.get("type"),
        "board_count": len(boards),
        "boards": boards,
        "narration": [segment.get("say") for segment in answer.get("script", [])],
        "spoken_seconds": round(answer.get("audio_ms", 0) / 1000, 1),
    }


def judge_one(answer: dict[str, Any]) -> dict[str, Any]:
    rubric = (HERE / "rubric.md").read_text(encoding="utf-8")
    content = json.dumps(
        {"learner_input": answer["input"], "answer": what_was_shown(answer)},
        ensure_ascii=False,
        indent=1,
    )
    payload = {
        "model": JUDGE_MODEL,
        "messages": [{"role": "system", "content": rubric}, {"role": "user", "content": content}],
        "temperature": 0,
    }
    for attempt in range(3):
        try:
            response = httpx.post(
                JUDGE_URL,
                headers={"Authorization": f"Bearer {env('OPENDEV_API_KEY')}"},
                json=payload,
                timeout=180,
            )
            text = response.json()["choices"][0]["message"]["content"]
            found = re.search(r"\{.*\}", text, re.S)
            scores = json.loads(found.group(0)) if found else {}
            if all(isinstance(scores.get(c), int | float) for c in CRITERIA):
                return scores
        except (httpx.HTTPError, KeyError, ValueError):
            pass
        time.sleep(3 * (attempt + 1))
    return {"error": "judge failed"}


def collect(label: str) -> None:
    out = HERE / "results" / label
    out.mkdir(parents=True, exist_ok=True)
    for case in cases():
        target = out / f"{case['id']}.json"
        if target.exists():
            continue
        answer = asyncio.run(ask(case))
        target.write_text(json.dumps(answer, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"{case['id']:<24} {answer['seconds']:>5}s  {answer['end']}", flush=True)


def judge(label: str) -> None:
    out = HERE / "results" / label
    path = out / "scores.json"
    scores: dict[str, Any] = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    for case in cases():
        if case["id"] in scores and "error" not in scores[case["id"]]:
            continue
        answer = json.loads((out / f"{case['id']}.json").read_text(encoding="utf-8"))
        scores[case["id"]] = judge_one(answer)
        path.write_text(json.dumps(scores, ensure_ascii=False, indent=1), encoding="utf-8")
        print(case["id"], scores[case["id"]], flush=True)


def averages(label: str) -> dict[str, float]:
    scores = json.loads((HERE / "results" / label / "scores.json").read_text(encoding="utf-8"))
    good = [s for s in scores.values() if "error" not in s]
    result = {c: round(mean(float(s[c]) for s in good), 2) for c in CRITERIA}
    result["overall"] = round(mean(result[c] for c in CRITERIA), 2)
    return result


def report(label: str, baseline: str | None) -> None:
    out = HERE / "results" / label
    scores = json.loads((out / "scores.json").read_text(encoding="utf-8"))
    now = averages(label)
    before = averages(baseline) if baseline else None
    lines = [f"# Tutor eval: {label}", "", f"Judge: {JUDGE_MODEL}. Scores 1-5 (rubric.md).", ""]
    lines += [
        "| Criterion | Score |" + (f" {baseline} |" if before else ""),
        "|---|---|" + ("---|" if before else ""),
    ]
    for c in (*CRITERIA, "overall"):
        lines.append(f"| {c} | {now[c]} |" + (f" {before[c]} |" if before else ""))
    lines += [
        "",
        "| Case | " + " | ".join(CRITERIA) + " | Weakest point |",
        "|---" * (len(CRITERIA) + 2) + "|",
    ]
    for case_id, s in scores.items():
        if "error" in s:
            lines.append(f"| {case_id} | judge failed |")
            continue
        cells = " | ".join(str(s[c]) for c in CRITERIA)
        lines.append(f"| {case_id} | {cells} | {s.get('weakest', '')} |")
    (out / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines[:14]))


if __name__ == "__main__":
    command, run_label = sys.argv[1], sys.argv[2]
    if command == "collect":
        collect(run_label)
    elif command == "judge":
        judge(run_label)
    elif command == "report":
        report(run_label, sys.argv[3] if len(sys.argv) > 3 else None)
    else:
        raise SystemExit(__doc__)
