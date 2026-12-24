# Security model

## Permissions

`content:read` only. Not requested: `content:write`, `library:*`, `user:read`, `comment:*`, `allow:downloads` (documented by Penpot as whole-project download), `allow:localstorage`. Downloads use the browser (Blob links). Penpot's plugin iframe has no `allow-downloads` sandbox flag (observed in Penpot 2.18), so when embedded the link is created in a sandbox-escaping pop-up opened from a user click; copy uses the clipboard from a user click. Settings are not persisted: that would need `allow:localstorage`, which is not requested because exporting and importing a JSON file covers the need without widening the permission set.

## Controls

- CSP in `ui.html`: `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; form-action 'none'; base-uri 'none'`.
- No `eval`, `Function`, `fetch`, XHR, WebSocket, storage, `innerHTML` (tests and ESLint enforce this on `src` and `dist`).
- Plugin → UI and UI → plugin messages are validated; source tag and sequence numbers; stale messages ignored; UI accepts only `window.parent`; the standalone preview ignores all messages.
- IR is re-validated in the UI; limits on nodes, depth, string lengths.
- Output escaping. Angular decodes HTML entities before it parses a template, so entity escaping alone cannot neutralise template syntax. `escapeTemplateText` entity-escapes `& < > " '`, writes `@` as `&#64;` and writes each brace as an interpolation of a string literal (`{{ '{' }}`); attribute values with braces are emitted as literal bindings (`templateStringLiteral`); control and bidi characters are stripped. Plus `tsString`, identifier/class/selector validators, CSS value validators and an allow-list regex for binding expressions.
- Run-time verification: hostile fixtures are compiled and rendered under a strict CSP by `npm run compat*`; any evaluated expression fails the run (this is how an entity-decoding bug was found and fixed, see engineering-decisions.md).
- Configuration: strict validator, forbidden keys, size cap, import path policy.
- ZIP: rejects path traversal, absolute paths, executable types, duplicates, oversized archives.
- Read-only access to Penpot data; selection is never modified (the only action is selecting a layer on user click in Inspect).

## Diagnostics

The Diagnostics tab runs an offline self-test on built-in synthetic data (generation for each profile, config round trip, determinism, ZIP integrity) and produces a report with versions, schema numbers, capability flags and the self-test outcome. It performs no network probe, reads no storage, and excludes design content, generated code, endpoints, the user agent and identifiers. A passing self-test does not demonstrate network isolation.

## Test-only helper plugin

`integration/penpot/helper-plugin` requests `content:write` and `library:write` so that an acceptance test can build a synthetic design in a throw-away Penpot instance. It is never part of `dist/` or of any release archive other than the source.

## Residual risks

See [threat-model.md](threat-model.md). Real-Penpot sandbox behaviour was observed in Penpot 2.18.7 and 2.20.0 (see `docs/penpot-compatibility.md`); other versions may differ.

## Interactions

New untrusted inputs: `interactions` in settings (mode, toggles, collection, option and validation settings).

- Validated like every other setting: identifiers and ids by pattern, labels as plain text, numbers within limits, unknown keys and `__proto__` / `constructor` / `prototype` rejected. Settings keyed by layer names are read as own properties only.
- Design text never becomes an expression. Member and type names come from the name registry, ids inside template string literals are lowercase slugs, and option labels are TypeScript string literals rendered by interpolation.
- Every binding written by the emitter must parse in a restricted expression grammar (identifiers, member access, calls, comparisons, `!`, `&&`, `||`, `??`, ternaries, numbers and short literals of safe characters; no assignment, indexing, object literals, string building or pipes; no `constructor`, `__proto__`, `prototype`, and no global object at the start of a chain). Attribute names starting with `on` and bindings to `innerHTML`, `outerHTML`, `srcdoc`, `href`, `src`, `action`, `formaction` and `style` are refused.
- Generated behaviour stays local: no request, storage, timers beyond debounce and toast closing (cleared on destroy), and no automatic call of API operations. Permissions are unchanged.

## Data contract inputs (0.1.0-rc.3)

New untrusted inputs: pasted OpenAPI/Swagger/JSON/YAML text and an imported `contract`, `bindings` and `integration` in settings.

- Pasted documents are parsed locally; limits are 2 MiB, 500 models, 200 properties per object, depth 32, 500 operations. YAML goes through a restricted subset parser that rejects anchors, aliases, tags, merge keys, tabs, multiple documents and prototype keys, and creates null-prototype objects.
- References are only followed when local (`#/components/schemas/…`, `#/definitions/…`); nothing is ever fetched. External references are ignored with a warning.
- Imported settings pass the same validation as everything else: contract structure and type names, binding property paths (identifier segments only, resolved against the contract), service class/method names and import paths (import policy applies; an imported file cannot widen it), state labels (plain text, escaped at emission).
- Schema, property and operation names are untrusted: type names go through `safeTypeName`, operation ids through `safeMemberName`, property names that are not identifiers are emitted as escaped quoted keys, URL path text is emitted as an escaped string literal and never inside a template literal.
- Generated services contain no credentials, no authentication headers and no interceptors; the plugin itself performs no HTTP request. Permissions remain `content:read` only.
