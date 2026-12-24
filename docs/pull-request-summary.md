# LayerCode 1.0.0: final engineering decisions and release freeze

Branch `claude/wizardly-maxwell-8224f0` → `main`. Nothing has been merged into `main` or published. Merging and any release are owner decisions.

## Release decision

| Decision                   | Verdict                               | Basis                                                                                                                                                                                                                                                                         |
| -------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Technical release          | **STABLE (1.0.0)**                    | Every mandatory criterion has evidence in `docs/validation-results.md` (see the table below).                                                                                                                                                                                 |
| Security review submission | **READY WITH DOCUMENTED LIMITATIONS** | No critical or high finding is open in the runtime scope. The limitations are stated in `docs/security-review-summary.md` §5 and §7: Chromium only, no site-level (level 4) evidence, plugin-types licence evidence to be confirmed by legal review, and no penetration test. |
| Production deployment      | **READY FOR SITE ACCEPTANCE**         | Admin guide, nginx/IIS configurations and an acceptance checklist are provided. What remains is organisational: security approval and the site's own acceptance run on its network, Penpot and browsers.                                                                      |

Technical readiness is not organisational approval: this PR claims no certification or approval.

| Mandatory criterion                   | Evidence                                                                                                                                      |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Build, tests, regression tests        | `REQUIRE_BROWSER=1 npm run validate` at `6762006`: 368 tests, coverage 92.13 / 85.01 / 95.84 / 94.78                                          |
| Angular compile, NgModule, standalone | 134 cases × 2 pinned Angular environments: strict `ngc`, 242/242 specs, 134/134 strict-CSP renders; example app with two generated components |
| Real Penpot                           | 2.18.7: 37/37 (`20a6649`), 37/37 with the acceptance guide's setup (`6762006`); 2.20.0: 37/37 (`6762006`)                                     |
| Restart, lifecycle                    | Penpot restart passes, 50 open/close cycles (no frames left, heap stable), browser refresh and restart                                        |
| Offline                               | Browser-level offline pass; network-isolated run 27/27 + 27/27 with 0 egress packets (`20a6649`)                                              |
| Export fallback                       | Copy / Copy all / Copy settings; pop-up-blocked pass                                                                                          |
| No critical/high runtime findings     | Runtime has zero dependencies; audits 0 (toolchain, current env, example app)                                                                 |
| Accurate licensing                    | MIT (`LICENSE`), Generated Code Permission, inventory plus verified file evidence                                                             |
| Verified archives, reproducible       | Two builds and a fresh clone give identical `SHA256SUMS`; review-package checksums pass                                                       |
| Admin documentation                   | `docs/installation.md`, `docs/deployment.md`, `docs/offline-verification.md`                                                                  |

## Release freeze (final changes)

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
4. Merge into `main` and decide whether, and where, to publish.

## Artifacts

`npm ci && npm run release` at this branch's head rebuilds every artifact byte-identically; the procedure is in `docs/release-process.md`. The CI `package` job also uploads `release/` as a workflow artifact, kept for 90 days. **This repository is public**, so that artifact is publicly downloadable. It contains only material derived from the public source.

Runtime archive SHA-256 before the MIT licence change: `bd1b650f349430c0a444d56009817070310af43039de28f1c05bd020d953d607` (identical in the local build and in GitHub Actions). The licence change adds `LICENSE` to the archive and a banner to the bundles, so the checksum changes; the current value is in the release's `SHA256SUMS`. The checksums of every artifact are in `SHA256SUMS` inside the CI artifact `layercode-release`.
