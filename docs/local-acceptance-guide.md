# Local acceptance guide: self-hosted Penpot with isolated networking (Linux and Windows)

This guide is for independent acceptance testing of LayerCode 1.0.0 on one machine: a local Penpot, a local plugin host, and Internet access disabled. It needs Docker, but no Node.js. Node.js is needed only for the optional Angular compilation step and the automated run.

The automated parts (section 11) were exercised with Penpot 2.18.7 and 2.20.0 (`docs/penpot-compatibility.md`).

The Linux manual commands in sections 2–4, 9 and 12 were run once in the authoring environment, which is a Linux container. **The Windows commands, the browser-launch lines and the network-disconnect steps were not executed there**; they are standard Docker, Chrome and Windows usage and must be confirmed during acceptance. Record each result together with the Penpot version, the browser and version, the date and the release checksums.

## 1. Prerequisites

|                   | Linux                                                               | Windows                                                                                                      |
| ----------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Container runtime | Docker Engine with Compose 2.24 or newer (`docker compose version`) | Docker Desktop (WSL 2 backend) with Compose 2.24 or newer                                                    |
| Shell             | bash                                                                | PowerShell for the manual steps; a WSL 2 distribution (for example Ubuntu) for the automated `penpot.sh` run |
| Browser           | Chromium or Google Chrome (reference); Firefox optional             | Google Chrome or Microsoft Edge (reference); Firefox optional                                                |
| Optional          | Node.js 22.13+ for steps 9 and 10                                   | Node.js 22.13+ for steps 9 and 10                                                                            |

Files from the release (verify them first, step 2):

- `layercode-1.0.0-plugin.zip`: the runtime.
- `layercode-1.0.0-deployment-docs.zip`: holds `deploy/nginx/layercode.conf.template` and `integration/penpot/airgap/`.
- `layercode-1.0.0-source.zip`: holds `integration/penpot/` (compose files, `penpot.sh`), needed for the local Penpot.
- `layercode-1.0.0-example-app.zip`: optional, for step 9.
- `SHA256SUMS`.

## 2. Verify and unpack (while still online)

Linux:

```bash
sha256sum -c SHA256SUMS --ignore-missing
unzip -q layercode-1.0.0-source.zip && unzip -q layercode-1.0.0-plugin.zip
cd layercode-1.0.0-src
```

Windows (PowerShell):

```powershell
Get-FileHash -Algorithm SHA256 layercode-1.0.0-*.zip   # compare every hash with SHA256SUMS
Expand-Archive layercode-1.0.0-source.zip -DestinationPath .
Expand-Archive layercode-1.0.0-plugin.zip -DestinationPath .
Set-Location layercode-1.0.0-src
```

The plugin folder `layercode-1.0.0/` now sits next to `layercode-1.0.0-src/`.

## 3. Prepare the images (online, once)

All images must be present before Internet access is disabled:

```bash
docker pull penpotapp/frontend:2.18 && docker pull penpotapp/backend:2.18 && docker pull penpotapp/exporter:2.18
docker pull postgres:15 && docker pull valkey/valkey:8.1 && docker pull nginx:1.27-alpine
```

The same commands work in PowerShell. To move the images to a machine that never goes online, run `docker save -o penpot-images.tar <the six images>` on a connected machine and `docker load -i penpot-images.tar` on the target. Compare the image digests (`docker image inspect --format '{{json .RepoDigests}}' <image>`) with `docs/penpot-compatibility.md`.

## 4. Start Penpot and the plugin host

Penpot is published on `http://localhost:9001`, and the plugin host on `http://localhost:4400`. These are two origins, as required (`docs/deployment.md`). Both are bound to this machine only.

Linux:

```bash
export PENPOT_VERSION=2.18
docker compose -p lcpenpot -f integration/penpot/docker-compose.yml -f integration/penpot/docker-compose.airgap.yml up -d
docker run -d --name layercode-plugin-host -p 127.0.0.1:4400:8080 \
  -e PENPOT_ORIGIN=http://localhost:9001 \
  -v "$PWD/../layercode-1.0.0:/usr/share/nginx/layercode:ro" \
  -v "$PWD/deploy/nginx/layercode.conf.template:/etc/nginx/templates/default.conf.template:ro" \
  nginx:1.27-alpine
```

Windows (PowerShell):

```powershell
$env:PENPOT_VERSION = "2.18"
docker compose -p lcpenpot -f integration/penpot/docker-compose.yml -f integration/penpot/docker-compose.airgap.yml up -d
docker run -d --name layercode-plugin-host -p 127.0.0.1:4400:8080 `
  -e PENPOT_ORIGIN=http://localhost:9001 `
  -v "${PWD}\..\layercode-1.0.0:/usr/share/nginx/layercode:ro" `
  -v "${PWD}\deploy\nginx\layercode.conf.template:/etc/nginx/templates/default.conf.template:ro" `
  nginx:1.27-alpine
```

Wait until `http://localhost:9001` shows the Penpot login, which takes about a minute on first start.

For Penpot 2.20, set `PENPOT_VERSION=2.20.0`. The compose file already contains the `disable-admin-console` flag that 2.20 needs.

**Check:** `http://localhost:4400/manifest.json` opens and lists only `content:read`.

## 5. Disable Internet access

| Linux                                                                                      | Windows                                                                                                   |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Disconnect the network: unplug the cable or turn off Wi-Fi, or run `nmcli networking off`. | Disconnect the network, or run `Get-NetAdapter \| Disable-NetAdapter -Confirm:$false` (as administrator). |
| Check: `curl -sS -m 5 https://example.com` fails.                                          | Check: `Test-NetConnection example.com -Port 443` fails.                                                  |

`localhost` keeps working. Docker Desktop must already be running before you disconnect.

**Check:** both `http://localhost:9001` and `http://localhost:4400/manifest.json` still load.

## 6. Clean browser profiles and multiple users

Use a new, empty profile per user, so there are no extensions, cached files or earlier plugin installs.

Linux:

```bash
google-chrome --user-data-dir="$(mktemp -d)" --no-first-run http://localhost:9001 &
google-chrome --user-data-dir="$(mktemp -d)" --no-first-run http://localhost:9001 &
```

Windows:

```powershell
& "C:\Program Files\Google\Chrome\Application\chrome.exe" --user-data-dir="$env:TEMP\lc-user-a" --no-first-run http://localhost:9001
& "C:\Program Files\Google\Chrome\Application\chrome.exe" --user-data-dir="$env:TEMP\lc-user-b" --no-first-run http://localhost:9001
```

For Edge, use `msedge.exe` with the same flags. For Firefox, run `firefox -profile <empty folder> -no-remote`.

In each window:

1. Register a different local account, for example `user-a@example.com` and `user-b@example.com`; e-mail verification is off.
2. Open DevTools → Network, with "Preserve log" on.

## 7. Functional checks (each user, at the same time)

1. Create a file. Draw a board with a flex layout, a heading, a text input and a button, and repeat a row three times.
2. Open the plugin manager (Ctrl+Alt+P), install `http://localhost:4400/manifest.json`, and confirm the prompt says only "Read the content of files".
3. Open LayerCode and select the board. Code appears.
4. Edit a text in the board. The output updates within about a second.
5. **Copy all.** Paste the result into a text editor: every file starts with `===== path =====`.
6. **Export ZIP.** A ZIP is saved, or the note says the browser may have blocked it.
7. Close and reopen the plugin ten times. It opens every time and shows the current selection.
8. Settings: switch the architecture between NgModule and standalone. Both generate.
9. Diagnostics → **Run self-test**. All checks pass.
10. Network panel: only `localhost:9001` and `localhost:4400` appear. **Any other host is a failure.**

## 8. Restricted pop-ups

Block pop-ups for Penpot. Then repeat steps 7.5 and 7.6, and expect one of two outcomes:

- the ZIP is saved and the plugin shows its note naming Copy and Copy all; or
- nothing is saved and the note says so.

Copy all must work in both cases.

| Linux                                                                                                                                                                                                                                                  | Windows                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Settings → Privacy and security → Site settings → Pop-ups and redirects → "Not allowed to send pop-ups" → add `http://localhost:9001`, or use a managed policy `/etc/opt/chrome/policies/managed/popups.json` containing `{"DefaultPopupsSetting": 2}` | The same in Settings, or the policy `HKLM\SOFTWARE\Policies\Google\Chrome` → DWORD `DefaultPopupsSetting` = `2` (Edge: `HKLM\SOFTWARE\Policies\Microsoft\Edge`) |

Check `chrome://policy` (or `edge://policy`) to confirm that the policy is active. Remove it after the test.

## 9. Server restarts and browser restarts

```bash
docker compose -p lcpenpot -f integration/penpot/docker-compose.yml -f integration/penpot/docker-compose.airgap.yml restart penpot-backend
docker compose -p lcpenpot -f integration/penpot/docker-compose.yml -f integration/penpot/docker-compose.airgap.yml restart penpot-frontend
docker restart layercode-plugin-host
```

Run the same commands in PowerShell. Restart the backend **before** the frontend. The frontend's nginx looks up the backend when it starts, and it exits ("host not found in upstream") if the backend is down at that moment. This is Penpot behaviour, not a LayerCode issue. Wait until Penpot loads again. Close all browser windows and start them again with the same profiles, then:

1. Reopen the file. LayerCode is still installed.
2. Open it, select the board, and repeat steps 7.4 to 7.6.
3. Remove the plugin in the plugin manager (trash icon), install it again, and repeat step 7.3.

## 10. Angular compilation of the generated code (optional; needs Node.js and an npm registry or mirror)

This step needs a package source, so do it on a connected machine or with an internal npm mirror. The generated code itself needs nothing from LayerCode.

```bash
unzip -q layercode-1.0.0-example-app.zip && cd layercode-1.0.0-example-app
npm ci
npx ng build
```

To compile your own export:

1. Unpack the ZIP from step 7.6 into `src/app/generated/<name>/`.
2. Standalone output: add the component to the `imports` of a standalone page. NgModule output: add the generated module to the `imports` of a module.
3. Run `npx ng build` again. A strict build with no errors is the pass criterion.

## 11. Automated alternative (Linux, or WSL 2 on Windows)

With Node.js 22.13+, a Chromium at `/opt/pw-browsers` (or `CHROMIUM_PATH`), and the images from step 3 plus `mcr.microsoft.com/playwright:v1.66.1-noble`:

```bash
npm ci
integration/penpot/penpot.sh test            # host mode: 40 scenarios incl. real-world dashboard, multi-user, pop-ups blocked, offline, restart
integration/penpot/penpot.sh isolated-test   # internal network, no route out, egress counter; needs root for iptables
integration/penpot/penpot.sh clean && integration/penpot/penpot.sh isolated-clean
```

The reports in `coverage/` name the commit they ran against.

## 12. Clean up

Reconnect the network, then:

```bash
docker rm -f layercode-plugin-host
docker compose -p lcpenpot -f integration/penpot/docker-compose.yml -f integration/penpot/docker-compose.airgap.yml down --volumes
```

This removes only the `lcpenpot` project and the plugin-host container. Other containers, volumes and the Docker daemon are not touched.

Delete the temporary browser profiles and any pop-up policy you added.
