# Security model

## Permissions

`content:read` only. Not requested: `content:write`, `library:*`, `user:read`, `comment:*`, `allow:downloads` (documented by Penpot as whole-project download), `allow:localstorage`. Downloads use the browser from the plugin iframe (Blob links) and copy uses the clipboard from a user click.

## Controls

- CSP in `ui.html`: `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; form-action 'none'; base-uri 'none'`.
- No `eval`, `Function`, `fetch`, XHR, WebSocket, storage, `innerHTML` (tests and ESLint enforce this on `src` and `dist`).
- Plugin → UI and UI → plugin messages are validated; source tag and sequence numbers; stale messages ignored; UI accepts only `window.parent`; the standalone preview ignores all messages.
- IR is re-validated in the UI; limits on nodes, depth, string lengths.
- Output escaping: `escapeTemplateText` (`& < > " ' { } @`, strips control and bidi characters), `tsString`, identifier/class/selector validators, CSS value validators, binding regex.
- Configuration: strict validator, forbidden keys, size cap, import path policy.
- ZIP: rejects path traversal, absolute paths, executable types, duplicates, oversized archives.
- Read-only access to Penpot data; selection is never modified (the only action is selecting a layer on user click in Inspect).

## Residual risks

See [threat-model.md](threat-model.md). Real-Penpot sandbox behaviour (for example CSP applied by the host, clipboard permission) is unverified.
