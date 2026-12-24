# Third-party notices

LayerCode itself is licensed under the MIT License (`LICENSE`); generated output is covered by `GENERATED_CODE.md`. Neither changes the licence of any third-party material listed here. Every third-party package keeps its own licence and obligations.

## Production runtime

The shipped plugin bundle (`dist/`, the eight runtime files) contains only code from this repository. It has **no runtime dependencies** and contains **no third-party code**: the bundler inlines no third-party packages. The runtime SBOM produced by `npm run release` (`*-sbom-runtime.cdx.json`) lists no components other than the root (LayerCode, MIT).

## Development and test tools

Development-time tools are not shipped. They include TypeScript, Vitest, esbuild, ESLint, Prettier, `@penpot/plugin-types`, `playwright-core` and `@cyclonedx/cyclonedx-npm`. The test-only compatibility environments in `compat/` add the Angular compiler toolchain and Sass. The example application in `examples/inventory-app` is a separate package with its own dependencies. Their licences are listed in:

- `docs/license-inventory.md`;
- the build-environment SBOM (`*-sbom-build-environment.cdx.json`);
- the compatibility inventory (`*-compat-inventory.json`).

Anyone who redistributes these tools or environments must follow their respective licences.

## `@penpot/plugin-types` 1.7.0 (MPL-2.0, development only)

`@penpot/plugin-types` 1.7.0 declares no licence in its package metadata. Its published archive contains the full Mozilla Public License 2.0 text. It is a development-only dependency that provides TypeScript type declarations; it is used at compile time only and erased at build time, so none of it appears in `dist/`. The evidence (archive integrity and licence-file hash) is recorded in `scripts/license-evidence.json` and checked by `npm run license:inventory`. Legal review should confirm that this evidence is sufficient (`docs/licensing.md`).
