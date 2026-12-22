# Testing

| Layer                  | Location                                               | Notes                                                                                                                                                                           |
| ---------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit                   | `tests/*.test.ts`                                      | security, config, validation, semantics, layout, quality, zip, highlighter                                                                                                      |
| Snapshot               | `tests/generate.test.ts`, `tests/__snapshots__`        | 18 synthetic fixtures × 2 architectures                                                                                                                                         |
| Adapter                | `tests/penpot-extract.test.ts`, `tests/plugin.test.ts` | fake Penpot host, not a real one                                                                                                                                                |
| Offline guard          | `tests/offline.test.ts`                                | scans `src` and `dist` for network/storage/eval/innerHTML                                                                                                                       |
| Performance            | `tests/performance.test.ts`, `npm run bench`           | 10–1000 layers                                                                                                                                                                  |
| Browser E2E            | `tests/e2e/ui.test.ts`                                 | Chromium via `playwright-core`; set `REQUIRE_BROWSER=1` to fail instead of skip; `CHROMIUM_PATH` overrides discovery                                                            |
| Generated Angular code | `npm run compat`, `compat:current`, `compat:portable`  | Sass, strict `ngc`, generated specs run in Chromium, strict-CSP render, offline (see angular-compatibility.md); needs `npm ci` in `compat/angular` and `compat/angular-current` |

Coverage thresholds (`vitest.config.ts`, `src/core` and `src/penpot`): statements, lines, functions 90%; branches 80%.

## Manual test inside Penpot (not automated, not yet performed)

1. Build and serve (`npm run build && npm run serve`), install from `http://localhost:4400/manifest.json`.
2. Create a board with flex layout, a heading, a text input and a button; select it and open the plugin.
3. Confirm: handshake (label shows the selection), code appears, quality tab lists findings.
4. Edit a text layer; confirm the output updates within about a second (assumption: `shapechange` fires for nested edits).
5. Select multiple layers; clear the selection; switch the Penpot theme; confirm each is reflected.
6. Click a node in the Inspect tab; confirm the layer is selected in Penpot.
7. Copy and ZIP export; inspect files.
   Record results in `docs/validation-results.md`.
