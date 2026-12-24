import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, parseConfig } from '../src/core/config';
import { validateContract } from '../src/core/contract';
import { generate } from '../src/core/generate';
import { mockExpr } from '../src/core/mock';
import { importOpenApi } from '../src/core/openapi';
import { parseYaml } from '../src/core/yaml';
import { boundConfig, BOUND_SPEC } from './bound';
import { fixtures } from './fixtures';

const stock = { $ref: '#/components/schemas/Stock' };
const base = (extra: Record<string, unknown>, paths: Record<string, unknown> = {}) =>
  JSON.stringify({
    openapi: '3.0.0',
    paths,
    components: {
      schemas: {
        Stock: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } },
        ...extra,
      },
    },
  });

describe('review regressions', () => {
  it('ignores a hostile rows property name', () => {
    const key = 'x) => 0), (globalThis as any).evil(), map((r';
    const spec = JSON.parse(
      base(
        {
          Page: {
            type: 'object',
            required: [key],
            properties: { [key]: { type: 'array', items: stock } },
          },
        },
        {
          '/s': {
            get: {
              operationId: 'listStock',
              responses: {
                200: {
                  content: {
                    'application/json': { schema: { $ref: '#/components/schemas/Page' } },
                  },
                },
              },
            },
          },
        },
      ),
    );
    const { contract } = importOpenApi(JSON.stringify(spec));
    const cfg = boundConfig(
      { ...DEFAULT_CONFIG, mode: 'component' },
      {
        contract,
        bindings: { 'Inventory row': { model: 'Stock', trackBy: 'id', fields: {} } },
        integration: { strategy: 'generated-service', operation: 'listStock' },
      },
    );
    const g = generate({ document: fixtures['inventory-list']!(), config: cfg });
    expect(
      g.files
        .filter((f) => /container\.component\.ts$/.test(f.path))
        .map((f) => f.content)
        .join('\n'),
    ).not.toContain('evil()');
    expect(g.findings.some((f) => f.rule === 'LC-INTEG-001')).toBe(true);
  });

  it('stops allOf fan-out', () => {
    const schemas: Record<string, unknown> = {
      S9: { type: 'object', properties: { a: { type: 'string' } } },
    };
    for (let i = 8; i >= 0; i--)
      schemas[`S${i}`] = {
        allOf: Array.from({ length: 8 }, () => ({ $ref: `#/components/schemas/S${i + 1}` })),
      };
    const t = Date.now();
    expect(() =>
      importOpenApi(JSON.stringify({ openapi: '3.0.0', paths: {}, components: { schemas } })),
    ).toThrow(/too complex/);
    expect(Date.now() - t).toBeLessThan(3000);
  });

  it('bounds mock output', () => {
    const props = Object.fromEntries(
      Array.from({ length: 200 }, (_, i) => [`p${i}`, { $ref: '#/components/schemas/Node' }]),
    );
    const { contract } = importOpenApi(
      base({
        Node: { type: 'object', required: Object.keys(props), properties: props },
        Root: { type: 'object', required: Object.keys(props), properties: props },
      }),
    );
    expect(mockExpr(contract, { kind: 'ref', name: 'Root' }, 1).length).toBeLessThan(100_000);
  });

  it('does not crash on prototype-named layers', () => {
    const doc = fixtures['inventory-list']!();
    doc.root.children.forEach((c) => (c.name = 'constructor'));
    expect(() => generate({ document: doc, config: boundConfig(DEFAULT_CONFIG) })).not.toThrow();
  });

  it('accepts deeply nested valid contracts in settings', () => {
    let t: Record<string, unknown> = { type: 'string' };
    for (let i = 0; i < 20; i++) t = { type: 'object', properties: { n: t } };
    const { contract } = importOpenApi(base({ Deep: t }));
    expect(parseConfig({ contract }).errors).toEqual([]);
  });

  it('keeps operation ids and params clear of service members', () => {
    const { contract } = importOpenApi(
      base(
        {},
        {
          '/a/{params}': {
            get: {
              operationId: 'http',
              parameters: [
                { name: 'params', in: 'path', required: true, schema: { type: 'string' } },
              ],
              responses: {},
            },
          },
        },
      ),
    );
    expect(contract.operations[0]?.id).toBe('httpValue');
    expect(validateContract(contract)).toEqual([]);
    const bad = { ...contract, operations: [{ ...contract.operations[0]!, id: 'http' }] };
    expect(validateContract(bad).length).toBeGreaterThan(0);
  });

  it('de-duplicates path- and operation-level parameters', () => {
    const { contract } = importOpenApi(
      base(
        {},
        {
          '/a': {
            parameters: [{ name: 'q', in: 'query', schema: { type: 'string' } }],
            get: {
              operationId: 'a',
              parameters: [{ name: 'q', in: 'query', schema: { type: 'number' } }],
              responses: {},
            },
          },
        },
      ),
    );
    expect(contract.operations[0]?.queryParams).toHaveLength(1);
    expect(contract.operations[0]?.queryParams[0]?.type.kind).toBe('number');
  });

  it('rejects boolean tracking properties', () => {
    const { contract } = importOpenApi(
      base({ B: { type: 'object', required: ['ok'], properties: { ok: { type: 'boolean' } } } }),
    );
    expect(
      parseConfig({ contract, bindings: { Row: { model: 'B', trackBy: 'ok' } } }).errors,
    ).toHaveLength(1);
  });

  it('keeps allOf sibling properties, BOM and swagger body refs', () => {
    const r = importOpenApi(
      `\uFEFF${base({ Child: { allOf: [stock], properties: { extra: { type: 'string' } }, required: ['extra'] } })}`,
    );
    const child = r.contract.models.find((m) => m.name === 'Child')!;
    expect(child.type.kind === 'object' && child.type.properties.map((p) => p.name)).toEqual([
      'extra',
      'id',
    ]);
    const sw = importOpenApi(
      JSON.stringify({
        swagger: '2.0',
        parameters: { B: { name: 'b', in: 'body', schema: { $ref: '#/definitions/X' } } },
        paths: {
          '/x': {
            post: { operationId: 'p', parameters: [{ $ref: '#/parameters/B' }], responses: {} },
          },
        },
        definitions: { X: { type: 'object', properties: { v: { type: 'string' } } } },
      }),
    );
    expect(sw.contract.operations[0]?.body).toEqual({ kind: 'ref', name: 'X' });
  });

  it('parses folded plain scalars, comment-like block lines and literal numeric keys', () => {
    const v = parseYaml('a: one\n  two\nb: |\n  # not a comment\n  text\n1.10: x') as Record<
      string,
      unknown
    >;
    expect(v.a).toBe('one two');
    expect(v.b).toBe('# not a comment\ntext\n');
    expect(Object.keys(v)).toContain('1.10');
    expect(() => parseYaml('a: |+\n  x')).toThrow(/keep chomping/);
  });

  it('skips the container when a model clashes with a generated class', () => {
    const spec = JSON.parse(BOUND_SPEC);
    spec.components.schemas.InventoryApiService = { type: 'string' };
    const { contract } = importOpenApi(JSON.stringify(spec));
    const cfg = boundConfig(
      { ...DEFAULT_CONFIG, mode: 'component' },
      { contract, integration: { strategy: 'generated-service', operation: 'listStock' } },
    );
    const g = generate({
      document: fixtures['inventory-list']!(),
      config: cfg,
      componentName: 'inventory',
    });
    expect(g.findings.some((f) => f.rule === 'LC-INTEG-001')).toBe(true);
  });
});
