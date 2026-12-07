from __future__ import annotations

from collections.abc import Iterable

from pydantic import BaseModel, ValidationError

from tujie_agent.contracts import Spec


def parse_body(model: type[BaseModel], spec: Spec) -> tuple[BaseModel | None, list[str]]:
    try:
        return model.model_validate(spec.body), []
    except ValidationError as error:
        return None, [f"body: {issue['loc']}: {issue['msg']}" for issue in error.errors()]


def unknown_ids(spec: Spec, ids: Iterable[str]) -> list[str]:
    known = {element.id for element in spec.elements}
    return [f"body refers to unknown element '{i}'" for i in ids if i not in known]
