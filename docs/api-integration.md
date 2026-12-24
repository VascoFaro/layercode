# Backend integration

LayerCode only writes source code. The plugin never performs an HTTP request, stores no credentials and adds no authentication headers or interceptors.

## Strategies

| Strategy                 | Output                                                                                         |
| ------------------------ | ---------------------------------------------------------------------------------------------- |
| `presentation` (default) | The presentation component only. Rows come in through an input; actions leave through outputs. |
| `existing-service`       | A container that calls your service (see [existing-services.md](existing-services.md)).        |
| `generated-service`      | A typed `HttpClient` service for every contract operation, plus the container.                 |

A container is generated only when a repeated row is bound to a contract model (see [data-binding.md](data-binding.md)) and the component is inspected in component mode (so the list is an input). Otherwise finding `LC-INTEG-001` explains why nothing was generated.

## Generated service

- `inject(HttpClient)` and `inject(API_BASE_URL)`; one method per operation, returning a typed `Observable`.
- Path parameters go through `encodeURIComponent`; query parameters through `HttpParams` (arrays are appended); literal path text is emitted as an escaped string, never inside a template literal.
- `api-config.ts` exports `API_BASE_URL` (default: empty, i.e. the current origin). Provide your own value in your application. If you generate several components, set `integration.apiConfigImport` to the import path of one shared copy (for example `"../shared/api-config"`). The generated service then imports `API_BASE_URL` from there, and no `api-config.ts` is emitted; the path must pass the import policy. Without it, each export carries its own `api-config.ts`, and separate copies create separate tokens.
- Your application must provide the HTTP client (`provideHttpClient()` or the legacy module). The generated specs use `provideHttpClientTesting()` and check method and URL of every operation.
- Only JSON request and response bodies are modelled.

## Container

The container injects the service, loads rows in its constructor and exposes signals `state` (`loading`, `ready`, `empty`, `error`) and `rows`. The template shows a status message while loading, an alert with a retry button on failure (the error itself is never rendered), an empty message, or the presentation component. Presentation outputs are re-emitted by the container with the same payload types. Labels are configurable under `integration.labels` and are escaped like any other text.

Rows are read from the operation response when it is an array of the bound model or an object with one required array property of it (for example a page with `items`). Other shapes produce `LC-INTEG-001`.

## Mocks

With `integration.mocks` (default), `<block>-mock.ts` exports deterministic rows (`<MODEL>_MOCK_ROWS`) and, for the generated service, a `…MockApiService` that returns them. Values depend only on the model and the row index: no randomness, clock or library.

## Application states

The container covers loading, empty, error and retry. Validation states are covered by the typed form value and the per-control findings; there is no server-validation model.
