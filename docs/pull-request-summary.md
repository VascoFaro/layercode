# LayerCode 1.0.0: MIT licence, interaction layer and merge

Branch `claude/wizardly-maxwell-8224f0` → `main`. The owner authorised merging this PR into `main` with a merge commit once validation and CI pass. No GitHub Release and no tag are published.

## What this PR adds in its last iteration

- **MIT License** (`LICENSE`, `Copyright (c) 2026 Vasco Faro`): package metadata, licence banner in the two bundles, `LICENSE` in every archive, licence inventory, SBOMs and licensing documents. `"private": true` is kept, and no third-party material is relicensed. `@penpot/plugin-types` (MPL-2.0) is a development dependency only and is absent from the runtime (`docs/licensing.md`).
- **Generated Code Permission** (`GENERATED_CODE.md`): generated code belongs to the user, needs no LayerCode header or branding, and has no LayerCode runtime.
- **Interaction layer** (`docs/interactions.md`), with three modes: presentation only (the default, output unchanged), typed events and bindings, and a functional local example. It covers search and filters, sorting, pagination, selection, row actions with confirmation, dropdown and action menus, native dialogs, tabs, accordions, collapsibles, sidebar toggles, toasts, alerts, loading, progress, tooltips and reactive form validation. Everything is native Angular, HTML and CSS, OnPush and strictly typed, with no `any`. It is NgModule by default, or standalone.
- **Inspector Interactions tab:** choose the mode, see suggestions found in the design, switch each one on or off, and inspect the code before exporting.
- **Example application:** its stock manager and form are now generated in functional mode. The handwritten glue is separated from `generated/`.

## Release decision

| Decision                   | Verdict                               | Basis                                                                                                                                                                                                       |
| -------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Technical release          | **STABLE (1.0.0)**                    | Every mandatory criterion has evidence in `docs/validation-results.md` (table below).                                                                                                                       |
| Security review submission | **READY WITH DOCUMENTED LIMITATIONS** | No critical or high finding is open in the runtime scope. Limitations: Chromium only, no site-level (level 4) evidence, plugin-types licence evidence to be confirmed by legal review, no penetration test. |
| Internal site acceptance   | **READY TO START**                    | The local acceptance guide and checklist are provided. The site's own run on its network, Penpot and browsers has not happened.                                                                             |
| Production deployment      | **NOT YET**                           | Needs the organisation's security approval and a passed site acceptance run.                                                                                                                                |

Technical readiness is not organisational approval. This PR claims no certification or approval.

| Mandatory criterion                   | Evidence                                                                                                                                                           |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Build, tests, regression tests        | `REQUIRE_BROWSER=1 npm run validate`: 723 tests, coverage 91.92 / 83.97 / 95.60 / 93.87 (thresholds 90/80/90/90 unchanged)                                         |
| Angular compile, NgModule, standalone | 308 cases × 3 runs (baseline, current, default output on current): strict `ngc`, 1040/1040 specs, 308/308 strict-CSP renders; all fixtures also in functional mode |
| Interactions behave                   | Generated specs, about 290 interaction unit tests, Interactions tab browser tests, 26 example-app behaviour checks                                                 |
| Real Penpot                           | 2.18.7: 38/38; 2.20.0: 38/38 (`37458fd`, including the Interactions tab scenario)                                                                                  |
| Restart, lifecycle                    | Penpot restart passes; 50 open/close cycles (no frames left, heap stable)                                                                                          |
| Offline                               | Network-isolated run 28/28 + 28/28 after restart, 0 egress packets (`37458fd`)                                                                                     |
| No critical/high runtime findings     | Runtime has zero dependencies; audits 0 (toolchain, current env, example app); interaction review: 8 findings fixed, no injection path                             |
| Licensing                             | MIT, Generated Code Permission, inventory with verified file evidence                                                                                              |
| Verified archives, reproducible       | Two builds and a fresh clone (after `npm ci`) give identical `SHA256SUMS`                                                                                          |

## Earlier: release freeze

- **CI failure fixed at its root:** the Browser tests job of run `51324654920` failed in the local OpenAPI import test. The Data panel wrote its success message into the old panel and rebuilt the panel later (`setTimeout`), so the message could be read beside stale content. The panel is now rebuilt synchronously, and the message is shown only by the rebuilt panel (`20a6649`). A new test checks the message and the contract in the same task. It fails on the old code and passes on the new. No waits, timeouts or assertions were changed. The Data tests passed 25 of 25 repeated runs, and the full browser suite passed 20 of 20.
- **Penpot 2.20 restart:** restarting backend and frontend together could make the frontend exit. `penpot.sh` now restarts the backend first (`6762006`). The rerun passed 37/37.
- **Local acceptance guide** for Windows and Linux: `docs/local-acceptance-guide.md`.
- **Feature freeze:** only defect fixes from acceptance testing or security review are accepted from now on.

## Corrections in this PR

**Generated code**

- Mock paging totals: 3 rows used to report a total of 1. Fields nested in `meta` / `pagination` objects are now correct too.
- Shared `API_BASE_URL` across components (`integration.apiConfigImport`).
- Locale-independent ordering (ESLint now enforces determinism and layering in `src/core`).
- Windows-safe ZIP names.

**Downloads**

- Pop-up-based downloads cannot be confirmed: Chromium returns a live window object even when it blocks new windows.
- The plugin now always names the Copy / Copy all fallback after an embedded download, and reports refused pop-ups explicitly.
- It still requests only `content:read`; there is no storage, and the sandbox is not bypassed.

**Plugin controller**

- A pending update is dropped on pause.
- Children added after a save are observed.
- Non-finite counts are rejected.

**Hosting**

- Tested nginx configuration with exact-origin CORS and `frame-ancestors`.
- IIS configuration.
- Separate-origin requirement documented.

**Acceptance tooling**

- `integration/penpot/penpot.sh`: project-scoped up/stop/clean (fixes the old cleanup failure when `PENPOT_VERSION` was unset). The Docker daemon is never stopped.
- Network-isolated run with an isolation probe and a counting-only egress rule.
- Penpot 2.20 needs `disable-admin-console`.
- Air-gap override for Penpot's frontend nginx.

**Release**

- Review package `LayerCode-Review/`.
- The deployment-docs archive now contains the server configurations.
- The example-app archive timestamp was made reproducible.

**Licensing**

- `@penpot/plugin-types` 1.7.0 has no licence metadata. Its archive contains the MPL-2.0 text; integrity and file hash are verified by the inventory script.
- It is types only and absent from `dist/`.
- LayerCode is licensed under the MIT License (maintainer decision), with the Generated Code Permission in `GENERATED_CODE.md`; see `docs/licensing.md`.

**Documentation**

- Installation guide and offline-verification levels.
- Classified limitations (no blockers open).
- Security review by scope, including R4: the baseline Angular test environment's advisories affect applications that run on that old major.
- Compatibility matrix with image digests; README and validation results reconciled.

**Independent audit**

- Six-perspective review: all blocker and important findings in code, tooling and docs were fixed.
- Generated-output accessibility refinements are classified in `docs/known-limitations.md`.

## Not done / limitations

- Browsers other than Chromium.
- The deploying organisation's environment (evidence level 4).
- IIS configuration untested.
- Native table markup and per-row accessible names in generated code (documented workaround).
- No penetration test.

## Owner decisions

1. Have legal confirm the plugin-types evidence.
2. Approve the security submission.
3. Approve the site acceptance run and choose the target Penpot version.
4. Decide whether, and where, to publish a release. Merging into `main` was authorised.

## Artifacts

`npm ci && npm run release` at this branch's head rebuilds every artifact byte-identically; the procedure is in `docs/release-process.md`. The CI `package` job also uploads `release/` as a workflow artifact, kept for 90 days. **This repository is public**, so that artifact is publicly downloadable. It contains only material derived from the public source.

Runtime archive SHA-256 at `37458fd`: `97cf47b361faedc49f3f913316ea0be1e271578f6f3ce6a4f50ce1e6fa76ed49` (the 8 runtime files plus `LICENSE`). Commits after it touch only documentation, so they leave this value unchanged. Before the MIT licence and the interaction layer it was `bd1b650f349430c0a444d56009817070310af43039de28f1c05bd020d953d607`. The checksums of every artifact are in `SHA256SUMS` inside the CI artifact `layercode-release`.
