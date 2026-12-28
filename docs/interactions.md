# Interactions

LayerCode can add behaviour to the generated component. It is optional: the default mode generates presentation code exactly as before. Everything is native Angular, HTML and CSS — no component library, no runtime package from LayerCode, and no request is ever sent by the generated code.

## Modes

Choose the mode in the **Interactions** tab of the inspector, or with `interactions.mode` in the settings.

| Mode                                    | What is generated                                                                                                                                                                                                                                                     |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `presentation` (default)                | Markup, styles and the existing typed outputs only. The tab still lists what could be generated.                                                                                                                                                                      |
| `events` — typed events and bindings    | Typed inputs, outputs and UI state (open/closed, selected tab, query). Lists emit a typed query (search, filters, sort, page) and take a `<list>Total` input, so filtering and paging happen in your data source. Nothing is decided for you.                         |
| `functional` — functional local example | Everything in `events`, plus local behaviour that works on the data the component already has: filtering, sorting and paging in memory, sample dropdown options, dialogs opened by matching buttons, row removal behind a confirmation dialog, toasts, form feedback. |

Each recognised interaction is listed with an id (for example `collection:record:search`) and can be switched on or off; `interactions.toggles` stores only the choices that differ from the default. Unavailable interactions are listed with the reason (for example validation needs Reactive Forms). The tab's **Preview** shows how many lines each generated file gains or loses before you export.

## What is recognised

Recognition uses layer names and the semantic role the generator already assigns. Rename layers in Penpot to steer it.

| Design                                                               | Generated                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repeated rows (a list or table)                                      | Case-insensitive search over the text fields, optional debounce, filters (a `Select/<field>` dropdown, boolean fields, or configured select / boolean / numeric range / date range filters), reset, sorting (header buttons with `aria-sort` when a header row matches the cells, otherwise a "Sort by" select and direction), paging with configurable page sizes, single or multiple row selection with select-all on the page, expandable row details, loading and empty states. All share one query: filtering updates paging, selection and the empty state. Reset clears the search and every filter (the design's own reset button is used when there is one); an "All …" option is selectable and keeps the design's text; a filter value that is no longer among the options is ignored; dropdown options come from the values in the list. |
| `Button/...` inside a row whose label is Remove / Delete             | Functional: the row is removed locally and the typed output still fires; when the design has a dialog about the same action ("Remove this item?"), it asks first and removes only after confirmation. A toolbar Remove / Delete button next to a selectable list removes the selected rows after confirmation and emits them (`readonly T[]`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `Select/...`, `Dropdown/...` (`Select/Multiple` for several values)  | Native `<select>`: typed `SelectOption` options input (value, label, disabled), placeholder, selected value state, disabled input, typed change output, optional model binding. With Reactive Forms the form control is kept.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `Dialog/...`, `Modal/...`                                            | Native `<dialog>` with `showModal()`, `aria-labelledby` on the heading, focus on the cancel button, Escape handled through the `cancel` event, typed confirmed and cancelled outputs. Functional: the button whose intent matches the dialog opens it (see [How dialogs are matched](#how-dialogs-are-matched)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `Toast/...`, `Snackbar/...`, `Notification/...`                      | A `role="status"` live region with a typed list of messages, `showToast()` / `dismissToast()`, optional auto-close (`toastMs`) with timers cleared on destroy.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `Alert/...`, `Banner/...` (`Alert/Error` uses `role="alert"`)        | Visibility state, show/hide methods, a dismissed output for a dismiss button. In forms (functional) error alerts appear on an invalid submit and success alerts after a valid one.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `Spinner`, `Loader` · `Progress` · `Tooltip` (after its trigger)     | Loading indicator bound to a `loading` input · `role="progressbar"` with a clamped value input · tooltip shown on hover and focus, hidden on Escape, linked with `aria-describedby`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `Tabs` with `Tab` children and following `Panel` layers              | `tablist` / `tab` / `tabpanel` roles, `aria-selected`, roving `tabindex`, arrow keys, Home and End, typed tab id output.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `Accordion` · `Collapsible`, `Disclosure`, `Details`                 | Header buttons with `aria-expanded` and `aria-controls`, regions, typed toggle output; an accordion keeps one section open.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `Sidebar`, `Drawer`, `Filters` and a button such as "Toggle sidebar" | Visibility state with `aria-expanded` / `aria-controls` and a typed output.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `Nav/...` with links or buttons                                      | `aria-current="page"` on the current item and a typed navigation output (no router is assumed).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `ActionMenu`, `DropdownMenu`, `MoreActions` (first button = trigger) | Menu button with `aria-haspopup`, `role="menu"` / `menuitem`, focus moved into the menu, arrow keys, Escape, typed action output.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Forms                                                                | With Reactive Forms: `Validators` from the design (`Input/Email`, a label ending in `*`) and from `interactions.validation` (required, email, min/max length, min/max), messages under each control, `aria-invalid` / `aria-describedby`, dirty/touched handling, all fields marked touched on an invalid submit. Also: a `submitting` input, reset buttons, password visibility toggle, date inputs, local file selection with a typed `File[]` output.                                                                                                                                                                                                                                                                                                                                                                                             |

## Settings

```json
{
  "interactions": {
    "mode": "functional",
    "toggles": { "collection:record:selection": true, "collection:record:debounce": true },
    "collections": {
      "Record": {
        "search": ["name", "owner"],
        "sort": ["name"],
        "filters": [{ "property": "stage", "kind": "select", "label": "Stage" }],
        "selection": "multiple",
        "pageSizes": [10, 25]
      }
    },
    "options": { "Select/Stage": ["Open", "Done"] },
    "validation": { "email": { "required": true, "email": true, "maxLength": 120 } },
    "debounceMs": 300,
    "toastMs": 4000
  }
}
```

Collection keys are the layer name of the first row; field names are row field names (text layer names) or properties of the bound model. Every value is validated like the rest of the configuration: names must be identifiers, labels plain text, numbers within limits; unknown keys and keys such as `__proto__` are rejected. Nothing in the settings is executable.

## Example

The functional mode turns a bound table into a working, typed component (excerpt):

```ts
readonly stockRowsQuery = signal<StockQuery>({ search: '', sortBy: null, sortDirection: 'asc', page: 1, pageSize: 5, filters: { status: '' } });

readonly stockRowsMatches = computed<readonly Stock[]>(() => {
  const term = this.stockRowsQuery().search.trim().toLowerCase();
  const filters = this.stockRowsQuery().filters;
  return this.stockRowsSource().filter(
    (stockRow) =>
      !this.removedStockRows().includes(stockRow) &&
      (term === '' || [stockRow.name].some((value) => value.toLowerCase().includes(term))) &&
      (filters.status === '' || stockRow.status === filters.status),
  );
});
```

The complete files are in `examples/inventory-app/src/app/generated/stock-manager.component.*` and `stock-form.component.*`.

## How dialogs are matched

A button opens a dialog only when they are about the same thing. The generator reads an intent from each:

- the **verb** of the button label (`Add`, `Create`, `New`, `Edit`, `Update`, `Remove`, `Delete`, `Archive`, `Confirm`, `Cancel`, `Reset`, …, with common synonyms), and the **object**: the remaining words (`device`, `user`);
- for the dialog, the layer variant (`Dialog/Remove device`), its title ("Remove device?") and its confirm button ("Remove").

| Button and dialog                                                     | Result                                                                              |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Same layer variant: `Button/Remove device` and `Dialog/Remove device` | Explicit association: always opens                                                  |
| Same verb and a shared object: "Remove device" and "Remove device?"   | Opens                                                                               |
| Same verb, one side names no object: "Delete" and "Delete user?"      | Opens when it is the only candidate                                                 |
| Different verbs: "Add device" and "Remove device?"                    | Never opens (a generated spec checks this)                                          |
| List rows have no unique identifier                                   | Selection and removal compare by reference; `LC-INT-009` suggests a `trackBy` field |
| A numeric card cannot be tied to the list                             | The design number is kept; `LC-INT-010` explains how to bind it                     |
| Two dialogs fit equally well                                          | None is chosen; `LC-INT-008` names the button and dialogs                           |
| A dialog no button opens (and no row action uses)                     | Kept closed; `LC-INT-007`                                                           |

The `interactions.toggles` setting overrides the automatic choice in both directions (`button:<key>:open-dialog`), as listed in the Interactions tab.

For a destructive verb (remove, delete, archive) the click does not act: it records the pending action and opens the dialog. Confirm runs the action and emits its event; cancel or Escape drops it and emits the dialog's cancelled event. Generated specs check that the event fires only after confirmation and never after cancelling.

## Quality and safety

- Internal state uses signals; inputs and outputs follow the `signals` setting (`input()` / `output()` or decorators); OnPush is kept; no `any`; no empty methods; NgModule and standalone are both supported.
- Unknown business logic is never invented: actions emit typed events. Existing services, models and the local OpenAPI contract are used as before, and no API operation is called automatically.
- Design text never becomes an expression: identifiers are derived through the name registry, ids are lowercase slugs, and every generated binding is checked against a small expression grammar (no assignment, indexing, string building or global objects) and a binding-target check (an attribute-name grammar plus a deny-list of event handlers, `innerHTML`, `outerHTML`, `srcdoc`, URL attributes and `style`) before it is written.
- Every interaction comes with generated specs (keyboard, focus, typed payloads, combined filtering and paging). They are compiled with strict templates and run in a browser on both pinned Angular toolchains; see [validation-results.md](validation-results.md).

## Limits

- Recognition depends on layer names; anything not recognised stays presentation code and can be wired by hand.
- Sample dropdown options and sample rows are placeholders for the functional example (a finding says so).
- Removal in the functional mode hides rows locally; persisting it is your code's job (the typed output tells you which row).
- Intent matching knows English verbs only. Labels in other languages fall back to explicit associations (same layer variant) or toggles; an ambiguous case is reported, never guessed.
