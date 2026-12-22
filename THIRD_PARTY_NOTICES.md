# Third-party notices

The shipped plugin bundle (`dist/`) contains only code from this repository. It has **no runtime dependencies**; the bundler inlines no third-party packages (see the runtime SBOM produced by `npm run release`, which lists no components other than the root).

Development-time tools (not shipped) include TypeScript, Vitest, esbuild, ESLint, Prettier, `@penpot/plugin-types` (types only), `playwright-core`, `@cyclonedx/cyclonedx-npm`, and, in `compat/angular`, the Angular compiler toolchain and Sass. Their licences are recorded in `package-lock.json` / `compat/angular/package-lock.json` and in the development SBOM (`*-sbom-dev.cdx.json`).

This repository itself has no licence file yet (a maintainer decision).
