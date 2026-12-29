# Changelog

## Unreleased

**Enterprise air-gapped readiness**

- Component mode (collections supplied through inputs) is now exercised end to end: every real-world fixture is compiled in component mode with functional interactions, and the generated specs refresh the input with `setInput` to check that selection never resurrects, ambiguous ids stay inert, removal acts on the rows selected at open, and filters drop vanished values.
- Adversarial regression tests (`tests/adversarial.test.ts`): hostile layer names and text, prototype-pollution keys in configuration, malformed and cyclic OpenAPI, oversized or deeply nested designs, repeated generation. No reproducible vulnerability was found.
- Installation guide: explicit version identification, upgrade and rollback steps for an isolated network.
- Documentation corrected: duplicate runtime ids are ambiguous (not selected), and the ownership policy for removed rows is stated.
- Real Penpot isolated acceptance re-run on the final generator (30/30 twice, 0 packets left the internal network); evidence in `docs/evidence/`.

**Final hardening before the security review**

- Selection is reconciled with the data: rows that leave the data leave the selection for good (they are not selected again when they return), and the selection change is announced once, only when something was dropped.
- Rows whose identifier is missing or shared with another row are ambiguous: they cannot be selected or removed (their checkbox is disabled), and the list exposes the ambiguous ids (`<list>AmbiguousKeys`).
- A confirmation dialog for "remove selected" acts on the rows selected when it opened. Rows selected, or data refreshed, while it is open never widen the removal.
- Summary cards with a caption, a value and a description are bound like two-element cards; the description is preserved. Cards a list cannot be tied to are reported once (`LC-INT-010`), not once per list.
- Generated pagination tests match the exported template: with design pagination they drive the list through its query and the design's Previous/Next, and never expect a page-size selector.
- Several collections on one board: each search input, pager and test is scoped to its own list; generated pagers are named "Pagination of <list>".
- New fixtures: `kpi-two-lists` (cards with descriptions, two independent collections) and `plain-large-list` (twelve rows, no Auto Layout, unusual characters). Both pass strict AOT, generated specs and fluid renders at 320, 768 and 1440 px.

**Stabilization: collection identity, counts and pagination**

- Selection and removal are keyed by the list's track key (the configured `trackBy` or the inferred unique `id` / `…Id` column), not by object reference. Refreshing the data with new objects that carry the same ids keeps the selection visible; selected rows the data no longer contains are dropped; removed rows stay hidden across refreshes; a pending confirmation never acts on a row that is no longer in the data. A list with no unique identifier keeps reference comparison and reports `LC-INT-009`.
- Pagination in the design (range text such as "Showing 1–4 of 4 devices", "Page 1 of 1", Previous, Next) is bound to the list instead of a second generated pager. Only the missing parts are generated.
- Overview cards whose caption is "Total …" or names exactly one value of one field, and whose number matches the sample rows, become derived counts. Other numeric cards keep their text and report `LC-INT-010`.
- New generated specs: refresh with new objects, removed rows after refresh, stale bulk removal, design pagination, derived counts.
- The compat harness renders fluid output at 320, 768 and 1440 px and fails on page overflow or clipped text. No fluid defects were reproduced; fixed mode is unchanged.
- Accessibility findings (`LC-A11Y-001` missing visible label, `LC-A11Y-005` contrast) are unchanged: they originate in the design, colours are never altered.

Real-world generator improvements, found by testing a self-hosted Penpot design with a strict Angular project on Windows. The public configuration schema and the supported Angular versions are unchanged.

**Dialogs and actions**

- Dialogs are matched to buttons by intent: the verb (add, create, edit, remove, delete, archive, confirm, cancel, reset, …) and the object (`device`, `user`, …) of the button, and of the dialog's name, title and confirm button. `Button/Add device` no longer opens `Dialog/Remove device`. Explicit associations still win: a button and a dialog with the same layer variant (`Button/Remove device` and `Dialog/Remove device`), or a toggle in `interactions.toggles`.
- Two dialogs that fit a button equally well are not chosen between: `LC-INT-008` reports the tie. A dialog no button opens is reported as `LC-INT-007`.
- Destructive actions (remove, delete, archive) only run after confirmation: the click records the pending action and opens the dialog; confirm runs it and emits; cancel drops it. Generated specs check both paths and that unrelated buttons never open the dialog.
- A toolbar "Remove" next to a selectable list removes the selected rows after confirmation and emits them as a typed `readonly T[]` event.

**Repeated rows**

- Rows that differ only in colour (alternating backgrounds, status colours, component variants such as `Row/Even` and `Row/Odd`, text widths that follow their content) become one typed model with `@for` (or `*ngFor`). Alternation becomes an `--odd` class bound to `$odd`; colours that follow a field value become `data-<field>` attributes with a typed lookup and one rule per value. Rows whose differences cannot be explained stay separate elements and are reported (`LC-REPEAT-003`).
- A unique `id` or `…Id` column is used as the `track` expression when `trackBy` is empty.

**Collections and filters**

- Reset clears the search and every filter; the design's own reset button is wired instead of adding a second one.
- An "All …" option is a selectable choice, not a disabled placeholder; its text comes from the design.
- A filter value that is no longer among the options is ignored by the query.
- Status and category options come from the values in the list (presentation: static options, `LC-SEM-006`; functional: computed options).

**Accessibility**

- Table context wins over names: cells of a table get `columnheader`, `rowheader` (an identifier or name column) and `cell`; a "Status" column is not a live region.
- Element ids are unique per component instance (`<id>--<n>`), and `for`/`aria-*` references follow them; a spec renders two instances and checks they share no id.
- A "Body" board with blocks inside is a `<div>`, not a `<p>` (Angular rejected the closing tag).

**Responsive output**

- With `responsive: "fluid"`: fixed widths become `width: 100%` with the design width as `max-width`; wide items in a row may shrink; toolbars and sections wrap; container heights become `min-height`; text wraps long values; images keep their aspect ratio; tables scroll horizontally and keep their column widths; dialogs stay within the screen and scroll. `responsive: "fixed"` is unchanged.

**Windows and tooling**

- `.gitattributes` checks text files out with LF everywhere.
- Archives are verified with an independent reader built on Node's zlib (`scripts/zip-archive.mjs`) instead of `unzip`, and the release builds them with a deterministic writer instead of `zip`. Scripts start npm and package commands through Node, so they need no `.cmd` shims.
- `engines` states the Node versions the toolchain supports (22.13+, 24, 26+), enforced by `engine-strict`; CI adds a Windows job.

**Tests**

- Seven real-world designs (`tests/realworld-fixtures.ts`): equipment dashboard, CRUD with separate add/edit/remove dialogs, searchable orders table, validated form, nested layout, status panel, long values and unusual names. Each is compiled, unit-tested and rendered under a strict CSP in every interaction mode, and with the fluid layout on a 360px screen.
- The test-only Penpot helper builds the equipment dashboard natively, and the Penpot end-to-end run checks the generated rows, roles and dialog wiring.

## 1.0.0 — not published

Technical release, licensed under the MIT License. Organisational approval and site acceptance are separate decisions (`docs/validation-results.md`).

**Licensing**

- LayerCode is licensed under the MIT License (`LICENSE`, `Copyright (c) 2026 Vasco Faro`); `package.json` declares `"license": "MIT"` and stays `"private": true`. This replaces the earlier Apache-2.0 recommendation.
- `GENERATED_CODE.md`: generated Angular output may be used in private, proprietary and commercial applications without attributing LayerCode.
- `LICENSE` ships in the runtime plugin archive; `LICENSE`, `GENERATED_CODE.md` and `THIRD_PARTY_NOTICES.md` ship in the source, security-review, deployment-docs and review packages. The bundled `plugin.js` and `ui.js` carry a one-line MIT banner. The SBOMs record MIT for LayerCode, and the release and inventory scripts fail if the declarations disagree.
- `docs/licensing-recommendation.md` became the decision record `docs/licensing.md`.

**Interactions**

- Optional interaction layer with three modes: presentation only (default; output unchanged), typed events and bindings, and a functional local example. See `docs/interactions.md`.
- Lists and tables: search (optional debounce), select / boolean / range / date-range filters, reset, sorting (header buttons with `aria-sort` or a sort select), paging with page sizes, single or multiple selection, expandable rows, row removal (behind a matching confirmation dialog), loading and empty states, all driven by one typed query. Bound lists support optional and nullable model fields.
- Native dropdowns (typed options, multiple, disabled, change events, model binding), dialogs (`showModal`, focus, Escape, typed confirm/cancel), toasts, alerts, loading and progress indicators, tooltips, tabs, accordions, collapsible sections, sidebar toggles, navigation, action menus, Reactive Forms validation and messages, submit state, reset, password visibility, date and file inputs.
- Every interaction generates specs; the compatibility harness compiles and runs all of them in both interactive modes on both pinned Angular toolchains.
- Emitter hardening: generated bindings must parse in a restricted expression grammar; event-handler attributes and bindings to `innerHTML`, `href`, `src`, `srcdoc`, `style` and similar targets are refused.
- Presentation output change: `Input/Date` becomes `type="date"`; `Input/File` / `Input/Upload` becomes `type="file"` without placeholder or form control.
- Inspector: **Interactions** tab (<kbd>Alt</kbd>+<kbd>6</kbd>). A labelled radio group selects the interaction mode; the interactions recognised in the selection are listed by group as checkboxes (disabled, with a note, in presentation mode; unavailable ones disabled with the reason). Toggles are stored in `interactions.toggles` only when they differ from the default and round-trip through settings import and export. A per-interaction "Preview" shows the line changes per generated file, and the footer shows how many interactions are applied.
- Example application: the Manage page hosts a generated stock manager and form (functional mode) connected to the store by handwritten glue; the browser check drives them with the real keyboard.

**Fixes**

- Inspector, Data panel: after an applied import or change, the panel is rebuilt synchronously, and the success message appears only together with the updated contract. Before, the message was written into the old panel and the rebuild was deferred, so it could show beside stale content (seen as an intermittent browser-test failure in CI).
- Acceptance tooling: `penpot.sh restart` restarts Penpot's backend before its frontend. A simultaneous restart could make Penpot 2.20's frontend exit.
- Generated mocks: paging fields (`total`, `pageSize`, `page`, …) agree with the mock rows. This includes fields nested in wrapper objects such as `meta`. Previously, three rows reported a total of 1.
- Downloads inside Penpot:
  - The plugin can only start a download through a pop-up, and it cannot confirm that one succeeded. Chromium returns a live window object even when it blocks new windows.
  - After every embedded download the plugin now names the **Copy** / **Copy all** fallback, and it reports a refused pop-up as "Nothing was saved".
- Plugin controller:
  - An update scheduled just before pausing live updates is dropped.
  - Children added to the selected board are observed after a save.
  - Message validation rejects non-finite selection counts.
- Determinism: import and finding order no longer depends on the browser locale. Code-unit ordering is used everywhere, and ESLint now bans `localeCompare`, `Math.random` and `Date.now` in `src/core` and enforces its layering.
- ZIP export:
  - Paths that differ only in case are rejected as duplicates.
  - Windows device names (`con`, `nul.txt`, …) and trailing dots are rejected.
  - A component named like a device name becomes `<name>-block`.

**Additions**

- **Copy all**, **Copy settings** and explicit export help as download fallbacks that need neither pop-ups nor permissions.
- `integration.apiConfigImport`: several generated components can share one `API_BASE_URL` token.
- The example application hosts a second generated component (a Reactive Forms sign-in) next to the list.
- Deployment:
  - Tested nginx configuration: `deploy/nginx`, with exact-origin CORS, `nosniff`, a CSP header with `frame-ancestors`, and GET/HEAD only.
  - IIS configuration: `deploy/iis`.
  - Installation guide for administrators, with no Node.js needed.
- Real-Penpot acceptance:
  - `integration/penpot/penpot.sh` with project-scoped start, stop and cleanup.
  - Grid, component, token and image scenarios.
  - 50 open/close cycles with heap and frame checks.
  - A multi-user pass, a pop-up-blocked pass, a reinstall pass and a Penpot-restart pass.
  - A network-isolated run on an internal Docker network, with an egress counter.
- `docs/offline-verification.md`, with four evidence levels and an administrator checklist.
- `docs/local-acceptance-guide.md`: Linux and Windows steps for a local self-hosted Penpot with networking disabled, clean browser profiles, two users, restricted pop-ups, server restarts and Angular compilation. Also `integration/penpot/docker-compose.airgap.yml`.
- Air-gap override for the Penpot frontend: `integration/penpot/airgap`.
- Licensing recommendation (since superseded by the MIT decision, `docs/licensing.md`).
- Consolidated review package `LayerCode-Review/` (`*-review-package.zip`). The deployment-docs zip now contains the server configurations.
- The licence inventory records file-level evidence for `@penpot/plugin-types` (MPL-2.0 text in the archive, verified integrity and hash). It fails if that evidence changes.

## 1.0.0-rc.1 — not published

Release candidate: at that time verification in a real Penpot covered version 2.18 only.

- Real-Penpot acceptance suite (`npm run penpot:e2e`) with a test-only helper plugin; results in `docs/penpot-compatibility.md`.
- Fix: downloads were silently dropped inside Penpot's plugin iframe (no `allow-downloads`); a sandbox-escaping pop-up is used when embedded.
- Fix: the theme parameter is also read from the URL fragment.
- Plugin keeps working when the host rejects some event registrations.
- Diagnostics tab: offline self-test on synthetic data, exportable report without design content.
- Code search in the viewer (`/`), view shortcuts (Alt+1..5).
- Runnable example application `examples/inventory-app` (separate package) with an automated check.
- Release: source zip, example-app zip, deployment-docs zip, build-environment SBOM, compat inventory, reproducibility record; `npm run repro`; licence inventory.
- Security review summary and frozen-release documents.

## 0.1.0-rc.3 — unreleased

- Typed row events (whole item or one property) and configurable row tracking.
- Data contract model; local OpenAPI 3.0/3.1 and Swagger 2.0 import (JSON and a strict YAML subset); sample-JSON inference; readonly model interfaces; existing-model import mappings.
- List bindings from repeated rows to contract models (controlled property paths).
- Optional container with loading, empty, error and retry states; generated HttpClient service; existing-service integration; deterministic mocks.
- Generation manifest with SHA-256 hashes in the report export.
- Data tab in the inspector; track-by setting.
- Benchmarks up to 2000 layers; release package adds example output and a security review pack.
- Documented, not verified: a reproducible local Penpot environment (image pulls were blocked while authoring).

## 0.1.0-rc.1 — unreleased

First release candidate.

- Versioned IR, validation and limits.
- Angular generator: NgModule (default) and standalone output, optional Reactive Forms, signals, control-flow blocks, design-token variables.
- Semantic classification, layout planning, repeated-sibling detection, component mappings.
- Quality inspector with stable rule identifiers.
- Penpot adapter and plugin controller (tested with a fake host only).
- Inspector UI with light/dark themes, settings import/export, copy and ZIP export.
- Offline build, CycloneDX SBOMs, SHA-256 checksums, CI workflow.
