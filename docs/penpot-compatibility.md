# Penpot compatibility and real-instance verification

## Verification status

Real-instance results come from `npm run penpot:e2e`, which drives a **real Penpot 2.18** (self-hosted with `integration/penpot/docker-compose.yml`) in headless Chromium through Playwright. The report of the last run is written to `coverage/penpot-e2e-report.json` (not committed). Everything not listed as verified below is untested in a real instance.

| Claim                                                           | Status                                                                               |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Adapter logic against a fake host                               | verified (unit tests, `tests/plugin.test.ts`, `tests/extract.test.ts`) – simulated   |
| UI in a real Chromium page with a fake host                     | verified (E2E tests) – simulated host                                                |
| Install from manifest URL, permission prompt, icon              | **verified in real Penpot 2.18** (prompt lists only "Read the content of files")     |
| Plugin window opens and runs                                    | **verified in real Penpot 2.18**                                                     |
| Selecting a board generates code; repeated rows become a list   | **verified in real Penpot 2.18**                                                     |
| Nested selection (child layer)                                  | **verified in real Penpot 2.18**                                                     |
| Live update after text edit and after resize (edited in the UI) | **verified in real Penpot 2.18**                                                     |
| Page change clears the selection                                | **verified in real Penpot 2.18**                                                     |
| Copy to clipboard                                               | **verified in real Penpot 2.18** (button reports success, clipboard read back)       |
| Download of a file and of the ZIP                               | **verified in real Penpot 2.18 after a fix** (see "Defects found" below)             |
| Browser refresh, then reopen                                    | **verified in real Penpot 2.18**                                                     |
| First launch with all non-local network blocked                 | **verified in real Penpot 2.18** (zero attempts to non-local hosts, Penpot included) |
| Network observed during the online run                          | only `localhost` origins (Penpot and the plugin host); no external origin            |
| Penpot server restart, long sessions, other Penpot versions     | **not verified**                                                                     |
| Listener cleanup after repeated open/close                      | **not verified** (no listener count is observable from outside the sandbox)          |
| Grid layout, components, tokens, images, other shape types      | **not verified** in real Penpot (covered by synthetic tests only)                    |
| Export/asset APIs                                               | **not used**; not verified                                                           |

### Defects found by the real run

1. **Downloads were silently dropped.** Penpot hosts the plugin in an iframe whose `sandbox` is `allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-storage-access-by-user-activation allow-same-origin` with an empty `allow` list: there is **no `allow-downloads`**. An anchor click inside the frame produced no download. Fix: when embedded, the download link is created in a popup that escapes the sandbox (`src/ui/main.ts`, `downloadBlob`); standalone the anchor is used directly. Verified by the Playwright download event.
2. **Theme parameter location.** The plugin URL is `ui.html#/?theme=dark`; the query is in the fragment. The UI now reads both places.
3. **Browser pop-up blockers** on a user's machine could still block the download popup; this was not tested and is listed in `docs/known-limitations.md`.

Other observations: the plugin manager opens with Ctrl+Alt+P only when the workspace has keyboard focus; only one plugin window is shown at a time (opening another closes the first); Penpot's own nginx needs `PENPOT_IPV6_LISTEN_DIRECTIVE` set on hosts without IPv6 (already in the compose file).

## Reproducible environment

`integration/penpot/docker-compose.yml` runs Penpot on `127.0.0.1:9001` with throw-away credentials, no telemetry and no mail. It was started and exercised with Penpot 2.18:

```bash
PENPOT_VERSION=2.18 docker compose -p lcpenpot -f integration/penpot/docker-compose.yml up -d
npm run build
npm run penpot:e2e
```

`npm run penpot:e2e` registers a throw-away local account, serves `dist/` on port 4400 and the test-only helper plugin (`integration/penpot/helper-plugin`) on port 4401, and runs the scenarios twice: once online and once with every non-local request aborted. It needs a Chromium (`CHROMIUM_PATH` or `/opt/pw-browsers`). Set `PENPOT_URL` for another host and `SKIP_OFFLINE=1` to skip the second pass. Tear down with `docker compose -p lcpenpot -f integration/penpot/docker-compose.yml down -v`.

The helper plugin requests `content:write` because it builds the synthetic design. It is a test tool, never part of `dist/`.

## Acceptance checklist

Items 1–4, 9 and 11 were seen working through `npm run penpot:e2e`; the others remain manual. Tick each item only after seeing it work; record the Penpot version and browser in `docs/validation-results.md`.

1. The plugin installs from the manifest URL and opens without console errors.
2. The permission prompt lists only `content:read`.
3. With nothing selected, the empty state is shown; selecting a board generates code.
4. Selecting a different layer updates the output; editing the selected layer updates it (debounced).
5. A board with a flex layout, a grid layout, text, rectangle, ellipse, image and group extracts without errors.
6. A nested component instance and a hidden layer are handled as documented.
7. Clicking a finding highlights the layer; "select in Penpot" selects it.
8. Light and dark themes are applied and follow Penpot's theme change.
9. Copy and ZIP download work from the plugin iframe, or the documented fallback is shown.
10. Closing and reopening the plugin leaves no listeners (check with repeated open/close).
11. No network requests other than the plugin's own files (browser network panel).
12. A 500-layer selection stays responsive.

## Assumptions the code makes about Penpot

- `shapechange` fires for edits of nested children of the selection (text and size edits of children were observed to update the output).
- `penpot.ui.open` accepts the requested size; the theme arrives as a `theme` query parameter or `#theme=` fragment.
- Clipboard writes work in the plugin iframe (observed). Downloads do **not** work from inside the frame (observed); the popup route is used.
- `setTimeout` exists in the plugin sandbox (the scheduler is injectable).

These are the first things to confirm in the checklist.
