# Data contract and local OpenAPI import

A **data contract** describes named models (and optionally operations) independently of any framework. It can be built four ways:

1. by hand in the settings JSON (`contract`);
2. from a local OpenAPI 3.0/3.1 or Swagger 2.0 document (JSON or YAML) pasted into the plugin;
3. from a local JSON Schema-like description (same converter, `components.schemas` / `definitions`);
4. inferred from one sample JSON value (every inferred model carries an assumption warning).

## Safety

- Only the pasted text is read. No reference is ever fetched; external `$ref`s are ignored with a warning.
- Only local `#/components/schemas/…` (3.x) and `#/definitions/…` (2.0) references are followed. Cycles stay as named references and `allOf` merging refuses cycles.
- Limits: 2 MiB of input, 500 models, 200 properties per object, nesting depth 32, 500 operations.
- YAML is parsed by a strict subset parser (`src/core/yaml.ts`). Anchors, aliases, tags, merge keys, tabs, multiple documents, directives and prototype keys are rejected. No code is executed.
- Schema names become safe PascalCase type names and never collide with generated symbols or well-known globals (a schema called `Promise` becomes `PromiseModel`). Property names that are not plain identifiers are emitted as escaped quoted keys.

## Supported schema features

`string` (formats date, date-time, email, uri, uuid), `number`/`integer`, `boolean`, `array`, `object`, `additionalProperties` (record), string `enum`, `nullable` (3.0) and `type: [..., "null"]` (3.1), `readOnly` is always applied (models are readonly), `required`, `allOf` (object merge), `oneOf`/`anyOf` (union).

Unsupported keywords (`not`, `discriminator`, `patternProperties`, multi-type schemas, non-JSON media types, header/cookie parameters, webhooks) produce a warning and are reduced to `unknown` or ignored. Warnings are kept in `contract.warnings`.

## Output

When a contract with models is configured, `models.ts` is generated with `export interface` (readonly properties, optional `?`, nullable `| null`, nested objects, arrays as `readonly T[]`, enums as string-literal unions). Models that already exist in your project can be mapped with `modelImports` (`{ "Stock": "@app/models" }`); they are re-exported from `models.ts` instead of regenerated. Module specifiers pass the same import policy as component mappings.
