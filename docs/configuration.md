# Configuration

Settings are edited in the settings dialog and can be imported/exported as JSON (schema version 1). Nothing is persisted automatically. Unknown keys, forbidden keys (such as `__proto__`), oversized files (over 1 MiB) and invalid values are rejected with a message.

| Key                            | Values                                                                                                                                                               | Default          |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `profile`                      | `ngmodule`, `standalone`, `minimal`, `custom`                                                                                                                        | `ngmodule`       |
| `architecture`                 | `ngmodule`, `standalone`                                                                                                                                             | `ngmodule`       |
| `angularMajor`                 | 18–22 (decides whether `standalone: true` is written; NgModule output always states `standalone: false`)                                                             | 18               |
| `prefix`                       | valid selector prefix                                                                                                                                                | `app`            |
| `styleFormat`                  | `scss`, `css`                                                                                                                                                        | `scss`           |
| `indent`                       | 2, 4, `tab`                                                                                                                                                          | 2                |
| `quote`                        | `single`, `double`                                                                                                                                                   | `single`         |
| `changeDetection`              | `onpush`, `default`                                                                                                                                                  | `onpush`         |
| `signals`                      | boolean (signal `input()`/`output()`)                                                                                                                                | false            |
| `reactiveForms`                | boolean                                                                                                                                                              | false            |
| `controlFlow`                  | `blocks`, `directives`                                                                                                                                               | `blocks`         |
| `generateTests`                | boolean                                                                                                                                                              | true             |
| `fileNaming`                   | `suffixed`, `plain`                                                                                                                                                  | `suffixed`       |
| `mode`                         | `auto`, `element`, `component`, `screen`                                                                                                                             | `auto`           |
| `responsive`                   | `fixed` (exact design sizes), `fluid` (design sizes as maximums: blocks shrink, toolbars wrap, tables scroll, dialogs fit the screen; see `docs/code-generation.md`) | `fixed`          |
| `inferLayout`                  | boolean                                                                                                                                                              | true             |
| `designTokens`                 | boolean (colour custom properties)                                                                                                                                   | true             |
| `units`                        | `px`, `rem`                                                                                                                                                          | `px`             |
| `repeatThreshold`              | integer ≥ 2                                                                                                                                                          | 3                |
| `accessibilityChecks`          | boolean                                                                                                                                                              | true             |
| `aliases`                      | map of layer-name prefix → built-in role                                                                                                                             | `{}`             |
| `mappings`                     | component mappings, see [component-mapping.md](component-mapping.md)                                                                                                 | `[]`             |
| `importPolicy.allowedPrefixes` | allowed import path prefixes                                                                                                                                         | `./`, `../`, `@` |
| `interactions`                 | mode (`presentation`, `events`, `functional`), toggles and options; see [interactions.md](interactions.md)                                                           | presentation     |

The configuration is parsed by a hand-written validator in `src/core/config.ts`; see `tests/config.test.ts` for accepted and rejected examples.
