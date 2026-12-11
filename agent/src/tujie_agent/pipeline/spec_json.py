"""Reading model replies as JSON: whole (for the final spec) or partial (while streaming).

Models sometimes wrap JSON in ``` fences or add a sentence around it; both are tolerated.
"""

from __future__ import annotations

import json
from typing import Any

from pydantic import ValidationError

from tujie_agent.contracts import Language, Spec, VisualTypeName


def _scan(text: str) -> tuple[str, int | None, list[tuple[int, list[str]]], list[str], bool]:
    """Scans from the first '{'. Returns (text from '{', end of the first complete object or None,
    cut points with the closers each needs, closers still open at the end, inside a string)."""
    start = text.find("{")
    if start < 0:
        return "", None, [], [], False
    s = text[start:]
    stack: list[str] = []
    cuts: list[tuple[int, list[str]]] = []
    in_str = escaped = False
    for i, ch in enumerate(s):
        if in_str:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == '"':
                in_str = False
            continue
        if ch == '"':
            in_str = True
        elif ch in "{[":
            stack.append("}" if ch == "{" else "]")
            cuts.append((i + 1, list(stack)))
        elif ch in "}]":
            if stack:
                stack.pop()
            if not stack:
                return s, i + 1, cuts, [], False
            cuts.append((i + 1, list(stack)))
        elif ch == ",":
            cuts.append((i, list(stack)))
    return s, None, cuts, stack, in_str


def _close(stack: list[str]) -> str:
    return "".join(reversed(stack))


def extract_object(text: str) -> dict[str, Any]:
    """The first complete JSON object in `text`. Raises ValueError if there is none.
    A reply that left a bracket unclosed somewhere inside is mended (see `_mend`)."""
    s, end, _, _, _ = _scan(text)
    if end is None:
        value = _mend(s)
        if value is None:
            raise ValueError("the reply has no complete JSON object")
    else:
        try:
            value = json.loads(s[:end])
        except json.JSONDecodeError:
            value = _mend(s)
            if value is None:
                raise
    if not isinstance(value, dict):
        raise ValueError("the reply is not a JSON object")
    return value


MEND_ROUNDS = 3
MEND_COMMAS = 12


def _mend(s: str) -> Any | None:
    """A model writing deep JSON (a figure inside a block inside a board) sometimes forgets one
    `}` or `]` (e.g. ends a sketch without closing it, then goes on with the block's "say").
    Tries the missing closer at each of the last commas before the error and keeps the fix that
    gets furthest; a few rounds. None if no fix parses."""
    for _ in range(MEND_ROUNDS):
        try:
            return json.loads(s)
        except json.JSONDecodeError as error:
            at = error.pos
        best: tuple[int, str] | None = None
        commas = [i for i, _ in _scan(s)[2] if i < len(s) and s[i] == "," and i <= at]
        for c in reversed(commas[-MEND_COMMAS:]):
            for closer in "}]":
                fixed = s[:c] + closer + s[c:]
                try:
                    return json.loads(fixed)
                except json.JSONDecodeError as again:
                    if again.pos > at + 1 and (best is None or again.pos > best[0]):
                        best = (again.pos, fixed)
        if best is None:
            return None
        s = best[1]
    return None


def parse_partial(text: str) -> dict[str, Any] | None:
    """The object as far as it has arrived: incomplete values are cut back to the last complete
    one and the open brackets closed. None if nothing usable has arrived yet."""
    s, end, cuts, stack, in_str = _scan(text)
    if not s:
        return None
    if end is not None:
        attempts = [s[:end]]
    else:
        attempts = [s[:index] + _close(closers) for index, closers in reversed(cuts[-30:])]
        attempts.append(s + ('"' if in_str else "") + _close(stack))
    for attempt in attempts:
        try:
            value = json.loads(attempt)
        except json.JSONDecodeError:
            continue
        if isinstance(value, dict):
            return value
    return None


def complete_elements(partial: dict[str, Any]) -> int:
    elements = partial.get("elements")
    if not isinstance(elements, list):
        return 0
    return sum(1 for e in elements if isinstance(e, dict) and {"id", "label", "kind"} <= e.keys())


NARRATION_KEYS = ("say", "note", "board")


def take_narration(data: dict[str, Any]) -> list[dict[str, Any]]:
    """Removes the spoken line, note and board block the filler wrote inside each element (the
    one-call profile), which are not part of the spec, and returns them as script segments."""
    data.pop("segments", None)
    drafts: list[dict[str, Any]] = []
    elements = data.get("elements")
    for element in elements if isinstance(elements, list) else []:
        if not isinstance(element, dict):
            continue
        found = {key: element.pop(key) for key in NARRATION_KEYS if key in element}
        if found:
            drafts.append({"element_id": str(element.get("id", "")), **found})
    return drafts


def parse_spec(
    text: str, visual_type: VisualTypeName, language: Language
) -> tuple[Spec | None, list[str]]:
    """The final spec, with version, type and language forced to what was routed.

    Returns (spec, []) or (None, problems) where problems say what to repair.
    """
    try:
        data = extract_object(text)
    except (ValueError, json.JSONDecodeError) as error:
        return None, [f"invalid JSON: {error}"]
    take_narration(data)  # spoken lines written with the spec (one-call profile)
    data.update(version=1, type=visual_type, language=language)
    data.setdefault("glossary", [])
    try:
        return Spec.model_validate(data), []
    except ValidationError as error:
        return None, [
            f"spec {'.'.join(map(str, issue['loc']))}: {issue['msg']}" for issue in error.errors()
        ]
