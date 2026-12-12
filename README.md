# 图解 TuJie

**Ask anything, or select it on your screen. TuJie teaches it to you, board by board.**

问一个问题，或框选屏幕上看不懂的内容。图解像一位耐心的老师，一块板一块板地画给你看、讲给你听。

> Entry for **浦客松 Pukesong 2026** (Agent track) · Status: feature-complete, being polished

---

## The problem

Chinese university students read English textbooks, lecture slides and papers every day. They face two barriers at once: the language and the concept. Translation tools fix the words, and chat assistants answer in more text, but two lines of words, or the same paragraph just highlighted, still don't make a concept *click*. What helps is what a good tutor does: an example first, a picture, the numbers worked out, a slow voice, and a question to check you got it.

## What TuJie does

1. **Ask** in the bar (type, or press `Ctrl+Shift+Space`, speak, and press it again to send), or press `Ctrl+Shift+E` and drag a box around a paragraph, formula, table or piece of code.
2. TuJie plans a short **lesson of 1 to 6 boards** and writes board 1 at once: a title and goal, then boards that build up: intuition, definition, a worked example with real numbers, a picture, a common mistake, a summary.
3. A calm human voice talks you through each board, one idea at a time, while the board is written by hand in step with it. Chinese or English.
4. Flip back and forth with `←` `→`, interrupt with a question, then keep going.
5. Every lesson is saved. Open it again in **History**, export it, or let TuJie **quiz you** on it.

## Features

### A lesson, not an answer

- **Boards that build.** Each board has a job (intuition, definition, example, worked example, analogy, picture, mistake, check-in, summary), and each uses only what the boards before it taught.
- **Real visuals, not boxed text.** TuJie draws curves with points and tangents, geometry and forces drawn to scale, step-by-step code traces with the variable values, formulas with each symbol labelled, sequence diagrams for protocols, cycles, timelines, bars and tables. Maths is computed, not invented.
- **A voice that goes slowly.** Beat-paced narration with short pauses between ideas and a breath between boards, in a local Kokoro voice (offline and free) with cloud and Windows voices as backup.
- **Check-ins.** In a lesson of four or more boards, one board asks you to *predict*: the question is shown, the voice goes quiet for a few seconds, and only then is the answer written and said.
- **Pause and ask.** Interrupt mid-lesson ("wait, why squared?"). The answer becomes a new board in the same lesson, then the lesson continues where you were.

### The Study window and History

- A **chat thread with memory**: follow-ups know the lessons you've already had and don't re-explain them.
- Every lesson is **saved with its boards, transcript and voice**. Replay it from History: the same boards, the same voice, written block by block.
- **Export** a board as PNG or a whole lesson as a PDF (one board per page).
- **Quiz me**: three questions made from that lesson (choice, a number, or a short answer). Choice and number answers are graded in the app, short answers by the agent with feedback. At the end you see your score and which boards to look at again. The quiz is saved with the lesson.

### Select anything on screen

Select a region and TuJie reads it locally (Windows OCR, or PaddleOCR), then teaches it, pointing at your own words with arrows where that helps (`screen_crop`). Text, tables and code are read directly from the page, never rewritten by the AI.

### Your language, with voice

- Explanations in **Chinese or English**, spoken aloud. You pick the default language on first launch.
- Ask by typing or by voice (push-to-talk, recognised on your laptop).
- TuJie answers in the language you ask in, and a manual switch overrides it.
- English technical terms stay visible in both modes (attention 注意力), so you learn the vocabulary you'll be tested on.

### A glossary for each document

Selections add their key terms to a bilingual glossary for that document (attention ↔ 注意力), which can be exported as notes.

## How it works

```
Question, or a selected region of the screen
        │
        ▼
 1. Read      a selection is split into text / formula / table / code, read locally
 2. Plan      a strong model plans the lesson (title, goal, the boards and their jobs)
              and writes board 1 in the same stream, so you see and hear it at once
 3. Write     the other boards are written in parallel, each from the plan and the
              boards before it
 4. Check     plots are evaluated, arithmetic and formulas re-checked, shapes validated;
              a bad block is repaired or dropped, never shown wrong
 5. Voice     each board is spoken by a local voice as soon as it is written; the app
              follows the voice and writes each block when it is reached
 6. Save      the lesson, its voice and its quiz are kept in History
```

The model never writes drawing code. It fills a structured spec (contract-first JSON schemas in `contracts/`), and TuJie's own renderers draw it, so boards render reliably.

### Measured, not just felt

A fixed 20-question eval (maths, physics, CS, biology, history, screen selections and plain questions) is scored 1 to 5 by a different model family on depth, example, visual value and correctness, going beyond the screen, human voice and pace. The latest run averages **4.8 / 5**; the first tutor version was well below that, with visuals the weakest part. Runs and reports are in `agent/evals/tutor/results/`.

### Cost control

- Text, tables and code are read locally at no cost; the voice and speech input run on your laptop.
- A lesson costs about ¥1.5 to ¥2 in model calls, shown on screen.
- Quiz questions and grading use the same gateway and are made only when you ask.

## Privacy

- TuJie captures the screen **only when you press the hotkey**, and **only the box you select**.
- The captured image is discarded after reading; nothing is stored on a server.
- Saved lessons (Markdown, boards, voice and quiz) live in `Documents/TuJie History` on your own computer, and you can delete them like any file.
- Your question and the selected text go to the model service you configure, to write the lesson; the voice and speech input run locally.
- It never connects to school systems or collects personal data. API keys are stored encrypted and never reach the renderer.

## Tech stack

| Part | Tools |
|---|---|
| Desktop app | Electron + React + TypeScript: transparent always-on-top glass board, bar, Study window, History |
| Agent | Python (FastAPI, WebSocket events), contract-first JSON schemas in `contracts/` generating the Python and TypeScript types |
| Text, tables and layout | Windows' built-in OCR, running locally (~0.1 s); PaddleOCR with PP-DocLayout as an option |
| Lessons | A planning model for the outline and board 1, a writing model per board, a quiz maker and grader; all behind one gateway with fallbacks and timeouts |
| Drawing | The boards' own renderers: hand-written look, KaTeX formulas, plotted curves, scaled figures, traces, sequence diagrams |
| Voice | Kokoro (Chinese and English), local and free; Qwen TTS and Windows voices as backup |
| Voice input | SenseVoice-Small on your laptop, push-to-talk |
| Export | PNG per board, PDF per lesson (one board a page) |
| Tests | 265 agent tests, 165 app tests, a 20-question tutor eval |

No GPU required.

## Scope for the hackathon

- Windows; questions typed or spoken, or any text on screen (PDFs, web pages, slides)
- Maths, physics, computer science, biology, history, data and code
- Chinese and English
- Lessons, check-ins, pause and ask, History, export and Quiz me

## Getting started (development)

Needs Python 3.11+ with [uv](https://docs.astral.sh/uv/), Node 22+ and npm, on Windows.

```powershell
copy .env.example .env          # then fill in TUJIE_TOKEN and the API keys
cd agent; uv sync; cd ..              # add --extra ocr only to use PaddleOCR instead of Windows OCR
cd app; npm install; cd ..
python scripts/codegen.py       # contracts/ → Python + TypeScript types
```

Run the two processes in two terminals:

```powershell
cd agent; uv run python -m tujie_agent
```

```powershell
cd app; npm run dev
```

On first launch the panel asks for your language. Then type a question in the bar, or press `Ctrl+Shift+E` and drag a box around some text, and TuJie starts a lesson. TuJie keeps running in the tray; quit it from the tray menu.

The agent runs the `tutor` pipeline (lessons: models, OCR, voice) from `agent/config.yaml`; `TUJIE_PIPELINE=one` runs the older one-board answer. Without keys or network it still answers, with a text card of the selection's key points. To demo fully offline, run it on the fixture pipeline, which replays the sample drawings in `contracts/fixtures`:

```powershell
cd agent; $env:TUJIE_PIPELINE = "fixture"; uv run python -m tujie_agent
```

Text on screen is read with Windows' built-in OCR, which needs the Chinese and English OCR languages (Settings → Time & language → Language & region). To use PaddleOCR instead, set `ocr.engine: paddle` in `agent/config.yaml` and run `uv sync --extra ocr`; it downloads its models on the first request and takes 8–15 s a selection on a CPU.

`npm run build` then `npm start` runs the built app instead of the dev server.

**Demo mode (no agent, no network):** the tray menu's *Demo* submenu replays each recorded drawing in `contracts/fixtures/` with its source, including hover highlights. To open straight into one, launch with `--demo=flow_attention.json` (or set `TUJIE_DEMO`). Items marked 🔊 are whole recorded live runs (`contracts/fixtures/recordings/<name>/`: `run.json`, `page.png`, `clips/`): the sample page opens in its own window and TuJie reads it aloud, lighting each word, writing its notes on the glass and building the diagram in step, all offline. Launch with `--demo=recording:photosynthesis_en` for the presenter shortcut.

**Glossary notes:** the Glossary tab's *Export as Markdown* button saves the terms as a Markdown table.

### Windows build

```powershell
cd app; npm run dist
```

This writes `app/dist/TuJie-0.1.0-portable.exe` (one file, nothing to install) and `app/dist/TuJie-Setup-0.1.0.exe` (installer). Both bundle the icon, `config.json` and the demo fixtures. Put a `.env` containing `TUJIE_TOKEN` next to the exe you run; the packaged app reads it from there.

Downloads go through the npmmirror mirrors by default (`scripts/dist.mjs`). If the build fails with `cannot execute ... exit status 2` while unpacking `winCodeSign`, the archive's two macOS symlinks need a privilege Windows lacks. Unpack it once by hand, ignoring those two errors:

```powershell
$c = "$env:LOCALAPPDATA\electron-builder\Cache\winCodeSign\winCodeSign-2.6.0"
curl.exe -L -o winCodeSign-2.6.0.7z https://cdn.npmmirror.com/binaries/electron-builder-binaries/winCodeSign-2.6.0/winCodeSign-2.6.0.7z
app\node_modules\7zip-bin\win\x64\7za.exe x -y "-o$c" winCodeSign-2.6.0.7z
```

Checks (the same ones CI runs):

```powershell
cd agent; uv run ruff check .; uv run mypy; uv run lint-imports; uv run pytest
```

```powershell
cd app; npm run lint; npm run typecheck; npm test
```

## Team

Two computer science students from Nanjing:

- **Frontend:** the Electron app: selection overlay, panel and the eight visual renderers.
- **Backend:** the Python agent: OCR, pipeline, models and voice.

## License

No license yet: all rights reserved.
