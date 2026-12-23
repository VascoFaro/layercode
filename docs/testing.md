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

## Real Penpot (automated, opt-in)

`integration/penpot/penpot.sh test` starts a local Penpot with docker compose and runs `scripts/penpot-e2e.mjs` against it in Chromium. `integration/penpot/penpot.sh isolated-test` runs the same scenarios on an internal Docker network with no route out. Both are described in `docs/penpot-compatibility.md` and `docs/offline-verification.md`; the results are in `docs/validation-results.md`, and the raw reports in `docs/evidence/`. They need Docker and locally available images, so they are not part of CI.

The manual checklist for a site's own Penpot is in `docs/offline-verification.md`.
