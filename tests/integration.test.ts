import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, parseConfig } from '../src/core/config';
import { generate } from '../src/core/generate';
import { importOpenApi } from '../src/core/openapi';
import { mockExpr } from '../src/core/mock';
import { pagingExpr } from '../src/core/emit-integration';
import { BOUND_SPEC, boundConfig } from './bound';
import { fixtures } from './fixtures';

const doc = () => fixtures['inventory-list']!();
const cfg = (integration: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  boundConfig({ ...DEFAULT_CONFIG, mode: 'component' }, { integration, ...extra });
const file = (g: ReturnType<typeof generate>, name: string) =>
  g.files.find((f) => f.path.endsWith(name))?.content ?? '';

describe('integration strategies', () => {
  it('presentation (default) generates no container or service', () => {
    const g = generate({ document: doc(), config: cfg({}) });
    expect(g.files.some((f) => /container|api/.test(f.path))).toBe(false);
  });

  it('generated-service emits a typed HttpClient service, mocks, container and specs', () => {
    const g = generate({
      document: doc(),
      config: cfg({ strategy: 'generated-service', operation: 'listStock' }),
    });
    const svc = file(g, 'api.service.ts');
    expect(svc).toContain('inject(HttpClient)');
    expect(svc).toContain('listStock(query?:');
    expect(svc).toContain('encodeURIComponent(String(stockId))');
    expect(svc).not.toMatch(/Authorization|Bearer|interceptor|localStorage/i);
    const box = file(g, 'container.component.ts');
    expect(box).toContain('takeUntilDestroyed');
    expect(box).toContain('map((response) => response.items');
    expect(file(g, 'container.component.html')).toContain('role="alert"');
    expect(file(g, 'inventory-mock.ts')).toContain('STOCK_MOCK_ROWS');
    expect(file(g, 'api.service.spec.ts')).toContain('HttpTestingController');
    expect(file(g, 'inventory.module.ts')).toContain('InventoryContainerComponent');
  });

  it('mock paging fields agree with the mock rows (regression: three rows reported a total of 1)', () => {
    const g = generate({
      document: doc(),
      config: cfg({ strategy: 'generated-service', operation: 'listStock' }),
    });
    const mock = file(g, 'inventory-mock.ts');
    expect(mock).toContain('return of({ items: STOCK_MOCK_ROWS, total: STOCK_MOCK_ROWS.length });');
    expect(mock).not.toMatch(/total: \d/);
  });

  it('paging fields inside a wrapper object (meta, pagination) agree with the mock rows too', () => {
    const spec = JSON.parse(BOUND_SPEC);
    spec.components.schemas.StockPage = {
      type: 'object',
      required: ['items', 'meta'],
      properties: {
        items: { type: 'array', items: { $ref: '#/components/schemas/Stock' } },
        meta: {
          type: 'object',
          required: ['total', 'pageSize', 'page'],
          properties: {
            total: { type: 'integer' },
            pageSize: { type: 'integer' },
            page: { type: 'integer' },
          },
        },
      },
    };
    const { contract } = importOpenApi(JSON.stringify(spec));
    const g = generate({
      document: doc(),
      config: boundConfig(
        { ...DEFAULT_CONFIG, mode: 'component' },
        { contract, integration: { strategy: 'generated-service', operation: 'listStock' } },
      ),
    });
    const mock = file(g, 'inventory-mock.ts');
    expect(mock).toMatch(/total: STOCK_MOCK_ROWS\.length/);
    expect(mock).toMatch(/pageSize: STOCK_MOCK_ROWS\.length/);
    expect(mock).toMatch(/page: 1/);
    expect(mock).not.toMatch(/(total|pageSize): \d/);
  });

  it('can import a shared API_BASE_URL token instead of generating api-config.ts', () => {
    const g = generate({
      document: doc(),
      config: cfg({
        strategy: 'generated-service',
        operation: 'listStock',
        apiConfigImport: '../shared/api-config',
      }),
    });
    expect(g.files.some((f) => f.path === 'api-config.ts')).toBe(false);
    expect(file(g, 'api.service.ts')).toContain(
      "import { API_BASE_URL } from '../shared/api-config';",
    );
    const local = generate({
      document: doc(),
      config: cfg({ strategy: 'generated-service', operation: 'listStock' }),
    });
    expect(local.files.some((f) => f.path === 'api-config.ts')).toBe(true);
    expect(file(local, 'api.service.ts')).toContain("from './api-config';");
  });

  it('rejects a shared token import outside the import policy', () => {
    for (const bad of ['https://example.com/x', '../../../a/../b', 'javascript:x'])
      expect(
        parseConfig({ ...DEFAULT_CONFIG, integration: { apiConfigImport: bad } }).errors.join(' '),
      ).toMatch(/apiConfigImport/);
  });

  it('is deterministic', () => {
    const c = cfg({ strategy: 'generated-service', operation: 'listStock' });
    expect(generate({ document: doc(), config: c }).files).toEqual(
      generate({ document: doc(), config: c }).files,
    );
  });

  it('existing-service calls the configured method', () => {
    const g = generate({
      document: doc(),
      config: cfg({
        strategy: 'existing-service',
        serviceClass: 'StockService',
        serviceImport: '@app/stock',
        serviceMethod: 'list',
      }),
    });
    expect(file(g, 'container.component.ts')).toContain("from '@app/stock'");
    expect(file(g, 'container.component.ts')).toContain('this.service.list()');
    expect(g.files.some((f) => f.path.endsWith('api.service.ts'))).toBe(false);
    expect(g.findings.some((f) => f.rule === 'LC-INTEG-004')).toBe(true);
  });

  it('uses configurable, escaped state labels', () => {
    const g = generate({
      document: doc(),
      config: cfg({
        strategy: 'generated-service',
        operation: 'listStock',
        labels: { empty: '{{ evil }} <b>none</b>' },
      }),
    });
    const html = file(g, 'container.component.html');
    expect(html).not.toContain('<b>');
    expect(html).not.toMatch(/\{\{ evil \}\}/);
  });

  it('skips the container with a finding when nothing is bound or the mode is not component', () => {
    const noBind = generate({
      document: doc(),
      config: parseConfig({
        ...DEFAULT_CONFIG,
        integration: {
          strategy: 'existing-service',
          serviceClass: 'S',
          serviceImport: './s',
          serviceMethod: 'x',
        },
      }).config,
    });
    expect(noBind.findings.some((f) => f.rule === 'LC-INTEG-001')).toBe(true);
    const el = generate({
      document: doc(),
      config: boundConfig(DEFAULT_CONFIG, {
        mode: 'element',
        integration: { strategy: 'generated-service', operation: 'listStock' },
      }),
    });
    expect(el.findings.some((f) => f.rule === 'LC-INTEG-001')).toBe(true);
  });

  it('uses directives and signals variants', () => {
    const c = boundConfig(
      {
        ...DEFAULT_CONFIG,
        mode: 'component',
        controlFlow: 'directives',
        signals: true,
        architecture: 'standalone',
      },
      { integration: { strategy: 'generated-service', operation: 'listStock' } },
    );
    const g = generate({ document: doc(), config: c });
    expect(file(g, 'container.component.html')).toContain('*ngIf');
    expect(file(g, 'container.component.ts')).toContain('output<string>()');
  });
});

describe('integration config validation', () => {
  const { contract } = importOpenApi(BOUND_SPEC);
  const errs = (i: unknown) => parseConfig({ contract, integration: i }).errors;
  it('rejects incomplete or unsafe settings', () => {
    expect(errs({ strategy: 'generated-service' }).length).toBe(1);
    expect(errs({ strategy: 'generated-service', operation: 'nope' }).length).toBeGreaterThan(0);
    expect(errs({ strategy: 'existing-service' }).length).toBe(1);
    expect(
      errs({
        strategy: 'existing-service',
        serviceClass: 'X',
        serviceImport: 'https://x.y/z',
        serviceMethod: 'a',
      }).length,
    ).toBeGreaterThan(0);
    expect(errs({ serviceMethod: 'constructor()' }).length).toBe(1);
    expect(errs({ labels: { loading: 'x'.repeat(100) } }).length).toBe(1);
    expect(errs({ credentials: 'x' }).length).toBe(1);
    expect(errs({ strategy: 'generated-service', operation: 'listStock' })).toEqual([]);
  });
});

describe('mocks', () => {
  it('are deterministic and cover formats', () => {
    const { contract } = importOpenApi(BOUND_SPEC);
    const a = mockExpr(contract, { kind: 'ref', name: 'Stock' }, 2);
    expect(a).toBe(mockExpr(contract, { kind: 'ref', name: 'Stock' }, 2));
    expect(a).toContain("'id-2'");
    expect(mockExpr(contract, { kind: 'string', format: 'date-time' }, 3)).toBe(
      "'2024-01-03T00:00:00.000Z'",
    );
    expect(mockExpr(contract, { kind: 'number', integer: false }, 1)).toBe('1.5');
  });
});

describe('mock paging values', () => {
  const n = { kind: 'number', integer: true } as const;
  it('derives counts, page numbers and offsets from the rows for common field names', () => {
    expect(pagingExpr('total', n, 'ROWS')).toBe('ROWS.length');
    expect(pagingExpr('totalCount', n, 'ROWS')).toBe('ROWS.length');
    expect(pagingExpr('total_elements', n, 'ROWS')).toBe('ROWS.length');
    expect(pagingExpr('pageSize', n, 'ROWS')).toBe('ROWS.length');
    expect(pagingExpr('page', n, 'ROWS')).toBe('1');
    expect(pagingExpr('totalPages', n, 'ROWS')).toBe('1');
    expect(pagingExpr('offset', n, 'ROWS')).toBe('0');
  });
  it('leaves other numbers and non-numeric fields alone', () => {
    expect(pagingExpr('version', n, 'ROWS')).toBeNull();
    expect(pagingExpr('total', { kind: 'string' }, 'ROWS')).toBeNull();
  });
});
