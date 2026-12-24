/**
 * Optional integration files: a generated HttpClient service, mock data, and a container that
 * loads a bound list and renders loading, empty, error and retry states around the presentation
 * component. The plugin never performs HTTP itself; it only writes source code.
 */
import type { BuildOutput, RepeatDef } from './build';
import type { GeneratorConfig } from './config';
import {
  cmp,
  objectProperties,
  safeMemberName,
  type Contract,
  type Operation,
  type Parameter,
  type TypeRef,
  walkRefs,
} from './contract';
import { indentUnit } from './emit-html';
import type { Names } from './emit-ts';
import type { Finding } from './findings';
import { mockExpr } from './mock';
import { propKey, renderType } from './models';
import { escapeTemplateText, tsString } from './security';

export interface IntegrationFile {
  path: string;
  content: string;
  language: 'html' | 'typescript';
  role: 'integration' | 'integration-spec' | 'integration-template';
}

export interface IntegrationResult {
  files: IntegrationFile[];
  findings: Finding[];
  /** Container class and file, so the generated module can declare it. */
  container: { className: string; file: string } | null;
}

class Lines {
  readonly out: string[] = [];
  constructor(private readonly unit: string) {}
  add(depth: number, text = ''): void {
    this.out.push(text === '' ? '' : this.unit.repeat(depth) + text);
  }
  toString(): string {
    return `${this.out.join('\n')}\n`;
  }
}

const importLine = (names: string[], from: string, q: (s: string) => string): string =>
  `import { ${[...new Set(names)].sort((a, b) => cmp(a, b)).join(', ')} } from ${q(from)};`;

const stripExt = (f: string): string => f.replace(/\.ts$/, '');

function pascal(block: string): string {
  return block
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
}

function finding(
  rule: string,
  severity: Finding['severity'],
  message: string,
  fix: string,
): Finding {
  return { rule, severity, message, fix, profile: 'all' };
}

/** `String(...)` stringification of a query/path value. */
function pathExpr(op: Operation, names: Map<string, string>, q: (s: string) => string): string {
  const parts = op.path.split(/(\{[^}]+\})/).filter((p) => p !== '');
  const pieces = parts.map((p) => {
    const m = /^\{([^}]+)\}$/.exec(p);
    if (!m) return tsString(p, q === dq ? '"' : "'");
    return `encodeURIComponent(String(${names.get(m[1] as string) ?? 'undefined'}))`;
  });
  return ['this.baseUrl', ...pieces].join(' + ');
}
const dq = (s: string): string => tsString(s, '"');

function unique(base: string, used: Set<string>): string {
  let n = safeMemberName(base);
  const root = n;
  for (let i = 2; used.has(n); i++) n = `${root}${i}`;
  used.add(n);
  return n;
}

export interface ServiceEmit {
  content: string;
  spec: string;
}

/** Emits `<block>-api.service.ts` for every contract operation, plus its HttpTestingController spec. */
export function emitApiService(
  contract: Contract,
  names: Names,
  config: GeneratorConfig,
): ServiceEmit {
  const q: "'" | '"' = config.quote === 'single' ? "'" : '"';
  const Q = (s: string): string => tsString(s, q);
  const u = indentUnit(config);
  const className = `${pascal(names.block)}ApiService`;
  const L = new Lines(u);
  const usedModels = new Set<string>();
  const ops = [...contract.operations].sort((a, b) => cmp(a.id, b.id));
  const addModels = (t?: TypeRef): void => {
    if (t) walkRefs(t, (n) => usedModels.add(n));
  };
  for (const op of ops) {
    addModels(op.body);
    addModels(op.response);
    [...op.pathParams, ...op.queryParams].forEach((p) => addModels(p.type));
  }
  const usesParams = ops.some((o) => o.queryParams.length > 0);
  L.add(
    0,
    importLine(['HttpClient', ...(usesParams ? ['HttpParams'] : [])], '@angular/common/http', Q),
  );
  L.add(0, importLine(['Injectable', 'inject'], '@angular/core', Q));
  L.add(0, importLine(['Observable'], 'rxjs', Q));
  L.add(0, importLine(['API_BASE_URL'], config.integration.apiConfigImport || './api-config', Q));
  if (usedModels.size > 0) L.add(0, importLine([...usedModels], './models', Q));
  L.add(0);
  L.add(0, "@Injectable({ providedIn: 'root' })".replace(/'/g, q));
  L.add(0, `export class ${className} {`);
  L.add(1, 'private readonly http = inject(HttpClient);');
  L.add(1, 'private readonly baseUrl = inject(API_BASE_URL);');
  const specCases: string[][] = [];
  for (const op of ops) {
    const used = new Set<string>(['body', 'query', 'params', 'http', 'baseUrl']);
    const pnames = new Map<string, string>();
    const args: string[] = [];
    const callArgs: string[] = [];
    for (const p of op.pathParams) {
      const n = unique(p.name, used);
      pnames.set(p.name, n);
      args.push(`${n}: ${p.type.kind === 'number' ? 'number' : 'string'}`);
      callArgs.push(p.type.kind === 'number' ? '1' : Q('a'));
    }
    if (op.body) {
      args.push(`body: ${renderType(op.body)}`);
      callArgs.push(mockExpr(contract, op.body, 1, 'body'));
    }
    const hasQuery = op.queryParams.length > 0;
    if (hasQuery) {
      const fields = op.queryParams.map((p) => `readonly ${propKey(p.name)}?: ${queryType(p)}`);
      args.push(`query?: { ${fields.join('; ')} }`);
    }
    const res = op.response ? renderType(op.response) : 'void';
    const method = op.method;
    const url = pathExpr(op, pnames, Q);
    L.add(0);
    L.add(1, `${op.id}(${args.join(', ')}): Observable<${res}> {`);
    if (hasQuery) {
      L.add(2, 'let params = new HttpParams();');
      for (const p of op.queryParams) {
        const access = `query?.${propKey(p.name).startsWith('"') || propKey(p.name).startsWith("'") ? `[${propKey(p.name)}]` : p.name}`;
        const key = Q(p.name);
        if (p.type.kind === 'array') {
          L.add(
            2,
            `for (const value of ${access} ?? []) params = params.append(${key}, String(value));`,
          );
        } else {
          L.add(
            2,
            `if (${access} !== undefined && ${access} !== null) params = params.set(${key}, String(${access}));`,
          );
        }
      }
    }
    const opts = hasQuery ? ', { params }' : '';
    if (method === 'get' || method === 'delete') {
      L.add(2, `return this.http.${method}<${res}>(${url}${opts});`);
    } else {
      L.add(2, `return this.http.${method}<${res}>(${url}, ${op.body ? 'body' : 'null'}${opts});`);
    }
    L.add(1, '}');
    const expectedUrl = expectedPath(op);
    const t = [
      `it(${Q(`${op.id} calls ${method.toUpperCase()} ${op.path}`)}, () => {`,
      `${u}service.${op.id}(${callArgs.join(', ')}).subscribe();`,
      `${u}const req = http.expectOne((r) => r.method === ${Q(method.toUpperCase())} && r.url === ${Q(expectedUrl)});`,
      `${u}req.flush(${op.response ? 'null' : 'null'});`,
      '});',
    ];
    specCases.push(t);
  }
  L.add(0, '}');

  const S = new Lines(u);
  S.add(0, importLine(['provideHttpClient'], '@angular/common/http', Q));
  S.add(
    0,
    importLine(
      ['HttpTestingController', 'provideHttpClientTesting'],
      '@angular/common/http/testing',
      Q,
    ),
  );
  S.add(0, importLine(['TestBed'], '@angular/core/testing', Q));
  S.add(0, importLine([className], `./${names.block}-api.service`, Q));
  S.add(0);
  S.add(0, `describe(${Q(className)}, () => {`);
  S.add(1, `let service: ${className};`);
  S.add(1, 'let http: HttpTestingController;');
  S.add(0);
  S.add(1, 'beforeEach(() => {');
  S.add(2, 'TestBed.configureTestingModule({');
  S.add(3, 'providers: [provideHttpClient(), provideHttpClientTesting()],');
  S.add(2, '});');
  S.add(2, `service = TestBed.inject(${className});`);
  S.add(2, 'http = TestBed.inject(HttpTestingController);');
  S.add(1, '});');
  S.add(0);
  S.add(1, 'afterEach(() => {');
  S.add(2, 'http.verify();');
  S.add(1, '});');
  for (const c of specCases) {
    S.add(0);
    for (const line of c) S.add(1, line);
  }
  S.add(0, '});');
  return { content: L.toString(), spec: S.toString() };
}

function queryType(p: Parameter): string {
  const t = p.type;
  if (t.kind === 'array') {
    const inner = renderType(t.items);
    return /^[a-z]+$/.test(inner) ? `readonly ${inner}[]` : 'readonly unknown[]';
  }
  if (t.kind === 'string' || t.kind === 'number' || t.kind === 'boolean') return renderType(t);
  return 'unknown';
}

/** The URL the generated spec expects for the literal arguments it passes. */
function expectedPath(op: Operation): string {
  const byName = new Map(op.pathParams.map((p) => [p.name, p.type.kind === 'number' ? '1' : 'a']));
  return op.path.replace(/\{([^}]+)\}/g, (_, n: string) =>
    encodeURIComponent(byName.get(n) ?? 'undefined'),
  );
}

export function emitApiConfig(config: GeneratorConfig): string {
  const q: "'" | '"' = config.quote === 'single' ? "'" : '"';
  const u = indentUnit(config);
  const L = new Lines(u);
  L.add(
    0,
    importLine(['InjectionToken'], '@angular/core', (s) => tsString(s, q)),
  );
  L.add(0);
  L.add(
    0,
    '/** Base URL prepended to every request path. Provide it in your application; defaults to the current origin. */',
  );
  L.add(
    0,
    `export const API_BASE_URL = new InjectionToken<string>(${tsString('API_BASE_URL', q)}, {`,
  );
  L.add(1, `providedIn: ${tsString('root', q)},`);
  L.add(1, `factory: () => ${q}${q},`);
  L.add(0, '});');
  return L.toString();
}

/** A typed response literal: the rows property holds the mock rows, other required fields get mock values. */
/**
 * Paging fields of a wrapped list response must agree with the mock rows: a total or count is the
 * number of rows, a page number is the first page and a page size covers all rows. Other numbers
 * keep their ordinary sample value.
 */
export function pagingExpr(name: string, type: TypeRef, rowsName: string): string | null {
  if (type.kind !== 'number') return null;
  const n = name.toLowerCase().replace(/[^a-z]/g, '');
  if (/^(total|count|totalcount|totalitems|totalelements|totalresults|itemcount|length)$/.test(n))
    return `${rowsName}.length`;
  if (/^(pagesize|perpage|limit|size)$/.test(n)) return `${rowsName}.length`;
  if (/^(page|pagenumber|currentpage)$/.test(n)) return '1';
  if (/^(totalpages|pagecount|pages)$/.test(n)) return '1';
  if (/^(offset|skip|start)$/.test(n)) return '0';
  return null;
}

function responseExpr(
  contract: Contract,
  response: TypeRef,
  rowsProperty: string,
  rowsName: string,
  depth = 0,
): string {
  const props = objectProperties(contract, response) ?? [];
  const parts = props
    .filter((p) => p.required || p.name === rowsProperty)
    .map((p) => {
      const key = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(p.name) ? p.name : tsString(p.name);
      if (p.name === rowsProperty) return `${key}: ${rowsName}`;
      const paging = pagingExpr(p.name, p.type, rowsName);
      if (paging) return `${key}: ${paging}`;
      // Paging fields are often wrapped (`meta`, `page`, `pagination`): describe the same rows there.
      if (depth < 3 && objectProperties(contract, p.type))
        return `${key}: ${responseExpr(contract, p.type, '', rowsName, depth + 1)}`;
      return `${key}: ${mockExpr(contract, p.type, 1, p.name, 1)}`;
    });
  return `{ ${parts.join(', ')} }`;
}

/** Mock rows constant (and a mock service for the generated-service strategy). */
export function emitMocks(
  contract: Contract,
  names: Names,
  config: GeneratorConfig,
  list: RepeatDef,
  op: Operation | null,
  rowsAreWrapped: string | null,
): string {
  const q: "'" | '"' = config.quote === 'single' ? "'" : '"';
  const Q = (s: string): string => tsString(s, q);
  const u = indentUnit(config);
  const L = new Lines(u);
  const model = list.model as string;
  const rowsName = `${model.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()}_MOCK_ROWS`;
  const rows = [1, 2, 3].map((i) => mockExpr(contract, { kind: 'ref', name: model }, i, 'value'));
  const usesService = op !== null;
  if (usesService) {
    L.add(0, importLine(['Observable', 'of'], 'rxjs', Q));
  }
  const refs = new Set<string>([model]);
  if (op?.response) walkRefs(op.response, (n) => refs.add(n));
  for (const r of rows)
    for (const m of r.matchAll(/ as ([A-Z][A-Za-z0-9]*)/g)) refs.add(m[1] as string);
  L.add(0, importLine([...refs], './models', Q));
  L.add(0);
  L.add(0, `export const ${rowsName}: readonly ${model}[] = [`);
  for (const r of rows) L.add(1, `${r},`);
  L.add(0, '];');
  if (usesService && op) {
    const cls = `${pascal(names.block)}MockApiService`;
    const wrapped = rowsAreWrapped
      ? responseExpr(contract, op.response as TypeRef, rowsAreWrapped, rowsName)
      : rowsName;
    L.add(0);
    L.add(
      0,
      `/** Deterministic stand-in for the \`${op.id}\` call the container makes (other service methods are not mocked); provide it with \`useClass\` in tests or demos. */`,
    );
    L.add(0, `export class ${cls} {`);
    L.add(1, `${op.id}(): Observable<${renderType(op.response as TypeRef)}> {`);
    L.add(2, `return of(${wrapped});`);
    L.add(1, '}');
    L.add(0, '}');
  }
  return L.toString();
}

export interface ContainerSource {
  /** Service class injected by the container. */
  serviceClass: string;
  serviceImport: string;
  method: string;
  /** Property of the response holding the rows, or null when the response is the array. */
  rowsProperty: string | null;
}

/** Finds how rows are read from an operation's response: the array itself or one array property. */
export function rowsSource(
  contract: Contract,
  response: TypeRef | undefined,
  model: string,
): { ok: true; property: string | null } | { ok: false } {
  if (!response) return { ok: false };
  const isRows = (t: TypeRef): boolean =>
    t.kind === 'array' && t.items.kind === 'ref' && t.items.name === model && !t.nullable;
  if (isRows(response)) return { ok: true, property: null };
  let t: TypeRef = response;
  for (let i = 0; i < 4 && t.kind === 'ref'; i++) {
    const name = t.name;
    const m = contract.models.find((x) => x.name === name);
    if (!m) return { ok: false };
    t = m.type;
  }
  if (isRows(t)) return { ok: true, property: null };
  if (t.kind === 'object') {
    const p = t.properties.find(
      (x) =>
        x.required && !x.type.nullable && isRows(x.type) && /^[A-Za-z_][A-Za-z0-9_]*$/.test(x.name),
    );
    if (p) return { ok: true, property: p.name };
  }
  return { ok: false };
}

/** Container emit: returns template, component and spec. */
export function emitContainer(
  out: BuildOutput,
  names: Names,
  config: GeneratorConfig,
  list: RepeatDef,
  src: ContainerSource,
  contract: Contract,
  mockImport: { rows: string } | null,
): {
  ts: string;
  html: string;
  spec: string;
  className: string;
  files: { ts: string; html: string; spec: string };
} {
  const q: "'" | '"' = config.quote === 'single' ? "'" : '"';
  const Q = (s: string): string => tsString(s, q);
  const u = indentUnit(config);
  const standalone = config.architecture === 'standalone';
  const directives = config.controlFlow === 'directives';
  const signals = config.signals;
  const modern = config.fileNaming === 'plain';
  const base = `${names.block}-container`;
  const suffix = modern ? '' : '.component';
  const files = {
    ts: `${base}${suffix}.ts`,
    html: `${base}${suffix}.html`,
    spec: `${base}${suffix}.spec.ts`,
  };
  const className = modern
    ? `${pascal(names.block)}Container`
    : `${pascal(names.block)}ContainerComponent`;
  const model = list.model as string;
  const labels = config.integration.labels;

  const outputs = [
    ...out.outputs.map((o) => ({ name: o.name, payload: o.payload ?? 'void' })),
    ...(out.submit
      ? [{ name: out.submit.output, payload: out.submit.reactive ? out.submit.valueType : 'void' }]
      : []),
  ];
  const modelNames = new Set(contract.models.map((m) => m.name));
  const fromModels = new Set<string>([model]);
  const fromPresentation = new Set<string>(standalone ? [names.className] : []);
  for (const o of outputs) {
    for (const id of o.payload.match(/[A-Z][A-Za-z0-9]*/g) ?? []) {
      if (modelNames.has(id)) fromModels.add(id);
      else if (
        id === out.submit?.valueType ||
        out.repeats.some((r) => !r.model && r.itemType === id)
      )
        fromPresentation.add(id);
    }
  }

  // ---- template ----
  const H = new Lines(u);
  const forward = outputs
    .map((o) => `(${o.name})="${o.name}.emit(${o.payload === 'void' ? '' : '$event'})"`)
    .join(' ');
  const present = `<${names.selector} [${list.listName}]="rows()"${forward ? ` ${forward}` : ''}></${names.selector}>`;
  const L = {
    loading: escapeTemplateText(labels.loading),
    empty: escapeTemplateText(labels.empty),
    error: escapeTemplateText(labels.error),
    retry: escapeTemplateText(labels.retry),
  };
  if (directives) {
    H.add(0, `<p *ngIf="state() === 'loading'" role="status">${L.loading}</p>`);
    H.add(0, `<div *ngIf="state() === 'error'" role="alert">`);
    H.add(1, `<p>${L.error}</p>`);
    H.add(1, `<button type="button" (click)="load()">${L.retry}</button>`);
    H.add(0, '</div>');
    H.add(0, `<p *ngIf="state() === 'empty'" role="status">${L.empty}</p>`);
    H.add(
      0,
      present.replace(`<${names.selector} `, `<${names.selector} *ngIf="state() === 'ready'" `),
    );
  } else {
    H.add(0, "@if (state() === 'loading') {");
    H.add(1, `<p role="status">${L.loading}</p>`);
    H.add(0, "} @else if (state() === 'error') {");
    H.add(1, '<div role="alert">');
    H.add(2, `<p>${L.error}</p>`);
    H.add(2, `<button type="button" (click)="load()">${L.retry}</button>`);
    H.add(1, '</div>');
    H.add(0, "} @else if (state() === 'empty') {");
    H.add(1, `<p role="status">${L.empty}</p>`);
    H.add(0, '} @else {');
    H.add(1, present);
    H.add(0, '}');
  }

  // ---- component ----
  const T = new Lines(u);
  const core = ['Component', 'DestroyRef', 'inject', 'signal'];
  if (config.changeDetection === 'onpush') core.push('ChangeDetectionStrategy');
  if (outputs.length > 0) core.push(...(signals ? ['output'] : ['EventEmitter', 'Output']));
  T.add(0, importLine(core, '@angular/core', Q));
  T.add(0, importLine(['takeUntilDestroyed'], '@angular/core/rxjs-interop', Q));
  if (directives && standalone) T.add(0, importLine(['NgIf'], '@angular/common', Q));
  if (src.rowsProperty) T.add(0, importLine(['map'], 'rxjs', Q));
  T.add(0, importLine(src.serviceClass === '' ? [] : [src.serviceClass], src.serviceImport, Q));
  T.add(0, importLine([...fromModels], './models', Q));
  if (fromPresentation.size > 0)
    T.add(0, importLine([...fromPresentation], `./${stripExt(names.files.component)}`, Q));
  T.add(0);
  T.add(0, '@Component({');
  T.add(1, `selector: ${Q(`${names.selector}-container`)},`);
  T.add(1, `templateUrl: ${Q(`./${files.html}`)},`);
  if (config.changeDetection === 'onpush')
    T.add(1, 'changeDetection: ChangeDetectionStrategy.OnPush,');
  if (standalone) {
    if (config.angularMajor < 19) T.add(1, 'standalone: true,');
    T.add(1, `imports: [${[names.className, ...(directives ? ['NgIf'] : [])].join(', ')}],`);
  } else T.add(1, 'standalone: false,');
  T.add(0, '})');
  T.add(0, `export class ${className} {`);
  T.add(1, `private readonly service = inject(${src.serviceClass});`);
  T.add(1, 'private readonly destroyRef = inject(DestroyRef);');
  T.add(0);
  T.add(
    1,
    `readonly state = signal<${Q('loading')} | ${Q('ready')} | ${Q('empty')} | ${Q('error')}>(${Q('loading')});`,
  );
  T.add(1, `readonly rows = signal<readonly ${model}[]>([]);`);
  for (const o of outputs) {
    T.add(
      1,
      signals
        ? `readonly ${o.name} = output<${o.payload}>();`
        : `@Output() readonly ${o.name} = new EventEmitter<${o.payload}>();`,
    );
  }
  T.add(0);
  T.add(1, 'constructor() {');
  T.add(2, 'this.load();');
  T.add(1, '}');
  T.add(0);
  T.add(1, '/** Loads (or reloads) the rows; also used by the retry button. */');
  T.add(1, 'load(): void {');
  T.add(2, `this.state.set(${Q('loading')});`);
  T.add(2, `this.service.${src.method}()`);
  T.add(
    3,
    src.rowsProperty
      ? `.pipe(map((response) => response.${src.rowsProperty}), takeUntilDestroyed(this.destroyRef))`
      : '.pipe(takeUntilDestroyed(this.destroyRef))',
  );
  T.add(3, '.subscribe({');
  T.add(4, 'next: (rows) => {');
  T.add(5, 'this.rows.set(rows);');
  T.add(5, `this.state.set(rows.length === 0 ? ${Q('empty')} : ${Q('ready')});`);
  T.add(4, '},');
  T.add(4, `error: () => this.state.set(${Q('error')}),`);
  T.add(3, '});');
  T.add(1, '}');
  T.add(0, '}');

  // ---- spec ----
  const S = new Lines(u);
  const rowsVar = mockImport ? mockImport.rows : 'rows';
  S.add(0, importLine(['ComponentFixture', 'TestBed'], '@angular/core/testing', Q));
  S.add(0, importLine(['defer', 'of', 'throwError', 'Observable'], 'rxjs', Q));
  S.add(0, importLine([src.serviceClass], src.serviceImport, Q));
  if (!mockImport) S.add(0, importLine([model], './models', Q));
  S.add(0, importLine([className], `./${stripExt(files.ts)}`, Q));
  if (mockImport) S.add(0, importLine([mockImport.rows], `./${names.block}-mock`, Q));
  if (!standalone) S.add(0, importLine([names.moduleName], `./${names.block}.module`, Q));
  S.add(0);
  S.add(0, `describe(${Q(className)}, () => {`);
  if (!mockImport) {
    S.add(1, `const rows: readonly ${model}[] = [`);
    for (const i of [1, 2]) S.add(2, `${mockExpr(contract, { kind: 'ref', name: model }, i)},`);
    S.add(1, '];');
    S.add(0);
  }
  const wrap = (expr: string): string =>
    src.rowsProperty ? `{ ${src.rowsProperty}: ${expr} }` : expr;
  S.add(1, `function setup(source: () => Observable<unknown>): ComponentFixture<${className}> {`);
  S.add(2, 'TestBed.configureTestingModule({');
  S.add(3, `imports: [${standalone ? className : names.moduleName}],`);
  S.add(3, `providers: [{ provide: ${src.serviceClass}, useValue: { ${src.method}: source } }],`);
  S.add(2, '});');
  S.add(2, `const fixture = TestBed.createComponent(${className});`);
  S.add(2, 'fixture.detectChanges();');
  S.add(2, 'return fixture;');
  S.add(1, '}');
  S.add(0);
  S.add(1, `it(${Q('shows the rows once they are loaded')}, () => {`);
  S.add(2, `const fixture = setup(() => of(${wrap(rowsVar)}));`);
  S.add(2, `expect(fixture.componentInstance.state()).toBe(${Q('ready')});`);
  S.add(2, `expect(fixture.componentInstance.rows()).toEqual(${rowsVar});`);
  S.add(
    2,
    `expect((fixture.nativeElement as HTMLElement).querySelector(${Q(names.selector)})).not.toBeNull();`,
  );
  S.add(1, '});');
  S.add(0);
  S.add(1, `it(${Q('shows the empty state when there are no rows')}, () => {`);
  S.add(2, `const fixture = setup(() => of(${wrap('[]')}));`);
  S.add(2, `expect(fixture.componentInstance.state()).toBe(${Q('empty')});`);
  S.add(
    2,
    `expect((fixture.nativeElement as HTMLElement).textContent).toContain(${Q(labels.empty)});`,
  );
  S.add(1, '});');
  S.add(0);
  S.add(1, `it(${Q('shows the error state and retries')}, () => {`);
  S.add(2, 'let calls = 0;');
  S.add(2, 'const fixture = setup(() =>');
  S.add(3, 'defer(() => {');
  S.add(4, 'calls += 1;');
  S.add(
    4,
    `return calls === 1 ? throwError(() => new Error(${Q('unavailable')})) : of(${wrap(rowsVar)});`,
  );
  S.add(3, '}),');
  S.add(2, ');');
  S.add(2, `expect(fixture.componentInstance.state()).toBe(${Q('error')});`);
  S.add(2, 'const element = fixture.nativeElement as HTMLElement;');
  S.add(2, `expect(element.querySelector(${Q('[role=alert]')})).not.toBeNull();`);
  S.add(2, `element.querySelector<HTMLButtonElement>(${Q('[role=alert] button')})?.click();`);
  S.add(2, 'fixture.detectChanges();');
  S.add(2, `expect(fixture.componentInstance.state()).toBe(${Q('ready')});`);
  S.add(2, 'expect(calls).toBe(2);');
  S.add(1, '});');
  S.add(0, '});');
  return { ts: T.toString(), html: H.toString(), spec: S.toString(), className, files };
}

/** Plans and emits every integration file for the configured strategy. */
export function emitIntegration(
  out: BuildOutput,
  names: Names,
  config: GeneratorConfig,
): IntegrationResult {
  const result: IntegrationResult = { files: [], findings: [], container: null };
  const cfg = config.integration;
  const contract = config.contract;
  if (cfg.strategy === 'presentation') return result;
  const skip = (message: string, fix: string): IntegrationResult => {
    result.findings.push(finding('LC-INTEG-001', 'warning', message, fix));
    return result;
  };
  if (!contract)
    return skip(
      'No data contract is configured, so no container was generated.',
      'Import a contract and bind a list.',
    );
  const bound = out.repeats.filter((r) => r.model);
  const generatedNames = new Set([
    names.className,
    names.moduleName,
    `${pascal(names.block)}ApiService`,
    `${pascal(names.block)}MockApiService`,
    `${pascal(names.block)}Container`,
    `${pascal(names.block)}ContainerComponent`,
    cfg.serviceClass,
  ]);
  generatedNames.delete('');
  const clash = contract.models.find((m) => generatedNames.has(m.name));
  if (clash)
    return skip(
      `The model "${clash.name}" has the same name as a generated or configured class, so no container was generated.`,
      'Rename the model, the component or the service class.',
    );
  if (bound.length === 0)
    return skip(
      'No list is bound to a model, so no container was generated.',
      'Add a binding for a repeated row (see docs/data-binding.md).',
    );
  const list = bound.find((r) => r.asInput);
  if (!list)
    return skip(
      'The bound list is not a component input, so a container cannot pass rows to it.',
      'Use the component inspection mode (mark inputs with "@" or set the mode to component).',
    );
  if (bound.length > 1)
    result.findings.push(
      finding(
        'LC-INTEG-003',
        'info',
        `Only the first bound list ("${list.listName}") is loaded by the container.`,
        'Load the other lists in your own container.',
      ),
    );
  const model = list.model as string;
  let source: ContainerSource;
  let op: Operation | null = null;
  let wrapped: string | null = null;
  if (cfg.strategy === 'generated-service') {
    op = contract.operations.find((o) => o.id === cfg.operation) ?? null;
    if (!op)
      return skip(
        `Operation "${cfg.operation}" does not exist in the contract.`,
        'Choose an operation from the contract.',
      );
    if (op.method !== 'get' || op.pathParams.length > 0 || op.queryParams.some((p) => p.required))
      return skip(
        `Operation "${op.id}" needs path or required query parameters, which the container cannot supply.`,
        'Choose a GET operation without required parameters.',
      );
    const rs = rowsSource(contract, op.response, model);
    if (!rs.ok)
      return skip(
        `The response of "${op.id}" is neither a list of "${model}" nor an object with such a list.`,
        'Choose a list operation for the bound model.',
      );
    wrapped = rs.property;
    const svc = emitApiService(contract, names, config);
    if (config.integration.apiConfigImport === '')
      result.files.push({
        path: 'api-config.ts',
        content: emitApiConfig(config),
        language: 'typescript',
        role: 'integration',
      });
    result.files.push(
      {
        path: `${names.block}-api.service.ts`,
        content: svc.content,
        language: 'typescript',
        role: 'integration',
      },
      {
        path: `${names.block}-api.service.spec.ts`,
        content: svc.spec,
        language: 'typescript',
        role: 'integration-spec',
      },
    );
    source = {
      serviceClass: `${pascal(names.block)}ApiService`,
      serviceImport: `./${names.block}-api.service`,
      method: op.id,
      rowsProperty: rs.property,
    };
  } else {
    source = {
      serviceClass: cfg.serviceClass,
      serviceImport: cfg.serviceImport,
      method: cfg.serviceMethod,
      rowsProperty: null,
    };
    result.findings.push(
      finding(
        'LC-INTEG-004',
        'info',
        `The container calls ${cfg.serviceClass}.${cfg.serviceMethod}() and expects an Observable of ${model}[].`,
        'Adapt the method or add a mapping step if your service returns another shape.',
      ),
    );
  }
  let mockImport: { rows: string } | null = null;
  if (cfg.mocks) {
    const rowsName = `${model.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()}_MOCK_ROWS`;
    mockImport = { rows: rowsName };
    result.files.push({
      path: `${names.block}-mock.ts`,
      content: emitMocks(contract, names, config, list, op, wrapped),
      language: 'typescript',
      role: 'integration',
    });
  }
  const c = emitContainer(out, names, config, list, source, contract, mockImport);
  result.files.push(
    { path: c.files.ts, content: c.ts, language: 'typescript', role: 'integration' },
    { path: c.files.html, content: c.html, language: 'html', role: 'integration-template' },
    { path: c.files.spec, content: c.spec, language: 'typescript', role: 'integration-spec' },
  );
  result.container = { className: c.className, file: c.files.ts };
  return result;
}
