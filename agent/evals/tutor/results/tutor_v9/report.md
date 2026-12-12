# Tutor eval: tutor_v9

Judge: gemini-3.1-pro-preview. Scores 1-5 (rubric.md).

| Criterion | Score | tutor_v8 |
|---|---|---|
| depth | 4.95 | 4.95 |
| example | 4.8 | 4.75 |
| visual_value | 4.3 | 3.1 |
| visual_correct | 4.6 | 4.6 |
| beyond_screen | 5.0 | 5.0 |
| voice_human | 4.8 | 4.85 |
| pace | 4.6 | 4.75 |
| overall | 4.72 | 4.57 |

| Case | depth | example | visual_value | visual_correct | beyond_screen | voice_human | pace | Weakest point |
|---|---|---|---|---|---|---|---|---|
| attention | 5 | 5 | 4 | 4 | 5 | 5 | 5 | Fix the slight arithmetic contradiction in board 3 and its narration: if the rounded weights are 0.94 and 0.05, then 0.94×10 + 0.05×4 equals 9.6, not 9.5. |
| bubble_sort | 5 | 5 | 3 | 3 | 5 | 5 | 4 | There is a confusing continuity error: the array ends as 1, 3, 2, 4 after the first pass on board 1, but inexplicably changes to 3, 1, 2, 4 at the start of board 2. |
| kinetic_energy | 5 | 5 | 5 | 5 | 5 | 5 | 5 | The final summary board reuses the exact same charts and numbers from earlier boards, which is slightly repetitive, though effective for review. |
| ml_history | 5 | 5 | 4 | 4 | 5 | 5 | 5 | The narration for the XOR example describes putting points on a grid and drawing a line, but the visual only shows a table; replacing the table with a scatter plot would fix this mismatch. |
| neural_network | 5 | 5 | 5 | 5 | 5 | 5 | 5 | The worked example simplifies the neuron by omitting the activation function mentioned in the text, which could leave the learner wondering how it affects the math. |
| results_table | 5 | 5 | 4 | 5 | 5 | 5 | 5 | A scatter plot of parameters versus accuracy would show the lack of correlation more instantly than a sorted table. |
| softmax_code | 5 | 5 | 5 | 5 | 5 | 5 | 5 | The 'Check your understanding' section asks a question but immediately answers it in the narration, making it a rhetorical example rather than a true interactive check. |
| tcp_handshake | 5 | 5 | 2 | 3 | 5 | 5 | 5 | The visuals rely entirely on text tables instead of standard network sequence diagrams, and the quiz confusingly implies the server considers the connection 'ready' before receiving the final ACK, which is incorrect for TCP. |
| tcp_vs_udp | 5 | 5 | 4 | 5 | 5 | 5 | 5 | The visuals rely heavily on text tables; adding a timeline diagram showing packets arriving, getting lost, and either stalling (TCP) or skipping (UDP) would make the core concept instantly visible. |
| sky_blue | 5 | 2 | 5 | 5 | 5 | 5 | 5 | Include an everyday analogy, like a small boat being tossed by short ripples but riding smoothly over long swells, to make the wavelength-dependent scattering tangible. |
| derivative | 5 | 5 | 5 | 5 | 5 | 4 | 5 | The summary refers back to a 'car' and a 'speedometer', but the earlier numerical example explicitly introduced the moving object as a 'ball', creating a minor continuity error. |
| compound_interest | 5 | 5 | 5 | 5 | 5 | 5 | 5 | Introducing the formula for monthly compounding on the final summary board adds a bit of unnecessary complexity right as the learner is trying to consolidate the main concept. |
| recursion | 5 | 5 | 5 | 5 | 5 | 4 | 4 | The narration starts abruptly with 'Now let's try this on factorial', missing a brief introductory sentence to frame what recursion is before diving into the example. |
| winter_cold | 5 | 5 | 5 | 5 | 5 | 4 | 3 | The narration in the first board refers to ruling out the distance factor in the 'previous block', but this misconception is actually covered later in board 4, creating a confusing continuity error right at the start. |
| photosynthesis | 5 | 4 | 2 | 5 | 5 | 5 | 4 | The visuals rely on text-based chains and tables; a spatial diagram of the Calvin cycle would make the dense carbon-counting math much easier to follow. |
| big_o | 4 | 5 | 5 | 5 | 5 | 4 | 2 | The lesson introduces rules like dropping constants before actually defining what Big-O notation is or showing a concrete example, which will confuse a beginner. |
| conditional_probability | 5 | 5 | 4 | 5 | 5 | 5 | 5 | While the bar charts show the numerical reduction well, adding a Venn diagram would be the most intuitive way to visually show B becoming the new 'whole' and the intersection of A and B. |
| rome | 5 | 5 | 4 | 5 | 5 | 5 | 5 | Adding a map would greatly enhance the explanation, as geographical locations like the Rhine, Danube, Carthage, and Constantinople are crucial to understanding the empire's vulnerabilities. |
| pythagoras | 5 | 5 | 5 | 4 | 5 | 5 | 5 | In the final board, the narration explicitly mentions the large square sitting on the hypotenuse, but this polygon is missing from the drawing. |
| vaccine | 5 | 5 | 5 | 4 | 5 | 5 | 5 | In the final summary board, the math for the 'with memory' curve asymptotes to the same maximum height (10) as the 'no memory' curve, contradicting the narration that it reaches a higher level. |
