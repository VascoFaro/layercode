# Angular compatibility

LayerCode emits source text only; it has no Angular runtime dependency. Generated code is checked against a pinned baseline in `compat/angular`.

| Item                  | Value                                                                            |
| --------------------- | -------------------------------------------------------------------------------- |
| Baseline              | Angular 18.2.14 (compiler-cli, strict templates, extended diagnostics as errors) |
| TypeScript            | 5.5.4                                                                            |
| Sass                  | 1.83.4                                                                           |
| Architectures         | NgModule (default), standalone                                                   |
| `angularMajor` option | 18, 19, 20 – decides whether `standalone: true/false` is written explicitly      |

## What is verified

`npm run compat` generates every fixture in both architectures and three option variants (plain; Reactive Forms + signals; CSS + `*ngFor` + double quotes + 4-space indent), plus a mapped-component case, writes them to `compat/angular/.work` and runs `ngc` and `sass`. Latest result: 110 cases, 0 failures (see [validation-results.md](validation-results.md)).

## What is not verified

- Output for major versions other than the 18.2 baseline is **not compiled**; options for 19 and 20 only change the explicit `standalone` flag and rely on documented framework behaviour.
- The baseline major version is outside upstream long-term support; treat it as a compatibility floor, not a recommendation. Bump the pinned versions in `compat/angular` to test a newer major.
- Generated spec files are type-checked as part of the compile but not executed in a browser test runner.
