import { DEFAULT_CONFIG } from '../src/core/config';
import { generate } from '../src/core/generate';
import { buildManifest, manifestJson } from '../src/core/manifest';
import { boundConfig } from '../tests/bound';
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
