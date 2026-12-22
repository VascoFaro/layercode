# Performance

Budgets enforced in code: extraction time budget 1500 ms (extraction stops and reports truncation), at most 2000 nodes and depth 32; live updates are debounced by 150 ms.

Measured with `npm run bench` (generator and ZIP export only; Penpot extraction is not included because Penpot is not available here; sizes up to the 2000-layer limit). Environment: Node 22.24.0, Intel Xeon 2.1 GHz × 4 cores, median of 7 runs after a warm-up run.

**Identical rows** (the generator folds them into repeated lists, so output is small):

| Layers | Generate (ms) | Export ZIP (ms) | Output (chars) |
| -----: | ------------: | --------------: | -------------: |
|     10 |          0.52 |            0.21 |           2276 |
|     50 |          0.54 |            0.05 |           3395 |
|    100 |          1.04 |            0.08 |           4440 |
|    250 |          1.58 |            0.08 |           7391 |
|    500 |          2.21 |            0.11 |          12238 |
|   1000 |          3.26 |            0.18 |          22479 |
|   2000 |          6.42 |            0.28 |          42905 |

**Distinct rows** (nothing folds; closer to the worst case):

| Layers | Generate (ms) | Export ZIP (ms) | Output (chars) |
| -----: | ------------: | --------------: | -------------: |
|     10 |          0.11 |            0.03 |           2096 |
|     50 |          1.16 |             0.1 |           5191 |
|    100 |          1.27 |            0.08 |           7922 |
|    250 |          4.06 |            0.14 |          17167 |
|    500 |          6.29 |            0.22 |          31951 |
|   1000 |         12.76 |            0.37 |          61889 |
|   2000 |          21.1 |            0.67 |         122857 |

These numbers show how the pipeline scales, not real-design behaviour. The 2000-layer row is the selection limit. Memory was not measured reliably (garbage-collection noise dominated), so no memory figure is claimed. Bundle sizes: `plugin.js` 16 KB, `ui.js` 218 KB, `ui.css` 8 KB (check `npm run build`).

Not measured here: Penpot extraction time, UI rendering time in a real Penpot panel, listener leaks over repeated open/close (covered by unit tests with a fake host only).
