# Tutor eval: tutor_v4

Judge: gemini-3.1-pro-preview. Scores 1-5 (rubric.md).

| Criterion | Score | tutor_v3 |
|---|---|---|
| depth | 4.0 | 4.9 |
| example | 3.95 | 4.95 |
| visual_value | 2.4 | 3.45 |
| visual_correct | 3.15 | 4.6 |
| beyond_screen | 4.25 | 5.0 |
| voice_human | 3.85 | 4.75 |
| pace | 4.05 | 4.8 |
| overall | 3.66 | 4.64 |

| Case | depth | example | visual_value | visual_correct | beyond_screen | voice_human | pace | Weakest point |
|---|---|---|---|---|---|---|---|---|
| attention | 5 | 5 | 3 | 5 | 5 | 5 | 5 | The visuals rely heavily on text and equations; adding a geometric diagram of the vectors to visually demonstrate 'similarity' would elevate the explanation. |
| bubble_sort | 4 | 5 | 3 | 4 | 4 | 5 | 5 | Board 1 is titled 'Walk through one complete sort' but only demonstrates the first pass, which contradicts the title and could confuse the learner. |
| kinetic_energy | 2 | 3 | 1 | 1 | 3 | 4 | 3 | The physics explanation for why velocity is squared is contradictory: if you double the force to reach double the speed, the acceleration time remains the same, not longer. |
| ml_history | 3 | 3 | 2 | 2 | 4 | 4 | 4 | The diagram for the Transformer's attention mechanism only shows 1-to-1 vertical connections, completely missing the all-to-all connections that the narration describes. |
| neural_network | 5 | 5 | 4 | 3 | 5 | 5 | 5 | The math for point W2 on the loss curve is incorrect, as 2.5^2 + 5 equals 11.25, not 10.25. |
| results_table | 5 | 4 | 2 | 5 | 5 | 4 | 4 | The visuals are entirely text-based; a simple bar chart or a scatter plot of parameters versus accuracy would have made the comparison much more intuitive. |
| softmax_code | 5 | 5 | 2 | 1 | 5 | 5 | 5 | Fix the glaring math errors in the third board and narration: subtracting the max (2) from [2, 1, 0] yields [0, -1, -2], not [-2, -1, -3], and the shown softmax probabilities are also completely incorrect. |
| tcp_handshake | 5 | 5 | 3 | 5 | 5 | 3 | 4 | The final board and narration abruptly end with the placeholder text 'The point' instead of actually summarizing the conclusion. |
| tcp_vs_udp | 4 | 5 | 1 | 5 | 5 | 3 | 4 | The visuals are entirely text-based; adding a diagram showing packets dropping in a stream versus being retransmitted in a file download would make the tradeoff much clearer. |
| sky_blue | 5 | 5 | 2 | 2 | 5 | 4 | 5 | The diagrams misrepresent the geometry of scattering by drawing scattered light as originating directly from the sun, rather than branching off from the direct beam in the atmosphere. |
| derivative | 5 | 5 | 4 | 4 | 5 | 5 | 5 | To make the visual explanation even stronger, draw multiple secant lines converging on the graph rather than just listing the numerical slopes in text, and avoid labeling a segment between two distinct points as a 'tangent'. |
| compound_interest | 5 | 5 | 3 | 3 | 5 | 5 | 5 | The calculated values for monthly ($134.94) and daily ($135.08) compounding in the final chart are mathematically incorrect and should be $134.82 and $134.99 respectively. |
| recursion | 5 | 5 | 4 | 2 | 5 | 5 | 5 | The visual figure for the call stack uses a degenerate polygon with collinear points, and the trace table's return step labels are slightly confusing. |
| winter_cold | 1 | 1 | 1 | 5 | 1 | 1 | 1 | The explanation is completely missing, stopping abruptly after the introductory sentence. |
| photosynthesis | 2 | 1 | 1 | 1 | 2 | 2 | 2 | The explanation relies on dense biochemical jargon and incorrect Calvin cycle math, accompanied by a nonsensical triangle diagram for water splitting. |
| big_o | 4 | 4 | 2 | 2 | 4 | 4 | 4 | The bar chart comparing 10 to 1,000,000 will make the smaller values completely invisible; a line graph showing growth curves is much better for visualizing Big-O. |
| conditional_probability | 5 | 5 | 2 | 5 | 5 | 4 | 5 | 缺少文氏图或集合图来直观展示样本空间从全班缩小到女生的过程，目前的视觉内容基本只是文字排版。 |
| rome | 4 | 2 | 2 | 2 | 4 | 3 | 3 | Board 3 refers to 'these events' and 'turning points' but completely fails to list or mention any actual historical events, which will confuse the learner. |
| pythagoras | 3 | 4 | 4 | 1 | 4 | 4 | 4 | The visual for the proof draws an upright square with connected corners instead of the four right triangles and tilted inner square described in the narration. |
| vaccine | 3 | 2 | 2 | 5 | 4 | 2 | 3 | The explanation relies on dry definitions and timelines instead of using a relatable analogy, like a 'wanted poster' or 'fire drill', to make the concept of 'training' intuitive. |
