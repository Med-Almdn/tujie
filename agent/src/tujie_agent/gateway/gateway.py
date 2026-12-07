from __future__ import annotations

from collections.abc import Mapping, Sequence

from tujie_agent.pipeline.errors import ModelTimeoutError, ModelUnavailableError, TuJieError
from tujie_agent.ports.models import Completion, Message, ModelClient, Role


class FallbackChain:
    """Tries each client in order until one succeeds."""

    def __init__(self, clients: Sequence[ModelClient]) -> None:
        if not clients:
            raise ValueError("a fallback chain needs at least one client")
        self._clients = list(clients)

    @property
    def models(self) -> list[str]:
        return [client.model for client in self._clients]

    async def complete(
        self, messages: list[Message], *, json_output: bool, timeout_s: float
    ) -> Completion:
        attempts: list[str] = []
        last: TuJieError | None = None
        for client in self._clients:
            try:
                result = await client.complete(
                    messages, json_output=json_output, timeout_s=timeout_s
                )
            except (ModelTimeoutError, ModelUnavailableError) as error:
                attempts.append(f"{client.model}: {error.code}")
                last = error
                continue
            return Completion(
                text=result.text,
                model=result.model,
                tokens_in=result.tokens_in,
                tokens_out=result.tokens_out,
                ms=result.ms,
                cost_cny=result.cost_cny,
                attempts=[*attempts, f"{client.model}: ok"],
            )
        assert last is not None
        raise last


class ModelGateway:
    """What the pipeline calls: `complete(role, ...)`. Which models serve a role is config."""

    def __init__(
        self, chains: Mapping[Role, FallbackChain], timeouts_s: Mapping[Role, float]
    ) -> None:
        self._chains = dict(chains)
        self._timeouts = dict(timeouts_s)

    def models_for(self, role: Role) -> list[str]:
        return self._chains[role].models

    async def complete(
        self, role: Role, messages: list[Message], *, json_output: bool
    ) -> Completion:
        chain = self._chains.get(role)
        if chain is None:
            raise ModelUnavailableError(f"no models configured for role '{role}'")
        return await chain.complete(
            messages, json_output=json_output, timeout_s=self._timeouts[role]
        )
