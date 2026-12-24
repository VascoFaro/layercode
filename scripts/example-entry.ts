import { DEFAULT_CONFIG, parseConfig, type GeneratorConfig } from '../src/core/config';
import { importOpenApi } from '../src/core/openapi';
import { generate } from '../src/core/generate';
import { buildManifest, manifestJson } from '../src/core/manifest';
import { BOUND_SPEC, boundConfig } from '../tests/bound';
import { interactionFixtures } from '../tests/interaction-fixtures';
import { fixtures } from '../tests/fixtures';

/** Deterministic example output: a contract-bound inventory list with a generated service and mocks. */
export function exampleFiles(
  architecture: 'ngmodule' | 'standalone' = 'ngmodule',
): { path: string; content: string }[] {
  const config = boundConfig(
    { ...DEFAULT_CONFIG, mode: 'component', architecture },
    { integration: { strategy: 'generated-service', operation: 'listStock' } },
  );
  const result = generate({
    document: fixtures['inventory-list']!(),
    config,
    componentName: 'inventory',
  });
  const readme = `# Example output

These files were produced by LayerCode from a synthetic "inventory" design bound to a small
local contract. They are an example of the generated structure, not a complete application.

- \`inventory.component.*\` is the presentation component (inputs and outputs only).
- \`inventory-container.component.*\` loads rows and shows loading, empty, error and retry states.
- \`inventory-api.service.ts\` is a typed HttpClient service; \`api-config.ts\` holds the base URL token.
- \`inventory-mock.ts\` has deterministic mock rows and a mock service for demos and tests.
- \`models.ts\` contains the readonly model interfaces.
- \`layercode.manifest.json\` lists every generated file with a SHA-256 hash.

Copy the files into an Angular application, provide the HTTP client in your application
configuration, and (for a demo without a backend) provide the mock service in place of the real one:
\`{ provide: InventoryApiService, useClass: InventoryMockApiService }\`.
`;
  return [
    ...result.files.map((f) => ({ path: f.path, content: f.content })),
    { path: 'layercode.manifest.json', content: manifestJson(buildManifest(result.files, config)) },
    { path: 'README.md', content: readme },
  ];
}

/**
 * Configuration of the interactive stock manager: the rows are bound to the `Stock` model of the
 * local contract and the functional interaction mode generates search, the status filter,
 * sorting, paging, row selection, removal behind a confirmation dialog, a toast and states.
 */
export function stockManagerConfig(): GeneratorConfig {
  const { contract } = importOpenApi(BOUND_SPEC);
  const r = parseConfig({
    ...DEFAULT_CONFIG,
    architecture: 'standalone',
    mode: 'component',
    contract,
    bindings: {
      'Stock row': {
        model: 'Stock',
        trackBy: 'id',
        emit: 'property',
        emitProperty: 'id',
        fields: { state: 'status' },
      },
    },
    interactions: {
      mode: 'functional',
      toggles: { 'collection:stock-row:selection': true },
      collections: { 'Stock row': { search: ['name'], pageSizes: [5, 10] } },
      toastMs: 4000,
    },
  });
  if (r.errors.length > 0) throw new Error(r.errors.join('; '));
  return r.config;
}

/** Configuration of the interactive "add an item" form (Reactive Forms with validation). */
export function stockFormConfig(): GeneratorConfig {
  const r = parseConfig({
    ...DEFAULT_CONFIG,
    architecture: 'standalone',
    reactiveForms: true,
    interactions: {
      mode: 'functional',
      validation: { name: { maxLength: 40 }, quantity: { min: 0, max: 9999 } },
    },
  });
  if (r.errors.length > 0) throw new Error(r.errors.join('; '));
  return r.config;
}

/**
 * Files of the runnable example application's generated folder: the bound inventory list (with
 * container, service and mocks) and an independently generated sign-in form, both standalone.
 * Specs, module files, manifests and empty files are left out of the application.
 */
export function exampleAppFiles(): { path: string; content: string }[] {
  const signIn = generate({
    document: fixtures['login-form']!(),
    config: { ...DEFAULT_CONFIG, architecture: 'standalone', reactiveForms: true },
    componentName: 'sign-in',
  });
  const manager = generate({
    document: interactionFixtures['stock-manager']!(),
    config: stockManagerConfig(),
    componentName: 'stock-manager',
  });
  const form = generate({
    document: interactionFixtures['stock-form']!(),
    config: stockFormConfig(),
    componentName: 'stock-form',
  });
  const keep = (p: string, content: string): boolean =>
    !/\.spec\.ts$|manifest\.json$|README\.md$|\.module\.ts$/.test(p) && content.length > 0;
  return [
    ...exampleFiles('standalone'),
    ...signIn.files.map((f) => ({ path: f.path, content: f.content })),
    ...manager.files
      .filter((f) => f.path !== 'models.ts')
      .map((f) => ({ path: f.path, content: f.content })),
    ...form.files.map((f) => ({ path: f.path, content: f.content })),
  ]
    .filter((f) => keep(f.path, f.content))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}
