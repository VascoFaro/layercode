# Component mapping

Mappings connect a design component (or layer name) to one of your Angular components. Example configuration fragment:

```json
{
  "mappings": [
    {
      "designComponent": "Button/*",
      "selector": "app-button",
      "inputs": { "variant": "primary" },
      "outputs": { "clicked": "pressed" },
      "import": { "symbol": "ButtonComponent", "from": "../shared/button.component" },
      "projectText": true
    }
  ]
}
```

- `designComponent`: exact name, or a trailing `/*` for every variant.
- `selector`: a custom element selector (validated; no arbitrary markup).
- `inputs`: static values; text layers named `@name` bind to inputs in component mode.
- `outputs`: child output → output re-emitted by the generated component (`EventEmitter<void>` or `output<void>()`).
- `import`: must satisfy `importPolicy.allowedPrefixes`; the symbol must be a valid identifier.
- `projectText`: project the design's text into the mapped element.

Precedence: explicit mapping, then component metadata, then layer name and aliases, then node kind. Mapped components are rendered as custom elements; the generated module or standalone `imports` array references the symbol. Verified against a stub component in `npm run compat`.
