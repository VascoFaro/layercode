# Design conventions

LayerCode works on any design but produces better output when layers are named deliberately.

- Name layers by role: `Button/Primary`, `Input/Email`, `Checkbox/Remember me`, `Heading/Title`. The first path segment selects the role; the rest becomes the label.
- Generic names (`Rectangle 12`, `Frame`) are treated as unnamed and yield `LC-NAME-001`/`LC-NAME-002` findings.
- Use Penpot flex/grid layout on boards; they map to CSS directly. Plain groups are inferred only when siblings align; otherwise explicit positioning is emitted with `LC-LAYOUT-001`.
- Repeated sibling runs (default three or more, similar structure, no interactive widgets) become a typed list with `@for`.
- Text layers named `@title` bind to an input when generating in component mode.
- Look-alike buttons (a filled rounded rectangle with centred text) are not turned into buttons automatically; name the layer `Button/...` or add a mapping.
- Hidden layers are skipped and counted in the statistics.
- Use library colours and the design token features where possible; colours become CSS custom properties.
