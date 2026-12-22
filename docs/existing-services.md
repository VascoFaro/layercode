# Using an existing service

```json
{
  "contract": { "...": "see openapi-import.md" },
  "bindings": { "Inventory row": { "model": "Stock", "trackBy": "id" } },
  "integration": {
    "strategy": "existing-service",
    "serviceClass": "StockService",
    "serviceImport": "@app/stock",
    "serviceMethod": "list"
  }
}
```

The container injects `StockService` and calls `list()` with **no arguments**. It expects an `Observable<readonly Stock[]>` where `Stock` is the bound model. Adapt your service (or add a thin wrapper method) if it needs arguments or returns another shape; the generator records this assumption as finding `LC-INTEG-004`.

- `serviceImport` goes through the import policy (relative paths and `@scope/` prefixes by default; URL schemes are rejected). An imported settings file cannot widen the policy.
- Models you already have can be mapped with `modelImports` (`{ "Stock": "@app/models" }`): they are re-exported from `models.ts` rather than regenerated.
- The container never handles credentials or headers; that stays in your service and interceptors.
