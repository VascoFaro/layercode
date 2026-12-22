# Architecture

```
Penpot sandbox (plugin.js)              Plugin iframe (ui.html / ui.js)
 selection ──► extractSelection ──► IR ──postMessage──► validateDocument
                (read-only, limits)                       │
                                                          ▼
                                          classify → plan layout → Builder
                                                          │
                                       emit HTML / SCSS|CSS / TS / module / spec
                                                          │
                                                   quality analysis
                                                          ▼
                                     viewer · inspect · quality · copy · ZIP
```

## Modules

- `src/core/ir.ts` – versioned, Penpot-independent design representation (`IRDocument` v1). Limits: 2000 nodes, depth 32, text 5000 chars, names 120 chars.
- `src/core/validate.ts` – rebuilds any untrusted IR with clamping; unknown fields are dropped.
- `src/core/semantic.ts` – role classification (explicit mapping → component metadata → layer name/aliases → node kind). Look-alike buttons yield suggestion `LC-SEM-001`, never an interactive element.
- `src/core/layout.ts` – native flex/grid preserved; inferred flex for aligned siblings; absolute fallback with a finding.
- `src/core/build.ts` – builds a view tree plus style rules (controls, choices, images, dividers, repeats, forms, mapped components).
- `src/core/emit-*.ts` – HTML, style, TypeScript emitters; `generate.ts` orchestrates.
- `src/core/quality.ts`, `report.ts`, `export.ts`, `zip.ts` – findings, reports, deterministic ZIP.
- `src/penpot/*` – adapter (`extract`), message protocol (`messages`), controller (`plugin`), bootstrap (`main`).
- `src/ui/*` – plain-DOM UI; text only via `textContent`.

## Data flow and trust boundaries

Design data → IR (boundary 1: extraction limits) → message (boundary 2: both sides validate) → generator (boundary 3: all output escaped) → user-controlled export. The UI accepts messages only from `window.parent`.

## Determinism

Sorted object keys, stable name registry, no clocks or randomness; ZIP entries sorted with a fixed timestamp.

## Safe regeneration

Output is a self-contained component in its own folder; LayerCode never reads or overwrites project files. Re-exporting replaces only the files the user chooses to overwrite. Keep hand edits in separate files or diff against the new output.
