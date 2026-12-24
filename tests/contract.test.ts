import { describe, expect, it } from 'vitest';
import { inferFromSample, validateContract, safeTypeName } from '../src/core/contract';
import { parseYaml, YamlError } from '../src/core/yaml';
import { importOpenApi } from '../src/core/openapi';
import { emitModels, isSafeModuleSpecifier, renderType } from '../src/core/models';

describe('yaml subset', () => {
  it('parses maps, lists, scalars and flow collections', () => {
    const v = parseYaml(
      [
        'a: 1',
        'b: "x # y"',
        'c: [1, two, {k: v}]',
        'd:',
        '  - name: n',
        '    id: 2',
        '  - plain',
        'e: null  # comment',
      ].join('\n'),
    ) as Record<string, unknown>;
    expect(v.a).toBe(1);
    expect(v.b).toBe('x # y');
    expect(v.c).toEqual([1, 'two', { k: 'v' }]);
    expect(v.d).toEqual([{ name: 'n', id: 2 }, 'plain']);
    expect(v.e).toBeNull();
  });
  it('parses block scalars', () => {
    const v = parseYaml('a: |\n  one\n  two\nb: >\n  x\n  y\nc: 1') as Record<string, unknown>;
    expect(v.a).toBe('one\ntwo\n');
    expect(v.b).toBe('x y\n');
    expect(v.c).toBe(1);
  });
  it('rejects unsafe constructs', () => {
    for (const bad of [
      'a: &x 1',
      'a: *x',
      'a: !!str x',
      '<<: {a: 1}',
      '__proto__: 1',
      'a:\n\tb: 1',
      'a: 1\n---\nb: 2',
      'a: 1\na: 2',
      '%YAML 1.2\na: 1',
    ]) {
      expect(() => parseYaml(bad), bad).toThrow(YamlError);
    }
  });
  it('enforces size and depth limits', () => {
    expect(() => parseYaml('a: ' + 'x'.repeat(2 * 1024 * 1024))).toThrow(/too large/);
    const deep = Array.from({ length: 80 }, (_, i) => `${' '.repeat(i)}k${i}:`).join('\n');
    expect(() => parseYaml(deep)).toThrow(/too deep/);
  });
  it('never creates prototype keys', () => {
    const v = parseYaml('a: 1') as object;
    expect(Object.getPrototypeOf(v)).toBeNull();
  });
});

const SPEC = `
openapi: 3.0.3
info: {title: Demo, version: "1"}
paths:
  /items:
    get:
      operationId: listItems
      parameters:
        - {name: page, in: query, schema: {type: integer}}
      responses:
        "200":
          content:
            application/json:
              schema: {$ref: "#/components/schemas/ItemPage"}
    post:
      operationId: createItem
      requestBody:
        content:
          application/json:
            schema: {$ref: "#/components/schemas/NewItem"}
      responses:
        "201":
          content:
            application/json:
              schema: {$ref: "#/components/schemas/Item"}
  /items/{itemId}:
    get:
      parameters:
        - {name: itemId, in: path, required: true, schema: {type: string}}
      responses:
        "200":
          content:
            application/json:
              schema: {$ref: "#/components/schemas/Item"}
components:
  schemas:
    Item:
      type: object
      required: [id, name]
      properties:
        id: {type: string}
        name: {type: string}
        status: {type: string, enum: [open, closed]}
        note: {type: string, nullable: true}
        created: {type: string, format: date-time}
        children:
          type: array
          items: {$ref: "#/components/schemas/Item"}
    NewItem:
      allOf:
        - {$ref: "#/components/schemas/Base"}
        - type: object
          properties: {name: {type: string}}
    Base:
      type: object
      properties: {tag: {type: string}}
    ItemPage:
      type: object
      required: [items, total]
      properties:
        items: {type: array, items: {$ref: "#/components/schemas/Item"}}
        total: {type: integer}
`;

describe('openapi import', () => {
  it('imports models and operations deterministically', () => {
    const a = importOpenApi(SPEC);
    const b = importOpenApi(SPEC);
    expect(a).toEqual(b);
    expect(a.flavour).toBe('openapi-3.0');
    expect(validateContract(a.contract)).toEqual([]);
    expect(a.contract.models.map((m) => m.name)).toEqual(['Base', 'Item', 'ItemPage', 'NewItem']);
    expect(a.contract.operations.map((o) => o.id)).toEqual([
      'listItems',
      'createItem',
      'getItemsItemId',
    ]);
    const text = emitModels(a.contract) as string;
    expect(text).toContain('export interface Item {');
    expect(text).toContain('readonly children?: readonly Item[];');
    expect(text).toContain("readonly status?: 'closed' | 'open';");
    expect(text).toContain('readonly note?: string | null;');
    expect(text).toContain('readonly tag?: string;');
  });
  it('handles circular references without recursion problems', () => {
    const r = importOpenApi(
      JSON.stringify({
        openapi: '3.1.0',
        paths: {},
        components: {
          schemas: {
            A: { allOf: [{ $ref: '#/components/schemas/B' }] },
            B: { allOf: [{ $ref: '#/components/schemas/A' }] },
            Node: { type: 'object', properties: { next: { $ref: '#/components/schemas/Node' } } },
          },
        },
      }),
    );
    expect(r.contract.warnings.some((w) => /allOf/.test(w))).toBe(true);
    expect(validateContract(r.contract)).toEqual([]);
  });
  it('ignores external references and warns', () => {
    const r = importOpenApi(
      JSON.stringify({
        openapi: '3.0.0',
        paths: {},
        components: {
          schemas: {
            A: { type: 'object', properties: { x: { $ref: 'https://example.invalid/s.json' } } },
          },
        },
      }),
    );
    expect(r.contract.warnings.join(' ')).toMatch(/not a local schema reference/);
  });
  it('supports swagger 2.0', () => {
    const r = importOpenApi(
      JSON.stringify({
        swagger: '2.0',
        paths: {
          '/x': {
            get: {
              operationId: 'getX',
              responses: { 200: { schema: { $ref: '#/definitions/X' } } },
            },
          },
        },
        definitions: { X: { type: 'object', properties: { v: { type: 'number' } } } },
      }),
    );
    expect(r.flavour).toBe('swagger-2.0');
    expect(r.contract.operations[0]?.response).toEqual({ kind: 'ref', name: 'X' });
  });
  it('rejects unsupported and oversized documents', () => {
    expect(() => importOpenApi('{"info": {}}')).toThrow(/Unsupported/);
    expect(() => importOpenApi('a'.repeat(3 * 1024 * 1024))).toThrow(/too large/);
    expect(() => importOpenApi('openapi: &a 3.0.0')).toThrow(/parse/);
  });
  it('neutralises hostile schema names', () => {
    const r = importOpenApi(
      JSON.stringify({
        openapi: '3.0.0',
        paths: {},
        components: {
          schemas: {
            'a</script>{{x}}': {
              type: 'object',
              properties: { "x'];alert(1);//": { type: 'string' } },
            },
            Promise: { type: 'string' },
          },
        },
      }),
    );
    expect(validateContract(r.contract)).toEqual([]);
    const text = emitModels(r.contract) as string;
    expect(text).not.toContain('</script>');
    expect(text).toContain(String.raw`readonly 'x\'];alert(1);//'?: string;`);
    expect(r.contract.models.map((m) => m.name)).toContain('PromiseModel');
  });
});

describe('sample inference and models', () => {
  it('infers a contract and flags assumptions', () => {
    const c = inferFromSample(
      { id: 'a', items: [{ qty: 2, at: '2024-01-01' }], tags: [] },
      'Order',
    );
    expect(c.warnings.length).toBeGreaterThan(1);
    expect(validateContract(c)).toEqual([]);
    expect(emitModels(c)).toContain('readonly qty: number;');
  });
  it('maps existing models to imports and emits PageResult', () => {
    const c = inferFromSample({ id: 'a' }, 'Order');
    const t = emitModels(c, { imports: { Order: '@app/models' }, pageResult: true }) as string;
    expect(t).toContain("import type { Order } from '@app/models';");
    expect(t).toContain('export interface PageResult<T>');
  });
  it('validates module specifiers', () => {
    expect(isSafeModuleSpecifier('@app/models')).toBe(true);
    expect(isSafeModuleSpecifier('./models')).toBe(true);
    for (const bad of ['https://x.y/z', '../x', 'a//b', "a'b", 'file:x'])
      expect(isSafeModuleSpecifier(bad)).toBe(false);
  });
  it('renders unions and nullable types', () => {
    expect(
      renderType({ kind: 'array', items: { kind: 'string', enum: ['a', 'b'] }, nullable: true }),
    ).toBe("(readonly ('a' | 'b')[]) | null");
    expect(safeTypeName('class', new Set())).toBe('Class');
  });
});
