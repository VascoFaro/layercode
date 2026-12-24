# Safe regeneration

Generated files are meant to be reviewed and owned by your team. LayerCode never overwrites anything by itself: it produces files in memory and a ZIP you unpack.

## Structure

- The **presentation component** (`<name>.component.*`) holds markup, styles and inputs/outputs. Regenerate it freely.
- The **container** (`<name>-container.component.*`), **service**, **mocks** and **models** are separate files, so data-loading code you edit does not live in the presentation component.
- Output is deterministic: same design and settings produce byte-identical files, so a regeneration produces a clean diff.

## Manifest

"Export ZIP" with _With config and reports_ adds `layercode.manifest.json`: generator version, settings schema version, profile, architecture, Angular target, SHA-256 of the exported settings and, per file, path, role, size and SHA-256. It contains no timestamps or machine information.

## Recommended Git workflow

1. Generate into a clean branch and commit the files as the "generated baseline".
2. Edit freely on top (data wiring, naming, tweaks).
3. After a design change, regenerate on a new branch from the baseline commit, commit, and merge or rebase your edits onto it: Git shows exactly what the design change touched.
4. Use the manifest hashes to see which files you edited since generation: a file whose hash differs was modified locally. (`compareWithManifest` in `src/core/manifest.ts` implements the comparison.)

LayerCode does not merge files for you and does not delete files that a newer generation no longer produces.
