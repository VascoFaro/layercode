# Offline and air-gap verification

LayerCode is built to run with no network access of its own. This page separates **how strongly** each part of that claim has been shown. It also gives administrators a short acceptance checklist for their own environment.

## Evidence levels

| Level                            | Meaning                                                                                              | Status for LayerCode                                                                                                                                                                            |
| -------------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Static inspection             | Code and bundle contain no network, storage or remote-URL use                                        | **Done.** ESLint rules on `src`, offline-guard tests, `verify-dist` on the built files, and CSP `connect-src 'none'` in `ui.html`.                                                              |
| 2. Browser-level blocking        | A real browser aborts every request to a non-local host                                              | **Done**, in real Penpot 2.18.7: the "browser-level offline" pass of `npm run penpot:e2e`. Install, reinstall, generation, copy and ZIP all worked, and zero non-local requests were attempted. |
| 3. Network-isolated integration  | Penpot, plugin host and browser run on a network with no route out and no external DNS               | **Done**, in real Penpot 2.18.7: `integration/penpot/penpot.sh isolated-test` (see below and `docs/validation-results.md`).                                                                     |
| 4. Target-environment acceptance | The same checks on the deploying organisation's own air-gapped network, Penpot, browser and policies | **Not done and not claimable here.** The site does this with the checklist below.                                                                                                               |

No claim in this repository goes beyond level 3.

## The network-isolated run (level 3)

`integration/penpot/penpot.sh isolated-test` applies `docker-compose.isolated.yml` on top of the normal compose file:

- The Penpot network is declared `internal: true`: Docker gives it no route to anything outside and no published ports. Every image (Penpot, PostgreSQL, Valkey, nginx, the Playwright runner) must already be present locally, so nothing is pulled during the run.
- **Penpot:** the frontend, backend, exporter, database and cache, addressed as `http://penpot-frontend:8080`.
- **Plugin host:** a separate nginx container (`http://plugin-host:8080`) using the shipped `deploy/nginx/layercode.conf.template`. It serves a staged copy of the built plugin.
- **Runner:** Chromium in a container on the same network, driving the acceptance scenarios (`scripts/penpot-e2e.mjs`) from a clean browser profile.

Before the run, the script proves that the network is isolated, and aborts if it is not:

- A DNS lookup of `example.com` must fail.
- A direct TCP connection to a public address must fail.

Only after those probes does it insert a **counting-only** iptables rule (no DROP). The rule counts every packet from the subnet to anywhere else, and a trap removes it on exit.

**Covered:** first install, generation, live updates, copy and Copy all, download and ZIP, 50 open/close cycles, file switch, refresh, multi-user and the pop-up-blocked pass. The suite then runs a second time after Penpot's backend and frontend are restarted, with new accounts, a new browser and a reinstall.

**Browser side:** every request the browser makes is recorded. Anything outside the two internal hosts fails the "no requests left the internal hosts" checks.

**Server side:** the counted egress packets are printed, and the logs of Penpot and the plugin host are saved to `coverage/penpot-isolated-server.log`.

## Penpot without Internet access

The stock Penpot frontend image (observed with 2.18) proxies two external hosts:

- `raw.githubusercontent.com`, for templates;
- `fonts.googleapis.com` and `fonts.gstatic.com`, for Google Fonts.

nginx resolves those names when it starts, so **without DNS the Penpot frontend container exits** with `host not found in upstream`. This is a Penpot deployment matter, not LayerCode's. The isolated setup mounts `integration/penpot/airgap/external-locations.conf` over `/etc/nginx/overrides/location.d/external-locations.conf`. That file answers the same paths locally with 404. Sites can apply the same override; check the file again after every Penpot upgrade.

## What was not shown

- Browsers other than Chromium, and enterprise browser policies.
- Reverse proxies, TLS interception, antivirus or endpoint agents.
- Penpot's own behaviour beyond what the scenarios exercise. For example, Penpot may request fonts or templates when other features are used; the override above answers those requests locally.
- Chromium's own background traffic is disabled by the test launcher's flags. A normally configured browser may still contact its vendor; that is a site browser policy, not a plugin behaviour.

## Administrator acceptance checklist (level 4, on site)

A step-by-step version for one machine, Linux or Windows, with Internet disabled, clean profiles, two users, blocked pop-ups, restarts and Angular compilation, is in `docs/local-acceptance-guide.md`.

Record the Penpot version, the browser and version, the date and the result of each step.

1. Verify the release files: `sha256sum -c SHA256SUMS --ignore-missing` (or `Get-FileHash` on Windows).
2. Serve the runtime folder on its own origin with the provided nginx or IIS configuration.
3. In a **clean browser profile** on a client inside the isolated network, open Penpot and the browser's network panel, with "Preserve log" on.
4. Install from `https://<plugin-host>/manifest.json`. The prompt must show only "Read the content of files".
5. Open LayerCode, select a board, edit a text, and see the output update.
6. Copy, Copy all, download a file and export a ZIP. If the download is blocked, the note explains it and copying works.
7. Run the Diagnostics → self-test. All checks pass.
8. Network panel: every request goes to the plugin host or the Penpot host. **Any other host is a failure.**
9. Close and reopen the plugin ten times. It opens every time and shows the current selection.
10. Restart the browser, then Penpot (if allowed in the test window), and repeat steps 5–6.
11. Remove the plugin in the plugin manager, install it again, and repeat step 5.
12. Optional, on the network side: firewall or proxy logs for the client and the plugin host show no outbound attempts during steps 4–11.
