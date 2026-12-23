# Offline installation

Neither end users nor administrators need Node.js, npm or Internet access. The full guide is `docs/installation.md`; in short:

1. Copy the release files to the offline network. At minimum, copy `layercode-<version>-plugin.zip` and `SHA256SUMS`; the deployment-docs zip is optional.
2. Verify them:
   - Linux: `sha256sum -c SHA256SUMS --ignore-missing`. `--ignore-missing` lets you verify only the files you copied.
   - Windows: `Get-FileHash -Algorithm SHA256 <file>`, then compare the hash with `SHA256SUMS`.
3. Unpack the plugin zip and serve the folder from an internal static web server on its own origin. Ready-made configurations: `deploy/nginx/layercode.conf.template` (Linux, tested) and `deploy/iis/web.config` (Windows); see `docs/deployment.md`.
4. Install in Penpot from `https://<plugin-host>/manifest.json`. The prompt must list only "Read the content of files".
5. Run the acceptance checklist in `docs/offline-verification.md`.

The plugin makes no network requests at runtime (CSP `connect-src 'none'`, enforced by tests). Only the plugin host and Penpot need to be reachable.

If Penpot itself runs without DNS, see "Penpot without Internet access" in `docs/offline-verification.md`.

To produce the release files yourself, from a checkout on a connected build machine:

```bash
npm ci
npm run release
```
