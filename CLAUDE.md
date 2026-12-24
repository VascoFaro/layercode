# LayerCode — engineering notes for AI assistants and contributors

## Purpose

Offline Penpot plugin: selection → versioned IR → deterministic Angular source (+ quality findings). No runtime Angular dependency, no network, no remote assets.

## Layout

- `src/core` – pure, Penpot-independent logic (IR, validation, semantics, layout, builder, emitters, contract/OpenAPI/YAML/models, integration emitters, manifest, quality, zip). Must not import from `src/penpot` or `src/ui`.
- `src/penpot` – adapter (`extract`), message protocol, plugin controller, bootstrap.
- `src/ui` – inspector UI (plain DOM, `textContent` only).
- `tests` – unit, snapshot (`tests/__snapshots__`), performance, offline-guard and Chromium E2E tests. `tests/fixtures.ts` are synthetic designs.
- `compat/angular`, `compat/angular-current` – pinned Angular toolchains (baseline and current) used only to compile, run and render generated output.
- `scripts` – build, serve, compat, bench, verify-dist, release, validate.

## Commands

`npm ci` · `npm run typecheck` · `npm run lint` · `npm run format` · `npm test` · `npm run test:coverage` · `npm run compat` / `compat:current` / `compat:portable` (need `npm ci` in `compat/angular` and `compat/angular-current`) · `npm run build` · `npm run verify:dist` · `npm run bench` · `npm run release` · `npm run validate`.

## Rules that must not be broken

1. Everything written in English; generic neutral examples only; no organisation, customer or personal references. The single exception is the copyright line `Copyright (c) 2026 Vasco Faro` in `LICENSE` and the places that reproduce it (bundle banner, licensing docs), decided by the maintainer.
2. README never states Angular version numbers; versions live in docs, manifests and tests.
3. Design text and names are untrusted: always pass through `src/core/security.ts` escapers/validators. Remember Angular decodes HTML entities before parsing templates: entity-escaped braces are NOT safe; use the escapers. No `innerHTML`, `eval`, `fetch`, storage, remote URLs (enforced by tests and ESLint).
4. Output must be deterministic: sorted keys, no timestamps, no randomness.
5. Permissions stay `content:read` unless documented in `docs/security-model.md`.
6. Never weaken or delete tests to get green; never claim validation without evidence in `docs/validation-results.md`.
7. LayerCode is licensed under the MIT License (`LICENSE`, decided by the maintainer); generated output is covered by `GENERATED_CODE.md`. Do not change either, or relicense third-party material, without maintainer authorisation. No paid or cloud dependencies; pin versions and keep lockfiles.
8. Penpot is not runnable in CI here: adapter behaviour is tested with a fake host only. Be explicit about that.
