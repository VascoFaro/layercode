# Offline installation

1. On a machine with network access, check out the repository at the release tag and run `npm ci && npm run release`. Alternatively obtain `layercode-<version>-plugin.zip` and `SHA256SUMS` from the release package.
2. Verify the archive: `sha256sum -c SHA256SUMS` (it lists the plugin zip, source archive and SBOMs).
3. Transfer the zip to the offline network and unpack it.
4. Serve the unpacked folder with any static file server reachable by the browser: for example `node scripts/serve.mjs /path/to/folder` on the same machine, or your own internal web server. The server must send `Access-Control-Allow-Origin` (Penpot fetches the files cross-origin) and must accept extra query parameters (Penpot adds `version` and `__penpot_plugin_resource_cache_bust`). Prefer HTTPS when Penpot itself is served over HTTPS.
5. Install in Penpot from `<served-url>/manifest.json`.

The plugin makes no network requests at runtime (CSP `connect-src 'none'`, enforced by tests), so no external hosts need to be reachable except the one serving the files.
