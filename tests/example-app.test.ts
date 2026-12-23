import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { exampleFiles } from '../scripts/example-entry';

const dir = join(__dirname, '..', 'examples/inventory-app/src/app/generated');

describe('example application', () => {
  it('contains exactly the generated files for the current generator (run `node scripts/example-app.mjs` after generator changes)', () => {
    const generated = exampleFiles('standalone').filter(
      (f) =>
        !/\.spec\.ts$|manifest\.json$|README\.md$|\.module\.ts$/.test(f.path) &&
        f.content.length > 0,
    );
    expect(generated.length).toBeGreaterThanOrEqual(8);
    for (const f of generated) {
      expect(readFileSync(join(dir, f.path), 'utf8'), f.path).toBe(f.content);
    }
  });

  it('keeps the application package separate from the plugin runtime', () => {
    const app = JSON.parse(
      readFileSync(join(__dirname, '..', 'examples/inventory-app/package.json'), 'utf8'),
    );
    const root = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8'));
    expect(app.private).toBe(true);
    expect(JSON.stringify(root)).not.toMatch(/@angular\/(core|cli|build)/);
    expect(readFileSync(join(__dirname, '..', 'scripts/build.mjs'), 'utf8')).not.toContain(
      'examples/',
    );
  });
});
