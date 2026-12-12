"""Quiz me: a few questions made from a finished lesson, and a learner's own words graded.

Questions of kind `choice` and `numeric` are graded in the app; `short` answers come here.
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any

from pydantic import ValidationError

from tujie_agent.contracts import GradeRequest, GradeResult, Quiz, QuizQuestion, QuizRequest
from tujie_agent.gateway import ModelGateway
from tujie_agent.pipeline.errors import ModelUnavailableError
from tujie_agent.pipeline.prompts import PromptLibrary
from tujie_agent.pipeline.spec_json import extract_object
from tujie_agent.ports.models import Message, Role

log = logging.getLogger(__name__)

QUIZ_PROMPT = "quiz.v1.md"
GRADE_PROMPT = "grade.v1.md"
ATTEMPTS = 2
NUMBER = re.compile(r"^-?\d+(\.\d+)?$")


class QuizMaker:
    def __init__(self, gateway: ModelGateway, prompts: PromptLibrary) -> None:
        self._gateway = gateway
        self._prompts = prompts

    def _role(self) -> Role:
        return "planner" if self._gateway.has("planner") else "filler"

    async def _ask(self, prompt: str, payload: dict[str, object]) -> dict[str, object]:
        messages = [
            Message(role="system", content=self._prompts.exact(prompt)),
            Message(role="user", content=json.dumps(payload, ensure_ascii=False)),
        ]
        # Streamed: a stream is given until it finishes (the role's stream timeout), where one
        # call must answer within the role's short timeout.
        completion = await self._gateway.stream(self._role(), messages, on_text=_ignore)
        return extract_object(completion.text)

    async def quiz(self, request: QuizRequest) -> Quiz:
        """`request.count` questions on the lesson; a reply that cannot be used is asked again."""
        payload = request.model_dump(mode="json")
        last: Exception | None = None
        for _ in range(ATTEMPTS):
            try:
                questions = usable_questions(
                    await self._ask(QUIZ_PROMPT, payload), len(request.boards)
                )
            except (ValueError, ValidationError) as error:
                last = error
                log.warning("quiz: unusable reply (%s)", error)
                continue
            if questions:
                return Quiz(questions=questions[: request.count])
            last = ValueError("no usable question")
        raise ModelUnavailableError(f"could not make a quiz: {last}")

    async def grade(self, request: GradeRequest) -> GradeResult:
        last: Exception | None = None
        for _ in range(ATTEMPTS):
            try:
                return GradeResult.model_validate(
                    await self._ask(GRADE_PROMPT, request.model_dump(mode="json"))
                )
            except (ValueError, ValidationError) as error:
                last = error
                log.warning("grade: unusable reply (%s)", error)
        raise ModelUnavailableError(f"could not grade the answer: {last}")


async def _ignore(_text: str) -> None:
    return None


def usable_questions(reply: dict[str, object], boards: int) -> list[QuizQuestion]:
    """The reply's questions that can be asked and graded; the others are dropped."""
    raw = reply.get("questions")
    if not isinstance(raw, list):
        raise ValueError("the reply has no questions list")
    kept: list[QuizQuestion] = []
    for i, item in enumerate(raw):
        if not isinstance(item, dict):
            continue
        cleaned = _cleaned(item, boards)
        if cleaned is None:
            continue
        try:
            kept.append(QuizQuestion.model_validate({**cleaned, "id": f"q{len(kept) + 1}"}))
        except ValidationError as error:
            log.info("quiz: question %d dropped (%s)", i, error.errors()[0]["msg"])
    return kept


def _cleaned(item: dict[str, Any], boards: int) -> dict[str, Any] | None:
    """The question with its answer in the form the app grades; None if it cannot be graded."""
    out = {**item}
    board = out.get("board")
    if not isinstance(board, int) or isinstance(board, bool) or not 0 <= board < boards:
        out["board"] = None
    answer = str(out.get("answer", "")).strip()
    kind = out.get("kind")
    if kind == "choice":
        raw = out.get("choices")
        choices = [str(c).strip() for c in raw if str(c).strip()] if isinstance(raw, list) else []
        if len(set(choices)) < 2 or answer not in choices:
            return None
        return {**out, "choices": choices, "answer": answer}
    if kind == "numeric":
        answer = answer.replace(",", "")
        return {**out, "choices": [], "answer": answer} if NUMBER.match(answer) else None
    return {**out, "choices": [], "answer": answer}
