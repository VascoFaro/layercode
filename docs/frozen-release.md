# Frozen-release strategy and maintenance

LayerCode is built so that an approved release can stay installed unchanged for a long time.

## What is frozen

Feature development is frozen at 1.0.0, including the optional interaction layer that the owner authorised after the first freeze (see `docs/development-status.md`). The next steps are independent local acceptance testing (`docs/local-acceptance-guide.md`) and organisational security review.

An approved release is the plugin directory (`manifest.json`, `plugin.js`, `ui.html`, `ui.css`, `ui.js`, `icon.*`, `VERSION`) hosted on an internal static server. It has no runtime dependency and makes no network request of its own, so nothing in it ages by itself. Verify a hosted copy at any time with `sha256sum -c SHA256SUMS` against the release checksums.

## What can still change around it

- **Penpot upgrades.** The plugin uses only the documented plugin API (`penpot.on`, `penpot.selection`, `penpot.ui`, shape properties). Event registration is wrapped (`listen()` in `src/penpot/plugin.ts`): an event the host rejects is skipped silently and the manual refresh button keeps working. Extraction errors become a notice in the panel (`src/penpot/extract.ts`). Other API calls are not individually guarded. Before a Penpot upgrade, run the acceptance suite against a test instance of the new version (`PENPOT_VERSION=<tag> integration/penpot/penpot.sh test`), or the site checklist in `docs/offline-verification.md`. The versions exercised so far are listed in `docs/penpot-compatibility.md`.
- **Angular releases.** Generated code is checked against two Angular majors (see `docs/angular-compatibility.md`). New majors are covered by running `npm run compat` against a new pinned environment; the plugin itself does not change.
- **Browser changes.** The inspector uses plain DOM and standard APIs; the clipboard and download paths have documented fallbacks.

## Minimal maintenance procedure

1. Do nothing while Penpot and Angular versions in use stay as approved.
2. Before a Penpot upgrade: run `PENPOT_VERSION=<tag> integration/penpot/penpot.sh test` against a test instance of the new version and read the report.
3. Before moving generated projects to a new Angular major: add a pinned compat environment, run `npm run compat`, and read `docs/angular-compatibility.md`.
4. Security fixes: only the build toolchain has dependencies. `npm audit` on the toolchain is part of `npm run validate`; a new release is cut only when a fix changes shipped files.
5. Rollback: re-point the hosting directory to the previous release folder and verify its checksums (see `docs/deployment.md`).

## Support boundary

There is no auto-update and no update check. A new version is an explicit, reviewable change of the hosted directory.
