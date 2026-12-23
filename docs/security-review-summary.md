# Security review summary

This document is a map for a security reviewer. It states what was checked and how, what was only intended, what was not tested and what the deploying organisation has to provide. It makes **no claim of compliance** with any standard and **no claim of approval** by any organisation.

## 1. What LayerCode is

A Penpot plugin that reads the current selection (read-only), converts it to an internal versioned description and generates Angular source files in a side panel. The user copies or downloads the result. The shipped runtime is eight static files in one directory:

`manifest.json`, `plugin.js` (runs in Penpot's plugin sandbox), `ui.html`, `ui.js`, `ui.css`, `icon.png`, `icon.svg`, `VERSION`.

There are no runtime dependencies, no remote assets, no remote fonts, no analytics and no update check.

## 2. Facts verified with evidence

| Statement                                                                                                                                                                                                                                                                                                                                                     | Evidence                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The only permission requested is `content:read`; Penpot's install prompt shows only "Read the content of files…".                                                                                                                                                                                                                                             | `scripts/verify-dist.mjs` asserts the manifest; real Penpot 2.18 prompt text recorded by `npm run penpot:e2e` (`coverage/penpot-e2e-report.json`, not committed).                                                                                                 |
| The bundle contains no `eval`, `Function`, `fetch`, XHR, WebSocket, storage use, `innerHTML` or remote URL.                                                                                                                                                                                                                                                   | ESLint on `src`, offline-guard tests, `verify-dist` on the built files.                                                                                                                                                                                           |
| In a real Penpot 2.18, with a fresh account, the plugin's own network traffic was seven requests to the host that serves it (manifest, icon, code, UI files) and nothing else.                                                                                                                                                                                | `npm run penpot:e2e`, "no requests left the local machine".                                                                                                                                                                                                       |
| With every non-local request aborted by the browser, the plugin installed, opened, generated code, copied, downloaded and exported a ZIP; no attempt to reach a non-local host was observed in the recorded run, including by Penpot (the run records blocked attempts in an uncommitted report; the check does not fail on them, so re-run it to reproduce). | Same run, second (offline) pass. This is a **browser-level simulation of no Internet access on one machine**, not a test of an air-gapped network.                                                                                                                |
| Hostile design text (template syntax, entities, braces, script-like text) is neutralised in generated Angular templates.                                                                                                                                                                                                                                      | Generated components are compiled with strict AOT and rendered under a strict CSP in a browser for two Angular majors; any evaluated expression fails the run. Independent fuzzing of the escapers (20,000 random strings) through Angular's own template parser. |
| Generated components perform no network request when rendered.                                                                                                                                                                                                                                                                                                | `compat` step records 0 network requests over all rendered cases. (This is about generated components, not about the plugin.)                                                                                                                                     |
| Imported configuration, OpenAPI/Swagger and YAML are parsed locally with limits; external references are ignored; nothing is fetched.                                                                                                                                                                                                                         | `tests/config.test.ts`, `tests/contract.test.ts`, `tests/review.test.ts`, `docs/openapi-import.md`.                                                                                                                                                               |
| ZIP creation rejects traversal, absolute paths, executable file types, duplicates and oversize input; archives are byte-reproducible.                                                                                                                                                                                                                         | `tests/zip.test.ts`; self-test in the Diagnostics tab verifies CRC of an exported archive.                                                                                                                                                                        |
| The built plugin is reproducible: an independent clean clone with `npm ci` produces byte-identical files.                                                                                                                                                                                                                                                     | `npm run repro`; `docs/reproducibility.md`.                                                                                                                                                                                                                       |
| Dependency audit: 0 known vulnerabilities in the build toolchain, the current compatibility environment and the example application.                                                                                                                                                                                                                          | `npm audit`, recorded in `docs/validation-results.md`.                                                                                                                                                                                                            |

## 3. Defects found during real-Penpot testing (all fixed)

1. Downloads were silently dropped because Penpot's plugin iframe has no `allow-downloads` sandbox flag. A popup that escapes the sandbox is now used when embedded.
2. The theme parameter arrives in the URL fragment (`ui.html#/?theme=dark`); both places are read now.

Details: `docs/penpot-compatibility.md`.

## 4. Intended behaviour that is enforced only by design or review

- The plugin never writes to the design (only `content:read`; no write API is called).
- Settings are not persisted (no storage permission, no storage API). Users export and import a JSON file.
- The diagnostic report excludes design content, generated code, endpoint addresses, the user agent and identifiers by construction (the report builder never reads them). Tests only assert that the sample report contains no URL and none of the sample design's text. The `storageUse` and `networkUse` fields are fixed statements, not measurements.
- Generated services contain no credentials, headers or interceptors; state-changing operations (POST/PUT/PATCH/DELETE) are generated as service methods only and are never called automatically.

## 5. Not tested

- Penpot versions other than 2.18; Penpot's managed (cloud) offering; browsers other than Chromium.
- Listener clean-up after repeated plugin open/close, long sessions, Penpot server restart.
- Real designs with grid layouts, component libraries, tokens, images and large boards inside a real Penpot (covered by synthetic fixtures and a 2,000-layer benchmark only).
- Behaviour behind a customer's reverse proxy, CSP or antivirus.
- Pop-up blockers on end-user machines (the download fallback uses a popup when embedded).
- Third-party penetration test: none has been performed.

## 6. Known limitations

See `docs/known-limitations.md` (images and vectors are placeholders; only the first fill is used; no visual binding editor; no settings persistence; no config migrations yet because only one schema version exists).

## 7. Deployment responsibilities (outside the plugin)

Hosting the eight files over HTTPS on an internal host with correct MIME types and `Access-Control-Allow-Origin` for the Penpot origin; restricting write access to that directory; verifying the checksums after copying; deciding who may install plugins in Penpot; patching Penpot, the web server and the browser. See `docs/deployment.md`, `docs/offline-installation.md` and `docs/frozen-release.md`.

## 8. Separate scopes

| Scope                      | What it is                                 | Shipped to end users? | Reports                                                                                                                   |
| -------------------------- | ------------------------------------------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Runtime plugin             | the eight files in `dist/`                 | yes                   | runtime SBOM (no components), `verify-dist`                                                                               |
| Build toolchain            | `package.json` devDependencies             | no                    | build-environment SBOM, `docs/license-inventory.md`, audit                                                                |
| Compatibility environments | `compat/angular`, `compat/angular-current` | no                    | compat inventory JSON, audits (the baseline environment keeps known advisories in old Angular 18 tooling; it never ships) |
| Example application        | `examples/inventory-app`                   | no (separate archive) | own lockfile, audit                                                                                                       |
| Test-only Penpot helper    | `integration/penpot/helper-plugin`         | no                    | requests `content:write` on purpose; used only against a throw-away test Penpot                                           |

## 9. What to submit and what to install

Submit for review: the security-review archive plus the source archive and the SBOMs. Install after approval: only the runtime plugin archive (its eight files). The example application archive, compat inventory and docs are reference material.

## 10. Licence

No licence is assigned to LayerCode. Dependency licences are inventoried in `docs/license-inventory.md` (declared strings only, not legal advice).
