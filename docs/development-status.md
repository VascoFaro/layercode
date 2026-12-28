# Development status

Version 1.0.0 (technical release, not published; organisational approval is separate).

**Feature freeze:** feature development is frozen at 1.0.0. The owner authorised one addition after the first freeze: the optional interaction layer (`docs/interactions.md`), whose default mode leaves the output unchanged. It was validated again in full (`docs/validation-results.md`). Until the release is approved or rejected, only defect fixes found by local acceptance testing or the security review are accepted, each with a regression test and new evidence in `docs/validation-results.md`.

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

## Maturation milestones (M16-M32)

| Milestone                          | Status                                                                                                             |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| M16 Real Penpot integration        | **partly verified** in Penpot 2.18 through `npm run penpot:e2e`; remaining items listed in penpot-compatibility.md |
| M17 Typed contracts                | done for row events (item, one property) and tracking; configurable payload kinds beyond that are open             |
| M18 Safe regeneration              | done: container/presentation split, manifest with hashes, Git workflow doc                                         |
| M19 Data contract engine           | done (contract model, sample inference, validation)                                                                |
| M20 OpenAPI import                 | done (3.0/3.1, Swagger 2.0, JSON and strict YAML subset, local refs, limits)                                       |
| M21 Models and DTOs                | done (readonly interfaces, unions, nullable, optional, import mappings)                                            |
| M22 Binding inspector              | done (Data tab; list bindings with property paths); text/action binding kinds beyond rows are open                 |
| M23 Backend integration            | done (presentation, existing service, generated HttpClient service)                                                |
| M24 Application states             | done in the container (loading, empty, error, retry); no server-validation model                                   |
| M25 Mocks and example              | done: deterministic mocks and a runnable example application (`examples/inventory-app`)                            |
| M26 Layout and assets              | **not done**: asset/SVG export needs the Penpot export API, which cannot be verified here                          |
| M27 UI refinement                  | partial: Data tab, Diagnostics tab with self-test, code search, shortcuts; no persistence by design                |
| M28 Security and offline hardening | ongoing: new inputs validated with limits; see security-model.md                                                   |
| M29 Performance                    | done up to 2000 layers (generator only)                                                                            |
| M30 CI and release                 | release adds example output and a security review pack; deployment guide added                                     |
| M31 Independent audit              | see engineering-decisions.md                                                                                       |

## Not done

See [known-limitations.md](known-limitations.md) and ROADMAP.md. The most important gaps: verification in Penpot versions other than 2.18, asset/SVG export, a visual binding editor.
