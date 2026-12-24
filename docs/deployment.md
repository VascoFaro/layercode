# Deployment on an internal web server

Penpot installs a plugin from the URL of its `manifest.json` and loads the plugin files from that address every time the plugin starts. LayerCode is eight static files (`manifest.json`, `plugin.js`, `ui.html`, `ui.js`, `ui.css`, `icon.svg`, `icon.png`, `VERSION`). It needs no backend, no database, no Node.js on the server and no outbound network access.

## Requirements for the server

- HTTP or HTTPS. Use HTTPS when Penpot is served over HTTPS, because browsers block mixed content.
- **A separate origin from Penpot** (another host name or port). The plugin frame is sandboxed with `allow-same-origin`. If the plugin were served from Penpot's own origin, the frame would share Penpot's origin and the sandbox would no longer separate them. Never serve the plugin from a path on the Penpot host.
- `Access-Control-Allow-Origin` set to the exact Penpot origin, because Penpot fetches the manifest and `plugin.js` cross-origin.
- Correct content types for `.json`, `.js`, `.css`, `.svg` and `.png`, and no HTML rewriting.
- Extra query parameters must be tolerated. Penpot adds `version` and `__penpot_plugin_resource_cache_bust`, and static servers ignore them.
- Recommended: `Cache-Control: no-cache` so an upgrade is picked up when the plugin is next opened, `X-Content-Type-Options: nosniff`, and GET/HEAD only.

## Linux: nginx (tested reference)

`deploy/nginx/layercode.conf.template` is the configuration exercised in the network-isolated acceptance run (`docs/offline-verification.md`).

```bash
sha256sum -c SHA256SUMS --ignore-missing
unzip layercode-<version>-plugin.zip -d /srv
sed 's#${PENPOT_ORIGIN}#https://penpot.example.internal#g; s#/usr/share/nginx/layercode#/srv/layercode-<version>#' \
  deploy/nginx/layercode.conf.template > /etc/nginx/conf.d/layercode.conf
nginx -t && systemctl reload nginx
```

Set `listen` to the port or address you want. Add your own TLS certificate in the same server block. With the official nginx container image you can instead mount the template at `/etc/nginx/templates/default.conf.template` and set the `PENPOT_ORIGIN` environment variable, as `integration/penpot/docker-compose.isolated.yml` does.

## Windows: IIS

`deploy/iis/web.config` sets the content types, the cross-origin header, `nosniff`, no caching and GET/HEAD only. It has **not** been exercised by the automated tests; the nginx configuration is the tested reference.

```powershell
Get-FileHash -Algorithm SHA256 layercode-<version>-plugin.zip   # compare with SHA256SUMS
Expand-Archive layercode-<version>-plugin.zip -DestinationPath C:\inetpub\layercode
Copy-Item deploy\iis\web.config C:\inetpub\layercode\layercode-<version>\
# edit web.config: replace https://penpot.example.internal with your Penpot address
```

Create a site or application in IIS Manager whose physical path is the `layercode-<version>` folder. The `Access-Control-Allow-Origin` header needs no extra IIS module. nginx for Windows also works with the Linux configuration above.

## Other existing static servers

Any server that meets the requirements above works, for example Apache httpd (`Header set Access-Control-Allow-Origin "https://penpot.example.internal"`) or a company web server that already hosts static files. Plain development servers such as `python3 -m http.server` do not send the cross-origin header, so do not use them.

## For evaluation on one machine (needs Node.js)

From a checkout of the repository, `node scripts/serve.mjs <folder>` serves a folder on `127.0.0.1:4400` with the headers Penpot needs. It is meant for trying the plugin out, not for shared hosting.

## Self-hosted Penpot next to the plugin

Run the plugin host as its own service or virtual host, for example a second nginx container on the same internal network, reachable by the users' browsers under its own host name. The isolated acceptance setup (`integration/penpot/docker-compose.isolated.yml`) shows this layout: `penpot-frontend` and `plugin-host` are separate origins on one internal network.

If your Penpot runs without DNS or Internet access, the stock Penpot frontend image needs a site configuration change. That change is unrelated to LayerCode: see "Penpot without Internet access" in `docs/offline-verification.md`.

## Installing, upgrading, rolling back, removing

See `docs/installation.md`.
