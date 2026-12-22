# Troubleshooting

- **"Waiting for Penpot…" never changes**: the plugin controller did not send a selection. Reopen the plugin; confirm it is installed from `manifest.json` and permission was approved.
- **Empty state "Select an element"**: nothing is selected, or only hidden layers.
- **Truncation notice**: the selection exceeded 2000 nodes, depth 32 or the 1500 ms extraction budget; select a smaller part.
- **Configuration rejected**: the message names the offending key; see configuration.md.
- **Copy does nothing**: clipboard access can be blocked by the host; use Download ZIP.
- **Generated code does not compile in your project**: check mappings (selectors, imports), and the Angular major selected in settings. See angular-compatibility.md.
- **Live updates feel slow or do not happen**: they depend on Penpot events (see known-limitations.md); use the refresh action.
