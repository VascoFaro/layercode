# Installation

Requirements: Node 20 or newer to build; a Penpot version that supports plugins with manifest v2.

```bash
npm ci
npm run build
npm run serve
```

`npm run serve` serves `dist/` on `http://localhost:4400` (localhost only). In Penpot open the plugins manager and install a plugin from the URL `http://localhost:4400/manifest.json`. Penpot asks you to approve the single permission, `content:read`.

The served directory contains exactly: `manifest.json`, `plugin.js`, `ui.html`, `ui.js`, `ui.css`, `icon.svg`, `icon.png`, `VERSION`. `npm run verify:dist` checks this.

Whether a given self-hosted or hosted Penpot accepts a plugin from a local URL depends on its configuration; this has not been verified here.
