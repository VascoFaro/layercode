# Development status

Version 0.1.0-rc.1 (release candidate, not published).

## Milestones

| Milestone              | Outcome                                                                                |
| ---------------------- | -------------------------------------------------------------------------------------- |
| M0 Assessment          | Penpot plugin API read from the published plugin docs and `@penpot/plugin-types` 1.7.0 |
| M1 Foundation          | TypeScript strict project, build, lint, format, tests                                  |
| M2 Penpot integration  | adapter, messages, controller (fake-host tested)                                       |
| M3 IR                  | versioned IR, validation, limits                                                       |
| M4 Generator           | NgModule and standalone output                                                         |
| M5 Inspector UI        | code, inspect, quality, settings                                                       |
| M6 Semantics           | role classification, forms, repeats                                                    |
| M7 Layout              | flex, grid, inference, fallback                                                        |
| M8 Professional output | BEM, tokens, consolidated rules, signals, forms                                        |
| M9 Quality inspector   | stable rule ids, reports                                                               |
| M10 Security           | CSP, validation, escaping, zip guards                                                  |
| M11 Performance        | bench 10–1000 layers                                                                   |
| M12 CI/release         | workflow, SBOM, checksums                                                              |
| M13 Docs               | this documentation set                                                                 |
| M14 Audit              | see engineering-decisions.md and validation-results.md                                 |
| M15 Release candidate  | `npm run release` output                                                               |

## Not done

See [known-limitations.md](known-limitations.md) and ROADMAP.md. The most important gap: no run inside real Penpot.
