# Frozen-release strategy and maintenance

LayerCode is built so that an approved release can stay installed unchanged for a long time.

## What is frozen

An approved release is the plugin directory (`manifest.json`, `plugin.js`, `ui.html`, `ui.css`, `ui.js`, `icon.*`, `VERSION`) hosted on an internal static server. It has no runtime dependency and makes no network request of its own, so nothing in it ages by itself. Verify a hosted copy at any time with `sha256sum -c SHA256SUMS` against the release checksums.

## What can still change around it

- **Penpot upgrades.** The plugin uses only the documented plugin API (`penpot.on`, `penpot.selection`, `penpot.ui`, shape properties). Every use is wrapped: an unsupported event, a missing property or a throwing call degrades to a notice or a finding instead of a crash (`src/penpot/plugin.ts`, `src/penpot/extract.ts`). After a Penpot upgrade run the acceptance suite (`npm run penpot:e2e`) or the manual checklist in `docs/penpot-compatibility.md`; only Penpot 2.18 has been exercised.
- **Angular releases.** Generated code is checked against two Angular majors (see `docs/angular-compatibility.md`). New majors are covered by running `npm run compat` against a new pinned environment; the plugin itself does not change.
- **Browser changes.** The inspector uses plain DOM and standard APIs; the clipboard and download paths have documented fallbacks.

## Minimal maintenance procedure

1. Do nothing while Penpot and Angular versions in use stay as approved.
2. Before a Penpot upgrade: run `npm run penpot:e2e` against a test instance of the new version and read the report.
3. Before moving generated projects to a new Angular major: add a pinned compat environment, run `npm run compat`, and read `docs/angular-compatibility.md`.
4. Security fixes: only the build toolchain has dependencies. `npm audit` on the toolchain is part of `npm run validate`; a new release is cut only when a fix changes shipped files.
5. Rollback: re-point the hosting directory to the previous release folder and verify its checksums (see `docs/deployment.md`).

## Support boundary

There is no auto-update and no update check. A new version is an explicit, reviewable change of the hosted directory.
