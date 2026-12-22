# Known limitations

- **Not tested inside a real Penpot instance.** Adapter behaviour is checked with a fake host only. Unverified assumptions: `shapechange` fires for nested edits; `penpot.ui.open` sizing; `select-node` navigation; clipboard and download permissions in the plugin iframe; `setTimeout` availability in the sandbox (scheduler is injectable).
- Images, icons and vectors are emitted as placeholders; no asset or SVG export.
- Only the first fill of a layer is used; blend modes and some effects are ignored.
- Mixed text styles use the dominant style.
- Penpot tokens API is not mapped to design tokens.
- Contract/binding editing is JSON-only for now; there is no visual editor yet.
- Settings are not persisted; import/export only. Config schema v1 has no migrations.
- Inferred layout is heuristic; wrong guesses are reported as findings, not hidden.
- Generated output is compiled and run against Angular 18.2 and 22.3 only; majors 19–21 are inferred from those two.
- Selections above 2000 nodes or depth 32 are truncated with a notice.
- The preview mode in a plain browser uses a built-in sample and is not a substitute for Penpot.
- No licence has been selected.
