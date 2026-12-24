# LayerCode review package: start here

- **Version:** {{VERSION}}
- **Source commit:** `{{COMMIT}}`
- **Package:** `{{NAME}}`

Everything in this folder can be read offline. It contains no credentials, no personal data and no network-dependent content.

This package describes what was built and tested. It is **not** a certification, an approval or a statement of compliance by any organisation.

## What LayerCode is

LayerCode is a Penpot plugin that reads the current selection, with read-only access (`content:read`), and generates Angular source files for a developer to copy or download. It has:

- no runtime dependencies;
- no backend;
- no storage;
- no network access of its own;
- no AI or remote service.

The runtime is eight static files served from an internal web server.

## Reading order

1. **`security/security-review-summary.md`.** Architecture, data flow, trust boundaries, permissions, network, storage, dependencies, controls, findings and residual risks, each with its evidence.
2. **`validation/validation-results.md`.** Every test report: version, commit, environment, date, result and limitations. The raw machine reports from real Penpot runs are next to it (`validation/*.json`).
3. **`security/offline-verification.md`.** The four levels of offline evidence, what each run proved, and the administrator acceptance checklist.
4. **`licenses/`.**
   - Licence inventory of every build-time package.
   - Evidence for packages without licence metadata (`license-evidence.json`).
   - Third-party notices.
   - LayerCode's licence (`LICENSE`, MIT), the Generated Code Permission (`GENERATED_CODE.md`) and the licensing decision record (`licensing.md`). `LICENSE` and `GENERATED_CODE.md` are also at the top level of this folder.
5. **`sbom/`.** CycloneDX SBOMs for the runtime (no components) and for the build environment, plus the inventory of the test-only Angular compatibility environments and the example application.
6. **`deployment/`.** Installation guide (files, supported Penpot versions, permissions, hosting, install, configuration, verification, troubleshooting, rollback, removal), plus the nginx and IIS configurations and the Penpot air-gap override.
7. **`documentation/`.** All project documentation, including the compatibility matrix (`penpot-compatibility.md`, `angular-compatibility.md`) and the known limitations (`known-limitations.md`).

## What to install

Only `runtime/{{NAME}}-plugin.zip`. Everything else is review material.

`source/` holds the complete source at the commit above and the example Angular application.

## Integrity

```bash
cd LayerCode-Review && sha256sum -c checksums/SHA256SUMS
```

The runtime and source archives are identical to the files listed in the release `SHA256SUMS`. The runtime bundle is reproducible: an independent clean build of the same commit produced byte-identical files (`validation/{{NAME}}-reproducibility.txt`, when present).

## Provenance

To rebuild everything from the source archive:

```bash
npm ci
npm run release
```

This needs Node.js and an npm registry or mirror. End users and administrators need neither.
