# Validation results

Every report states its version, commit, environment, date, result and limitations. Current results come first; older iterations are kept below as history. Raw machine reports of the real-Penpot runs are in `docs/evidence/`. Nothing here is simulated unless it says so.

## Unreleased: enterprise air-gapped readiness

Code commit `a4fe1b8` on branch `claude/enterprise-hardening`.

**Newly verified at this commit** (Linux, Chromium, Node 22):

- `REQUIRE_BROWSER=1 npm run validate`: **pass**. 797 unit, snapshot, security, adversarial and browser tests; coverage thresholds met; strict AOT compile and generated Jasmine specs in both pinned Angular environments (4,746 specs per environment, 0 failures, 0 network requests), now including every real-world fixture in **component mode**; strict-CSP renders; fluid renders at 320, 768 and 1440 px; licence inventory; example app; `verify:dist`; three `npm audit` runs.
- **Real Penpot 2.18.7, network-isolated** (`penpot.sh isolated-test`, code `8418f69`; the only uncommitted difference was `docs/installation.md`): **30 of 30 passed**, then **30 of 30 after restarting Penpot** (new browser, accounts, reinstall). Both passes ran on an internal Docker network (`internal=true`): external DNS did not resolve, a direct connection to a public address failed with ENETUNREACH, and **0 packets** tried to leave the network (counting rule on `DOCKER-USER`). Only traffic to Penpot and the plugin host was seen. Reports: `docs/evidence/penpot-2.18-isolated-enterprise.json`, `...-after-restart-enterprise.json`, `...-network.txt`.
- `npm run release` from a clean tree: **pass**. Plugin archive SHA-256 `b610f29bc9eeb2c0efc188f5e554a35d113387579e6890cbc8944b047e6cf126` (539,576 bytes); runtime folder `dist/` is 537375 bytes in 8 files (`ui.js` 499,750). Security-review archive SHA-256 `69e04a34695f99d50da05ff628fd1a28bad00161e329e4d3c76ca9e1b306fc29`.
- **Performance** (`npm run bench`, median of 7, 4 vCPU Xeon 2.3 GHz, Node 22): 2,000 identical rows generate in 4.6 ms and export in 0.2 ms; 2,000 distinct rows in 19 ms and 0.6 ms (output 123,000 characters). Scaling is sub-quadratic; tests assert output size ratios and a generous 5 s bound, not tight timings. Extraction time and memory were not measured here (the adapter runs only inside Penpot); designs over the node and depth limits are rejected before generation.

**Not re-run:** Penpot 2.20.0 host mode and Windows (CI only). The Penpot run served `dist/` built from the same tree, not the unpacked release zip; the zip contents are the same files. **Not claimed:** acceptance on a real enterprise network, other browsers, formal certification.

## Merged: final hardening before the security review

Code commit `e15a2a7` on branch `claude/final-hardening` (after the merged stabilization PR). Changes: selection reconciliation, ambiguous identifiers, removal snapshot, caption/value/description cards, per-list pagination and search tests, two new fixtures (`kpi-two-lists`, `plain-large-list`).

**Newly verified at this commit** (Linux, Chromium, Node 22):

- `REQUIRE_BROWSER=1 npm run validate`: **pass**. 782 unit, snapshot, security and browser tests; coverage thresholds met; strict AOT compile and the generated Jasmine specs for every fixture × mode in both pinned Angular environments (3,836 specs per environment, 0 failures, 0 network requests); strict-CSP renders; fluid renders at 320, 768 and 1440 px without page overflow or clipped text; licence inventory, example app build and behaviour, `verify:dist`, three `npm audit` runs.
- `npm run release` from a clean tree: **pass**. 12 artefacts and `SHA256SUMS` in `release/`; plugin archive SHA-256 `10d76d428f5327a793b70c1a46050fd876cea866f1c9a638f5590a058538a069`; security-review archive `0d38b49820b5f3fad2c60ee75d911d8f03c3bf39f9eeff6556221f45ca6faaea`. SBOMs and the compat inventory are in the same folder.

**Not re-run, previous evidence only:** the real Penpot runs (host 40/40 on 2.18.7 and 2.20.0, isolated 30/30 twice with 0 egress packets, listed above) were not repeated here because they need the Docker-based Penpot stack. The plugin adapter, manifest and permissions are unchanged since those runs; only the generator's collection layer changed, so they remain valid for the plugin itself but do not cover the new generator output.

**Limitations:** Windows is covered by the CI job, not re-run locally. Fluid is checked in Chromium container widths, not on devices. Penpot is exercised in CI only through a fake host.

## Merged: real-world generator improvements

Changes since 1.0.0 (`1e6b9d5` on `main`) on branch `claude/wizardly-maxwell-8224f0`, not merged: dialog intent matching, repeated rows with colour variants, collection and filter state, table roles, per-instance element ids, fluid layout, real-world fixtures, Windows support. The generator changed, so the runs below replace the 1.0.0 runtime evidence for this branch. Nothing below is simulated.

The reported Windows project and its self-hosted Penpot design were not available here. The defects were reproduced with a synthetic equipment dashboard of the same shape (`tests/realworld-fixtures.ts`) and with the same design built natively in Penpot by the test-only helper plugin.

### Static checks, unit, snapshot and browser tests, generated Angular code

- **Command:** `REQUIRE_BROWSER=1 npm run validate`
- **Commit:** `d486d3b`. The working tree also held the new evidence files below and an edit to `docs/reproducibility.md` (committed as `06b7347`).
- **Environment:** development container, Linux, Node 22.24.0, Chromium 159 (`/opt/pw-browsers`).
- **Date:** 2026-12-28.

| Check                                                  | Result                                                                                                                                                                                                                                                |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| typecheck, lint, format                                | pass                                                                                                                                                                                                                                                  |
| Tests with coverage                                    | **768 tests in 25 files passed**, including the Chromium UI tests. Coverage: statements 92.43%, branches 84.51%, functions 95.74%, lines 94.42% (thresholds 90/80/90/90, unchanged).                                                                  |
| Generated Angular code, baseline environment (18.2.14) | **476 cases**: Sass, strict `ngc`, **2738/2738** generated specs, **476/476** strict-CSP renders, 0 network requests. Includes the seven real-world designs in presentation, events and functional mode, and with the fluid layout on a 360px screen. |
| Generated Angular code, current environment (22.3.4)   | same: 476 cases, 2738/2738 specs, 476/476 renders, 0 network requests                                                                                                                                                                                 |
| Default (major 18) output on the current environment   | same                                                                                                                                                                                                                                                  |
| Example application                                    | generated files in sync; production build; **26 behaviour checks pass** in Chromium; no console errors, no non-local requests                                                                                                                         |
| Licence inventory                                      | up to date                                                                                                                                                                                                                                            |
| build, `verify:dist`                                   | pass: 8 files, permissions `["content:read"]`                                                                                                                                                                                                         |
| `npm audit`                                            | toolchain 0, current Angular environment 0, example application 0                                                                                                                                                                                     |

Regression evidence for the fluid layout: with the new 360px render check but the previous generator (`src/core/layout.ts` and `src/core/build.ts` reverted), **all 36 fluid cases failed**: the content was wider than the screen by 36 to 640px. With the change, all pass.

### Windows

| Check                                                                                        | Result                                                                                                                                       |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| CI job "Windows" (`windows-latest`, Node 22), run 52295169397, commit `d486d3b`              | pass: `npm ci`, typecheck, format, **743 tests passed**, 25 skipped (the Chromium UI tests; no browser on that runner), build, `verify:dist` |
| `dist/` built on Windows (CI log of that job) against `dist/` built on Linux (the run above) | **all 8 files byte-identical** (SHA-256)                                                                                                     |
| `npm ci` with Node 20.18.0 (`engine-strict`)                                                 | refused: "Unsupported engine … Required: ^22.13.0 \|\| ^24.0.0 \|\| >=26.0.0"                                                                |

Not verified on Windows: the Angular compatibility harness, the browser tests, the example application check, `npm run release` and the Penpot acceptance run. They run on Linux only.

### Real Penpot

The helper plugin builds the equipment dashboard natively (`realworld`). The host-mode run checks two new scenarios:

- the rows become a typed `@for` list tracked by `deviceId`, with table roles, the odd-row class and status variants, and no live region in a cell;
- in functional mode "Add device" emits its own event and never opens a dialog, while "Remove device" asks for confirmation in a native dialog.

The isolated runs build the dashboard too. Chromium 159, Linux container, Docker Compose. Times are as recorded in the reports.

| Run                                                                             | Commit                       | Penpot | Report time (UTC) | Result                                                                                     | Report                                                               |
| ------------------------------------------------------------------------------- | ---------------------------- | ------ | ----------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| Host mode, before the row-header fix                                            | `713d7e3` (+ docs edits)     | 2.18.7 | 2026-12-28 12:23  | 39 of 40: **no `rowheader`** (Penpot lists children in stacking order); fixed in `a192bb4` | `docs/evidence/penpot-2.18-host-realworld-before-rowheader-fix.json` |
| Host mode: `penpot.sh test`                                                     | `d486d3b`                    | 2.18.7 | 2026-12-28 12:29  | **40 of 40 passed**                                                                        | `docs/evidence/penpot-2.18-host-realworld.json`                      |
| Network-isolated: `penpot.sh isolated-test`, first pass                         | `d486d3b` (+ evidence files) | 2.18.7 | 2026-12-28 12:35  | **30 of 30 passed**; 0 packets tried to leave                                              | `docs/evidence/penpot-2.18-isolated-realworld.json`                  |
| Network-isolated, second pass after restarting Penpot (new accounts, reinstall) | `d486d3b` (+ evidence files) | 2.18.7 | 2026-12-28 12:38  | **30 of 30 passed**                                                                        | `docs/evidence/penpot-2.18-isolated-after-restart-realworld.json`    |
| Host mode: `penpot.sh test`                                                     | `d486d3b` (+ evidence files) | 2.20.0 | 2026-12-28 12:41  | **40 of 40 passed**                                                                        | `docs/evidence/penpot-2.20.0-host-realworld.json`                    |

"+ evidence files" means the run's working tree held untracked copies of earlier reports in `docs/evidence/`; the code was exactly `d486d3b`. The isolation probe and the egress counter are in `docs/evidence/penpot-2.18-isolated-realworld-network.txt`.

### Release package

- **Command:** `npm run release`, commit `06b7347`, clean tree, after `npm ci`.
- **Result:** pass. The plugin archive was read back with the independent reader (entries, CRC-32, `LICENSE` byte for byte). Info-ZIP's `unzip -t` also finds no errors in any of the seven archives. Clean-clone reproducibility: **8 of 8 files identical**.
- **Determinism:** a second full `npm run release` produced **identical checksums for all 12 lines of `SHA256SUMS`**. Archives now use stored entries from `scripts/zip-archive.mjs` instead of Info-ZIP, so their checksums differ from the 1.0.0 package.
- Plugin archive SHA-256: `d76d4650f874aadd9049d3c8df9433824b4bfb22ebd51ee9d52fb011a93b286f`.

**Limitations:** Chromium only. Angular environments pinned to 18.2.14 and 22.3.4. The reported Windows design was reproduced synthetically, not re-run. Responsive behaviour is verified on a 360px host for the seven real-world designs, not on real devices.

## 1.0.0 (released, superseded on this branch): MIT licence and interaction layer

This section replaces the evidence below for everything the runtime does: the MIT licence banner and the interaction layer changed the runtime, so none of the earlier runtime evidence is reused.

### Static checks, unit, snapshot and browser tests, generated Angular code

- **Command:** `REQUIRE_BROWSER=1 npm run validate`
- **Version / commit:** 1.0.0. The run used the code of `04216c5`, with the documentation of `37458fd` in the working tree. `37458fd` changes documentation and the real-Penpot test script only.
- **Environment:** development container, Linux, Node 22.24.0, Chromium 159 (`/opt/pw-browsers`).
- **Date:** 2026-12-24.

| Check                                                  | Result                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| typecheck, lint, format                                | pass                                                                                                                                                                                                                                                                                             |
| Tests with coverage                                    | **723 tests in 24 files passed**, including the Chromium UI tests and the new Interactions tab tests. Coverage: statements 91.92%, branches 83.97%, functions 95.60%, lines 93.87% (thresholds 90/80/90/90, unchanged; slightly lower than before because the interaction layer is large).       |
| Generated Angular code, baseline environment (18.2.14) | 308 cases: Sass, strict `ngc`, 1040/1040 generated specs, 308/308 strict-CSP renders, 0 network requests. The cases include every fixture in functional mode and the interaction fixtures in events and functional mode.                                                                         |
| Generated Angular code, current environment (22.3.4)   | same: 308 cases, 1040/1040 specs, 308/308 renders, 0 network requests                                                                                                                                                                                                                            |
| Default (major 18) output on the current environment   | same                                                                                                                                                                                                                                                                                             |
| Example application                                    | 18 generated files in sync; production build; **26 behaviour checks pass** in Chromium: loading, search, empty state, filters, reset, header sort, paging, selection, confirmation dialog (focus, Escape, confirm), toast, form validation and submit. No console errors, no non-local requests. |
| Licence inventory                                      | up to date                                                                                                                                                                                                                                                                                       |
| build, `verify:dist`                                   | pass: 8 files, permissions `["content:read"]`                                                                                                                                                                                                                                                    |
| `npm audit`                                            | toolchain 0, current Angular environment 0, example application 0                                                                                                                                                                                                                                |

**Limitations:** Chromium only. The two Angular environments are pinned; other majors are inferred. Interaction behaviour is checked by the generated specs, the unit tests and the example application, not in a real Angular application from a third party.

### Real Penpot

The host-mode scenario list now includes **"Interactions tab: functional mode makes the list searchable and paged"**: in the real plugin, it switches the Interactions mode to functional, finds pagination in the generated template, and switches back. The isolated runs include it too. Chromium 159, Linux container, Docker Compose, the image digests in `docs/penpot-compatibility.md`.

| Run                                                                                                    | Commit    | Penpot | Date (UTC)       | Result                                       | Report                                                               |
| ------------------------------------------------------------------------------------------------------ | --------- | ------ | ---------------- | -------------------------------------------- | -------------------------------------------------------------------- |
| Host mode: `penpot.sh test`                                                                            | `37458fd` | 2.18.7 | 2026-12-24 09:23 | **38 of 38 passed**                          | `docs/evidence/penpot-2.18-host-interactions.json`                   |
| Network-isolated: `penpot.sh isolated-test`, first pass                                                | `37458fd` | 2.18.7 | 2026-12-24 09:30 | **28 of 28 passed**; 0 non-internal requests | `docs/evidence/penpot-2.18-isolated-interactions.json`               |
| Network-isolated, second pass after restarting Penpot's backend and frontend (new accounts, reinstall) | `37458fd` | 2.18.7 | 2026-12-24 09:34 | **28 of 28 passed**; 0 non-internal requests | `docs/evidence/penpot-2.18-isolated-after-restart-interactions.json` |
| Host mode: `penpot.sh test`                                                                            | `37458fd` | 2.20.0 | 2026-12-24 09:37 | **38 of 38 passed**                          | `docs/evidence/penpot-2.20.0-host-interactions.json`                 |

Observations:

- **Open/close cycles:** no plugin frame left in any run. Heap: 2.18 host 125.6 → 127.0 MiB (50 cycles), 2.18 isolated 125.5 → 127.1 MiB (50), after restart 125.3 → 125.6 MiB (5), 2.20 190.7 → 191.3 MiB (50).
- **Isolation:** before the run, external DNS did not resolve and a direct connection failed (`ENETUNREACH`). The egress counter recorded **0 packets** leaving the network. The plugin host logged 446 requests, all for the seven runtime files, none with an error status (`docs/evidence/penpot-2.18-isolated-interactions-network.txt`, which also holds the probe and counter output).
- **Permission prompt:** "Read the content of files that users have access to" only.

**Limitations:** as before: Chromium only, one container host, synthetic designs, no evidence in the deploying organisation's own environment.

### Release package

- **Command:** `npm run release`, after `npm ci`.
- **Version / commit:** 1.0.0 at `37458fd`. Later commits that touch only documentation change the documentation archives, not the runtime archive.
- **Date:** 2026-12-24.

**Results:**

- **Runtime archive** `layercode-1.0.0-plugin.zip`: the 8 runtime files plus `LICENSE`, fixed timestamps, 480,613 bytes uncompressed (127,786 bytes compressed). No development dependencies, source maps, credentials or temporary files. **SHA-256 `97cf47b361faedc49f3f913316ea0be1e271578f6f3ce6a4f50ce1e6fa76ed49`.**
- **Runtime bundle reproducibility** (`npm run repro`, inside the release): 8 of 8 files identical between the working tree and a fresh clone built after `npm ci`.
- **Whole-package reproducibility** (`LAYERCODE_SKIP_REPRO=1` on both sides):
  - Two consecutive release builds produced identical `SHA256SUMS`.
  - A release built in a fresh clone of `37458fd` after `npm ci` produced the same `SHA256SUMS` as the working tree.
- **Defect in the procedure, found again:** a first comparison differed in the build-environment SBOM, and so in the review package that contains it. The working tree's `node_modules` came from an older install that lacked some integrity and development fields. After `npm ci` in the working tree, every checksum matched. Build releases after `npm ci`, as `docs/release-process.md` says.
- `sha256sum -c SHA256SUMS` passes in `release/`.

**Limitations:** one OS, one Node version, one npm version.

### Independent review of the interaction layer

A separate reviewing agent reviewed the interaction layer read-only: generated-code correctness, template safety, determinism and accessibility. Eight findings were fixed with regression tests (`04216c5`):

- rows or fields named like browser globals made generation throw;
- menus lacked keyboard focus handling;
- the sort spec used the wrong field;
- a removal could be confirmed by an unrelated dialog;
- reset did not clear a pending debounced search;
- radio groups shared one name across component instances;
- removing rows could leave the page past the end;
- prototype keys and colliding generated names were accepted in the configuration.

The review found no way to turn design text or configuration into an executable expression. Presentation-mode output is unchanged, except the intentional `Input/Date` and `Input/File` markup documented in `docs/code-generation.md`.

## 1.0.0 release freeze, before the MIT licence and the interaction layer (superseded)

The evidence below was produced at `20a6649` and `6762006`. The runtime has changed since then, so it is kept only as a record.

### Static checks, unit, snapshot and browser tests, generated Angular code

- **Command:** `REQUIRE_BROWSER=1 npm run validate`
- **Version / commit:** 1.0.0, commit `6762006` (clean tree). The later commits touch only documentation and evidence files.
- **Environment:** development container, Linux, Node 22.24.0, Chromium 159 (`/opt/pw-browsers`).
- **Date:** 2026-12-23.

| Check                                                                      | Result                                                                                                                                                                              |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| typecheck, lint (including the new determinism and layering rules), format | pass                                                                                                                                                                                |
| Tests with coverage                                                        | **368 tests in 21 files passed**, including 20 Chromium UI tests. Coverage: statements 92.13%, branches 85.01%, functions 95.84%, lines 94.78% (thresholds 90/80/90/90, unchanged). |
| Generated Angular code, baseline environment                               | 134 cases: Sass, strict `ngc`, 242/242 generated specs, 134/134 strict-CSP renders, 0 network requests                                                                              |
| Generated Angular code, current environment                                | same: 134 cases, 242/242 specs, 134/134 renders, 0 network requests                                                                                                                 |
| Default output on the current environment                                  | same                                                                                                                                                                                |
| Example application                                                        | generated files in sync; production build; 18 behaviour checks pass in Chromium (including the second generated component), no console errors, no non-local requests                |
| Licence inventory                                                          | up to date. `@penpot/plugin-types` evidence (archive integrity and licence-file hash) verified.                                                                                     |
| build, `verify:dist`                                                       | pass: 8 files, permissions `["content:read"]`                                                                                                                                       |
| `npm audit`                                                                | toolchain 0, current Angular environment 0, example application 0. The baseline environment has 8 known advisories and is not shipped (`docs/security-review-summary.md`, R4).      |

**Limitations:** Chromium only. The two Angular environments are pinned; other majors are inferred.

### Real Penpot

See `docs/penpot-compatibility.md` for what each scenario checks, and `docs/offline-verification.md` for the evidence levels.

All runs used Chromium 159 (headless, through Playwright), on a Linux development container with Docker Compose. The image digests are in `docs/penpot-compatibility.md`.

| Run                                                                                                                                                                                                             | Version / commit  | Penpot | Date (UTC)       | Result                                       | Report                                                  |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | ------ | ---------------- | -------------------------------------------- | ------------------------------------------------------- |
| Host mode: `penpot.sh test` (main, multi-user, pop-up-blocked, browser-level offline with reinstall, Penpot restart)                                                                                            | 1.0.0 / `20a6649` | 2.18.7 | 2026-12-23 13:14 | **37 of 37 passed**                          | `docs/evidence/penpot-2.18-host.json`                   |
| Network-isolated: `penpot.sh isolated-test`, first pass (main, multi-user, pop-up-blocked)                                                                                                                      | 1.0.0 / `20a6649` | 2.18.7 | 2026-12-23 13:07 | **27 of 27 passed**; 0 non-internal requests | `docs/evidence/penpot-2.18-isolated.json`               |
| Network-isolated, second pass after restarting Penpot's backend and frontend (new accounts, new browser, reinstall; 5 cycles)                                                                                   | 1.0.0 / `20a6649` | 2.18.7 | 2026-12-23 13:11 | **27 of 27 passed**; 0 non-internal requests | `docs/evidence/penpot-2.18-isolated-after-restart.json` |
| Host mode: `penpot.sh test`                                                                                                                                                                                     | 1.0.0 / `6762006` | 2.20.0 | 2026-12-23 13:42 | **37 of 37 passed**                          | `docs/evidence/penpot-2.20.0-host.json`                 |
| Local acceptance guide setup (Linux): Penpot started with the air-gap override, plugin host is the guide's `nginx` container serving the unpacked release archive; then `penpot.sh test` against it (10 cycles) | 1.0.0 / `6762006` | 2.18.7 | 2026-12-23 13:52 | **37 of 37 passed**                          | `docs/evidence/penpot-2.18-guide-setup.json`            |

The `20a6649` runs predate only the restart-order change in `6762006`, which touches test tooling (`penpot.sh`), not the runtime: the runtime archive hash is identical for both commits.

Selected observations:

- **50 open/close cycles:** no plugin frame left in any run. Heap change: 2.18 host 125.4 → 126.8 MiB, 2.18 isolated 125.4 → 126.9 MiB, 2.20 190.9 → 191.6 MiB (guide setup, 10 cycles: 125.4 → 125.9 MiB). After the cycles there is exactly one update per selection change.
- **Network:** the plugin host received requests only for the seven runtime files. In the isolated runs, nginx logged 448 requests, all for those files, none with an error status.
  - **External:** no external request was made by the plugin or by Penpot in any pass.
  - **Before the isolated run:** external DNS did not resolve and a direct connection failed (`ENETUNREACH`).
  - **Egress counter:** **0 packets** tried to leave the network.
  - **Server side:** Penpot's logs show only the expected connection-refused lines while the backend restarted.
- **Pop-up blocker on, new windows blocked:** Chromium still let the click-initiated download pop-ups through; 2 downloads arrived. The plugin showed the copy-fallback note, and Copy all produced every file.
- **Permission prompt:** "Read the content of files that users have access to" only.

**Penpot 2.20.0 restart defect (test tooling):** restarting the backend and frontend together could make 2.20's frontend nginx exit with `host not found in upstream "penpot-backend"`, which failed the restart scenario twice (33 of 37). `penpot.sh` now restarts the backend first and the frontend after it (`6762006`); the rerun passed 37 of 37. The plugin was not involved.

**Limitations:**

- Chromium only, and one container host.
- Synthetic designs built by the helper plugin, not organisation designs.
- No evidence at level 4 (the deploying organisation's own environment).
- Penpot behaviour beyond the scenarios was not examined.

### Release package

- **Command:** `npm run release`
- **Version / commit:** 1.0.0, from the final release-freeze commit (the release records it in `layercode-1.0.0-reproducibility.txt`); whole-package reproducibility was first shown at `3d4713a`.
- **Environment:** the same container, Node 22.24.0.
- **Date:** 2026-12-23.

**Results:**

- **Runtime archive** `layercode-1.0.0-plugin.zip`: exactly the 8 runtime files with fixed timestamps, 316,280 bytes uncompressed. It contains no development dependencies, source maps, credentials or temporary files. SHA-256 `bd1b650f349430c0a444d56009817070310af43039de28f1c05bd020d953d607`. GitHub Actions built the same archive with the same hash (run `51339475073`, commit `20a6649`).
  - This hash depends only on the runtime files and the version, so documentation-only commits do not change it.
- **Runtime bundle reproducibility** (`npm run repro`, also run inside the release): 8 of 8 files identical between the working tree and a fresh clone built after `npm ci`.
- **Whole-package reproducibility:**
  - Two consecutive release builds produced identical `SHA256SUMS` for every artifact.
  - A complete release built in an independent fresh clone (`npm ci`) produced checksums identical to the working tree's.
  - Both comparisons use `LAYERCODE_SKIP_REPRO=1` on both sides, because the review package contains the reproducibility record.
- **Defects found and fixed while verifying:**
  - The example-application archive carried the build time, because a tree object was archived. It is now pinned to the commit time.
  - The build-environment SBOM reflects the installed `node_modules`: an older install lacked some integrity fields. Build releases after `npm ci`.
- **Review package:** `LayerCode-Review/` contains `START-HERE.md`, `runtime/`, `source/`, `documentation/`, `security/`, `licenses/`, `sbom/`, `validation/`, `deployment/` and `checksums/`. `sha256sum -c checksums/SHA256SUMS` passes inside the unpacked folder, and the runtime archive inside is identical to the release's.
- **Deployment-docs archive:** contains `deploy/nginx`, `deploy/iis` and the Penpot air-gap override.

**Limitations:** reproducibility was shown on one OS, one Node version and one npm version. Archives built with other tool versions may differ.

### Independent audit

A separate reviewing agent audited the tree read-only from six perspectives: Angular developer, frontend architect, security engineer, Penpot plugin maintainer, system administrator and maintainer.

**Fixed, with regression tests where applicable:**

- Nested paging totals in mocks.
- Locale-dependent sorting (now lint-enforced).
- Two plugin-controller lifecycle gaps.
- Message count validation.
- ZIP case and Windows-name rules.
- Missing `frame-ancestors`.
- The isolated run's host-rule handling, and an isolation probe that could not fail.
- Missing server configurations in the deployment-docs archive.
- A missing offline-verification document.
- Stale and contradictory README and documentation claims.
- A real person's name in a fixture.

**Classified, not fixed** (`docs/known-limitations.md`):

- Native table markup and per-row accessible names in generated output.
- Nested `<main>` in screen mode.
- Dialog labelling.
- Repeated heading levels.
- Long derived ids.
- Placeholder images.

## History

Older iterations, kept unchanged as a record. Statements in them describe the state at that time.

### 0.1.0-rc.2

Results of `REQUIRE_BROWSER=1 npm run validate` in the development container (Node 22.24.0, Linux, system Chromium) for version 0.1.0-rc.2. Nothing below is simulated unless listed under "Simulated or not verified".

| Check                                                               | Result                                                                                                                                                                            |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck` (TypeScript 5.9.3, strict)                      | pass                                                                                                                                                                              |
| `npm run lint`                                                      | pass                                                                                                                                                                              |
| `npm run format`                                                    | pass                                                                                                                                                                              |
| `npm run test:coverage`                                             | 287 tests passed in 14 files, including 14 Chromium E2E tests of the plugin UI. Coverage: statements 96.57%, branches 90%, functions 97.34%, lines 98.2% (thresholds 90/80/90/90) |
| `npm run compat` (Angular 18.2.14)                                  | 110 cases: Sass pass, strict `ngc` pass, 152/152 generated specs pass in Chromium, 110/110 components render under a CSP without eval, 0 network requests                         |
| `npm run compat:current` (Angular 22.3.4)                           | same: 110 cases, 152/152 specs, 110/110 strict renders, 0 network requests                                                                                                        |
| `npm run compat:portable` (default-target output on Angular 22.3.4) | same: 110 cases, 152/152 specs, 110/110 strict renders                                                                                                                            |
| `npm run build` + `verify:dist`                                     | pass; `dist/` holds exactly 8 files; permissions `["content:read"]`; no forbidden patterns or remote references                                                                   |
| `npm audit` (root toolchain)                                        | 0 vulnerabilities                                                                                                                                                                 |
| `npm audit` in `compat/angular-current`                             | 0 vulnerabilities                                                                                                                                                                 |
| `npm run release`                                                   | plugin zip, source archive, CycloneDX SBOMs and `SHA256SUMS`; the runtime SBOM lists no components                                                                                |

### Continuous integration

The GitHub Actions workflow has run on GitHub. For commit `53423ca` on `main`, all 8 jobs passed: typecheck/lint/format, unit and snapshot tests with coverage, browser tests (Google Chrome on the runner), the three generated-Angular-code jobs (baseline, current, default output on current), dependency audit, and the release-candidate package. The baseline environment's audit step is advisory (see below). An earlier run failed in the browser tests because one test read asynchronous `postMessage` traffic too early; the test now waits for delivery.

### Detection evidence

- The strict-render check found a real template injection on its first run: hostile design text was evaluated by the generated component (CSP `unsafe-eval` violation inside the component template). Fixed; the same check now compares the hostile text in the DOM character for character.
- An independent review fuzzed the template escapers with 20,000 random and 37 hand-written strings through Angular's own template parser (both versions) and confirmed that only plain text and string-literal interpolations or bindings come out. It also reported three non-security bugs (type names clashing with Angular imports, mapped outputs clashing with members, a named token rebinding a colour variable), all fixed with regression tests.
- `ngc` was shown to fail on an injected invalid binding, so the compile step does detect template errors.

### Known audit findings

`npm audit` in `compat/angular` (Angular 18 baseline test harness, never shipped) reports 8 advisories (1 low, 4 moderate, 3 high) in Angular 18 packages and `@babel/core` that are fixed only in later majors. See dependency-policy.md.

### Simulated or not verified (at 0.1.0-rc.2; superseded by the real-Penpot runs above)

- Penpot itself: simulated by a fake host in `tests/plugin.test.ts`; screenshots are in preview mode. The manual procedure in testing.md has not been performed.
- Angular majors 19–21 were not compiled separately.

### M17-M22 evidence

- 299 unit tests pass; eslint, prettier and tsc are clean.
- `compat` on Angular 18.2 and 22.3: 122 cases, 170 specs, 122 strict renders each pass, 0 network requests. The cases include contract-bound lists with `models.ts`.
- Real Penpot: **not verified**. An isolated Penpot could not be started because container image pulls were refused (Docker Hub rate limit; mirror host blocked by the network policy).

### Final run for 0.1.0-rc.3

`REQUIRE_BROWSER=1 npm run validate`: typecheck, lint, format, tests with coverage (338 tests including 15 browser tests; statements 92.09%, branches 84.98%), compat on both Angular environments (134 cases, 242 specs, 134 strict renders each, 0 network requests), default output on the current environment, build, verify:dist and both npm audits all pass. The `--major 18` run on the current environment also passes. Coverage is lower than the previous candidate because the new UI panel and integration emitters are covered mainly by compat and browser tests.

### Final completion iteration (1.0.0-rc.1)

Real Penpot 2.18 (self-hosted with `integration/penpot/docker-compose.yml`, headless Chromium through Playwright), `npm run penpot:e2e`: 14 scenarios online and 14 offline (every non-local request aborted), all passing in the final run. The first runs found and led to the fix of the download defect (see `docs/penpot-compatibility.md`). **Real vs simulated:** these runs use a real Penpot and a real plugin iframe; the "offline" pass simulates a machine without Internet at the browser level and is not a test of an air-gapped network. Not verified: other Penpot versions, Penpot restart, listener clean-up, real designs beyond the synthetic one.

Example application (`examples/inventory-app`, Angular CLI with strict templates, AOT production build) built and driven in Chromium by `npm run example:check`: 17 checks pass (navigation, generated container with mock service, search, status filter, pagination, form validation, add, confirm dialog, remove, no console errors, no non-local requests). Its dependency audit reports 0 vulnerabilities.

Reproducibility: `npm run repro` compared 8 of 8 `dist/` files between the working tree and a fresh clone built after `npm ci`: identical.

Full `REQUIRE_BROWSER=1 npm run validate` on the final tree: all 15 steps pass.

- Tests: 350 in 21 files, including 17 Chromium UI tests. Coverage: statements 92.11%, branches 84.84%, functions 95.83%, lines 94.76% (thresholds 90/80/90/90 unchanged).
- Generated Angular code on both pinned environments and the default output on the current one: 134 cases, 242 specs and 134 strict renders each, all passing.
- Generated example files in sync, licence inventory up to date, build, `verify:dist`, and three `npm audit` runs (toolchain, current compatibility environment, example application): 0 vulnerabilities. The baseline compatibility environment keeps its known advisories and is not audited in this chain.
- Example application build and behaviour check: pass.
- The last real-Penpot run (`npm run penpot:e2e`, Penpot 2.18) on the final bundle: 28 of 28 passed (14 online, 14 with non-local requests blocked), after the independent review fixes.

Independent review (a separate reviewing agent, read-only) reported search, shortcut, download-fallback, documentation and example-application findings. All confirmed ones were fixed: Shift+Enter start position, gutter text in search, Alt+digit on layouts where Option changes the character, an unguarded popup document access, overclaims in the security summary and frozen-release documents, stale version text, the example overview's inert removal, and form and dialog accessibility. Not addressed: the generated mock reports a total of 1 for three rows (sample value from the generator), the popup download route is exercised only by the opt-in real-Penpot run, and `npm run validate` skips the example check when its dependencies are not installed.
