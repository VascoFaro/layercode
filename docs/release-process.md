# Release process

1. `npm run validate` (needs `compat/angular` and `compat/angular-current` installed) and, with a browser available, `REQUIRE_BROWSER=1 npm test`.
2. Update `package.json` version, `CHANGELOG.md`, and `docs/validation-results.md`.
3. Commit; `npm run release` produces `release/` with the plugin zip, source archive (of `HEAD`), runtime and development CycloneDX SBOMs and `SHA256SUMS`. The plugin zip is reproducible (checked: two consecutive runs are byte-identical).
4. Perform the manual Penpot checks in testing.md.
5. Publishing is a maintainer action outside this repository's automation; no workflow here publishes anything. The CI `package` job only uploads the candidate as a workflow artifact.

Choosing a licence is required before any public release.
