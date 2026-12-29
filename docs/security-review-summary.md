# Security review summary

This document is a map for a security reviewer. It states:

- what was checked and how;
- what is enforced only by design;
- what was not tested;
- what the deploying organisation must provide.

It makes **no claim of compliance** with any standard and **no claim of approval** by any organisation. Test counts, dates and environments are in `docs/validation-results.md`; raw real-Penpot reports are in `docs/evidence/`.

## 1. Purpose and architecture

LayerCode is a Penpot plugin. It reads the current selection (read-only), converts it to a versioned internal description (IR) and generates Angular source files in a side panel. The user copies or downloads the result.

The runtime is eight static files served from an internal web server:

- `manifest.json`: declares the single permission `content:read`;
- `plugin.js`: runs in Penpot's plugin sandbox and holds the adapter;
- `ui.html`, `ui.js`, `ui.css`: the inspector, in a sandboxed iframe, which also contains the generator;
- `icon.png`, `icon.svg`, `VERSION`.

There are no runtime dependencies, no backend, no remote assets or fonts, no analytics, no update check, no storage and no AI or remote service.

## 2. Data flow and trust boundaries

```
Penpot document ──(plugin API, read-only)──▶ plugin.js ──(postMessage, validated IR)──▶ ui.html
                                                                                          │
                                         generator (pure, deterministic) ◀────────────────┘
                                                   │
                       viewer / clipboard / download (user action only) ──▶ user's project
```

1. **Penpot → plugin sandbox.** Design text and names are untrusted. Extraction limits node count, depth and time.
2. **Sandbox → UI frame.** Messages are parsed with source, shape and type checks, and the UI accepts messages only from its parent. The IR is re-validated in the UI.
3. **UI → generated code.** Every design-derived string passes the escapers and validators in `src/core/security.ts`. Entity-escaped braces are not relied on, because Angular decodes entities before parsing.
4. **Imported settings and API descriptions** (pasted by the user) are untrusted. They are parsed locally with limits, external references are ignored, and nothing is fetched.
5. **UI → user.** Output reaches the user through:
   - the viewer, which uses `textContent` only;
   - the clipboard;
   - a download through a blob URL, in a short-lived pop-up when embedded.

## 3. Permissions, network, storage

| Aspect         | Fact                                                                                                                                                                                                                                                   | Evidence                                                                                                              |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Permission     | Only `content:read`. Penpot's prompt shows only "Read the content of files…".                                                                                                                                                                          | `verify-dist` asserts the manifest; the prompt text is recorded in every real-Penpot report                           |
| Design changes | None. On request the plugin may change the **current selection** ("select in Penpot"), which is workspace state, not design content.                                                                                                                   | Code review of `src/penpot/plugin.ts`                                                                                 |
| Network        | None of its own. The CSP in `ui.html` is `default-src 'none'; connect-src 'none'; …`, and no network API exists in the bundle.                                                                                                                         | ESLint rules, offline-guard tests, `verify-dist`; real-Penpot runs (levels 2 and 3 in `docs/offline-verification.md`) |
| Storage        | None: no localStorage, IndexedDB, cookies or storage permission. Settings are exported and imported as a file or text.                                                                                                                                 | Same guards; design decision in `docs/security-model.md`                                                              |
| Downloads      | From a user click only. When embedded, a blank same-origin pop-up opened with `window.open('', '_blank')` clicks a blob link and closes after 1.5 s. Its `opener` is cleared and the blob URL is revoked after 5 s. Nothing is loaded into the pop-up. | `src/ui/main.ts` (`downloadBlob`); browser E2E tests; real-Penpot download, pop-up-blocked and offline passes         |

## 4. Controls verified with evidence

- **Hostile design text is neutralised in generated templates.**
  - Generated components are compiled with strict AOT and rendered under a strict CSP in a browser, for two Angular majors; any evaluated expression fails the run.
  - Independent fuzzing pushed 20,000 random strings through Angular's own template parser.
- **The optional interaction layer adds no executable path from the design** (`docs/interactions.md`, `docs/security-model.md`).
  - The default mode, presentation only, generates the same code as before.
  - Interaction settings are validated: field names follow a strict grammar, prototype keys are rejected, labels are plain text and numbers are bounded.
  - Every generated binding passes a token-level expression check and a binding-target check that refuses event-handler attributes, `innerHTML`, `outerHTML`, `srcdoc`, URL attributes and `style`.
  - Generated code never calls an API operation by itself: row removal and form submission are emitted as typed outputs.
  - Hostile fixtures are compiled, tested and rendered under a strict CSP in every interaction mode, and an independent review found no injection path (`docs/validation-results.md`).
- **Generated components perform no network request when rendered:** 0 requests over all rendered cases.
- **ZIP creation is constrained:**
  - It rejects traversal, absolute paths, backslashes, executable types, duplicates (case-insensitive), Windows device names and oversize input.
  - Archives are byte-reproducible.
- **Determinism:**
  - Output is identical for identical input.
  - No locale, clock or randomness is used in `src/core`; ESLint enforces this.
- **The runtime bundle is reproducible:** an independent clean clone built byte-identical files.
- **In real Penpot**, the plugin's only network traffic was its own seven files from the plugin host. This held in four runs:
  - the online run;
  - a browser-level offline run;
  - a pop-up-blocked run;
  - a network-isolated run in which the egress counter recorded 0 packets leaving the network.
- **No listener leaks:** 50 open/close cycles left no plugin frames, and the heap stayed stable.

## 5. Findings and residual risks

| #   | Finding                                                                                                                                                                                                             | Scope                          | Exposure                                                                                                | Mitigation / status                                                                                                                                                                    |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Embedded downloads need a pop-up. Chromium returns a live window object even when it blocks new windows, so the plugin cannot confirm a download.                                                                   | runtime                        | Usability, not security: the file may not be saved                                                      | After every embedded download the plugin names the Copy / Copy all fallback, which needs no permission. `allow-downloads` would need a Penpot change; adding permissions was rejected. |
| R2  | The UI frame accepts messages from its parent without an origin check, and posts to `'*'`. The parent origin is Penpot's and is not known to the static files.                                                      | runtime                        | A page that frames `ui.html` could feed it a design; the frame holds no secrets and makes no requests   | The provided nginx and IIS configurations send `frame-ancestors <Penpot origin>`. Messages are validated and the IR is re-validated.                                                   |
| R3  | `allow-same-origin` in Penpot's sandbox: if the plugin were served from Penpot's origin, the frame could reach Penpot's origin.                                                                                     | deployment                     | Critical if misdeployed                                                                                 | The deployment guide requires a separate origin for the plugin host.                                                                                                                   |
| R4  | The test-only baseline Angular environment (`compat/angular`) carries 8 known advisories (high: XSS and sanitisation bypasses, XSRF leakage, HttpTransferCache leaks). They are fixed only in later Angular majors. | build/test only, never shipped | None for the plugin. **Applications that run generated code on that old major are themselves exposed.** | Kept on purpose to prove compatibility with the baseline. Recommendation: run generated code on a supported, patched Angular release.                                                  |
| R5  | `@penpot/plugin-types` has no licence metadata (licence evidence only in its archive).                                                                                                                              | build only (types erased)      | Legal, not technical                                                                                    | Evidence recorded and verified; legal review to confirm.                                                                                                                               |
| R6  | Generated services issue HTTP requests in the user's application.                                                                                                                                                   | generated code                 | As designed by the user's API description                                                               | No credentials, headers or interceptors are generated. State-changing operations are never called automatically.                                                                       |
| R7  | The real-Penpot suite uses Chromium only.                                                                                                                                                                           | runtime                        | Behaviour in other browsers is unverified                                                               | Site acceptance checklist; copy works without pop-ups.                                                                                                                                 |

No critical or high finding is open in the runtime scope.

### Adversarial review (enterprise hardening)

`tests/adversarial.test.ts` exercises hostile layer names and text (markup, script, remote imports and URLs, template syntax, bidi and control characters, path traversal), prototype-pollution keys and malformed or oversized configuration, malformed and cyclic OpenAPI, deeply nested and very wide designs, and repeated generation. Result: no reproducible vulnerability; layer text can appear only as escaped text, remote URLs never reach CSS or imports, diagnostics do not leak local paths. U+2028 is kept as harmless whitespace in HTML text and escaped in TypeScript strings. Message validation, iframe sandbox, clipboard and download behaviour are covered by the existing plugin, offline and end-to-end tests and by the isolated real-Penpot run (0 external packets).

### Review of the final hardening changes

Checked at `e15a2a7`: layer names and text reach new generated code only through the existing escapers (member names are sanitised identifiers; pagination labels, search selectors and spec strings pass through the quoting helper); the plugin's iframe messages are still accepted only from `window.parent` and validated; node count and depth limits are unchanged; the new generated `effect` uses no network or storage; output stays deterministic (regeneration tests, example-app sync). No new dependency. No reproducible issue was found; the limitations are in `docs/known-limitations.md`. This is an engineering review, not a certification.

## 6. Separate assessments by scope

| Scope                       | What it is                         | Shipped?         | Dependencies   | Audit result                                                                                        |
| --------------------------- | ---------------------------------- | ---------------- | -------------- | --------------------------------------------------------------------------------------------------- |
| Runtime plugin              | 8 files in `dist/`                 | yes              | none           | nothing to audit; runtime SBOM has no components                                                    |
| Build toolchain             | root devDependencies               | no               | pinned, locked | `npm audit`: 0                                                                                      |
| Current compat environment  | `compat/angular-current`           | no               | pinned, locked | `npm audit`: 0                                                                                      |
| Baseline compat environment | `compat/angular`                   | no               | pinned, locked | 8 advisories (1 low, 4 moderate, 3 high); see R4                                                    |
| Example application         | `examples/inventory-app`           | separate archive | pinned, locked | `npm audit`: 0                                                                                      |
| Test-only Penpot helper     | `integration/penpot/helper-plugin` | no               | none           | requests `content:write` and `library:write` on purpose, used only against a throw-away test Penpot |

## 7. Not tested

- Browsers other than Chromium, and Penpot's hosted offering.
- Penpot versions other than 2.18.7 and 2.20.0.
- The deploying organisation's network, proxies, browser policies, antivirus and Penpot configuration (evidence level 4).
- IIS hosting (the configuration is provided but untested).
- Third-party penetration test: none has been performed.

## 8. Enforced by design or review only

- The plugin never modifies design content: only `content:read` is requested, and no write API is called.
- The diagnostic report excludes design content, generated code, endpoints, the user agent and identifiers by construction. Its `storageUse` and `networkUse` fields are fixed statements, not measurements.

## 9. Deployment responsibilities

The deploying organisation is responsible for:

- hosting the eight files on their own origin over HTTPS, with exact-origin CORS and the provided headers;
- restricting write access to that directory and verifying checksums after copying;
- deciding who may install plugins;
- patching Penpot, the web server and browsers;
- running the site acceptance checklist.

See `docs/installation.md`, `docs/deployment.md` and `docs/offline-verification.md`.

## 10. What to submit and what to install

**Submit:** the review package (`*-review-package.zip`, folder `LayerCode-Review/`), or the security-review archive together with the source archive and the SBOMs.

**Install, after approval:** only the runtime plugin archive.

## 11. Licence

LayerCode is licensed under the MIT License (`LICENSE`, maintainer decision); generated output is covered by the additional permission in `GENERATED_CODE.md`. The runtime bundle contains no third-party code. See `docs/licensing.md` and `THIRD_PARTY_NOTICES.md`. Dependency licences are inventoried in `docs/license-inventory.md`: declared strings plus file evidence where metadata is missing. This is not legal advice.
