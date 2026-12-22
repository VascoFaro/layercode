# LayerCode

LayerCode is a Penpot plugin that inspects the current selection and generates clean, deterministic Angular source code from it: a component class, template, stylesheet, optional module and an optional spec. It also reports design-quality findings (accessibility, structure, naming) next to the code.

It runs entirely inside Penpot. There is no server, no network access, no telemetry and no AI service. The same selection and settings always produce byte-identical output.

## Status

Release candidate. The generator, inspector UI and Penpot adapter are implemented and tested against synthetic designs, a fake Penpot host and a real browser. **It has not yet been exercised inside a running Penpot instance**; see [docs/known-limitations.md](docs/known-limitations.md) and the manual procedure in [docs/testing.md](docs/testing.md). Evidence for every claim here is in [docs/validation-results.md](docs/validation-results.md).

## What it does

- Reads the selected board, component or layer(s) through the plugin API (read-only; permission `content:read` only).
- Classifies layers into semantic HTML using explicit mappings, component metadata, layer names and node kind. Appearance alone never creates interactive elements.
- Plans layout: native flex and grid layouts are preserved, plain groups are inferred when safe, anything else falls back to explicit positioning with a finding.
- Emits an NgModule-based component by default, or a standalone component through configuration.
- Optional Reactive Forms, signal-based inputs/outputs, `@for` blocks or `*ngFor`, OnPush, BEM class names, design-token CSS custom properties.
- Maps design components to your own Angular components through a validated JSON configuration.
- Exports a deterministic ZIP, or copies individual files.

Every generated variant in the test suite is compiled with strict template checking, its generated unit tests are run in a headless browser, and each component is rendered under a strict Content Security Policy without network access. This runs against both an older supported Angular release and the current one; see [docs/angular-compatibility.md](docs/angular-compatibility.md).

## Install (development build)

```bash
npm ci
npm run build
```

Then load `dist/manifest.json` in Penpot (Plugins manager, install from URL) after serving `dist/` locally with `npm run serve`. Detailed steps: [docs/installation.md](docs/installation.md). Fully offline installation: [docs/offline-installation.md](docs/offline-installation.md).

## Using it

Select a board, component or layers in Penpot and open the plugin. The **Code** tab shows the generated files, **Inspect** shows how layers were interpreted, **Quality** lists findings, and the settings dialog holds the generator configuration.

The user interface can also be opened outside Penpot (`npm run serve`, then `ui.html`) in a clearly labelled preview mode that uses a built-in sample; the screenshots below were taken in that mode, not inside Penpot.

| Light                                                  | Dark                                                 |
| ------------------------------------------------------ | ---------------------------------------------------- |
| ![Preview mode, light theme](docs/images/ui-light.png) | ![Preview mode, dark theme](docs/images/ui-dark.png) |

## Documentation

[Architecture](docs/architecture.md) · [Configuration](docs/configuration.md) · [Component mapping](docs/component-mapping.md) · [Design conventions](docs/design-conventions.md) · [Code generation](docs/code-generation.md) · [Angular compatibility](docs/angular-compatibility.md) · [Security model](docs/security-model.md) · [Threat model](docs/threat-model.md) · [Testing](docs/testing.md) · [Performance](docs/performance.md) · [Known limitations](docs/known-limitations.md) · [Troubleshooting](docs/troubleshooting.md) · [Release process](docs/release-process.md) · [Development status](docs/development-status.md)

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). No licence has been chosen yet; until the maintainers add one, all rights are reserved by default.
