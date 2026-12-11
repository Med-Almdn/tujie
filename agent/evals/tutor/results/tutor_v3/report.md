# Tutor eval: tutor_v3

Judge: gemini-3.1-pro-preview. Scores 1-5 (rubric.md).

| Criterion | Score | baseline |
|---|---|---|
| depth | 4.9 | 3.3 |
| example | 4.95 | 2.55 |
| visual_value | 3.45 | 2.45 |
| visual_correct | 4.6 | 4.6 |
| beyond_screen | 5.0 | 3.6 |
| voice_human | 4.75 | 4.05 |
| pace | 4.8 | 4.05 |
| overall | 4.64 | 3.51 |

| Case | depth | example | visual_value | visual_correct | beyond_screen | voice_human | pace | Weakest point |
|---|---|---|---|---|---|---|---|---|
| attention | 5 | 5 | 4 | 5 | 5 | 5 | 5 | Adding a visual of vectors aligning would better illustrate the dot product similarity mentioned in the narration. |
| bubble_sort | 5 | 5 | 4 | 5 | 5 | 5 | 5 | Using numbers like (1,2) to represent positions in the first board could confuse learners when the very next example uses 1 and 2 as actual values to be sorted. |
| kinetic_energy | 4 | 5 | 4 | 2 | 5 | 5 | 4 | Fix the physics error in board 2: with a constant force, pushing for twice the time quadruples the total distance (it doesn't double it), which is why the work quadruples. |
| ml_history | 5 | 5 | 3 | 3 | 5 | 5 | 5 | The narration tells the learner to look at four points on a grid to understand why a straight line fails for XOR, but the visual only shows a truth table. |
| neural_network | 5 | 5 | 3 | 5 | 5 | 5 | 5 | The visuals mostly arrange text into boxes and chains; drawing an actual curve for the loss hill or a diagram of the network would make the geometry of the concepts much clearer. |
| results_table | 5 | 5 | 4 | 5 | 5 | 4 | 4 | The narration starts with 'So that's the feel for it', which makes it sound like the beginning of the audio was cut off. |
| softmax_code | 5 | 5 | 4 | 5 | 5 | 5 | 5 | While the visuals are helpful, adding a graph of the exponential curve to visually contrast exploding values with values capped at 1 would make the overflow concept even clearer. |
| tcp_handshake | 5 | 5 | 4 | 5 | 5 | 5 | 5 | The third board slightly repeats the core insight already established by the analogy and timeline, making the overall explanation a bit longer than necessary. |
| tcp_vs_udp | 5 | 5 | 4 | 5 | 5 | 5 | 5 | The opening narration says 'So that's the idea in the abstract', which sounds like it is continuing a previous thought rather than starting a new explanation. |
| sky_blue | 5 | 5 | 3 | 5 | 5 | 5 | 5 | The visuals rely heavily on text and abstract chains; a spatial diagram showing sunlight hitting the atmosphere and scattering blue light in all directions while red passes through would make the explanation much clearer. |
| derivative | 5 | 5 | 1 | 5 | 5 | 5 | 5 | The visuals are entirely text-based chains and tables; explaining derivatives intuitively requires actual graphs showing a curve, secant lines, and a tangent line. |
| compound_interest | 4 | 5 | 4 | 3 | 5 | 3 | 3 | The lesson starts abruptly with a complex formula and a missing introduction ('So that's the feel for it'), and the narration later contradicts the board's math by saying $55.88 instead of $55.13. |
| recursion | 5 | 5 | 4 | 5 | 5 | 5 | 5 | To make the visuals even stronger, draw an actual call stack diagram for the stack overflow and the factorial trace instead of just listing the steps in text. |
| winter_cold | 5 | 5 | 2 | 5 | 5 | 5 | 5 | The visuals rely entirely on text boxes and tables for highly spatial concepts like Earth's tilt and light angles, missing the opportunity to actually draw the geometry. |
| photosynthesis | 5 | 5 | 3 | 5 | 5 | 5 | 5 | The visuals rely heavily on text-based flowcharts and tables; adding spatial diagrams of the chloroplast and its structures would make the visual explanation much stronger. |
| big_o | 5 | 5 | 5 | 4 | 5 | 4 | 5 | Remove the out-of-context opening sentence ('So that's the feel for it') and fix the first bar chart, which incorrectly shows O(log n) taking 1.0x work when n doubles. |
| conditional_probability | 5 | 5 | 4 | 5 | 5 | 5 | 5 | Adding a Venn diagram to show the intersection of A and B relative to B would make the formula's visual explanation even more intuitive. |
| rome | 5 | 5 | 5 | 5 | 5 | 4 | 5 | The very first sentence of the narration ('So that's the big picture') refers to an introduction that hasn't been given, which is a confusing way to start. |
| pythagoras | 5 | 5 | 1 | 5 | 5 | 5 | 5 | The rearrangement proof relies entirely on text boxes instead of actual geometric diagrams, making a highly visual concept impossible to actually see. |
| vaccine | 5 | 4 | 3 | 5 | 5 | 5 | 5 | The visuals rely heavily on text arranged in flowcharts and tables; adding simple drawings of cells, antigens, and antibodies would make the biological mechanisms clearer. |
