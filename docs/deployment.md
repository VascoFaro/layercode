# Deployment on a local or internal web server

Penpot installs a plugin from the URL of `manifest.json` and loads the plugin files from that address on every start. Serve the unpacked plugin package (`layercode-<version>-plugin.zip`, folder `layercode-<version>/`) from any static web server. Nothing needs a backend, a database or outbound network access.

Requirements for the server:

- HTTP or HTTPS (Penpot rejects other schemes for manifests).
- Cross-origin access for Penpot's origin: `Access-Control-Allow-Origin` for the Penpot host (or `*` for a local-only server).
- Correct types for `.json`, `.js`, `.css`, `.svg` and `.png`; no HTML rewriting.
- Prefer `Cache-Control: no-cache` so an upgrade is picked up immediately.

Verify the package before serving it: `sha256sum -c SHA256SUMS` next to the downloaded release files.

## Shell (any system with Node.js)

From a checkout of the repository, `scripts/serve.mjs` serves a folder on `127.0.0.1:4400` with the cross-origin header Penpot needs and prints the manifest URL:

```bash
unzip layercode-<version>-plugin.zip
node scripts/serve.mjs layercode-<version>
```

A plain static server also works for the files, but it must add `Access-Control-Allow-Origin` itself (for example `python3 -m http.server` does not), so use nginx below or the script above.

## nginx

```nginx
server {
    listen 127.0.0.1:4400;
    root /srv/layercode;          # the unpacked package folder
    add_header Access-Control-Allow-Origin "https://penpot.example.internal" always;
    add_header Cache-Control "no-cache" always;
    location / { try_files $uri =404; }
}
```

Replace the origin with the address users open Penpot at. For HTTPS, terminate TLS in the same server block with your own certificate.

## PowerShell (Windows)

```powershell
Expand-Archive layercode-<version>-plugin.zip -DestinationPath .
Get-FileHash -Algorithm SHA256 layercode-<version>-plugin.zip   # compare with SHA256SUMS
Set-Location layercode-<version>
npx --yes http-server . -p 4400 -a 127.0.0.1 --cors -c-1
```

`http-server` is a third-party tool and is not part of LayerCode; use your organisation's approved static server if one exists. `--cors` adds the cross-origin header and `-c-1` disables caching.

## Installing in Penpot

Open the plugin manager (Ctrl+Alt+P, or Cmd+Alt+P on macOS), paste `http://localhost:4400/manifest.json` (or your server's URL) and install. The permission prompt must list only `content:read`.

## Upgrades and rollback

Replace the served folder with the new package and reload the plugin. To roll back, serve the previous package folder again. The plugin keeps no data, so there is nothing to migrate.
