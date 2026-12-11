# Tutor eval: tutor_v5

Judge: gemini-3.1-pro-preview. Scores 1-5 (rubric.md).

| Criterion | Score | tutor_v3 |
|---|---|---|
| depth | 4.15 | 4.9 |
| example | 4.15 | 4.95 |
| visual_value | 2.5 | 3.45 |
| visual_correct | 3.5 | 4.6 |
| beyond_screen | 4.6 | 5.0 |
| voice_human | 3.8 | 4.75 |
| pace | 4.05 | 4.8 |
| overall | 3.82 | 4.64 |

| Case | depth | example | visual_value | visual_correct | beyond_screen | voice_human | pace | Weakest point |
|---|---|---|---|---|---|---|---|---|
| attention | 5 | 5 | 3 | 5 | 5 | 5 | 5 | While the arithmetic is clear, the visuals could show vectors aligning to visually explain why the dot product measures similarity. |
| bubble_sort | 5 | 5 | 5 | 5 | 5 | 5 | 5 | The vertical array comparison in board 3 is slightly unconventional, though still easy to understand. |
| kinetic_energy | 2 | 5 | 4 | 5 | 3 | 3 | 4 | The explanation relies purely on the mathematical formula to explain 'why' speed matters more, without offering any physical intuition, and repetitively restates the 'doubling quadruples' fact the learner already knew. |
| ml_history | 4 | 4 | 2 | 2 | 5 | 2 | 4 | The geometric triangle drawn to represent the ImageNet dataset makes absolutely no sense and will confuse the learner. |
| neural_network | 5 | 5 | 4 | 3 | 5 | 5 | 5 | The visual for 'Gradient descent in action' uses disconnected lines instead of a clear loss curve (like a parabola) to illustrate the slope. |
| results_table | 5 | 4 | 2 | 5 | 5 | 5 | 5 | The visuals are entirely text-based; plotting the three models on a simple graph of Parameters vs. Accuracy would have made the trade-off instantly visual. |
| softmax_code | 5 | 5 | 3 | 5 | 5 | 4 | 4 | The visuals are mostly just text and equations; adding a number line or graph to visually show the scores shifting would make the concept much more intuitive. |
| tcp_handshake | 4 | 3 | 2 | 2 | 5 | 2 | 4 | The final board and narration literally just say 'One-sentence takeaway' instead of actually providing the summary, and the timeline visuals misuse the 'dates' field for text. |
| tcp_vs_udp | 4 | 5 | 1 | 5 | 5 | 3 | 2 | The visuals are entirely text-based, making the three-and-a-half minutes of essay-like narration feel like a static lecture rather than a dynamic whiteboard explanation. |
| sky_blue | 4 | 5 | 3 | 5 | 5 | 4 | 3 | The explanation starts abruptly with a mathematical formula for scattering before establishing the basic premise that white sunlight is made of different colors interacting with the atmosphere. |
| derivative | 4 | 4 | 2 | 1 | 4 | 4 | 4 | The visuals are highly misleading and mismatched with the audio, such as labeling the x-axis as 'steepness 6' in Board 3 and referring to a non-existent speedometer image in Board 4. |
| compound_interest | 5 | 5 | 2 | 5 | 5 | 5 | 5 | The visuals are entirely text-based; adding a graph comparing simple and compound growth or a diagram of the snowball effect would make the concept much clearer. |
| recursion | 4 | 5 | 4 | 5 | 5 | 2 | 2 | The explanation jumps abruptly into a code example ('Now let's put numbers on it') before actually defining what recursion is, which is confusing for a beginner. |
| winter_cold | 5 | 5 | 1 | 1 | 5 | 5 | 5 | The visual diagrams use abstract, incorrectly drawn geometric shapes that completely fail to illustrate the flashlight analogy or the sunlight passing through the atmosphere. |
| photosynthesis | 4 | 1 | 2 | 5 | 4 | 3 | 4 | The explanation relies entirely on abstract chemical terms without providing any analogies or concrete examples to make the process tangible. |
| big_o | 4 | 4 | 4 | 2 | 5 | 3 | 4 | The example comparing 100n and n² uses n=100, which makes them exactly equal (10000 vs 10000), contradicting the spoken claim that n² is 'much larger'. |
| conditional_probability | 5 | 5 | 2 | 5 | 5 | 5 | 4 | The visuals rely entirely on text and equations; adding a Venn diagram or a grid of students would make the 'shrinking sample space' concept instantly clear. |
| rome | 3 | 1 | 1 | 1 | 3 | 3 | 4 | The app hallucinates a random geometry triangle to represent Constantinople, promises a timeline but only shows one date, and fails to provide any concrete historical examples. |
| pythagoras | 4 | 4 | 2 | 2 | 5 | 4 | 4 | The diagram for the proof lacks labels for a, b, and c, and shows a special case where a equals b, making the geometric explanation hard to follow. |
| vaccine | 2 | 3 | 1 | 1 | 3 | 4 | 4 | The visual for the flu example is a nonsensical geometric diagram, and the explanation skips the actual 'training' process of how the vaccine causes the body to create memory cells in the first place. |
