# Penpot compatibility and real-instance verification

## Compatibility matrix

| Penpot                                              | Images (digest)                                                                                                                                                                                                                                               | Mode                                        | Result                                                                                                                                                                                                                                                 | Report                                                                                                                                                                                   |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **2.18.7** (tag `2.18`, the reference)              | frontend `sha256:65109ceb13f28fc0d040c404d5e006689c491b899a4229d084a84b73edc266c7`<br>backend `sha256:431f2535de47bf847be9331ab4838dcb3bf2fe48de861034076cae42e89a1789`<br>exporter `sha256:60679fcc2dbc5dd2ca8cb2e57a67ea05ff2154a942d15e6e28fb9efa5db06d1d` | host mode, `penpot.sh test`                 | 40 of 40 passed on this branch (`d486d3b`, with the real-world dashboard scenarios); 38 of 38 for 1.0.0 (`37458fd`, with the Interactions tab scenario); earlier 37 of 37 (`20a6649`) and 37 of 37 with the local acceptance guide's setup (`6762006`) | `docs/evidence/penpot-2.18-host-realworld.json`, `docs/evidence/penpot-2.18-host-interactions.json`, `docs/evidence/penpot-2.18-host.json`, `docs/evidence/penpot-2.18-guide-setup.json` |
| 2.18.7                                              | same                                                                                                                                                                                                                                                          | network-isolated, `penpot.sh isolated-test` | 30 of 30 passed, and 30 of 30 after a Penpot restart; 0 egress packets (`d486d3b`, this branch); 28 of 28 twice for 1.0.0 (`37458fd`); earlier 27 of 27 twice (`20a6649`)                                                                              | `docs/evidence/penpot-2.18-isolated*.json`                                                                                                                                               |
| **2.20.0** (newest tag found in the image registry) | frontend `sha256:5b4669098f62e3d4dffc1fb692322bb3a2e9ba2c9c8f314ae093e45841e2306e`<br>backend `sha256:0a851b670861bc58386c352bfa3b951af3b55842510951cb44a2c8019f7e5291`<br>exporter `sha256:0f9594701fbdf085a1c143baf3660ff0c17db864201b4c2a7657651a29a5fe75` | host mode, `penpot.sh test`                 | 40 of 40 passed on this branch (`d486d3b`); 38 of 38 for 1.0.0 (`37458fd`); earlier 37 of 37 (`6762006`)                                                                                                                                               | `docs/evidence/penpot-2.20.0-host-realworld.json`, `docs/evidence/penpot-2.20.0-host-interactions.json`, `docs/evidence/penpot-2.20.0-host.json`                                         |
| other versions with manifest-v2 plugins             | —                                                                                                                                                                                                                                                             | —                                           | expected to work, **not tested**                                                                                                                                                                                                                       | run the acceptance procedure below                                                                                                                                                       |

Shared images in all runs:

- `postgres:15` `sha256:dc4093953f104054d485ef4829eb20b7e72d7aec8851de75408333d4002f9dcd`
- `valkey/valkey:8.1` `sha256:77155c89fcd7fd7a2c129f308630ca0807dc152b913897c7b03e5cfc29197dc0`
- isolated runs only:
  - `nginx:1.27-alpine` (plugin host);
  - `mcr.microsoft.com/playwright:v1.66.1-noble` `sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199` (runner).

The browser was Chromium 159.

`integration/penpot/penpot.sh digests` prints the digests of the images present.

### Penpot changes relevant to self-hosting

These are not LayerCode changes, but they affect the test setup and air-gapped sites:

- **2.20:** the `admin-console` module is enabled by default. Without an admin-console URI the backend exits at start. The test compose file adds `disable-admin-console` to `PENPOT_FLAGS`; 2.18 ignores the flag.
- **2.18 and 2.20:** the frontend nginx looks up `penpot-backend` when it starts, and exits if the backend container is down at that moment. Restart the backend first, then the frontend; `penpot.sh restart` does this. Restarting both at once failed intermittently with 2.20.
- **2.18 and 2.20:** the frontend nginx proxies template files from `raw.githubusercontent.com` and fonts from Google. Without DNS the frontend container exits. See "Penpot without Internet access" in `docs/offline-verification.md`.

## What the acceptance suite checks

`scripts/penpot-e2e.mjs` drives a real Penpot in Chromium through Playwright. A test-only helper plugin builds a synthetic design that contains:

- flex layout, a list of rows, CSS grid, a component instance, an applied colour token and an image fill.

**Main pass:**

1. Fresh account; first installation from manifest URLs. The permission prompt must not mention write access.
2. Window, icon and first launch.
3. A board generates Angular source.
4. Flex becomes flexbox, repeated rows become a list, and a grid becomes `grid-template-columns`. In the Interactions tab, functional mode adds pagination to that list; switching back to presentation removes it.
5. Component instance; token named in the styles (`--token-…`); image reported as a finding, not exported.
6. Nested selection.
7. Live updates after a text edit and a resize made in the Penpot UI.
8. Copy and Copy all. The clipboard is read back and compared with the viewer.
9. Individual download and ZIP: the archive content is checked.
10. Page change clears the selection.
11. **50 open/close cycles**, measuring the heap, failing if any plugin frame remains, then checking for exactly one update per selection change.
12. Switching to another file shows no stale result.
13. Browser refresh.
14. No request leaves the internal hosts.

**Further passes**, each in a new browser:

- **Multi-user:** a second account installs and both users generate at the same time.
- **Pop-up blocker on and new windows blocked:**
  - The note naming the copy fallback is shown.
  - Copy all is complete.
  - Downloads that still arrive are recorded; Chromium lets click-initiated pop-ups through.
- **Browser-level offline:** every non-local request is aborted. The plugin is removed and reinstalled, and generation, copy and ZIP still work.
- **Penpot restart:** backend and frontend are restarted, then the document is reopened and generation, copy and ZIP still work.

The network-isolated variant is described in `docs/offline-verification.md`.

## Defects found by real runs (all fixed)

1. **Downloads were silently dropped.**
   - Penpot's plugin iframe sandbox is `allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-storage-access-by-user-activation allow-same-origin`, with an empty `allow` list. There is **no `allow-downloads`**.
   - Fix: when embedded, the download link is clicked in a short-lived pop-up that escapes the sandbox.
2. **The theme arrives in the fragment** (`ui.html#/?theme=dark`). Both the query and the fragment are read.
3. **Blocked pop-ups were not detectable.** Chromium returns a live window object when new windows are blocked. The plugin now always names the copy fallback after an embedded download.

## Acceptance procedure for another Penpot version

```bash
PENPOT_VERSION=<tag> PENPOT_PROJECT=lcpenpot-<tag> integration/penpot/penpot.sh test
PENPOT_VERSION=<tag> PENPOT_PROJECT=lcpenpot-<tag> integration/penpot/penpot.sh clean
```

The run needs Docker, Node.js and Chromium (`CHROMIUM_PATH` or `/opt/pw-browsers`). It writes `coverage/penpot-e2e-report.json`, which records the version, commit, date, environment, Penpot version, browser, every check, and observed network requests.

`clean` removes only that project's containers, network and volumes. Other projects and the Docker daemon are left alone.

For a site's own Penpot, use the manual checklist in `docs/offline-verification.md`.

The helper plugin (`integration/penpot/helper-plugin`) requests `content:write` and `library:write` because it builds the design. It is a test tool and never part of `dist/` or the runtime archive.

## Assumptions the code makes about Penpot

Each assumption was observed in 2.18.7 and 2.20.0.

- `shapechange` fires for edits of nested children of the selection.
- `penpot.ui.open` accepts the requested size. The theme arrives as a query parameter or in the fragment.
- Clipboard writes work in the plugin iframe. Downloads do not work from inside the frame, so the pop-up route is used.
- Event registration is wrapped: an event the host rejects is skipped, and the refresh action keeps working.
