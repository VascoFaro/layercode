# Validation results

All results below come from runs in the development container on the dates and versions shown; nothing is simulated except where stated.

| Check                                                     | Result                                                                                                                                                               |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npx tsc --noEmit` (TypeScript 5.9.3, strict)             | pass                                                                                                                                                                 |
| `npm run lint`                                            | pass                                                                                                                                                                 |
| `npm run format`                                          | pass                                                                                                                                                                 |
| `npm test`                                                | 14 files, 278 tests passed (including 13 Chromium E2E tests with the system Chromium)                                                                                |
| `npm run test:coverage`                                   | statements 96.72%, branches 90.27%, functions 97.31%, lines 98.44% (thresholds 90/80/90/90)                                                                          |
| `npm run compat` (Angular 18.2.14, TS 5.5.4, Sass 1.83.4) | 110 cases (re-run after audit fixes), `ngc` pass, `sass` pass, 0 failures. `ngc` was shown to fail on an injected invalid binding, so it does detect template errors |
| `npm run build` + `verify:dist`                           | pass; `dist/` holds exactly 8 files; permissions `["content:read"]`; no forbidden patterns                                                                           |
| `npm audit` (root, after installing dev toolchain)        | 0 vulnerabilities at time of run                                                                                                                                     |
| `npm run bench`                                           | see performance.md                                                                                                                                                   |
| `npm run release`                                         | produced plugin zip, source archive, two CycloneDX SBOMs, `SHA256SUMS`; runtime SBOM lists no components; plugin zip reproducible across two runs                    |

## Simulated or not verified

- Penpot itself: simulated by a fake host in `tests/plugin.test.ts`; screenshots are in preview mode.
- GitHub Actions workflow: written and linted by Prettier only; it has **not run**. Action SHAs were resolved with `git ls-remote` against the upstream tags and have not been executed.
- `npm audit` in `compat/angular` reports 8 vulnerabilities (1 low, 4 moderate, 3 high), mainly advisories fixed after the pinned Angular 18.2 baseline (`@angular/common`, `compiler`, `core` ≤19.2.25 and `@babel/core`). That environment is a test harness only: it is never shipped, never loads untrusted code except generated output compiled offline, and the root audit (shipped toolchain) is clean. The CI step is advisory for this reason. Upgrading the baseline is a deliberate compatibility decision, see angular-compatibility.md.
