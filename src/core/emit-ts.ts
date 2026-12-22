import type { BuildOutput } from './build';
import type { GeneratorConfig } from './config';
import { indentUnit } from './emit-html';
import { tsString } from './security';

export interface Names {
  /** kebab-case base name, e.g. task-list */
  block: string;
  className: string;
  moduleName: string;
  selector: string;
  files: { template: string; style: string; component: string; module: string; spec: string };
}

export function resolveNames(block: string, config: GeneratorConfig): Names {
  const pascal = block
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
  const modern = config.fileNaming === 'plain';
  const suffix = modern ? '' : '.component';
  const ext = config.styleFormat;
  return {
    block,
    className: modern ? pascal : `${pascal}Component`,
    moduleName: `${pascal}Module`,
    selector: block.startsWith(`${config.prefix}-`) ? block : `${config.prefix}-${block}`,
    files: {
      template: `${block}${suffix}.html`,
      style: `${block}${suffix}.${ext}`,
      component: `${block}${suffix}.ts`,
      module: `${block}.module.ts`,
      spec: `${block}${suffix}.spec.ts`,
    },
  };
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

const importSpec = (names: string[], from: string, q: (s: string) => string) =>
  `import { ${[...names].sort((a, b) => a.localeCompare(b)).join(', ')} } from ${q(from)};`;

function stripExt(file: string): string {
  return file.replace(/\.ts$/, '');
}

function angularImportsFor(out: BuildOutput, config: GeneratorConfig): string[] {
  const names = new Set<string>();
  if (config.architecture === 'standalone') {
    if (out.usesNgFor) names.add('NgFor');
    if (out.usesForms) names.add('ReactiveFormsModule');
  }
  return [...names];
}

function tsLiteral(value: string | number | boolean, q: "'" | '"'): string {
  return typeof value === 'string' ? tsString(value, q) : String(value);
}

export function emitComponent(out: BuildOutput, names: Names, config: GeneratorConfig): string {
  const q: "'" | '"' = config.quote === 'single' ? "'" : '"';
  const u = indentUnit(config);
  const L = new Lines(u);
  const standalone = config.architecture === 'standalone';
  const signals = config.signals;

  const core = new Set<string>(['Component']);
  if (config.changeDetection === 'onpush') core.add('ChangeDetectionStrategy');
  const inputsAsMembers = out.inputs.length > 0 || out.repeats.some((r) => r.asInput);
  if (inputsAsMembers) core.add(signals ? 'input' : 'Input');
  if (out.outputs.length > 0) {
    if (signals) core.add('output');
    else {
      core.add('Output');
      core.add('EventEmitter');
    }
  }
  L.add(
    0,
    importSpec([...core], '@angular/core', (s) => tsString(s, q)),
  );
  if (standalone && out.usesNgFor)
    L.add(
      0,
      importSpec(['NgFor'], '@angular/common', (s) => tsString(s, q)),
    );
  if (out.usesForms) {
    const f = ['FormControl', 'FormGroup'];
    if (standalone) f.push('ReactiveFormsModule');
    L.add(
      0,
      importSpec(f, '@angular/forms', (s) => tsString(s, q)),
    );
  }
  for (const imp of [...out.imports].sort((a, b) => a.symbol.localeCompare(b.symbol))) {
    L.add(
      0,
      importSpec([imp.symbol], imp.from, (s) => tsString(s, q)),
    );
  }
  L.add(0);

  for (const r of out.repeats) {
    L.add(0, `export interface ${r.itemType} {`);
    for (const f of r.fields) L.add(1, `readonly ${f.name}: string;`);
    L.add(0, '}');
    L.add(0);
  }

  const decoratorImports = [...angularImportsFor(out, config), ...out.imports.map((i) => i.symbol)];
  L.add(0, '@Component({');
  L.add(1, `selector: ${tsString(names.selector, q)},`);
  L.add(1, `templateUrl: ${tsString(`./${names.files.template}`, q)},`);
  L.add(1, `styleUrl: ${tsString(`./${names.files.style}`, q)},`);
  if (config.changeDetection === 'onpush')
    L.add(1, 'changeDetection: ChangeDetectionStrategy.OnPush,');
  if (standalone) {
    L.add(1, 'standalone: true,');
    if (decoratorImports.length) L.add(1, `imports: [${decoratorImports.join(', ')}],`);
  } else if (config.angularMajor >= 19) L.add(1, 'standalone: false,');
  L.add(0, '})');
  L.add(0, `export class ${names.className} {`);

  const members: string[][] = [];
  for (const i of out.inputs) {
    members.push([
      signals
        ? `readonly ${i.name} = input<${i.type}>(${tsLiteral(i.value, q)});`
        : `@Input() ${i.name}: ${i.type} = ${tsLiteral(i.value, q)};`,
    ]);
  }
  for (const r of out.repeats) {
    const rows = r.fields[0]?.values.map((_, idx) => {
      const props = r.fields.map((f) => `${f.name}: ${tsString(f.values[idx] ?? '', q)}`);
      return `${u}{ ${props.join(', ')} },`;
    });
    const type = `readonly ${r.itemType}[]`;
    const head = r.asInput
      ? signals
        ? `readonly ${r.listName} = input<${type}>([`
        : `@Input() ${r.listName}: ${type} = [`
      : `readonly ${r.listName}: ${type} = [`;
    const tail = r.asInput && signals ? ']);' : '];';
    members.push([head, ...(rows ?? []), tail]);
  }
  for (const o of out.outputs) {
    members.push([
      signals
        ? `readonly ${o.name} = output<void>();`
        : `@Output() readonly ${o.name} = new EventEmitter<void>();`,
    ]);
  }
  if (out.usesForms) {
    const lines = ['readonly form = new FormGroup({'];
    for (const c of out.controls) {
      lines.push(
        `${u}${c.key}: new FormControl${c.type === 'boolean' ? '<boolean>' : '<string>'}(${c.type === 'boolean' ? 'false' : q + q}, { nonNullable: true }),`,
      );
    }
    lines.push('});');
    members.push(lines);
  }
  members.forEach((m, idx) => {
    if (idx > 0 && (m.length > 1 || (members[idx - 1] as string[]).length > 1)) L.add(0);
    m.forEach((line) => L.out.push(`${u}${line}`));
  });
  L.add(0, '}');
  return L.toString();
}

export function emitModule(out: BuildOutput, names: Names, config: GeneratorConfig): string {
  const q: "'" | '"' = config.quote === 'single' ? "'" : '"';
  const u = indentUnit(config);
  const L = new Lines(u);
  const ng: string[] = [];
  if (out.usesNgFor) ng.push('CommonModule');
  if (out.usesForms) ng.push('ReactiveFormsModule');
  ng.push(...out.imports.map((i) => i.symbol));
  if (out.usesNgFor)
    L.add(
      0,
      importSpec(['CommonModule'], '@angular/common', (s) => tsString(s, q)),
    );
  L.add(
    0,
    importSpec(['NgModule'], '@angular/core', (s) => tsString(s, q)),
  );
  if (out.usesForms)
    L.add(
      0,
      importSpec(['ReactiveFormsModule'], '@angular/forms', (s) => tsString(s, q)),
    );
  for (const imp of [...out.imports].sort((a, b) => a.symbol.localeCompare(b.symbol))) {
    L.add(
      0,
      importSpec([imp.symbol], imp.from, (s) => tsString(s, q)),
    );
  }
  L.add(
    0,
    importSpec([names.className], `./${stripExt(names.files.component)}`, (s) => tsString(s, q)),
  );
  L.add(0);
  L.add(0, '@NgModule({');
  L.add(1, `declarations: [${names.className}],`);
  if (ng.length) L.add(1, `imports: [${ng.join(', ')}],`);
  L.add(1, `exports: [${names.className}],`);
  L.add(0, '})');
  L.add(0, `export class ${names.moduleName} {}`);
  return L.toString();
}

export function emitSpec(out: BuildOutput, names: Names, config: GeneratorConfig): string {
  const q: "'" | '"' = config.quote === 'single' ? "'" : '"';
  const u = indentUnit(config);
  const L = new Lines(u);
  const standalone = config.architecture === 'standalone';
  L.add(
    0,
    importSpec(['ComponentFixture', 'TestBed'], '@angular/core/testing', (s) => tsString(s, q)),
  );
  const testImports: string[] = [];
  if (!standalone && out.usesForms) {
    L.add(
      0,
      importSpec(['ReactiveFormsModule'], '@angular/forms', (s) => tsString(s, q)),
    );
    testImports.push('ReactiveFormsModule');
  }
  if (!standalone && out.usesNgFor) {
    L.add(
      0,
      importSpec(['CommonModule'], '@angular/common', (s) => tsString(s, q)),
    );
    testImports.push('CommonModule');
  }
  if (!standalone) {
    for (const imp of out.imports) {
      L.add(
        0,
        importSpec([imp.symbol], imp.from, (s) => tsString(s, q)),
      );
      testImports.push(imp.symbol);
    }
  }
  L.add(
    0,
    importSpec([names.className], `./${stripExt(names.files.component)}`, (s) => tsString(s, q)),
  );
  L.add(0);
  L.add(0, `describe(${tsString(names.className, q)}, () => {`);
  L.add(1, `let fixture: ComponentFixture<${names.className}>;`);
  L.add(1, `let component: ${names.className};`);
  L.add(0);
  L.add(1, 'beforeEach(async () => {');
  L.add(2, 'await TestBed.configureTestingModule({');
  if (standalone) L.add(3, `imports: [${names.className}],`);
  else {
    L.add(3, `declarations: [${names.className}],`);
    if (testImports.length) L.add(3, `imports: [${testImports.join(', ')}],`);
  }
  L.add(2, '}).compileComponents();');
  L.add(0);
  L.add(2, `fixture = TestBed.createComponent(${names.className});`);
  L.add(2, 'component = fixture.componentInstance;');
  L.add(2, 'fixture.detectChanges();');
  L.add(1, '});');
  L.add(0);
  L.add(1, `it(${tsString('should create', q)}, () => {`);
  L.add(2, 'expect(component).toBeTruthy();');
  L.add(1, '});');
  for (const t of out.clickTargets) {
    L.add(0);
    L.add(1, `it(${tsString(`should emit ${t.output} when clicked`, q)}, () => {`);
    L.add(2, 'let count = 0;');
    L.add(2, `component.${t.output}.subscribe(() => {`);
    L.add(3, 'count += 1;');
    L.add(2, '});');
    L.add(
      2,
      `const target = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(${tsString(t.selector, q)});`,
    );
    L.add(2, 'expect(target).not.toBeNull();');
    L.add(2, 'target?.click();');
    L.add(2, 'expect(count).toBe(1);');
    L.add(1, '});');
  }
  L.add(0, '});');
  return L.toString();
}
