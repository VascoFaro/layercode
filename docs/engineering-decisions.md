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

Self-review of security-sensitive paths (escaping, message handling, config parsing, zip) found no unaddressed issue; tests cover hostile input in names, text, configuration and messages. A stale-sequence bug in an E2E scenario turned out to be a test error (an invalid selection message legitimately advances the sequence). This audit was performed by the author, not an independent party.
