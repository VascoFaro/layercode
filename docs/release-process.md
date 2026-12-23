# Release process

1. `npm run validate` (needs `compat/angular` and `compat/angular-current` installed) and, with a browser available, `REQUIRE_BROWSER=1 npm test`.
2. Update `package.json` version, `CHANGELOG.md`, and `docs/validation-results.md`.
3. Commit; `npm run release` produces `release/`: runtime plugin zip, source archive and zip, example-app zip, deployment-docs zip, example-output zip, security-review zip, runtime and build-environment CycloneDX SBOMs, compat inventory, the reproducibility record (`npm run repro`: clean clone with `npm ci`) and `SHA256SUMS`. Set `LAYERCODE_SKIP_REPRO=1` to skip the slow clone build for a local trial.
4. Perform the manual Penpot checks in testing.md.
5. Publishing is a maintainer action outside this repository's automation; no workflow here publishes anything. The CI `package` job only uploads the candidate as a workflow artifact.

Choosing a licence is required before any public release.
