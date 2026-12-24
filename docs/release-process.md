# Release process

1. Run `REQUIRE_BROWSER=1 npm run validate`. It needs `compat/angular` and `compat/angular-current` installed.
2. Run the real-Penpot acceptance runs and record them in `docs/validation-results.md`:
   - `integration/penpot/penpot.sh test`
   - `integration/penpot/penpot.sh isolated-test`
3. Copy the JSON reports into `docs/evidence/`.
4. Update the version in `package.json`, `package-lock.json` (root entries) and `src/core/manifest.ts`, then update `CHANGELOG.md`.
5. Commit, then run `npm run release`. It refuses a dirty tree and writes `release/` with:

   | File                                                           | Contents                                                          |
   | -------------------------------------------------------------- | ----------------------------------------------------------------- |
   | `*-plugin.zip`                                                 | the runtime: 8 files + `LICENSE`                                  |
   | `*-source.zip`, `*-source.tar.gz`                              | the complete source at HEAD                                       |
   | `*-example-app.zip`                                            | the example Angular application, sources only                     |
   | `*-deployment-docs.zip`                                        | docs, nginx/IIS configurations, Penpot air-gap override           |
   | `*-example-output.zip`                                         | example generated code                                            |
   | `*-security-review.zip`                                        | the reviewer documents                                            |
   | `*-review-package.zip`                                         | the consolidated `LayerCode-Review/` folder with `START-HERE.md`  |
   | `*-sbom-runtime.cdx.json`, `*-sbom-build-environment.cdx.json` | CycloneDX SBOMs                                                   |
   | `*-compat-inventory.json`                                      | locked packages of the test-only environments and the example app |
   | `*-reproducibility.txt`                                        | the clean-clone build comparison                                  |
   | `SHA256SUMS`                                                   | checksums of all the above                                        |

6. Check reproducibility of the package: run `npm run release` a second time and compare `SHA256SUMS`. Only the reproducibility record may differ, and only if it contains timing information.

## Keeping the artifacts

The release is fully reproducible from the commit. To recover it, check out the commit and run `npm ci && npm run release`.

The CI `package` job also uploads the release folder as a workflow artifact (kept for 90 days). **This repository is public, so its workflow artifacts can be downloaded by others.** They contain only material derived from the public source: code, documentation, SBOMs and checksums; no credentials, no test reports with account data, no private information. For long-term retention, and for any review material that is not public, a maintainer copies the release folder to the organisation's approved internal storage. Do not upload private review material to public locations.

## Publishing

Publishing is a maintainer action outside this repository's automation: no workflow publishes anything. LayerCode is licensed under the MIT License; every archive carries the licence as described in `docs/licensing.md`, and `package.json` stays `"private": true` so nothing is published to npm by accident.
