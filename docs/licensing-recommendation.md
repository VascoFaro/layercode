# Licensing recommendation (owner decision required)

**Status: no licence is applied.** Nothing in this repository grants a licence. Until the owner decides, all rights are reserved by default. This page prepares the decision; it changes nothing on its own.

## Recommendation

Apache License 2.0 is the preferred candidate, **if the owner confirms they hold the rights to license all of the code**: authorship, the employment or contract terms of every contributor, and any assignment of rights.

Why Apache-2.0 fits this project:

- It is permissive, so organisations can host, modify and redistribute the plugin internally without copyleft obligations.
- It includes an explicit patent grant and patent-termination clause, which reviewers in larger organisations usually ask for.
- It is compatible with every licence found in the build toolchain (see `docs/license-inventory.md`). The runtime bundle has no third-party code, so nothing in it constrains the choice.
- `@penpot/plugin-types` (MPL-2.0; evidence in `docs/license-inventory.md`) is used for type checking only and is erased from the bundle, so its file-level copyleft does not reach the shipped files.

Alternatives, if Apache-2.0 is not acceptable:

- **MIT:** shorter, but it has no explicit patent grant.
- **MPL-2.0:** file-level copyleft, the same licence as Penpot's plugin types.
- **Proprietary/internal:** keep all rights reserved and grant internal use through a separate notice.

## What applying it would involve (only after approval)

1. Add `LICENSE` with the unmodified Apache-2.0 text.
2. Add a `NOTICE` file naming the copyright holder the owner specifies.
3. Set `"license": "Apache-2.0"` in `package.json`, and replace "No licence has been chosen yet" in `README.md`, `THIRD_PARTY_NOTICES.md` and `docs/release-process.md`.
4. Re-run `npm run release`. The SBOM and the inventory then carry the licence.

Optional: add per-file headers. They are not required by Apache-2.0.

## Open points for legal review

- Rights confirmation for all contributions (see above).
- The `@penpot/plugin-types` package ships no `license` field in its metadata. Its licence evidence is the MPL-2.0 text inside the published archive. Legal should confirm that this evidence is enough for a types-only development dependency.
- Generated Angular code is produced from the user's own designs. Whether generated output carries any licence from LayerCode should be stated explicitly when the licence is chosen. The recommended wording is "output is not covered by the LayerCode licence".
