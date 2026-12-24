# Troubleshooting

- **Install fails or the manifest cannot be loaded:**
  - The plugin host does not send `Access-Control-Allow-Origin` with the exact Penpot origin.
  - Or the plugin host uses HTTP while Penpot uses HTTPS (mixed content).
  - Open the manifest URL in the same browser to check it, and see `docs/deployment.md`.
- **The permission prompt lists more than "Read the content of files":** the files are not an unmodified release. Do not install them; verify the checksums.
- **"Waiting for Penpot…" never changes:** the plugin controller did not send a selection. Reopen the plugin and confirm that the permission was approved.
- **Empty state "Select an element":** nothing is selected, or only hidden layers are selected.
- **Truncation notice:** the selection exceeded 2000 nodes, depth 32 or the 1500 ms extraction budget. Select a smaller part.
- **Download or ZIP does nothing:**
  - The plugin frame cannot save files directly, so it opens a short-lived pop-up for the download. Pop-up or download blocking stops that.
  - The note under the buttons says so; use **Copy** or **Copy all** (one text with a `===== path =====` line before each file).
  - For settings, use **Copy settings**; for diagnostics, use **Copy report**.
- **Copy fails:** select the code in the viewer and press Ctrl+C (⌘C on macOS).
- **Configuration rejected:** the message names the offending key; see `docs/configuration.md`.
- **Generated code does not compile in your project:** check the mappings (selectors, imports) and the Angular major selected in settings. See `docs/angular-compatibility.md`.
- **Live updates are slow or missing:** they depend on Penpot events. Use the refresh action, and check that live updates are not paused.
- **The Penpot frontend container exits on an offline network** with "host not found in upstream": see "Penpot without Internet access" in `docs/offline-verification.md`.
- **Anything else:** open the Diagnostics tab, run the self-test and copy the report. It contains no design content.
