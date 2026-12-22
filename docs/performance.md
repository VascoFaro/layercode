# Performance

Budgets enforced in code: extraction time budget 1500 ms (extraction stops and reports truncation), at most 2000 nodes and depth 32; live updates are debounced by 150 ms.

Measured with `npm run bench` (generator and ZIP export only; Penpot extraction is not included because Penpot is not available here). Environment: Node 22.24.0, Intel Xeon 2.1 GHz × 4 cores, median of 7 runs after a warm-up run.

| Layers | Generate (ms) | Export ZIP (ms) | Output (chars) |
| -----: | ------------: | --------------: | -------------: |
|     10 |          0.53 |            0.14 |           2209 |
|     50 |          0.65 |            0.06 |           3328 |
|    100 |          0.64 |            0.06 |           4373 |
|    250 |          2.24 |            0.10 |           7324 |
|    500 |          3.13 |            0.13 |          12171 |
|   1000 |          3.24 |            0.16 |          22412 |

The synthetic selection consists of identical rows, which the generator folds into repeated lists, so output is small. These numbers show scaling of the pipeline, not real-design behaviour. Bundle sizes: `plugin.js` 16 KB, `ui.js` 156 KB, `ui.css` 8 KB.
