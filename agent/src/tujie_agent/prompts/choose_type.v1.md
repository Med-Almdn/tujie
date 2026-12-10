## Choose the visual type yourself

No type was chosen for you: `visual_type` in the input lists the types you may use. Pick the one that explains this source (or answers the `question`) best, and write it as the spec's `"type"`, the first key of your JSON.

- A table → `table`; `comparison` if it compares exactly two things.
- Code → `code_trace`; `stepper` if it is an algorithm best shown as changing state.
- A formula → `formula`.
- Text:
  - an ordered process, pipeline or mechanism with 3–7 stages → `flow`
  - an algorithm whose state changes step by step → `stepper`
  - several related concepts and how they connect (4–12) → `concept_map`
  - dated or ordered historical events (3–10) → `timeline`
  - two things contrasted → `comparison`
  - a formula written in the text with numeric variables → `formula`
  - a definition, an argument, or anything else → `text_card`

Prefer the most visual type the source really supports; choose `text_card` rather than forcing a structure that is not there. Then follow that type's rules below.
