# Penpot compatibility and real-instance verification

## Verification status

| Claim                                       | Status                                                                 |
| ------------------------------------------- | ---------------------------------------------------------------------- |
| Adapter logic against a fake host           | verified (unit tests, `tests/plugin.test.ts`, `tests/extract.test.ts`) |
| UI in a real Chromium page with a fake host | verified (E2E tests)                                                   |
| Plugin loads and runs in a real Penpot      | **not verified**                                                       |
| Selection, `shapechange`, theme events      | **not verified** (assumptions listed below)                            |
| Export/asset APIs                           | **not verified**                                                       |

### Why

An isolated Penpot was attempted during authoring. The Docker daemon worked, but the Penpot images (`penpotapp/frontend`, `backend`, `exporter`) and `postgres:15` were refused by the registry's anonymous pull rate limit (HTTP 429), and the alternative mirror host is blocked by the sandbox network policy. Only the cache image `valkey/valkey` could be pulled. Nothing was started, so no claim about a running Penpot is made anywhere in this repository.

## Reproducible environment (unverified starting point)

`integration/penpot/docker-compose.yml` runs Penpot on `127.0.0.1:9001` with throw-away credentials, no telemetry and no mail. It follows the structure of the official self-hosting compose file but has **not been executed**. Pick a released Penpot tag yourself:

```bash
PENPOT_VERSION=<released-tag> docker compose -f integration/penpot/docker-compose.yml up -d
```

Register a local test account at http://localhost:9001, then build and serve the plugin:

```bash
npm run build && npm run serve
```

Install `http://localhost:4400/manifest.json` through the plugin manager (Ctrl+Alt+P, or Cmd+Alt+P on macOS). Tear down with `docker compose -f integration/penpot/docker-compose.yml down -v`.

## Acceptance checklist

Tick each item only after seeing it work; record the Penpot version and browser in `docs/validation-results.md`.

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

- `shapechange` fires for edits of nested children of the selection.
- `penpot.ui.open` accepts the requested size; the theme arrives as a `theme` query parameter or `#theme=` fragment.
- Clipboard writes and downloads are available to a plugin iframe without extra permissions; otherwise the UI falls back to a selectable text area.
- `setTimeout` exists in the plugin sandbox (the scheduler is injectable).

These are the first things to confirm in the checklist.
