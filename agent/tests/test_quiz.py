"""Quiz me: questions made from a lesson, kept only when they can be asked and graded."""

from __future__ import annotations

import json

from fastapi.testclient import TestClient

from tests.conftest import _offline, offline_container, role_model
from tests.test_live_pipeline import _replies
from tujie_agent.api import create_app
from tujie_agent.config import AGENT_DIR, load_settings
from tujie_agent.pipeline.quiz import usable_questions

TOKEN = "test-token"
AUTH = {"X-TuJie-Token": TOKEN}
LESSON = {
    "title": "Why speed matters more than mass",
    "language": "en",
    "boards": [
        {
            "title": "Put numbers on it",
            "said": "Double the speed, four times the energy.",
            "lines": ["E = ½mv²"],
        },
        {"title": "Where people go wrong", "said": "Energy is not linear in speed.", "lines": []},
    ],
}
GOOD = {
    "questions": [
        {
            "kind": "choice",
            "prompt": "A car goes from 10 to 30 m/s. Its kinetic energy is multiplied by…",
            "choices": ["3", "6", "9"],
            "answer": "9",
            "explain": "Energy grows with the square of speed: 3² = 9.",
            "board": 0,
        },
        {
            "kind": "numeric",
            "prompt": "A 2 kg ball moves at 3 m/s. Its kinetic energy in joules?",
            "answer": "9",
            "explain": "½ × 2 × 3² = 9 J.",
            "board": 0,
        },
        {
            "kind": "short",
            "prompt": "Why does a small rise in speed matter so much for braking?",
            "answer": "Because the energy to remove grows with the square of the speed.",
            "explain": "The brakes must remove all the kinetic energy.",
            "board": 7,
        },
    ]
}


def test_only_questions_that_can_be_asked_and_graded_are_kept() -> None:
    bad = [
        {"kind": "choice", "prompt": "?", "choices": ["a", "b"], "answer": "c", "explain": "."},
        {"kind": "numeric", "prompt": "?", "answer": "about 9 J", "explain": "."},
        {"kind": "essay", "prompt": "?", "answer": "x", "explain": "."},
        "not a question",
    ]
    kept = usable_questions({"questions": bad + GOOD["questions"]}, boards=2)
    assert [q.kind for q in kept] == ["choice", "numeric", "short"]
    assert [q.id for q in kept] == ["q1", "q2", "q3"]
    assert kept[2].board is None  # board 7 does not exist
    assert (
        usable_questions({"questions": [{**GOOD["questions"][1], "answer": "1,000"}]}, 1)[0].answer
        == "1000"
    )


def _client(**replies: list[str]) -> tuple[TestClient, dict]:
    settings = _offline(load_settings(AGENT_DIR / "config.yaml"), "tutor")
    container, clients = offline_container(settings, _replies(settings, **replies))
    return TestClient(create_app(container, TOKEN)), {"settings": settings, "clients": clients}


def test_a_lesson_gets_its_quiz_after_one_unusable_reply() -> None:
    client, made = _client(planner=["no json here", json.dumps(GOOD)])
    response = client.post("/quiz", json={**LESSON, "count": 2}, headers=AUTH)
    assert response.status_code == 200
    questions = response.json()["questions"]
    assert [q["kind"] for q in questions] == ["choice", "numeric"]
    planner = made["clients"][role_model(made["settings"], "planner")]
    assert json.loads(planner.calls[0][-1].content)["boards"][0]["title"] == "Put numbers on it"


def test_a_quiz_that_cannot_be_made_is_a_bad_gateway() -> None:
    client, _ = _client(planner=["nothing", "still nothing"])
    assert client.post("/quiz", json=LESSON, headers=AUTH).status_code == 502
    assert client.post("/quiz", json=LESSON).status_code == 401


def test_own_words_are_graded_with_feedback() -> None:
    verdict = {
        "verdict": "partly",
        "feedback": "Yes, faster is harder to stop — and it grows with the square.",
    }
    client, _ = _client(planner=[json.dumps(verdict)])
    request = {
        "language": "en",
        "prompt": "Why does a small rise in speed matter so much for braking?",
        "expected": "The energy grows with the square of the speed.",
        "answer": "because it is faster",
    }
    response = client.post("/quiz/grade", json=request, headers=AUTH)
    assert response.status_code == 200
    assert response.json() == verdict
    assert (
        client.post("/quiz/grade", json={**request, "answer": "  "}, headers=AUTH).status_code
        == 422
    )
