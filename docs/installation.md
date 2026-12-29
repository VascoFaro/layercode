# Installation guide (administrators)

End users and administrators need **no Node.js, npm, command-line tool, build step or Internet access**. A release is eight static files served from an internal web server.

## 1. Files

From the release package (see `docs/release-process.md`):

| File                                      | Purpose                                                               |
| ----------------------------------------- | --------------------------------------------------------------------- |
| `layercode-<version>-plugin.zip`          | the runtime: folder `layercode-<version>/` with 8 files and `LICENSE` |
| `SHA256SUMS`                              | checksums of every release file                                       |
| `layercode-<version>-deployment-docs.zip` | this guide, server examples (nginx, IIS), checklists                  |

The runtime folder contains exactly `manifest.json`, `plugin.js`, `ui.html`, `ui.js`, `ui.css`, `icon.svg`, `icon.png` and `VERSION`, and nothing else.

## 2. Supported Penpot versions

Penpot 2.18 is the reference: version 2.18.7 is exercised end to end, including in a network-isolated setup. Penpot 2.20.0 was also exercised end to end; see the matrix in `docs/penpot-compatibility.md`. Other versions that support manifest-v2 plugins are expected to work but are untested. Use the acceptance steps in section 7 before relying on another version.

## 3. Permissions

The plugin asks for one permission, `content:read` ("Read the content of files"). It never writes to designs, stores nothing, and makes no network requests (the UI's Content Security Policy is `connect-src 'none'`). If the install prompt lists anything else, stop: the files are not an unmodified release.

## 4. Hosting

Serve the unpacked folder from an internal static web server on **its own origin** (not a path on the Penpot host), with `Access-Control-Allow-Origin` set to the Penpot address. Ready-made configurations:

- Linux: nginx, `deploy/nginx/layercode.conf.template` (tested)
- Windows: IIS, `deploy/iis/web.config` (not tested by automation)

Details and other servers: `docs/deployment.md`. Verify before serving:

```bash
sha256sum -c SHA256SUMS --ignore-missing
```

```powershell
Get-FileHash -Algorithm SHA256 layercode-<version>-plugin.zip
```

## 5. Install in Penpot

Each user does this once:

1. Open a file in Penpot.
2. Open the plugin manager (Ctrl+Alt+P, or ⌘+Alt+P on macOS, with the canvas focused).
3. Paste `https://<plugin-host>/manifest.json` and click Install.
4. Confirm that the prompt shows only "Read the content of files", then allow it.

## 6. Configuration

None is needed. Generation settings live in the plugin's Settings tab and are **not persisted**, because that would need an extra storage permission. Teams share a configuration as a JSON file through Settings → Export / Import. When downloads are blocked, use Settings → Copy settings instead. The format is described in `docs/configuration.md`.

## 7. Verify (acceptance on site)

1. Open the plugin. The LayerCode window shows "Select an element".
2. Select a board. Code appears, and the Quality tab lists findings.
3. Edit a text in the board. The output updates within a second.
4. Click **Copy all** and paste the result into a text editor. Every file starts with a `===== path =====` line.
5. Click **ZIP**. A ZIP is saved, or a note explains that the browser may have blocked it and that copying works instead.
6. In the browser's network panel, only the plugin host and Penpot appear.
7. Open the **Diagnostics** tab and run the self-test. All checks pass.

Record the Penpot version, the browser and the result. The full checklist is in `docs/offline-verification.md`.

## 8. Troubleshooting

See `docs/troubleshooting.md`. The most common cases:

- **Install fails:** the server does not send `Access-Control-Allow-Origin` for the Penpot origin, or it uses HTTP while Penpot uses HTTPS.
- **Download does nothing:** the plugin frame cannot save files directly, so it uses a short-lived pop-up. If pop-ups or downloads are blocked, use Copy or Copy all. The plugin says so after every download.
- **Copy fails:** select the code in the viewer and press Ctrl+C.

## 9. Upgrade and rollback

Everything below happens inside the isolated network. Nothing needs Node.js, npm, Git or Internet access; those are only needed on the connected build machine that produced the release files.

**Identify the installed version.** Open `https://<plugin-host>/VERSION` (a one-line text file) or the Diagnostics tab of the plugin. Compare with the version of the release you are about to install.

**Upgrade**

1. Copy the new `layercode-<version>-plugin.zip` and `SHA256SUMS` over, and verify them (`sha256sum -c SHA256SUMS --ignore-missing`, or `Get-FileHash -Algorithm SHA256` on Windows). Stop if any hash differs.
2. Unpack into a new, versioned folder next to the current one (for example `layercode-<new>/`). Do not overwrite the running folder.
3. Point the web server's document root, or its symbolic link, at the new folder and reload the server. The origin, the CORS rule and the CSP do not change.
4. Open `/VERSION` and run the acceptance checks in section 7.

**Rollback:** point the document root back at the previous folder and reload the server. Nothing is migrated and the plugin keeps no data, so rolling back needs no cleanup. Keep the previous folder until the new version has passed acceptance.

## 10. Removal

Each user removes LayerCode in the plugin manager (the trash icon next to its entry). The administrator then stops serving the folder. LayerCode leaves nothing behind in Penpot, in the designs or in browser storage.

## Evaluation on one machine (developers only)

```bash
npm ci
npm run build
npm run serve
```

This serves `dist/` on `http://localhost:4400`. Install `http://localhost:4400/manifest.json` in a local Penpot.
