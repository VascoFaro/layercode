# Reproducible builds

`node scripts/repro-check.mjs` (also `npm run repro`):

1. requires a clean working tree;
2. clones the committed tree into a temporary directory, runs `npm ci` there and builds;
3. builds the working tree as well;
4. compares the SHA-256 of every file in both `dist/` folders and fails on any difference.

Result of the last run (1.0.0, commit `37458fd`, Node 22, Linux): **8 of 8 files identical** between the working tree and an independent clean clone. The same check runs inside `npm run release`, and its output is stored as `layercode-<version>-reproducibility.txt`.

The whole release package was also compared:

- Two consecutive builds were identical.
- A full release built in a fresh clone produced the same `SHA256SUMS` for every artifact as the working tree, with both installed by `npm ci`.

Build releases after `npm ci`, because the build-environment SBOM describes the installed `node_modules`.

What makes the output stable:

- no timestamps, absolute paths or random values enter the bundle (`scripts/build.mjs` fixes the build options and `verify-dist` checks the result);
- archives use the "stored" method, a fixed timestamp and no extra fields: generated exports through `src/core/zip.ts`, release archives of staged files through `scripts/zip-archive.mjs` (sorted entries, the same bytes on every platform, no `zip` command), and the source archives through `git archive` (commit time);
- dependency versions are pinned and locked.

The clean-clone build needs access to the npm registry (or a mirror) for `npm ci`. `LAYERCODE_SKIP_REPRO=1` skips it in `npm run release`; the check covers `dist/`, while archives rely on `git archive` and the deterministic writer and are not compared separately. The release reads the plugin archive back with an independent reader (entries, CRC-32, `LICENSE` byte for byte).

What is **not** claimed: bit-identical results across different Node or esbuild versions. Across operating systems, one comparison exists: the eight `dist/` files built on Windows in CI had the same sizes as a Linux build of the same commit (see `docs/validation-results.md`); a hash comparison is printed by `verify:dist` from now on. Use a Node version that `engines` allows (CI uses 22) and the locked dependencies when verifying.
