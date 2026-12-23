# Dependency policy

- Runtime bundle: zero third-party packages. A new runtime dependency needs a written justification, an open-source licence, exact version pinning and bundle-size review.
- Development dependencies are pinned exactly in `package.json` with `package-lock.json`; the Angular compatibility environment has its own `package.json` and lockfile and is never shipped.
- `npm audit` runs for the root toolchain and, separately, for the compatibility environment in CI.
- No paid, cloud-hosted or telemetry-enabled dependencies. No dependencies fetched at runtime or from a CDN.
- Updates: reviewed individually; run `npm run validate` and compare the SBOM.
- Licence inventory: development SBOM from `npm run release`; see THIRD_PARTY_NOTICES.md.

## Known audit findings

The baseline compatibility environment pins an older Angular major on purpose and therefore carries known advisories (8 at the last audit: 1 low, 4 moderate, 3 high; see `docs/security-review-summary.md`, finding R4). It is isolated from the shipped bundle. Those advisories concern Angular itself: applications should run generated code on a supported, patched Angular release.
