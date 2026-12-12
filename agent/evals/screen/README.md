# Screen eval

53 screenshots a graduate student might drag a box around, sent to a running agent exactly as
the app sends a selection (the crop only, read by OCR), then scored. It sits next to the tutor
eval (`evals/tutor`): that one asks typed questions, this one starts from the screen.

The dataset and its generator come from the eval in the heyilias/Tujie repo (Dec 2026):

- `dataset/`: one PNG and one JSON label per item: paper paragraphs (processes, mechanisms,
  comparisons, history, definitions), equations, results tables, code, charts and social posts,
  in English and Chinese. Each label gives the exact text drawn on the image (the OCR
  reference), its language and the key terms a good explanation mentions.
- `screen_eval/`, `build_dataset.py`: the items and how they are drawn (Pillow, Windows
  fonts), so the dataset is deterministic: `build_dataset.py --check` must report 0 changes.

## Running it

From `agent/`, with the `eval` group installed (`uv sync --frozen --all-groups`). Use a
separate agent so the app's agent and its cache are left alone: a copy of `config.yaml` on
another port, with its own database (`config.screen.yaml` is git-ignored).

```powershell
# 1. an agent for the eval, on port 8767
(Get-Content config.yaml) -replace '^  port: 8765$', '  port: 8767' -replace '~/.tujie/memory.sqlite', '~/.tujie/screen-eval.sqlite' | Set-Content config.screen.yaml
$env:TUJIE_CONFIG = "config.screen.yaml"; uv run --no-sync python -m tujie_agent

# 2. in a second terminal: answers, then the judge, then the report
$env:TUJIE_AGENT = "http://127.0.0.1:8767"
uv run --no-sync python evals/screen/run.py collect v1              # --only para-pcr,eq-bayes
uv run --no-sync python evals/screen/run.py judge v1                # the tutor rubric
uv run --no-sync python evals/screen/run.py report v1 [baseline]    # results/v1/report.md
```

`collect` skips items already answered, so a stopped run carries on where it was.

## What is measured

With no model (`report`):

| Metric | How |
|---|---|
| Success | `done` with every planned board written |
| First board / first sound / end | seconds from the POST to the first `lesson_board`, the first `audio`, and `done` |
| Cost | `done.total_cost_cny` |
| Key terms covered | the label's key-term groups found in the lesson's titles, boards and narration |
| Language | the narration's language (CJK share) is the selection's |
| OCR accuracy | 1 - character error rate of the lesson's source text against the label (text items) |

With a model (`judge`): the tutor eval's rubric (`evals/tutor/rubric.md`, the same judge model),
on depth, examples, visuals, going beyond the screen, the voice and the pace.
