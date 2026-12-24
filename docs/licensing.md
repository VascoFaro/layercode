# Licensing

**Decision:** LayerCode is licensed under the MIT License. The maintainer chose it; it replaces the earlier recommendation of Apache-2.0. The licence text, with the copyright line `Copyright (c) 2026 Vasco Faro`, is in [`LICENSE`](../LICENSE). `package.json` declares `"license": "MIT"` and keeps `"private": true`, so the package cannot be published to npm by accident.

## Why MIT fits

- It is short, widely understood and permissive: organisations can host, modify and redistribute the plugin internally without copyleft obligations.
- It is compatible with every licence found in the build toolchain (`docs/license-inventory.md`). The runtime bundle contains no third-party code, so nothing in it constrains the choice.
- MIT has no explicit patent grant. The maintainer accepted this trade-off for a small developer tool.

## Generated code

Generated Angular source is covered by a separate, additional permission in [`GENERATED_CODE.md`](../GENERATED_CODE.md): to the extent the LayerCode copyright holders own copyright in it, users may use it for any purpose, including private, proprietary and commercial applications, **without attributing LayerCode or reproducing its licence**. Generated files carry no LayerCode branding or copyright header (checked by `tests/licensing.test.ts`). Design content and third-party material in an application keep their own rights and licences.

## Where the licence is shipped

- Runtime plugin archive (`*-plugin.zip`): the eight runtime files plus `LICENSE`. The bundled `plugin.js` and `ui.js` start with the banner `/*! LayerCode | MIT License | Copyright (c) 2026 Vasco Faro */`. The `dist/` folder itself stays at the eight runtime files.
- Source archives (`*-source.tar.gz`, `*-source.zip`): the whole committed tree, including `LICENSE`, `GENERATED_CODE.md` and `THIRD_PARTY_NOTICES.md`.
- Security-review archive, deployment-docs archive and review package (`LayerCode-Review/` top level and `licenses/`): `LICENSE`, `GENERATED_CODE.md`, `THIRD_PARTY_NOTICES.md`.
- CycloneDX SBOMs: the root component records `MIT` (read from `package.json`).

## Third-party obligations

Third-party material is not relicensed. The runtime bundle (`dist/`) contains no third-party code. Development tools keep their own licences, listed in `docs/license-inventory.md` and `THIRD_PARTY_NOTICES.md`.

`@penpot/plugin-types` 1.7.0 is a development-only type package. Its metadata declares no licence; its published archive contains the full Mozilla Public License 2.0 text. The archive integrity and the licence-file hash are recorded in `scripts/license-evidence.json` and checked by `npm run license:inventory`. It provides TypeScript types only, is erased at compile time and is absent from `dist/`, so its file-level copyleft does not reach the shipped files.

## Open points for legal review

- Whether the archive-level MPL-2.0 evidence is sufficient for a types-only development dependency without licence metadata.
- This page is not legal advice.
