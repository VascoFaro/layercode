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
  if (out.outputs.length > 0 || out.submit) {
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
  const boundModels = [...new Set(out.repeats.flatMap((r) => (r.model ? [r.model] : [])))];
  if (boundModels.length > 0)
    L.add(
      0,
      importSpec(boundModels, './models', (s) => tsString(s, q)),
    );
  L.add(0);

  for (const r of out.repeats) {
    if (r.model) continue;
    L.add(0, `export interface ${r.itemType} {`);
    for (const f of r.fields) L.add(1, `readonly ${f.name}: string;`);
    L.add(0, '}');
    L.add(0);
  }
  if (out.submit?.reactive) {
    if (out.controls.length === 0) {
      L.add(0, `export type ${out.submit.valueType} = Record<string, never>;`);
    } else {
      L.add(0, `export interface ${out.submit.valueType} {`);
      for (const c of out.controls) L.add(1, `readonly ${c.key}: ${c.type};`);
      L.add(0, '}');
    }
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
    // Components are standalone by default from major 19; the flag is only written for older targets.
    if (config.angularMajor < 19) L.add(1, 'standalone: true,');
    if (decoratorImports.length) L.add(1, `imports: [${decoratorImports.join(', ')}],`);
  } else {
    // Explicit so the same output works before and after the default changed to standalone.
    L.add(1, 'standalone: false,');
  }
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
    if (!rows || rows.length === 0) {
      members.push([
        r.asInput
          ? signals
            ? `readonly ${r.listName} = input<${type}>([]);`
            : `@Input() ${r.listName}: ${type} = [];`
          : `readonly ${r.listName}: ${type} = [];`,
      ]);
      continue;
    }
    const head = r.asInput
      ? signals
        ? `readonly ${r.listName} = input<${type}>([`
        : `@Input() ${r.listName}: ${type} = [`
      : `readonly ${r.listName}: ${type} = [`;
    const tail = r.asInput && signals ? ']);' : '];';
    members.push([head, ...rows, tail]);
  }
  for (const o of out.outputs) {
    members.push([
      signals
        ? `readonly ${o.name} = output<${o.payload ?? 'void'}>();`
        : `@Output() readonly ${o.name} = new EventEmitter<${o.payload ?? 'void'}>();`,
    ]);
  }
  if (out.submit) {
    const t = out.submit.reactive ? out.submit.valueType : 'void';
    members.push([
      signals
        ? `readonly ${out.submit.output} = output<${t}>();`
        : `@Output() readonly ${out.submit.output} = new EventEmitter<${t}>();`,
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
  for (const r of out.repeats) {
    if (!r.trackFn) continue;
    members.push([
      `${r.trackFn}(_index: number, ${r.itemVar}: ${r.itemType}): ${r.model ? 'string | number' : 'string'} {`,
      `${u}return ${r.itemVar}.${r.track.split('.')[1]};`,
      '}',
    ]);
  }
  if (out.submit?.reactive) {
    members.push([
      'onSubmit(): void {',
      `${u}this.${out.submit.output}.emit(this.form.getRawValue());`,
      '}',
    ]);
  } else if (out.submit) {
    members.push([
      'onSubmit(event: Event): void {',
      `${u}event.preventDefault();`,
      `${u}this.${out.submit.output}.emit();`,
      '}',
    ]);
  }
  members.forEach((m, idx) => {
    if (idx > 0 && (m.length > 1 || (members[idx - 1] as string[]).length > 1)) L.add(0);
    m.forEach((line) => L.out.push(`${u}${line}`));
  });
  L.add(0, '}');
  return L.toString();
}

export function emitModule(
  out: BuildOutput,
  names: Names,
  config: GeneratorConfig,
  container: { className: string; file: string } | null = null,
): string {
  const q: "'" | '"' = config.quote === 'single' ? "'" : '"';
  const u = indentUnit(config);
  const L = new Lines(u);
  const ng: string[] = [];
  const needsCommon = out.usesNgFor || (container !== null && config.controlFlow === 'directives');
  if (needsCommon) ng.push('CommonModule');
  if (out.usesForms) ng.push('ReactiveFormsModule');
  ng.push(...out.imports.map((i) => i.symbol));
  if (needsCommon)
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
  if (container)
    L.add(
      0,
      importSpec([container.className], `./${stripExt(container.file)}`, (s) => tsString(s, q)),
    );
  L.add(0);
  const declared = [names.className, ...(container ? [container.className] : [])].join(', ');
  L.add(0, '@NgModule({');
  L.add(1, `declarations: [${declared}],`);
  if (ng.length) L.add(1, `imports: [${ng.join(', ')}],`);
  L.add(1, `exports: [${declared}],`);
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
  const rowTypes = [
    ...new Set(
      out.clickTargets.flatMap((t) => {
        const list = t.rowOf ? out.repeats.find((r) => r.listName === t.rowOf) : undefined;
        return list && !list.model ? [list.itemType] : [];
      }),
    ),
  ].sort();
  L.add(
    0,
    importSpec([names.className, ...rowTypes], `./${stripExt(names.files.component)}`, (s) =>
      tsString(s, q),
    ),
  );
  if (!standalone) {
    // The generated module already declares the component and imports what its template needs.
    L.add(
      0,
      importSpec([names.moduleName], `./${stripExt(names.files.module)}`, (s) => tsString(s, q)),
    );
  }
  L.add(0);
  L.add(0, `describe(${tsString(names.className, q)}, () => {`);
  L.add(1, `let fixture: ComponentFixture<${names.className}>;`);
  L.add(1, `let component: ${names.className};`);
  L.add(0);
  L.add(1, 'beforeEach(async () => {');
  L.add(2, 'await TestBed.configureTestingModule({');
  L.add(3, `imports: [${standalone ? names.className : names.moduleName}],`);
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
    // Bound lists carry no sample rows, so there is nothing to click in the default fixture.
    if (t.rowOf && out.repeats.find((r) => r.listName === t.rowOf)?.model) continue;
    L.add(0);
    L.add(1, `it(${tsString(`should emit ${t.output} when clicked`, q)}, () => {`);
    const rowList = t.rowOf ? out.repeats.find((r) => r.listName === t.rowOf) : undefined;
    if (rowList) L.add(2, `const received: ${rowList.itemType}[] = [];`);
    else L.add(2, 'let count = 0;');
    L.add(2, `component.${t.output}.subscribe(${rowList ? '(value) => {' : '() => {'}`);
    L.add(3, rowList ? 'received.push(value);' : 'count += 1;');
    L.add(2, '});');
    L.add(
      2,
      `const target = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(${tsString(t.selector, q)});`,
    );
    L.add(2, 'expect(target).not.toBeNull();');
    L.add(2, 'target?.click();');
    if (rowList) {
      const list =
        config.signals && rowList.asInput
          ? `component.${rowList.listName}()`
          : `component.${rowList.listName}`;
      L.add(2, `expect(received).toEqual([${list}[0] as ${rowList.itemType}]);`);
    } else L.add(2, 'expect(count).toBe(1);');
    L.add(1, '});');
  }
  if (out.submit) {
    const o = out.submit.output;
    L.add(0);
    L.add(
      1,
      `it(${tsString(`should emit ${o} and stay on the page when the form is submitted`, q)}, () => {`,
    );
    L.add(2, 'let count = 0;');
    L.add(2, `component.${o}.subscribe(() => {`);
    L.add(3, 'count += 1;');
    L.add(2, '});');
    L.add(
      2,
      `const form = (fixture.nativeElement as HTMLElement).querySelector(${tsString('form', q)});`,
    );
    L.add(2, 'expect(form).not.toBeNull();');
    L.add(2, `const event = new Event(${tsString('submit', q)}, { cancelable: true });`);
    L.add(2, 'form?.dispatchEvent(event);');
    L.add(2, 'expect(count).toBe(1);');
    L.add(2, 'expect(event.defaultPrevented).toBe(true);');
    L.add(1, '});');
  }
  L.add(0, '});');
  return L.toString();
}
