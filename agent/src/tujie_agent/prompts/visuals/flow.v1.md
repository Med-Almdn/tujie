# Visual: flow (v1)

Use for an ordered process ("first… then… finally…").

- 3–7 steps, in the order the passage gives them.
- `body.steps`: element ids in order.
- `body.edges`: `{"source": id, "target": id}` between consecutive steps; add `label_id` only when
  the passage says what passes between two steps.
- `body.loops`: only if the passage describes repeating a step. Same shape as an edge,
  `{"source": id, "target": id}`, from the last repeated step back to the first; never `from` / `to`.

Worked examples from `contracts/fixtures` are appended below.
