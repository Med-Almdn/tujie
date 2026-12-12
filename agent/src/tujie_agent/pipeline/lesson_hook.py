"""The lesson's first real sentence, said between the opener and board 1 (`features.lesson_hook`).

The opener ("Let's take this slowly.") is heard about a second after the selection, then the
learner waits for board 1's first line (5-6 s on the screen eval). Meanwhile a small fast call
(the narrator role) writes what this selection is and what the lesson will show, in two short
sentences, from the selection's text. It is said right after the opener if it is ready before
board 1 starts speaking, else it is left out: the learner never waits for it.

Adapted from the `hook` step of the heyilias/Tujie repo (Dec 2026).
"""

from __future__ import annotations

import asyncio
import re
from collections.abc import Sequence

from tujie_agent.gateway import ModelGateway
from tujie_agent.pipeline.context import RequestContext
from tujie_agent.pipeline.errors import TuJieError
from tujie_agent.pipeline.prompts import PromptLibrary
from tujie_agent.ports.models import Message

PROMPT = "lesson_hook.v1.md"
HOOK_ID = "e99"
"""Its own element id, like the opener's: it reveals no block of the board."""
SOURCE_CHARS = 1200
BUDGET_S = 6.0
"""Later than this, board 1 is speaking already (its first line comes at 5-6 s)."""
MAX_WORDS = 40
MAX_CJK = 80
"""Chinese counted as read: each character, and each English term in it, one unit."""

KIND_NAMES = {
    "text": "a passage",
    "figure": "a figure, chart or diagram",
    "table": "a table",
    "formula": "a formula",
    "code": "code",
}


def clean_hook(text: str) -> str:
    """The sentences on one line, without quotes or a label; empty when nothing usable came
    back (a refusal shape, JSON, or too long to be an opening)."""
    line = next((part.strip() for part in text.strip().splitlines() if part.strip()), "")
    line = re.sub(r"^(hook|opening|sentence|答)\s*[:：]\s*", "", line, flags=re.IGNORECASE)
    line = line.strip().strip("\"'“”‘’「」").strip()
    if not line or "{" in line:
        return ""
    cjk = sum(1 for ch in line if "一" <= ch <= "鿿")
    if cjk:
        units = cjk + len(re.findall(r"[A-Za-z0-9]+", line))
        return line if units <= MAX_CJK else ""
    return line if len(line.split()) <= MAX_WORDS else ""


def kind_of(region_kinds: Sequence[str]) -> str:
    """The selection's main kind: a figure or table, a formula, code, else a passage."""
    for kind in ("figure", "table", "formula", "code"):
        if kind in region_kinds:
            return kind
    return "text"


async def _ignore(_chunk: str) -> None:
    return None


async def write_hook(
    gateway: ModelGateway, prompts: PromptLibrary, ctx: RequestContext
) -> str | None:
    """The opening sentences, or None (no text, no fast model, too slow, unusable). Never raises
    a model error: a missing hook costs nothing."""
    source = ctx.source.text.strip() if ctx.source else ""
    if not source or not gateway.has("narrator") or not prompts.has_exact(PROMPT):
        return None
    kind = kind_of([r.kind for r in getattr(ctx.source, "regions", None) or []])
    head = f"language: {ctx.language}\nkind: {KIND_NAMES[kind]}"
    messages = [
        Message(role="system", content=prompts.exact(PROMPT)),
        Message(role="user", content=f"{head}\n\n{source[:SOURCE_CHARS]}"),
    ]
    try:
        completion = await asyncio.wait_for(
            gateway.stream("narrator", messages, on_text=_ignore), BUDGET_S
        )
    except (TimeoutError, TuJieError) as error:
        ctx.notes.append(f"hook skipped ({getattr(error, 'code', 'timeout')})")
        return None
    ctx.record(completion)
    text = clean_hook(completion.text)
    if not text:
        ctx.notes.append("hook skipped (unusable)")
        return None
    return text
