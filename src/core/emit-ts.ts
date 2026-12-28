import { cmp } from './contract';
import type { BuildOutput } from './build';
import type { GeneratorConfig } from './config';
import { indentUnit } from './emit-html';
import { emptyCode, type InteractionCode } from './interactions/context';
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
  `import { ${[...names].sort(cmp).join(', ')} } from ${q(from)};`;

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

/** Expands the leading `\t` markers of generated lines into the configured indent unit. */
function indentLines(lines: string[], u: string): string[] {
  return lines.map((l) => {
    const m = /^\t*/.exec(l)?.[0].length ?? 0;
    return u.repeat(m) + l.slice(m);
  });
}

export function emitComponent(
  out: BuildOutput,
  names: Names,
  config: GeneratorConfig,
  code: InteractionCode = emptyCode(),
): string {
  const q: "'" | '"' = config.quote === 'single' ? "'" : '"';
  const u = indentUnit(config);
  const L = new Lines(u);
  const standalone = config.architecture === 'standalone';
  const signals = config.signals;

  const core = new Set<string>(['Component', ...code.core]);
  if (code.destroy.length) core.add('OnDestroy');
  if (out.repeats.some((r) => r.stateful && !r.asInput)) core.add('signal');
  if (out.repeats.some((r) => r.stateful?.source)) core.add('signal');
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
    const f = ['FormControl', 'FormGroup', ...code.forms];
    if (standalone) f.push('ReactiveFormsModule');
    L.add(
      0,
      importSpec(f, '@angular/forms', (s) => tsString(s, q)),
    );
  }
  for (const imp of [...out.imports].sort((a, b) => cmp(a.symbol, b.symbol))) {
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
  for (const d of code.declarations) {
    indentLines(d, u).forEach((line) => L.out.push(line));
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
  L.add(
    0,
    `export class ${names.className}${code.destroy.length ? ' implements OnDestroy' : ''} {`,
  );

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
    if (r.stateful?.source) {
      // Decorator input backed by a signal, so that derived state (filters, pages) follows it.
      members.push([
        `@Input() set ${r.listName}(value: ${type}) {`,
        `${u}this.${r.stateful.source}.set(value);`,
        '}',
        `get ${r.listName}(): ${type} {`,
        `${u}return this.${r.stateful.source}();`,
        '}',
      ]);
      members.push(
        rows && rows.length > 0
          ? [`readonly ${r.stateful.source} = signal<${type}>([`, ...rows, ']);']
          : [`readonly ${r.stateful.source} = signal<${type}>([]);`],
      );
      continue;
    }
    if (r.stateful && !r.asInput) {
      members.push(
        rows && rows.length > 0
          ? [`readonly ${r.listName} = signal<${type}>([`, ...rows, ']);']
          : [`readonly ${r.listName} = signal<${type}>([]);`],
      );
      continue;
    }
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
  for (const v of out.variantMaps) {
    members.push([
      `private readonly ${v.map} = new Map<string, string>([`,
      ...v.entries.map(([value, tone]) => `${u}[${tsString(value, q)}, ${tsString(tone, q)}],`),
      ']);',
    ]);
    members.push([
      `${v.method}(value: string | number | boolean | null | undefined): string | null {`,
      `${u}return this.${v.map}.get(String(value ?? ${q}${q})) ?? null;`,
      '}',
    ]);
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
      const validators = c.validators?.length ? `, validators: [${c.validators.join(', ')}]` : '';
      lines.push(
        `${u}${c.key}: new FormControl${c.type === 'boolean' ? '<boolean>' : '<string>'}(${c.type === 'boolean' ? 'false' : q + q}, { nonNullable: true${validators} }),`,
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
  for (const m of code.members) members.push(indentLines(m, u));
  const invalid = out.submit?.invalid?.length
    ? [
        `${u}if (this.form.invalid) {`,
        ...indentLines(out.submit.invalid, u).map((l) => u + u + l),
        `${u}${u}return;`,
        `${u}}`,
      ]
    : [];
  const after = indentLines(out.submit?.after ?? [], u).map((l) => u + l);
  if (out.submit?.reactive) {
    members.push([
      'onSubmit(): void {',
      ...invalid,
      `${u}this.${out.submit.output}.emit(this.form.getRawValue());`,
      ...after,
      '}',
    ]);
  } else if (out.submit) {
    members.push([
      'onSubmit(event: Event): void {',
      `${u}event.preventDefault();`,
      `${u}this.${out.submit.output}.emit();`,
      ...after,
      '}',
    ]);
  }
  if (code.destroy.length)
    members.push(['ngOnDestroy(): void {', ...indentLines(code.destroy, u).map((l) => u + l), '}']);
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
  for (const imp of [...out.imports].sort((a, b) => cmp(a.symbol, b.symbol))) {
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

/** A value that passes the generator's own validators (used by the generated submit test). */
function validSample(validators: string[]): string {
  const num = (name: string): number | null => {
    const m = new RegExp(`^Validators\\.${name}\\((-?\\d+(?:\\.\\d+)?)\\)$`).exec(
      validators.find((v) => v.startsWith(`Validators.${name}(`)) ?? '',
    );
    return m ? Number(m[1]) : null;
  };
  const min = num('min');
  const max = num('max');
  if (min !== null || max !== null) return String(min ?? Math.min(1, max ?? 1));
  const minLength = num('minLength') ?? 1;
  if (validators.includes('Validators.email')) {
    const domain = '@example.com';
    return 'a'.repeat(Math.max(1, minLength - domain.length)) + domain;
  }
  return 'a'.repeat(Math.max(1, minLength));
}

function humanList(listName: string): string {
  return listName.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
}

export function emitSpec(
  out: BuildOutput,
  names: Names,
  config: GeneratorConfig,
  code: InteractionCode = emptyCode(),
): string {
  const q: "'" | '"' = config.quote === 'single' ? "'" : '"';
  const u = indentUnit(config);
  const L = new Lines(u);
  const standalone = config.architecture === 'standalone';
  L.add(
    0,
    importSpec(['ComponentFixture', 'TestBed', ...code.specImports], '@angular/core/testing', (s) =>
      tsString(s, q),
    ),
  );
  const rowTypes = [
    ...new Set(
      out.clickTargets.flatMap((t) => {
        const list = t.rowOf ? out.repeats.find((r) => r.listName === t.rowOf) : undefined;
        return list && !list.model ? [list.itemType] : [];
      }),
    ),
  ].sort();
  // Types declared by interactions (and row types) that the generated specs refer to.
  const specText = code.specs.map((b) => b.body.join('\n')).join('\n');
  const declared = [
    ...code.declarations.flatMap((d) =>
      [...d.join('\n').matchAll(/^export (?:type|interface) ([A-Za-z_][A-Za-z0-9_]*)/gm)].map(
        (m) => m[1] as string,
      ),
    ),
    ...out.repeats.filter((r) => !r.model).map((r) => r.itemType),
  ];
  const specTypes = [...new Set(declared)]
    .filter((t) => !rowTypes.includes(t) && new RegExp(`\\b${t}\\b`).test(specText))
    .sort();
  L.add(
    0,
    importSpec(
      [names.className, ...rowTypes, ...specTypes],
      `./${stripExt(names.files.component)}`,
      (s) => tsString(s, q),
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
        (config.signals && rowList.asInput) || (rowList.stateful && !rowList.asInput)
          ? `component.${rowList.listName}()`
          : `component.${rowList.listName}`;
      L.add(2, `expect(received).toEqual([${list}[0] as ${rowList.itemType}]);`);
    } else L.add(2, 'expect(count).toBe(1);');
    L.add(1, '});');
  }
  for (const v of out.variantChecks) {
    // Rows keep the colours of the design: odd rows and value variants (for example a status).
    L.add(0);
    L.add(
      1,
      `it(${tsString(v.kind === 'odd' ? `should mark odd ${humanList(v.listName)} for the alternate style` : `should style ${humanList(v.listName)} by ${v.name.slice(5).replace(/-/g, ' ')}`, q)}, () => {`,
    );
    L.add(
      2,
      `const cells = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(${tsString(`.${v.selector}`, q)}));`,
    );
    L.add(2, 'expect(cells.length).toBeGreaterThan(1);');
    L.add(2, `const expected: string[] = [${v.expected.map((x) => tsString(x, q)).join(', ')}];`);
    L.add(
      2,
      v.kind === 'odd'
        ? `const actual = cells.map((c): string => (c.classList.contains(${tsString(v.name, q)}) ? ${tsString('odd', q)} : ${q}${q}));`
        : `const actual = cells.map((c): string => c.getAttribute(${tsString(v.name, q)}) ?? ${q}${q});`,
    );
    L.add(2, 'expect(actual).toEqual(expected.slice(0, cells.length));');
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
    const valid = out.controls
      .filter((c) => c.type === 'string' && c.validators?.length)
      .map((c) => `${c.key}: ${tsString(validSample(c.validators ?? []), q)}`);
    if (valid.length > 0) {
      // Validation is generated: submit values that satisfy every rule.
      L.add(2, `component.form.patchValue({ ${valid.join(', ')} });`);
    }
    L.add(2, `const event = new Event(${tsString('submit', q)}, { cancelable: true });`);
    L.add(2, 'form?.dispatchEvent(event);');
    L.add(2, 'expect(count).toBe(1);');
    L.add(2, 'expect(event.defaultPrevented).toBe(true);');
    L.add(1, '});');
  }
  for (const s of code.specs) {
    L.add(0);
    L.add(1, `it(${tsString(s.title, q)}, ${s.fakeAsync ? 'fakeAsync(' : ''}() => {`);
    indentLines(s.body, u).forEach((line) => L.out.push(u + u + line));
    L.add(1, s.fakeAsync ? '}));' : '});');
  }
  L.add(0, '});');
  return L.toString();
}
