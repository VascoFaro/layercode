# Data binding

Bindings connect a repeated row in the design to a contract model so the generated list is typed with your model instead of a sample interface.

```json
{
  "contract": { "...": "see openapi-import.md" },
  "bindings": {
    "Inventory row": {
      "model": "Stock",
      "trackBy": "id",
      "emit": "property",
      "emitProperty": "id",
      "fields": { "quantity": "quantity", "city": "supplier.city" }
    }
  }
}
```

- The key is the layer name of the repeated row.
- `fields` maps a row field (a text layer name) to a **property path** of the model. Paths contain identifier segments only (up to six): no indexing, calls or expressions exist. Optional or nullable segments are rendered with `?.`.
- Unmapped fields default to a model property of the same name; otherwise the design text is kept as static content and finding `LC-BIND-002` is raised.
- `trackBy` must be a required, non-null string or number property; otherwise rows are tracked by index (`LC-REPEAT-002`).
- Row buttons emit the whole item (`emit: "item"`, default) or one primitive property (`emit: "property"` with `emitProperty`).
- Bound lists generate **no sample data** and no row interface; the list input is typed `readonly Stock[]` and starts empty. The generated spec therefore does not click rows of bound lists.
- Bindings are validated when settings are imported; invalid bindings are rejected with a message.
