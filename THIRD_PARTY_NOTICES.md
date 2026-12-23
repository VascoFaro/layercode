# Third-party notices

The shipped plugin bundle (`dist/`, the eight runtime files) contains only code from this repository. It has **no runtime dependencies**: the bundler inlines no third-party packages. The runtime SBOM produced by `npm run release` (`*-sbom-runtime.cdx.json`) lists no components other than the root.

Development-time tools are not shipped. They include TypeScript, Vitest, esbuild, ESLint, Prettier, `@penpot/plugin-types`, `playwright-core` and `@cyclonedx/cyclonedx-npm`. The test-only compatibility environments in `compat/` add the Angular compiler toolchain and Sass. Their licences are listed in:

- `docs/license-inventory.md`;
- the build-environment SBOM (`*-sbom-build-environment.cdx.json`);
- the compatibility inventory (`*-compat-inventory.json`).

`@penpot/plugin-types` 1.7.0 declares no licence in its package metadata. Its published archive contains the full Mozilla Public License 2.0 text. It provides TypeScript types only and is erased at build time, so none of it appears in `dist/`. The evidence (archive integrity and licence-file hash) is recorded in `scripts/license-evidence.json` and checked by `npm run license:inventory`. Legal review should confirm that this is sufficient (`docs/licensing-recommendation.md`).

This repository itself has no licence file yet (an owner decision; see `docs/licensing-recommendation.md`).
