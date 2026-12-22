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
10. **Angular baseline only in compat environment.** No runtime Angular dependency; README never names versions.

## Internal audit (M14) findings and actions

An independent read-only review by a separate subagent (same model family, fresh context, so independent in context but not in capability) confirmed no design-data injection into generated HTML/CSS/TS, messaging, ZIP or offline rules, and reported five findings, all fixed with regression tests: (F1) mapping input names allowing event-handler/raw-markup attributes are now rejected; (F2) imported configuration can no longer widen the import policy; (F3) exponent-format numbers in mapping inputs are rejected instead of failing generation; (F4) Markdown report text is neutralised; (F5) reserved words no longer become loop variables. Remaining accepted nits: `postMessage` uses target `*` (carries only node ids), duplicate ZIP names are compared case-sensitively, `verify-dist` does not scan CSS/SVG for remote references.

Earlier self-review of security-sensitive paths (escaping, message handling, config parsing, zip) found no unaddressed issue; tests cover hostile input in names, text, configuration and messages. A stale-sequence bug in an E2E scenario turned out to be a test error (an invalid selection message legitimately advances the sequence). This audit was performed by the author, not an independent party.
