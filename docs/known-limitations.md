# Known limitations

- **Real Penpot coverage is partial.** Verified in Penpot 2.18 only (see `docs/penpot-compatibility.md`): install, permission prompt, open, selection, nested selection, live updates for text and size edits, page change, copy, download and ZIP export, browser refresh, and operation with all non-local requests blocked. Not verified: other Penpot versions, Penpot server restart, listener clean-up after repeated open/close, grid layouts, component libraries, tokens and images in a real design, other browsers.
- Downloads from the plugin iframe rely on a pop-up (Penpot's sandbox has no `allow-downloads`); a browser pop-up blocker can prevent them. Copy to the clipboard works as a fallback.
- Images, icons and vectors are emitted as placeholders; no asset or SVG export (needs Penpot export APIs that could not be verified).
- Containers require component mode and a list bound to a model; only the first bound list is loaded, and only the list operation (GET, no required parameters) is wired. Other operations exist as service methods only.
- Only list rows can be bound; single text, input and action bindings are not available yet. Row payloads are the whole item or one primitive property.
- Bound lists have no sample data, so the generated spec does not click their rows.
- The shared `api-config.ts` token is duplicated per export; keep one copy when generating several components (documented in `docs/api-integration.md`). Several components do compile together in the example application.
- Inspector tabs Bindings/Integration are combined in one Data tab. Code search (`/`), view shortcuts (Alt+1..5) and a Diagnostics tab exist; preferences are deliberately not persisted (a storage permission would be needed; see `docs/security-model.md`).
- Only the first fill of a layer is used; blend modes and some effects are ignored.
- Mixed text styles use the dominant style.
- Penpot tokens API is not mapped to design tokens.
- Contract/binding editing is JSON-only plus the list-binding controls of the Data tab; there is no visual editor for single-element bindings, form controls or button actions.
- Settings are not persisted; import/export only. Config schema v1 is the only version, so no migration code exists yet; a newer schema is rejected and an older one cannot occur. Profiles are `ngmodule`, `standalone`, `minimal` and `custom`.
- Inferred layout is heuristic; wrong guesses are reported as findings, not hidden.
- Generated output is compiled and run against Angular 18.2 and 22.3 only; majors 19–21 are inferred from those two.
- Selections above 2000 nodes or depth 32 are truncated with a notice.
- The preview mode in a plain browser uses a built-in sample and is not a substitute for Penpot.
- No licence has been selected.
