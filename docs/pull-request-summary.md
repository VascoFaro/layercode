# Pull request summary: final completion and release candidate

Branch `claude/wizardly-maxwell-8224f0` → default branch. This file is the prepared description; no pull request has been opened and nothing has been merged or published.

## Summary

- Verifies the plugin in a real Penpot 2.18 (install, permission prompt, open, selection, nested selection, live text and size updates, page change, copy, download and ZIP, refresh, operation with all non-local requests blocked) through the opt-in `npm run penpot:e2e`.
- Fixes two defects that only the real run could find: downloads were dropped by Penpot's plugin sandbox; the theme parameter lives in the URL fragment.
- Adds a Diagnostics tab (offline self-test, report without design content), code search and shortcuts.
- Adds a runnable example Angular application as a separate package with an automated check.
- Release tooling: reproducibility check, licence inventory, extra archives, build-environment SBOM, compat inventory.
- Documentation: security review summary, frozen-release strategy, reproducibility, updated compatibility, limitations and validation results.
- Version `1.0.0-rc.1`. **Not declared stable**; see "Release decision".

## Validation evidence

See `docs/validation-results.md` (final run section) and `docs/penpot-compatibility.md`. Real versus simulated is stated in each.

## Release decision

Gates for a stable 1.0.0: real Penpot verification (partly met: 2.18 only; Penpot restart, listener clean-up and other versions remain), real offline verification (met at browser level on one machine; air-gapped deployment untested), independent review (done, findings fixed), reproducible build (met). Remaining procedure to reach stable: run `npm run penpot:e2e` against the organisation's Penpot version, repeat open/close at least 50 times while watching for duplicate updates, restart Penpot with the plugin installed, and perform the install from the internal host on a machine without Internet access.

## Not done

Asset and SVG export, visual editor for single-element bindings, form-control and button-action bindings, multiple data sources per component, settings persistence (deliberately avoided: it would need a storage permission), configuration migrations (only one schema version exists).

## Owner decisions needed

Licence selection; whether to accept 1.0.0-rc.1 as the submission candidate; which Penpot version the organisation runs.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_011y2TFLAWXREDYP2HmRDAri
