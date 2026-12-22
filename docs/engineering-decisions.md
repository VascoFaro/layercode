# Engineering decisions

1. **Generator runs in the UI iframe, extraction in the sandbox.** The sandbox has no DOM and limited globals; keeping the generator pure and Penpot-independent lets it be tested without Penpot.
2. **Versioned IR between them.** Decouples the adapter from the generator and gives one validation boundary.
3. **`content:read` only.** `allow:downloads` is documented as whole-project download, so exports use browser downloads from the iframe.
4. **Hand-written ZIP writer.** Deterministic (stored, sorted, fixed timestamp) and no dependency. Rejects executable types, so it is not used for the plugin release package, which uses the system `zip` with fixed mtimes.
5. **Hand-written config validator** instead of a schema library: zero runtime dependencies.
6. **Appearance never creates interactivity.** Guessing buttons from looks yields wrong semantics; a suggestion is reported instead.
7. **Interactive subtrees are excluded from repeat folding** so repeated buttons stay real buttons.
8. **Time-budgeted, NaN-safe extraction.** `Date.now` may be unusable in the plugin sandbox (assumed), so a NaN comparison never truncates and the scheduler is injectable.
9. **CSP caught an inline-style bug** in the semantic tree view; the UI now uses the CSSOM only.
10. **Angular versions only in test environments.** No runtime Angular dependency; README never names versions. A baseline environment (oldest supported) and a current environment are pinned side by side.
11. **Generated code is executed, not only compiled.** Compiling with `ngc` proved insufficient: the generated specs run in Chromium and every component renders under a CSP without eval. Running the output found four real issues that compilation could not: an entity-decoding template injection, NgModule specs that failed under AOT, forms that navigated the page on submit, and NgModule output that would break on targets where components default to standalone.
12. **Literal braces as string-literal interpolations.** Angular decodes HTML entities before it parses interpolations, so `&#123;&#123;` is not an escape. `{{ '{' }}` is the only form that is inert in every Angular version tested.

## Release-candidate review (template injection)

Running the generated components under a CSP without eval showed that design text such as `{{ constructor.constructor('alert(1)')() }}` was executed by the generated app: Angular decoded the `&#123;&#123;` entities back into an interpolation evaluated against the component (code execution in the user's application). The earlier static review had missed it because it reasoned about HTML escaping rather than Angular's parser. Fixed in `src/core/security.ts` and `src/core/emit-html.ts`; regression coverage: unit tests on the decoded template, snapshots, and the strict-render check that compares hostile text character for character in both Angular environments.

## Internal audit (M14) findings and actions

An independent read-only review by a separate subagent (same model family, fresh context, so independent in context but not in capability) confirmed no design-data injection into generated HTML/CSS/TS, messaging, ZIP or offline rules, and reported five findings, all fixed with regression tests: (F1) mapping input names allowing event-handler/raw-markup attributes are now rejected; (F2) imported configuration can no longer widen the import policy; (F3) exponent-format numbers in mapping inputs are rejected instead of failing generation; (F4) Markdown report text is neutralised; (F5) reserved words no longer become loop variables. Remaining accepted nits: `postMessage` uses target `*` (carries only node ids), duplicate ZIP names are compared case-sensitively, `verify-dist` does not scan CSS/SVG for remote references.

Earlier self-review of security-sensitive paths (escaping, message handling, config parsing, zip) found no unaddressed issue; tests cover hostile input in names, text, configuration and messages. A stale-sequence bug in an E2E scenario turned out to be a test error (an invalid selection message legitimately advances the sequence). This audit was performed by the author, not an independent party.

## Maturation decisions (0.1.0-rc.3)

13. **Contract and bindings are declarative data.** Property paths contain identifier segments only and are resolved against the contract at validation time; nothing in a binding is evaluated. A binding that cannot be honoured degrades to static design text with a finding instead of producing code that does not compile.
14. **Bound lists generate no sample data.** Fabricating rows for a typed model would be a lie; the list starts empty and the container or the parent supplies rows. The default spec therefore skips row clicks for bound lists.
15. **Containers are separate files.** Data loading lives next to, not inside, the presentation component, so regenerating the presentation never touches data code.
16. **YAML is parsed by a restricted subset parser** rather than a general library: no new runtime dependency, and anchors, tags, merge keys and prototype keys are rejected by construction.
17. **No persistent settings yet.** Persistence needs the `allow:localstorage` permission; keeping `content:read` only was judged more valuable than convenience. Settings stay exportable and importable.
18. **Asset export deferred.** It depends on Penpot export APIs that cannot be exercised here; shipping it unverified would contradict the project's evidence rules.
19. **Manifest instead of merge.** The manifest lets teams detect local edits; automatic merging was rejected as unsafe.

## Audit of the maturation work (M31)

A read-only review by a separate subagent (independent in context, not in capability) examined everything added since the previous release candidate. It found no code execution, DOM, network, path-traversal or prototype-pollution issue, and these confirmed defects, all fixed with regression tests in `tests/review.test.ts`:

- a rows-property name from a contract was emitted unquoted into the container (generated-code injection); now only identifier-safe names are accepted;
- OpenAPI `allOf` fan-out could hang the import; a work budget now rejects such documents;
- mock output could amplify about 340x; mocks now have a node budget and depth cap;
- design layer names such as `constructor` crashed binding lookup; own-property lookup is used;
- the settings depth limit contradicted the contract depth limit; raised;
- operation ids and path parameters could collide with service members; reserved;
- duplicate path/operation parameters, boolean `trackBy`, model/symbol collisions, unimported mock model references, ignored `allOf` sibling properties and Swagger body `$ref` parameters, BOM handling, several YAML gaps (folded plain scalars, comment-like block lines, numeric keys), a stale integration after contract replacement, and locale-dependent sorting in the new files.

Also added: `release` refuses a dirty working tree, container imports are conditional, null query values are skipped. Not fixed (documented): nested YAML sequences (`- - x`) are rejected with an error; `|+` chomping is rejected.
