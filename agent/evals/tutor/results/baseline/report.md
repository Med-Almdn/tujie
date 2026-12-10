# Tutor eval: baseline

Judge: gemini-3.1-pro-preview. Scores 1-5 (rubric.md).

| Criterion | Score |
|---|---|
| depth | 3.3 |
| example | 2.55 |
| visual_value | 2.45 |
| visual_correct | 4.6 |
| beyond_screen | 3.6 |
| voice_human | 4.05 |
| pace | 4.05 |
| overall | 3.51 |

| Case | depth | example | visual_value | visual_correct | beyond_screen | voice_human | pace | Weakest point |
|---|---|---|---|---|---|---|---|---|
| attention | 4 | 1 | 2 | 5 | 4 | 4 | 5 | The explanation remains entirely abstract and needs a concrete analogy (like a database search) or a numerical example to make queries, keys, and values tangible. |
| bubble_sort | 5 | 5 | 4 | 5 | 5 | 5 | 5 | Highlighting the specific pairs being compared in the visual arrays would make the swapping action much easier to follow. |
| kinetic_energy | 1 | 2 | 2 | 5 | 1 | 2 | 4 | The explanation merely restates the math from the selected text without providing any physical intuition, and confusingly refers to non-existent 'sliders'. |
| ml_history | 2 | 1 | 2 | 5 | 3 | 4 | 5 | The explanation merely adds a brief definition to each milestone without providing any examples or explaining how these breakthroughs actually work or build upon each other. |
| neural_network | 1 | 1 | 2 | 4 | 1 | 3 | 4 | The explanation merely restates the selected text without adding any analogies, concrete examples, or deeper understanding of how the concepts actually work. |
| results_table | 4 | 3 | 4 | 5 | 5 | 5 | 5 | While the conclusion is correct, briefly explaining what 'parameters' are would help a beginner fully grasp why people might assume bigger is better. |
| softmax_code | 3 | 1 | 2 | 5 | 4 | 4 | 4 | The explanation remains entirely abstract; walking through a concrete array of scores (like `[1000, 1001]`) would make the overflow problem and the math tangible. |
| tcp_handshake | 2 | 2 | 2 | 3 | 2 | 4 | 4 | The answer merely restates the selected text without explaining why three steps are needed or using a standard sequence diagram to show the flow. |
| tcp_vs_udp | 2 | 2 | 1 | 3 | 2 | 3 | 4 | The answer mostly restates the selected text instead of providing a concrete scenario, like a live video call, to explain exactly why dropping a packet is better than waiting for it. |
| sky_blue | 5 | 4 | 3 | 5 | 5 | 5 | 5 | The visuals rely on an abstract formula and text tables rather than a spatial diagram showing light rays hitting the atmosphere and scattering toward an observer. |
| derivative | 2 | 2 | 1 | 3 | 2 | 3 | 2 | To explain a derivative intuitively, the visuals must show an actual graph of a curve with a secant line shrinking into a tangent line, rather than just relying on abstract text boxes. |
| compound_interest | 3 | 3 | 3 | 5 | 4 | 4 | 3 | Instead of jumping straight to the complex formula, walk through a step-by-step example of the first two years to show exactly how interest builds on interest. |
| recursion | 4 | 3 | 3 | 5 | 4 | 4 | 3 | Walking through a concrete example like fact(3) step-by-step, showing the call stack building up and unwinding, would make the abstract concepts much clearer. |
| winter_cold | 5 | 4 | 2 | 5 | 5 | 5 | 5 | The explanation relies entirely on text and tables; a spatial concept like Earth's tilt and the angle of sunlight desperately needs a visual diagram. |
| photosynthesis | 4 | 3 | 2 | 5 | 4 | 5 | 4 | The visuals are mostly isolated text blocks and equations; a unified diagram showing the flow of energy from light to carriers to the Calvin cycle would make the two-stage connection much clearer. |
| big_o | 3 | 2 | 2 | 5 | 4 | 3 | 2 | The explanation is too abstract and fast; it needs a concrete example of an algorithm (like searching a list) and a graph showing the growth curves to make the concept tangible. |
| conditional_probability | 5 | 5 | 3 | 5 | 5 | 5 | 5 | The visual uses a simple bar chart to show the final probabilities, but a Venn diagram would be much more effective to visually explain the core concept of narrowing the sample space. |
| rome | 4 | 4 | 4 | 5 | 5 | 5 | 5 | While the narration mentions that the weaknesses fed each other, it could explicitly explain this cycle, such as how lost territory directly caused the revenue drops that forced reliance on foreign mercenaries. |
| pythagoras | 3 | 1 | 1 | 4 | 3 | 3 | 2 | The explanation attempts a geometric proof but provides no diagrams of the triangles or squares, making the 'why' impossible to follow. |
| vaccine | 4 | 2 | 4 | 5 | 4 | 5 | 5 | Add a concrete example of a specific disease or vaccine (like the flu or measles) to ground the abstract concepts of antigens and memory cells. |
