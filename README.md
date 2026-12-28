# LayerCode

LayerCode is a Penpot plugin that inspects the current selection and generates clean, deterministic Angular source code from it: a component class, template, stylesheet, optional module and an optional spec. It also reports design-quality findings (accessibility, structure, naming) next to the code.

It runs entirely inside Penpot from eight static files. There is no backend, no network access, no storage, no telemetry and no AI service. The same selection and settings always produce byte-identical output.

## Status

Stable technical release, not yet approved for any organisation's use; see [docs/validation-results.md](docs/validation-results.md) for the evidence behind every claim.

The generator, inspector UI and Penpot adapter are tested against:

- synthetic designs, a fake Penpot host and a real browser;
- real self-hosted Penpot instances, including one on a network-isolated test setup.

Limitations and their classification are in [docs/known-limitations.md](docs/known-limitations.md).

## What it does

- Reads the selected board, component or layer(s) through the plugin API (read-only; permission `content:read` only).
- Classifies layers into semantic HTML using explicit mappings, component metadata, layer names and node kind. Appearance alone never creates interactive elements.
- Plans layout: native flex and grid layouts are preserved, plain groups are inferred when safe, anything else falls back to explicit positioning with a finding.
- Emits an NgModule-based component by default, or a standalone component through configuration.
- Optional Reactive Forms, signal-based inputs/outputs, `@for` blocks or `*ngFor`, OnPush, BEM class names, design-token CSS custom properties.
- Maps design components to your own Angular components through a validated JSON configuration.
- Exports a deterministic ZIP (optionally with settings, quality reports and a manifest of file hashes), or copies individual files.
- Optional interactions in three modes — presentation only (the default), typed events and bindings, or a functional local example: searchable, filterable, sortable and paged lists and tables with row selection and row actions; native dropdowns, dialogs, toasts, alerts, loading and progress indicators, tooltips; tabs, accordions, collapsible sections, sidebar toggles, navigation and action menus; form validation, password visibility, reset and file selection. Native Angular only, no component library; each interaction can be switched off. See [docs/interactions.md](docs/interactions.md).
- Optionally imports a local data contract (OpenAPI/Swagger in JSON or YAML, or a sample JSON value), generates readonly TypeScript models, binds repeated rows to those models, and can generate a data-loading container with loading, empty, error and retry states, an `HttpClient` service or a call to your existing service, and deterministic mock data. Nothing is fetched and no credentials are handled; see [docs/data-binding.md](docs/data-binding.md).

Every generated variant in the test suite is compiled with strict template checking, its generated unit tests are run in a headless browser, and each component is rendered under a strict Content Security Policy without network access. This runs against both an older supported Angular release and the current one; see [docs/angular-compatibility.md](docs/angular-compatibility.md).

## Install the plugin in Penpot

Penpot installs a plugin from the URL of its `manifest.json`, and loads the plugin files from that address every time the plugin opens. You therefore build LayerCode once and serve the build folder from a web server that your browser can reach. A local server is included.

**You need:** Node.js 22 (22.13 or newer), 24, or 26 and newer (the CI uses 22), a Git checkout of this repository, and a Penpot instance with plugins available (the hosted service or a self-hosted instance).

### 1. Build

```bash
npm ci
```

```bash
npm run build
```

This writes the plugin to `dist/`: `manifest.json`, `plugin.js`, `ui.html`, `ui.js`, `ui.css`, `icon.png`, `icon.svg` and `VERSION`. Check the folder with:

```bash
npm run verify:dist
```

### 2. Serve the build

```bash
npm run serve
```

The server listens on your own machine only (`127.0.0.1`, port 4400), allows the cross-origin requests Penpot makes, and prints the manifest URL:

```
LayerCode is served at http://localhost:4400/manifest.json
```

Keep it running while you use the plugin. To use another port, run `PORT=4500 npm run serve` and use that port in the URL below.

### 3. Install in Penpot

1. Open any file in Penpot.
2. Open the **plugin manager**: press <kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>P</kbd> (Linux and Windows) or <kbd>⌘</kbd> <kbd>Alt</kbd> <kbd>P</kbd> (macOS), or use the plugins entry in the main menu or toolbar.
3. Paste `http://localhost:4400/manifest.json` into the URL field and choose **Install**.
4. Penpot shows the permissions the plugin asks for. LayerCode requests only **content:read**: it reads the shapes you select and never changes your file, uploads anything or stores data. Approve to finish.

### 4. Use it

Select a board, component or layers, then open **LayerCode** from the plugin manager. The panel shows the generated Angular files for the current selection and updates while you edit. See [Using it](#using-it).

### Updating, removing, and sharing

- **Update:** pull the new version, run `npm run build` again and reopen the plugin. If the old interface still appears, reload the Penpot tab.
- **Remove:** open the plugin manager, remove LayerCode, and stop the server. LayerCode stores nothing in Penpot or in the browser.
- **Team or offline networks:** administrators use the release package and need neither Node.js nor Internet access. They verify the checksums, unpack the plugin zip on an internal static web server on its own origin (nginx and IIS configurations are provided), and everyone installs from `https://<plugin-host>/manifest.json`. Details: [docs/installation.md](docs/installation.md) and [docs/deployment.md](docs/deployment.md).

### If the installation fails

- **Penpot cannot load the manifest:** check that `npm run serve` is still running and that `http://localhost:4400/manifest.json` opens in the same browser. If `localhost` does not resolve, try `http://127.0.0.1:4400/manifest.json`.
- **The browser blocks the local address:** some browsers refuse requests from an HTTPS page such as hosted Penpot to an HTTP address, even a local one. Use a browser that allows `localhost`, or serve `dist/` over HTTPS from an internal server as described above.
- **There is no plugin manager:** on a self-hosted instance, ask your administrator whether plugins are enabled.

More detail: [docs/installation.md](docs/installation.md) and [docs/troubleshooting.md](docs/troubleshooting.md).

These steps were performed in running, self-hosted Penpot instances; the versions exercised are listed in [Penpot compatibility](docs/penpot-compatibility.md). Please report anything that differs.

## Using it

Select a board, component or layers in Penpot and open the plugin. The **Code** tab shows the generated files, **Inspect** shows how layers were interpreted, **Quality** lists findings, and the settings dialog holds the generator configuration.

The **Data** tab binds repeated rows to data models, the **Diagnostics** tab runs an offline self-test and prepares a report that contains no design content, and the **Interactions** tab chooses the interaction mode (presentation only, typed events and bindings, or a functional local example) and switches each recognised interaction on or off, with a per-interaction preview of the affected files. Press <kbd>/</kbd> to search the shown file and <kbd>Alt</kbd>+<kbd>1</kbd>…<kbd>6</kbd> to switch tabs.

![LayerCode inside Penpot, generating code for the selected board](docs/images/penpot-selection.png)

The screenshot above was taken inside a running Penpot with a synthetic test design. The interface can also be opened outside Penpot (`npm run serve`, then `ui.html`) in a clearly labelled preview mode that uses a built-in sample; the two screenshots below were taken in that mode.

| Light                                                  | Dark                                                 |
| ------------------------------------------------------ | ---------------------------------------------------- |
| ![Preview mode, light theme](docs/images/ui-light.png) | ![Preview mode, dark theme](docs/images/ui-dark.png) |

## Interactions

Turn on **Typed events and bindings** or **Functional local example** in the Interactions tab, and a list of rows becomes a component with search, filters, sorting and paging that work together:

```html
@for (record of recordsPage(); track $index) {
<div class="records__record" role="row">…</div>
}
<nav class="records__pager" aria-label="Pagination">
  <button type="button" [disabled]="!hasPreviousRecordsPage()" (click)="previousRecordsPage()">
    Previous
  </button>
  <span aria-live="polite">{{ recordsPageLabel() }}</span>
  …
</nav>
```

A `Dialog/…` layer becomes a native `<dialog>` with focus handling, Escape and typed `confirmed` / `cancelled` outputs; a form with Reactive Forms gets validators and messages. In the events mode the component emits a typed query instead of filtering itself, so your service decides. Details and the full list: [docs/interactions.md](docs/interactions.md).

## Example application

`examples/inventory-app` is a small, separate Angular application. Its generated folder holds LayerCode output only: a bound list with a container, service, mock service and models; a stock manager and an "add an item" form generated in the functional interaction mode (search, status filter, sorting, paging, row selection, confirmation dialog, toast, loading and empty states, validation); and a sign-in form. The pages around them are handwritten glue. It is not part of the plugin. Build and check it with `npm ci` inside that folder and `npm run example:check` at the repository root.

## Documentation

[Architecture](docs/architecture.md) · [Configuration](docs/configuration.md) · [Component mapping](docs/component-mapping.md) · [Data binding](docs/data-binding.md) · [OpenAPI import](docs/openapi-import.md) · [API integration](docs/api-integration.md) · [Existing services](docs/existing-services.md) · [Safe regeneration](docs/safe-regeneration.md) · [Installation guide](docs/installation.md) · [Local acceptance guide](docs/local-acceptance-guide.md) · [Deployment](docs/deployment.md) · [Offline verification](docs/offline-verification.md) · [Penpot compatibility](docs/penpot-compatibility.md) · [Design conventions](docs/design-conventions.md) · [Code generation](docs/code-generation.md) · [Interactions](docs/interactions.md) · [Angular compatibility](docs/angular-compatibility.md) · [Security model](docs/security-model.md) · [Threat model](docs/threat-model.md) · [Testing](docs/testing.md) · [Performance](docs/performance.md) · [Known limitations](docs/known-limitations.md) · [Troubleshooting](docs/troubleshooting.md) · [Security review summary](docs/security-review-summary.md) · [Frozen release](docs/frozen-release.md) · [Reproducible builds](docs/reproducibility.md) · [Licensing](docs/licensing.md) · [Licence inventory](docs/license-inventory.md) · [Release process](docs/release-process.md) · [Development status](docs/development-status.md)

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License

The LayerCode plugin is licensed under the [MIT License](LICENSE).

Code that LayerCode generates is yours to use: the [Generated Code Permission](GENERATED_CODE.md) lets you use, change and ship it in private, proprietary and commercial applications without attributing LayerCode, and generated files carry no LayerCode header. Third-party components keep their own licences; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [Licensing](docs/licensing.md).
