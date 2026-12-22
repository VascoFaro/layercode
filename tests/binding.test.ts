import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, parseConfig, type GeneratorConfig } from '../src/core/config';
import { generate } from '../src/core/generate';
import { importOpenApi } from '../src/core/openapi';
import { fixtures } from './fixtures';

const SPEC = JSON.stringify({
  openapi: '3.0.0',
  paths: {},
  components: {
    schemas: {
      Stock: {
        type: 'object',
        required: ['id', 'name'],
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          quantity: { type: 'integer' },
          supplier: {
            type: 'object',
            properties: { city: { type: 'string' } },
          },
        },
      },
    },
  },
});

function config(patch: Record<string, unknown>): GeneratorConfig {
  const { contract } = importOpenApi(SPEC);
  const r = parseConfig({ contract, ...patch }, DEFAULT_CONFIG);
  expect(r.errors.join('|')).toBe('');
  return r.config;
}

const doc = () => (fixtures['inventory-list'] as () => ReturnType<(typeof fixtures)[string]>)();

describe('list bindings', () => {
  it('types rows with the contract model and generates no sample data', () => {
    const cfg = config({
      bindings: { 'Inventory row': { model: 'Stock', trackBy: 'id', fields: {} } },
    });
    const g = generate({ document: doc(), config: cfg });
    const ts = g.files.find((f) => f.role === 'component')?.content ?? '';
    expect(ts).toContain("import { Stock } from './models';");
    expect(ts).toContain('readonly Stock[] = []');
    expect(ts).not.toContain('export interface InventoryRow');
    const html = g.files.find((f) => f.role === 'template')?.content ?? '';
    expect(html).toContain('track inventoryRow.id');
    expect(g.files.some((f) => f.path === 'models.ts')).toBe(true);
    expect(g.findings.some((f) => f.rule === 'LC-BIND-001')).toBe(true);
  });
  it('emits one primitive property instead of the whole row', () => {
    const cfg = config({
      bindings: {
        'Inventory row': { model: 'Stock', emit: 'property', emitProperty: 'id', fields: {} },
      },
    });
    const g = generate({ document: doc(), config: cfg });
    const ts = g.files.find((f) => f.role === 'component')?.content ?? '';
    expect(ts).toMatch(/EventEmitter<string>/);
    const html = g.files.find((f) => f.role === 'template')?.content ?? '';
    expect(html).toMatch(/\.emit\(inventoryRow\.id\)/);
  });
  it('keeps unmapped fields as static text with a finding', () => {
    const cfg = config({
      bindings: { 'Inventory row': { model: 'Stock', fields: { quantity: 'quantity' } } },
    });
    const g = generate({ document: doc(), config: cfg });
    expect(g.findings.filter((f) => f.rule === 'LC-BIND-002').length).toBe(0);
    const cfg2 = config({ bindings: { 'Inventory row': { model: 'Stock', fields: {} } } });
    const g2 = generate({
      document: doc(),
      config: {
        ...cfg2,
        contract: {
          ...cfg2.contract!,
          models: [{ name: 'Stock', type: { kind: 'object', properties: [] } }],
        },
      },
    });
    expect(g2.findings.some((f) => f.rule === 'LC-BIND-002')).toBe(true);
  });
  it('rejects invalid bindings', () => {
    const { contract } = importOpenApi(SPEC);
    const bad = (b: unknown) => parseConfig({ contract, bindings: { Row: b } }).errors.length;
    expect(bad({ model: 'Nope' })).toBe(1);
    expect(bad({ model: 'Stock', fields: { a: 'a.b' } })).toBe(1);
    expect(bad({ model: 'Stock', fields: { a: 'constructor()' } })).toBe(1);
    expect(bad({ model: 'Stock', trackBy: 'supplier' })).toBe(1);
    expect(bad({ model: 'Stock', emit: 'property' })).toBe(1);
    expect(bad({ model: 'Stock', trackBy: 'id', fields: { city: 'supplier.city' } })).toBe(0);
    expect(parseConfig({ bindings: { Row: { model: 'Stock' } } }).errors.length).toBe(1);
  });
  it('rejects a hostile contract', () => {
    const r = parseConfig({
      contract: {
        version: 1,
        models: [{ name: "X'];evil", type: { kind: 'string' } }],
        operations: [],
        warnings: [],
      },
    });
    expect(r.errors.length).toBeGreaterThan(0);
  });
});
