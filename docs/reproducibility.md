# Reproducible builds

`node scripts/repro-check.mjs` (also `npm run repro`):

1. requires a clean working tree;
2. clones the committed tree into a temporary directory, runs `npm ci` there and builds;
3. builds the working tree as well;
4. compares the SHA-256 of every file in both `dist/` folders and fails on any difference.

Result of the last run (1.0.0-rc.1 tree, Node 22, Linux): **8 of 8 files identical** between the working tree and an independent clean clone (`VERSION`, `icon.png`, `icon.svg`, `manifest.json`, `plugin.js`, `ui.css`, `ui.html`, `ui.js`). The same check runs inside `npm run release` and its output is stored as `layercode-<version>-reproducibility.txt`.

What makes the output stable:

- no timestamps, absolute paths or random values enter the bundle (`scripts/build.mjs` fixes the build options and `verify-dist` checks the result);
- archives use the "stored" method, sorted entries, fixed timestamps (`src/core/zip.ts`) or `git archive` (commit time), and `zip -X` for staged files;
- dependency versions are pinned and locked.

The clean-clone build needs access to the npm registry (or a mirror) for `npm ci`. `LAYERCODE_SKIP_REPRO=1` skips it in `npm run release`; the check covers `dist/`, while archives rely on `git archive` and `zip -X` and are not compared separately.

What is **not** claimed: bit-identical results across different Node or esbuild versions, or across operating systems. Use the Node version of `.nvmrc`/`engines` and the locked dependencies when verifying.
