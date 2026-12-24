# Angular compatibility

LayerCode emits source text only; it has no Angular runtime dependency. Generated code is checked against two pinned, isolated test environments that are never shipped:

| Environment | Directory                | Angular | TypeScript | Sass   | Purpose                               |
| ----------- | ------------------------ | ------- | ---------- | ------ | ------------------------------------- |
| Baseline    | `compat/angular`         | 18.2.14 | 5.5.4      | 1.83.4 | oldest supported target               |
| Current     | `compat/angular-current` | 22.3.4  | 6.0.3      | 2.3.0  | latest release at the time of writing |

Architectures: NgModule (default) and standalone. The `angularMajor` option (18–22) only decides whether the `standalone` flag is written: NgModule components always state `standalone: false`, and standalone components state `standalone: true` only for targets before 19, where it was not the default. Output generated with the default target therefore also works on current releases (verified, see below).

## What `npm run compat*` verifies

For every synthetic fixture, in both architectures and three option variants (plain; Reactive Forms + signals; CSS + `*ngFor` + double quotes + 4-space indent), plus a mapped-component case; the interaction fixtures in events and functional mode; every fixture in functional mode; and a bound functional case (308 cases at 1.0.0):

1. **Sass** compiles every stylesheet.
2. **ngc** compiles everything with `strictTemplates`, strict input access modifiers, strict injection parameters and all extended diagnostics as errors.
3. **Specs run**: every generated `*.spec.ts` runs with Jasmine and TestBed in headless Chromium against the AOT output (`errorOnUnknownElements` and `errorOnUnknownProperties` on). The harness also checks that each rendered root element has its component stylesheet applied and a non-zero width.
4. **Strict render**: every component is rendered from the AOT output, with Angular packages linked ahead of time as the Angular CLI does, in a page whose CSP is `script-src 'self'` (no eval, no inline script), `style-src` limited to a nonce (Angular `CSP_NONCE`) and `connect-src 'none'`. Hostile fixture text must appear in the DOM character for character.
5. **Offline**: pages load from `file://`; any other request fails the run.

| Command                   | Environment | Target option                                       |
| ------------------------- | ----------- | --------------------------------------------------- |
| `npm run compat`          | baseline    | 18                                                  |
| `npm run compat:current`  | current     | 22                                                  |
| `npm run compat:portable` | current     | 18 (default settings output on the current release) |

Latest results: [validation-results.md](validation-results.md).

## Notes and limits

- The spec page allows `unsafe-eval` because TestBed compiles its testing module just in time, as in any Angular unit-test runner. The strict-render page does not, and covers production behaviour.
- Majors 19, 20 and 21 are not compiled separately; they sit between two verified releases and differ only in the documented `standalone` default.
- The baseline major is past upstream support, and its environment carries known advisories (see [dependency-policy.md](dependency-policy.md)). It exists to prove output still works on older projects; it is not a recommendation.
- Generated image sources point to `assets/<name>.png` placeholders that you must provide; the harness supplies 1×1 images.
