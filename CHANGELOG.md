# Changelog

## 1.0.0-rc.1 — unreleased

Not declared stable: verification in a real Penpot covers version 2.18 only.

- Real-Penpot acceptance suite (`npm run penpot:e2e`) with a test-only helper plugin; results in `docs/penpot-compatibility.md`.
- Fix: downloads were silently dropped inside Penpot's plugin iframe (no `allow-downloads`); a sandbox-escaping pop-up is used when embedded.
- Fix: the theme parameter is also read from the URL fragment.
- Plugin keeps working when the host rejects some event registrations.
- Diagnostics tab: offline self-test on synthetic data, exportable report without design content.
- Code search in the viewer (`/`), view shortcuts (Alt+1..5).
- Runnable example application `examples/inventory-app` (separate package) with an automated check.
- Release: source zip, example-app zip, deployment-docs zip, build-environment SBOM, compat inventory, reproducibility record; `npm run repro`; licence inventory.
- Security review summary and frozen-release documents.

## 0.1.0-rc.3 — unreleased

- Typed row events (whole item or one property) and configurable row tracking.
- Data contract model; local OpenAPI 3.0/3.1 and Swagger 2.0 import (JSON and a strict YAML subset); sample-JSON inference; readonly model interfaces; existing-model import mappings.
- List bindings from repeated rows to contract models (controlled property paths).
- Optional container with loading, empty, error and retry states; generated HttpClient service; existing-service integration; deterministic mocks.
- Generation manifest with SHA-256 hashes in the report export.
- Data tab in the inspector; track-by setting.
- Benchmarks up to 2000 layers; release package adds example output and a security review pack.
- Documented, not verified: a reproducible local Penpot environment (image pulls were blocked while authoring).

## 0.1.0-rc.1 — unreleased

First release candidate.

- Versioned IR, validation and limits.
- Angular generator: NgModule (default) and standalone output, optional Reactive Forms, signals, control-flow blocks, design-token variables.
- Semantic classification, layout planning, repeated-sibling detection, component mappings.
- Quality inspector with stable rule identifiers.
- Penpot adapter and plugin controller (tested with a fake host only).
- Inspector UI with light/dark themes, settings import/export, copy and ZIP export.
- Offline build, CycloneDX SBOMs, SHA-256 checksums, CI workflow.
