# Installation

Requirements: Node 20 or newer to build; a Penpot version that supports plugins with manifest v2.

```bash
npm ci
npm run build
npm run serve
```

`npm run serve` serves `dist/` on `http://localhost:4400` (localhost only). In Penpot open the plugins manager and install a plugin from the URL `http://localhost:4400/manifest.json`. Penpot asks you to approve the single permission, `content:read`.

The served directory contains exactly: `manifest.json`, `plugin.js`, `ui.html`, `ui.js`, `ui.css`, `icon.svg`, `icon.png`, `VERSION`. `npm run verify:dist` checks this.

## How Penpot loads the plugin

- Penpot fetches `manifest.json` and `plugin.js` from the Penpot page, so the server must send `Access-Control-Allow-Origin` (the bundled server sends `*`).
- Penpot adds a `version` query parameter to the manifest request and a `__penpot_plugin_resource_cache_bust` parameter to the UI address, and for manifest v2 it moves the UI query into the URL fragment. The bundled server ignores query strings, and the UI reads its theme from either place (covered by a browser test).
- The bundled server sends `Cache-Control: no-store`, so a rebuilt plugin is picked up when it is reopened.

## Not verified

Whether a given hosted or self-hosted Penpot, in a given browser, accepts a plugin from a local HTTP address has not been tested here. Some browsers block requests from an HTTPS page to HTTP addresses; serving `dist/` over HTTPS from an internal server avoids that.
