# Roadmap

Status legend: done = implemented and covered by tests; open = not started.

| Area                                                                   | Status                                                                               |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Typed IR with validation and limits                                    | done                                                                                 |
| Angular generator (NgModule default, standalone option)                | done                                                                                 |
| Layout planning (flex, grid, inference, fallback)                      | done                                                                                 |
| Semantic classification, repeated-run detection, forms                 | done                                                                                 |
| Component mapping with import policy                                   | done                                                                                 |
| Quality inspector and report export                                    | done                                                                                 |
| Inspector UI, themes, settings import/export                           | done                                                                                 |
| Offline build, SBOM, checksums, CI workflow                            | done                                                                                 |
| Verification inside a running Penpot instance                          | done for 2.18.7 (also network-isolated) and 2.20.0; see docs/penpot-compatibility.md |
| Asset and SVG export for images and icons                              | open (placeholders are generated today)                                              |
| Multiple fills per layer                                               | open (first fill only)                                                               |
| Persistent settings storage                                            | open (import/export only by design)                                                  |
| Design-token mapping from the Penpot tokens API                        | open                                                                                 |
| Config schema migrations                                               | open (schema v1 only)                                                                |
| Typed row events and row tracking (M17)                                | done                                                                                 |
| Data contract, local OpenAPI/YAML import, models (M19-21)              | done (core + settings JSON; UI import open)                                          |
| List bindings to contract models (M22)                                 | done (core); binding editor UI open                                                  |
| Real Penpot integration environment (M16)                              | done for 2.18 (`npm run penpot:e2e`)                                                 |
| Diagnostics tab with offline self-test, code search, shortcuts         | done                                                                                 |
| Runnable example application, reproducibility check, licence inventory | done                                                                                 |
| Penpot restart, open/close cycles, multi-user, pop-up-blocked checks   | done (`integration/penpot/penpot.sh test`, `isolated-test`)                          |
| Native table markup and per-row accessible names in generated code     | open                                                                                 |
| Browsers other than Chromium in the real-Penpot suite                  | open                                                                                 |
