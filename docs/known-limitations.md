# Known limitations

Each limitation is classified as one of:

- **Blocker:** must be fixed before a release. **None are open.**
- **Important:** affects common use; a workaround is documented.
- **Acceptable:** a deliberate trade-off or a narrow case.
- **Future:** an enhancement, not a defect.

The verification status of each claim is in `docs/validation-results.md`.

## Important

| Limitation                                                                                                                                                                                                                                                                                                                          | Workaround / diagnostics                                                                                                                                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Downloads from the plugin frame go through a short-lived pop-up. Penpot's iframe sandbox has no `allow-downloads`, and LayerCode keeps `content:read` only. A browser or policy that blocks new windows can stop the file, and the plugin cannot always tell: Chromium returns a live window object even when it blocks the window. | After every embedded download the plugin shows a note naming **Copy** and **Copy all**; these need neither pop-ups nor permissions. If the browser refuses the pop-up outright, the note says "Nothing was saved". Verified in real Penpot with the pop-up blocker on and new windows blocked. |
| Repeated rows get identically named action buttons (for example several "Remove"), and generated data tables use ARIA roles on `div`s instead of native `<table>` markup.                                                                                                                                                           | Add a row-specific `aria-label` (for example `'Remove ' + row.name`) and switch to `<table>` in the generated template where a native table is wanted. The code is plain Angular and safe to edit.                                                                                             |
| Images, icons and vectors are emitted as placeholders (`assets/<name>.png`); no asset or SVG export.                                                                                                                                                                                                                                | Export assets from Penpot and place them at the referenced path. The Quality tab reports each image fill.                                                                                                                                                                                      |
| Only list rows can be bound to data. Single text, input and button bindings have no visual editor.                                                                                                                                                                                                                                  | Wire them by hand, or write the binding JSON in the Data tab (`docs/data-binding.md`).                                                                                                                                                                                                         |
| Containers load only the first bound list through its GET operation without required parameters. Other operations exist as service methods only and are never called automatically.                                                                                                                                                 | Call the other methods from your own code.                                                                                                                                                                                                                                                     |
| Real-Penpot acceptance covers Chromium only, Penpot 2.18.7 (also network-isolated) and 2.20.0.                                                                                                                                                                                                                                      | Run the acceptance checklist in `docs/offline-verification.md` for other browsers and versions.                                                                                                                                                                                                |
| A stock Penpot frontend image exits on a network without DNS. Its nginx proxies two external hosts; this is unrelated to LayerCode.                                                                                                                                                                                                 | Use the site override in `integration/penpot/airgap/external-locations.conf` (see `docs/offline-verification.md`).                                                                                                                                                                             |

| Interactions are recognised from layer names and semantic roles (for example `Dialog/…`, `Tabs` + `Panel`, `Select/Status`). Anything not recognised stays presentation code. | Rename layers as described in `docs/interactions.md`, or add the behaviour by hand. The Interactions tab lists what was recognised before export. |

## Acceptable

- Interactions, functional mode: sample dropdown options and sample rows are placeholders (reported as `LC-INT-005`); removed rows are hidden locally and the typed output tells your code which row to delete.
- Collections: refresh, reconciliation and stale-dialog specs run for both element mode (a writable signal) and component mode (an input updated with `setInput`). Rows whose runtime id is missing or shared are ambiguous: they cannot be selected or removed (disabled checkbox, `<list>AmbiguousKeys`). Ownership: removal is a local, per-component hiding by id; in component mode a host refresh that still contains a removed id keeps it hidden, so backend-owned deletion must be done by the host's data. Derived counts need an integer plus a caption and a match with the sample rows; "Total" is bound only when the component has one list; identical cards may be merged into a repeat list.
- Collections: the "Total" card is not bound when the board holds several lists (it is reported, not guessed). Selection reconciliation runs in a signal effect, so it takes effect at the next change detection. Removed rows stay hidden even if a later refresh no longer contains them (local examples); backend-owned removal belongs to the host's data.
- Interactions: dialogs are matched to buttons by English verbs and object words. Other languages rely on explicit associations (the same layer variant, for example `Button/Remove device` and `Dialog/Remove device`) or on toggles; ties are reported (`LC-INT-008`), never guessed.
- Repeated rows: only colour differences (fill, text colour, stroke colour) are explained, by parity or by one text field. Rows that also differ in font, size or structure stay separate elements with `LC-REPEAT-003`.
- Fluid layout: items shrink and wrap with plain CSS (no breakpoints). Absolutely positioned layers keep their coordinates and can still overflow a narrow screen; a grid layout keeps its tracks. Verified on a 360px viewport for the real-world fixtures only.
- Windows: the unit, snapshot, build and dist checks run on Windows in CI. The Angular compatibility harness, the browser tests, the example app check, the release and the Penpot acceptance run are verified on Linux only.
- Interactions: validation is generated only with Reactive Forms; with Reactive Forms off it is listed as unavailable.

- Settings are not persisted, because that would need an extra storage permission. Teams share them with Settings → Export/Import or Copy settings.
- Only the first fill of a layer is used. Blend modes and some effects are ignored. Mixed text styles use the dominant style.
- Inferred layout is heuristic. Uncertain guesses are reported as findings, not hidden.
- Selections above 2000 nodes or depth 32 are truncated with a notice.
- Screen-mode output wraps the page in `<main>`. Inside an application shell that already has `<main>`, change it to `<section>`.
- Unbound forms (Reactive Forms off) emit a submit event without values. Turn on Reactive Forms for a typed value.
- Generated element ids derived from long or hostile labels are safe but can be long or truncated mid-word.
- The browser preview (outside Penpot) uses a built-in sample and does not replace Penpot.
- Pop-up download behaviour is verified in Chromium only. Firefox ties its download prompt to the window that started it. Copy works in every browser.
- Config schema v1 is the only version, so no migration code exists yet. A newer schema is rejected.

## Future

- Native table markup and per-row accessible names generated automatically.
- Visual editor for single-element, form and button bindings.
- Penpot design-token API mapped to generated design tokens. Applied colour tokens are already named in the styles.
- Asset and SVG export, if Penpot export APIs can be used without widening permissions.
- Generated output compiled against further Angular majors; only the two pinned environments are exercised (see `docs/angular-compatibility.md`).
- `@penpot/plugin-types` (development only, MPL-2.0) has no licence metadata; its licence evidence is the text in its archive, to be confirmed by legal review (`docs/licensing.md`).
