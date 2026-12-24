import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { exampleAppFiles } from '../scripts/example-entry';

const dir = join(__dirname, '..', 'examples/inventory-app/src/app/generated');

describe('example application', () => {
  it('contains exactly the generated files for the current generator (run `node scripts/example-app.mjs` after generator changes)', () => {
    const generated = exampleAppFiles();
    expect(generated.length).toBeGreaterThanOrEqual(10);
    for (const f of generated) {
      expect(readFileSync(join(dir, f.path), 'utf8'), f.path).toBe(f.content);
    }
    // No stale files from an earlier generator run.
    expect(readdirSync(dir).sort()).toEqual(generated.map((f) => f.path).sort());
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
