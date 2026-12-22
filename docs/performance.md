# Performance

Budgets enforced in code: extraction time budget 1500 ms (extraction stops and reports truncation), at most 2000 nodes and depth 32; live updates are debounced by 150 ms.

Measured with `npm run bench` (generator and ZIP export only; Penpot extraction is not included because Penpot is not available here). Environment: Node 22.24.0, Intel Xeon 2.1 GHz × 4 cores, median of 7 runs after a warm-up run.

| Layers | Generate (ms) | Export ZIP (ms) | Output (chars) |
| -----: | ------------: | --------------: | -------------: |
|     10 |          0.47 |            0.14 |           2276 |
|     50 |          0.74 |            0.07 |           3395 |
|    100 |          1.09 |            0.08 |           4440 |
|    250 |          3.21 |            0.10 |           7391 |
|    500 |          2.56 |            0.11 |          12238 |
|   1000 |          3.28 |            0.18 |          22479 |

The synthetic selection consists of identical rows, which the generator folds into repeated lists, so output is small. These numbers show scaling of the pipeline, not real-design behaviour. Bundle sizes: `plugin.js` 16 KB, `ui.js` 161 KB, `ui.css` 8 KB.
