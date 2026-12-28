import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  parseConfig,
  profileConfig,
  type GeneratorConfig,
} from '../src/core/config';
import { defaultComponentName, generate, type GenerationResult } from '../src/core/generate';
import { IR_VERSION } from '../src/core/ir';
import { child, doc, flex, node, pad, resetIds, text } from './builders';
import { fixtureNames, fixtures } from './fixtures';
import { mappedFixture } from './mapped';

const gen = (name: string, patch: Partial<GeneratorConfig> = {}): GenerationResult =>
  generate({
    document: fixtures[name]!(),
    config: { ...DEFAULT_CONFIG, ...patch },
    componentName: name,
  });
const file = (r: GenerationResult, role: string) =>
  r.files.find((f) => f.role === role)?.content ?? '';
const joined = (r: GenerationResult) =>
  r.files.map((f) => `// ===== ${f.path}\n${f.content}`).join('\n');

describe('deterministic generation for every fixture', () => {
  for (const name of fixtureNames) {
    for (const arch of ['ngmodule', 'standalone'] as const) {
      it(`${name} (${arch}) is stable and matches its snapshot`, async () => {
        const cfg = profileConfig(arch);
        const a = generate({ document: fixtures[name]!(), config: cfg, componentName: name });
        const b = generate({ document: fixtures[name]!(), config: cfg, componentName: name });
        expect(joined(a)).toBe(joined(b));
        if (name !== 'large-selection')
          await expect(joined(a)).toMatchFileSnapshot(`./__snapshots__/${name}.${arch}.txt`);
      });
    }
  }
});

describe('architectures and profiles', () => {
  it('ngmodule: module file, explicit standalone: false, tests import the module', () => {
    const r = gen('simple-button');
    expect(r.files.map((f) => f.path)).toEqual([
      'simple-button.component.ts',
      'simple-button.component.html',
      'simple-button.component.scss',
      'simple-button.module.ts',
      'simple-button.component.spec.ts',
    ]);
    expect(file(r, 'component')).toContain('standalone: false,');
    expect(file(r, 'module')).toContain('declarations: [SimpleButtonComponent]');
    expect(file(r, 'module')).toContain('exports: [SimpleButtonComponent]');
    expect(file(r, 'spec')).toContain('imports: [SimpleButtonModule]');
    expect(file(r, 'spec')).toContain(
      "import { SimpleButtonModule } from './simple-button.module';",
    );
  });
  it('standalone: no module file, standalone flag, imports in tests', () => {
    const r = gen('simple-button', profileConfig('standalone'));
    expect(r.files.some((f) => f.role === 'module')).toBe(false);
    expect(file(r, 'component')).toContain('standalone: true');
    expect(file(r, 'spec')).toContain('imports: [SimpleButtonComponent]');
  });
  it('emits an explicit standalone: false for ngmodule on newer targets', () => {
    expect(file(gen('simple-button', { angularMajor: 19 }), 'component')).toContain(
      'standalone: false',
    );
  });
  it('minimal profile: css, no tests', () => {
    const r = gen('simple-button', profileConfig('minimal'));
    expect(r.files.map((f) => f.path)).toEqual([
      'simple-button.component.ts',
      'simple-button.component.html',
      'simple-button.component.css',
    ]);
  });
  it('plain file naming drops the component suffix', () => {
    const r = gen('simple-button', { fileNaming: 'plain' });
    expect(r.files.map((f) => f.path)).toContain('simple-button.html');
    expect(file(r, 'component')).toContain('export class SimpleButton {');
    expect(file(r, 'component')).toContain("templateUrl: './simple-button.html'");
  });
  it('honours prefix, quotes, indent, change detection', () => {
    const r = gen('simple-button', {
      prefix: 'lc',
      quote: 'double',
      indent: 4,
      changeDetection: 'default',
    });
    const ts = file(r, 'component');
    expect(ts).toContain('selector: "lc-simple-button"');
    expect(ts).toContain('\n    selector');
    expect(ts).not.toContain('ChangeDetectionStrategy');
    expect(gen('simple-button', { indent: 'tab' }).files[0]?.content).toContain('\n\tselector');
    expect(gen('simple-button', { prefix: 'simple' }).names.selector).toBe('simple-button');
  });
  it('uses OnPush by default', () => {
    expect(file(gen('simple-button'), 'component')).toContain(
      'changeDetection: ChangeDetectionStrategy.OnPush',
    );
  });
});

describe('component naming', () => {
  it('derives and normalises names', () => {
    expect(defaultComponentName(fixtures['task-dashboard']!())).toBe('task-list');
    const r = generate({
      document: fixtures['simple-button']!(),
      config: DEFAULT_CONFIG,
      componentName: 'My Fancy Thing!',
    });
    expect(r.names.block).toBe('my-fancy-thing');
    expect(r.findings.some((f) => f.rule === 'LC-NAME-002')).toBe(true);
    expect(
      generate({
        document: fixtures['simple-button']!(),
        config: DEFAULT_CONFIG,
        componentName: '123 abc',
      }).names.block,
    ).toBe('c-123-abc');
    expect(
      generate({
        document: fixtures['simple-button']!(),
        config: DEFAULT_CONFIG,
        componentName: '###',
      }).names.block,
    ).toBe('component');
  });
});

describe('buttons, outputs and tests', () => {
  it('generates a native button with a typed output and a click test', () => {
    const r = gen('simple-button');
    expect(file(r, 'template')).toMatch(
      /<button class="simple-button" type="button" \(click\)="saveChangesClicked\.emit\(\)">\s*Save changes\s*<\/button>/,
    );
    expect(file(r, 'component')).toContain(
      '@Output() readonly saveChangesClicked = new EventEmitter<void>();',
    );
    expect(file(r, 'spec')).toContain('should emit saveChangesClicked when clicked');
  });
  it('supports signal outputs', () => {
    const ts = file(gen('simple-button', { signals: true }), 'component');
    expect(ts).toContain('readonly saveChangesClicked = output<void>();');
    expect(ts).not.toContain('EventEmitter');
  });
  it('uses submit buttons inside forms without outputs', () => {
    const r = gen('login-form');
    expect(file(r, 'template')).toContain('type="submit"');
    expect(r.stats.outputs).toBe(0);
  });
});

describe('forms', () => {
  it('generates labels, ids, types and autocomplete', () => {
    const html = file(gen('login-form'), 'template');
    expect(html).toContain('<form class="login-form" (submit)="onSubmit($event)">');
    expect(html).toContain(
      '<label class="login-form__label-email" [attr.for]="domIds.email">Email</label>',
    );
    // Ids are unique per instance: a component rendered twice on a page repeats none of them.
    const ts = file(gen('login-form'), 'component');
    expect(ts).toContain('let nextInstanceId = 0;');
    expect(ts).toContain('private readonly instanceId = String((nextInstanceId += 1));');
    expect(ts).toContain("email: 'login-form-email--' + this.instanceId,");
    expect(ts).toContain("password: 'login-form-password--' + this.instanceId,");
    expect(html).toContain('type="email"');
    expect(html).toContain('autocomplete="current-password"');
    expect(html).toContain('[id]="domIds.password"');
    expect(html).not.toMatch(/\sid="/);
  });
  it('associates a preceding label with a checkbox and names the control after it', () => {
    const html = file(gen('settings-page'), 'template');
    expect(html).toContain('[attr.for]="domIds.notifications"');
    expect(html).toContain(
      '<input type="checkbox" [id]="domIds.notifications" name="notifications" />',
    );
    expect(file(gen('settings-page'), 'component')).toContain(
      "notifications: 'settings-page-notifications--' + this.instanceId,",
    );
    expect(html).toContain('name="darkMode"');
  });
  it('emits the row from buttons inside repeated rows', () => {
    const r = gen('inventory-list');
    const ts = file(r, 'component');
    const html = file(r, 'template');
    expect(ts).toContain('@Output() readonly removeRequested = new EventEmitter<InventoryRow>();');
    expect(html).toContain('(click)="removeRequested.emit(inventoryRow)"');
    // A unique identifier column is a stable key, even without a configured "trackBy".
    expect(html).toContain('track inventoryRow.id');
    // The constant action label is template text, not row data.
    expect(ts).not.toMatch(/label:/);
    expect(html).toContain('Remove');
    expect(file(r, 'spec')).toContain(
      'expect(received).toEqual([component.inventoryRows[0] as InventoryRow]);',
    );
  });
  it('tracks rows by a configured identifier field', () => {
    const blocks = gen('inventory-list', { trackBy: 'id' });
    expect(file(blocks, 'template')).toContain('track inventoryRow.id');
    const dirs = gen('inventory-list', { trackBy: 'id', controlFlow: 'directives' });
    expect(file(dirs, 'template')).toContain('trackBy: trackInventoryRows');
    expect(file(dirs, 'component')).toContain(
      'trackInventoryRows(_index: number, inventoryRow: InventoryRow): string {',
    );
    const missing = gen('inventory-list', { trackBy: 'sku' });
    expect(file(missing, 'template')).toContain('track $index');
    expect(missing.findings.map((f) => f.rule)).toContain('LC-REPEAT-002');
  });
  it('keeps runs of sibling buttons as individual actions', () => {
    const r = gen('filter-toolbar');
    expect(file(r, 'component')).toContain('applyClicked');
    expect(file(r, 'template')).not.toContain('@for');
  });
  it('handles form submission without navigating the page', () => {
    const plain = gen('login-form');
    expect(file(plain, 'component')).toContain(
      '@Output() readonly submitted = new EventEmitter<void>();',
    );
    expect(file(plain, 'component')).toContain('event.preventDefault();');
    expect(file(plain, 'spec')).toContain('expect(event.defaultPrevented).toBe(true);');
    const reactive = gen('login-form', { reactiveForms: true, signals: true });
    expect(file(reactive, 'template')).toContain('(ngSubmit)="onSubmit()"');
    expect(file(reactive, 'component')).toContain('export interface LoginFormValue {');
    expect(file(reactive, 'component')).toContain('readonly rememberMe: boolean;');
    expect(file(reactive, 'component')).toContain('readonly submitted = output<LoginFormValue>();');
    expect(file(reactive, 'component')).toContain('this.submitted.emit(this.form.getRawValue());');
  });
  it('omits the redundant standalone flag for targets that default to standalone', () => {
    expect(file(gen('login-form', { architecture: 'standalone' }), 'component')).toContain(
      'standalone: true,',
    );
    const modern = gen('login-form', { architecture: 'standalone', angularMajor: 22 });
    expect(file(modern, 'component')).not.toContain('standalone');
    const ngm = gen('login-form', { architecture: 'ngmodule', angularMajor: 22 });
    expect(file(ngm, 'component')).toContain('standalone: false,');
  });
  it('binds reactive forms with FormGroup', () => {
    const r = gen('login-form', { reactiveForms: true });
    expect(file(r, 'template')).toContain('[formGroup]="form"');
    expect(file(r, 'template')).toContain('formControlName="email"');
    expect(file(r, 'component')).toContain(
      "email: new FormControl<string>('', { nonNullable: true })",
    );
    expect(file(r, 'module')).toContain('ReactiveFormsModule');
    expect(
      file(gen('login-form', { reactiveForms: true, architecture: 'standalone' }), 'component'),
    ).toContain('imports: [ReactiveFormsModule]');
  });
  it('binds standalone controls when there is no form element', () => {
    const r = gen('search-field', { reactiveForms: true });
    expect(file(r, 'template')).toContain('[formControl]="form.controls.searchTasks"');
  });
  it('warns when controls have no visible label', () => {
    expect(gen('search-field').findings.some((f) => f.rule === 'LC-A11Y-001')).toBe(true);
    expect(gen('login-form').findings.some((f) => f.rule === 'LC-A11Y-001')).toBe(false);
  });
});

describe('repeated elements', () => {
  it('turns repeated siblings into a typed list rendered with @for', () => {
    const r = gen('repeated-components');
    expect(file(r, 'template')).toContain('@for (listItem of listItems; track $index) {');
    expect(file(r, 'component')).toContain('export interface ListItem {');
    expect(file(r, 'component')).toContain("{ name: 'Alpha' },");
    expect(file(r, 'component')).toContain('readonly listItems: readonly ListItem[] = [');
    expect(r.findings.some((f) => f.rule === 'LC-REPEAT-001')).toBe(true);
  });
  it('supports *ngFor', () => {
    const r = gen('repeated-components', { controlFlow: 'directives' });
    expect(file(r, 'template')).toContain('*ngFor="let listItem of listItems"');
    expect(file(r, 'module')).toContain('CommonModule');
    expect(
      file(
        gen('repeated-components', { controlFlow: 'directives', architecture: 'standalone' }),
        'component',
      ),
    ).toContain('imports: [NgFor]');
  });
  it('exposes the list as an input in component mode', () => {
    expect(file(gen('repeated-components', { mode: 'component' }), 'component')).toContain(
      '@Input() listItems: readonly ListItem[] = [',
    );
    const sig = file(gen('repeated-components', { mode: 'component', signals: true }), 'component');
    expect(sig).toContain('readonly listItems = input<readonly ListItem[]>([');
    expect(
      file(gen('repeated-components', { mode: 'component', signals: true }), 'template'),
    ).toContain('of listItems()');
  });
  it('respects the threshold', () => {
    expect(file(gen('repeated-components', { repeatThreshold: 5 }), 'template')).not.toContain(
      '@for',
    );
  });
  it('does not merge items that differ in style', () => {
    resetIds();
    const item = (t: string, y: number, fill: string) =>
      node('Row', 'board', { y, w: 100, h: 20, fill, layout: flex() }, [text('T', t)]);
    const d = doc(
      node('L', 'board', { w: 100, h: 60, layout: flex({ direction: 'column' }) }, [
        item('a', 0, '#111111'),
        item('b', 20, '#222222'),
        item('c', 40, '#333333'),
      ]),
    );
    expect(file(generate({ document: d, config: DEFAULT_CONFIG }), 'template')).not.toContain(
      '@for',
    );
  });
});

describe('component mode bindings', () => {
  it('binds @-prefixed text layers to typed inputs', () => {
    resetIds();
    const d = doc(
      node('Card/Default', 'board', { w: 200, h: 60, layout: flex({ direction: 'column' }) }, [
        text('@title', 'Hello'),
        text('@title', 'Again'),
      ]),
    );
    const r = generate({ document: d, config: { ...DEFAULT_CONFIG, mode: 'component' } });
    expect(file(r, 'template')).toContain('{{ title }}');
    expect(file(r, 'template')).toContain('{{ title2 }}');
    expect(file(r, 'component')).toContain("@Input() title: string = 'Hello';");
    const s = generate({
      document: d,
      config: { ...DEFAULT_CONFIG, mode: 'component', signals: true },
    });
    expect(file(s, 'template')).toContain('{{ title() }}');
    expect(file(s, 'component')).toContain("readonly title = input<string>('Hello');");
    const element = generate({ document: d, config: { ...DEFAULT_CONFIG, mode: 'element' } });
    expect(file(element, 'template')).not.toContain('{{');
  });
  it('auto mode picks component, screen or element', () => {
    resetIds();
    const comp = doc(node('X', 'board', { component: { isInstance: true, isMain: false } }));
    expect(generate({ document: comp, config: DEFAULT_CONFIG }).mode).toBe('component');
    expect(gen('settings-page').mode).toBe('screen');
    expect(gen('simple-button').mode).toBe('element');
    expect(file(gen('settings-page'), 'template')).toMatch(/^<main /);
  });
});

describe('semantic output', () => {
  it('generates headings, lists, tables, dialogs, images and badges', () => {
    const table = file(gen('data-table'), 'template');
    expect(table).toContain('role="table"');
    expect(table).toContain('role="columnheader"');
    expect(table).toContain('role="cell"');
    expect(table).toContain('role="row"');
    expect(file(gen('modal-dialog'), 'template')).toContain(
      'role="dialog" aria-modal="true" aria-label="Delete this item?"',
    );
    expect(file(gen('user-profile'), 'template')).toContain(
      '<img class="user-profile__image-avatar" src="assets/image-avatar.png" alt="Avatar" />',
    );
    expect(file(gen('task-dashboard'), 'template')).toContain(
      '<span class="task-dashboard__badge-status',
    );
    expect(file(gen('repeated-components'), 'template')).toContain('<ul ');
    expect(file(gen('typography'), 'template')).toContain('<h1 ');
  });
  it('generates native checkboxes with labels', () => {
    const html = file(gen('login-form'), 'template');
    expect(html).toContain('<input type="checkbox" name="rememberMe" />');
    expect(html).toContain('Remember me');
  });
  it('generates radios, selects, textareas, nav, tabs and links', () => {
    resetIds();
    const d = doc(
      node(
        'Section/Prefs',
        'board',
        { w: 300, h: 400, layout: flex({ direction: 'column', rowGap: 4 }) },
        [
          node('Radio Group', 'board', { w: 200, h: 60, layout: flex({ direction: 'column' }) }, [
            node('Radio/A', 'board', { w: 100, h: 20, layout: flex() }, [text('l', 'Alpha')]),
            node('Radio/B', 'board', { w: 100, h: 20, layout: flex() }, [text('l', 'Beta')]),
          ]),
          node('Dropdown/Country', 'board', { w: 200, h: 40, fill: '#fff' }, [
            text('p', 'Choose country', { x: 8, y: 10 }),
          ]),
          node('Textarea/Notes', 'board', { w: 200, h: 80, fill: '#fff' }, [
            text('p', 'Notes', { x: 8, y: 8 }),
          ]),
          node('Navigation/Main', 'board', { w: 200, h: 20, layout: flex({ columnGap: 8 }) }, [
            text('Link/Home', 'Home'),
            text('Link/About', 'About'),
          ]),
          node('Tabs/Main', 'board', { w: 200, h: 30, layout: flex() }, [
            node('Tab/One', 'board', { w: 50, h: 30, layout: flex() }, [text('l', 'One')]),
          ]),
        ],
      ),
    );
    const r = generate({ document: d, config: { ...DEFAULT_CONFIG, reactiveForms: true } });
    const html = file(r, 'template');
    expect(html).toContain('type="radio"');
    expect(html).toContain('value="Alpha"');
    expect(html).toContain('<select');
    expect(html).toContain('<option value="" disabled>Choose country</option>');
    expect(html).toContain('<textarea');
    expect(html).toContain('<nav ');
    expect(html).toContain('aria-label="Main"');
    expect(html).toContain('<a ');
    expect(html).toContain('href="#"');
    expect(html).toContain('role="tablist"');
    expect(html).toContain('role="tab"');
    expect(file(r, 'component')).toContain('radioGroup: new FormControl<string>');
    expect(r.findings.some((f) => f.rule === 'LC-SEM-004')).toBe(true);
    expect(r.findings.some((f) => f.rule === 'LC-SEM-005')).toBe(true);
  });
});

describe('styles', () => {
  it('generates SCSS with BEM nesting and CSS custom properties', () => {
    const scss = file(gen('login-form'), 'style');
    expect(scss).toContain(':host {');
    expect(scss).toContain('--color-ffffff: #ffffff;');
    expect(scss).toContain('.login-form {');
    expect(scss).toContain('  &__button-primary {');
    expect(scss).toContain('::placeholder');
  });
  it('generates flat CSS', () => {
    const css = file(gen('login-form', { styleFormat: 'css' }), 'style');
    expect(css).toContain('.login-form__button-primary {');
    expect(css).not.toContain('&__');
  });
  it('merges rules with identical declarations', () => {
    const css = file(gen('login-form', { styleFormat: 'css' }), 'style');
    expect(css).toContain('.login-form__label-email,\n.login-form__label-password {');
  });
  it('supports rem units and disabling tokens', () => {
    expect(file(gen('login-form', { units: 'rem' }), 'style')).toContain('width: 22.5rem;');
    expect(file(gen('login-form', { designTokens: false }), 'style')).not.toContain('--color-');
  });
  it('emits fluid roots, gradients, shadows, strokes and rotation', () => {
    resetIds();
    const n = node('Fancy', 'board', {
      w: 200,
      h: 100,
      rotation: 15,
      opacity: 0.5,
      blur: 4,
      clipContent: true,
      radius: [4, 8, 4, 8],
      fills: [
        {
          opacity: 1,
          gradient: {
            type: 'linear',
            start: { x: 0, y: 0 },
            end: { x: 1, y: 0 },
            stops: [
              { color: '#ff0000', opacity: 1, offset: 0 },
              { color: '#0000ff', opacity: 0.5, offset: 1 },
            ],
          },
        },
      ],
      strokes: [{ color: '#000000', opacity: 1, width: 2, style: 'dashed', alignment: 'outer' }],
      shadows: [{ inset: true, x: 1, y: 2, blur: 3, spread: 0, color: '#000000', opacity: 0.2 }],
    });
    const css = file(
      generate({
        document: doc(n),
        config: { ...DEFAULT_CONFIG, responsive: 'fluid', styleFormat: 'css' },
      }),
      'style',
    );
    for (const want of [
      'width: 100%;',
      'max-width: 200px;',
      'linear-gradient(90deg, #ff0000 0%, rgba(0, 0, 255, 0.5) 100%)',
      'outline: 2px dashed #000000;',
      'inset 1px 2px 3px 0 rgba(0, 0, 0, 0.2)',
      'rotate(15deg)',
      'opacity: 0.5;',
      'blur(4px)',
      'overflow: hidden;',
      'border-radius: 4px 8px 4px 8px;',
    ]) {
      expect(css).toContain(want);
    }
  });
  it('emits per-side strokes, ellipses and text properties', () => {
    resetIds();
    const root = node('Root', 'board', { w: 100, h: 100, layout: flex({ direction: 'column' }) }, [
      node('Box', 'rectangle', {
        w: 10,
        h: 10,
        strokes: [
          {
            color: '#111111',
            opacity: 1,
            width: 1,
            style: 'solid',
            alignment: 'inner',
            sides: { top: 1, right: 0, bottom: 2, left: 0 },
          },
        ],
      }),
      node('Dot', 'ellipse', { w: 10, h: 10, fill: '#222222' }),
      text('T', 'x', {
        t: {
          family: 'Open Sans',
          weight: 700,
          italic: true,
          lineHeight: 1.5,
          letterSpacing: 2,
          transform: 'uppercase',
          decoration: 'underline',
          align: 'center',
        },
        shadows: [{ inset: false, x: 1, y: 1, blur: 2, spread: 0, color: '#000000', opacity: 1 }],
      }),
    ]);
    const css = file(
      generate({ document: doc(root), config: { ...DEFAULT_CONFIG, styleFormat: 'css' } }),
      'style',
    );
    for (const want of [
      'border-width: 1px 0 2px 0;',
      'border-radius: 50%;',
      "font-family: 'Open Sans', sans-serif;",
      'font-style: italic;',
      'letter-spacing: 2px;',
      'text-transform: uppercase;',
      'text-decoration: underline;',
      'text-align: center;',
      'text-shadow: 1px 1px 2px #000000;',
    ]) {
      expect(css).toContain(want);
    }
  });
  it('uses library colour names as token names', () => {
    resetIds();
    const n = node('Box', 'board', {
      w: 10,
      h: 10,
      fills: [{ color: '#112233', opacity: 1, tokenName: 'Brand/Primary' }],
    });
    const css = file(generate({ document: doc(n), config: DEFAULT_CONFIG }), 'style');
    expect(css).toContain('--token-brand-primary: #112233;');
    expect(css).toContain('background-color: var(--token-brand-primary);');
  });
  it('never lets a named token rebind an automatic colour variable', () => {
    resetIds();
    const box = (name: string, color: string, tokenName?: string) =>
      node(name, 'board', {
        w: 10,
        h: 10,
        fills: [{ color, opacity: 1, ...(tokenName ? { tokenName } : {}) }],
      });
    const d = doc(
      node('Swatches', 'board', { w: 100, h: 100, layout: flex({ direction: 'column' }) }, [
        box('Green', '#00ff00', 'ff0000'),
        box('Red A', '#ff0000'),
        box('Red B', '#ff0000'),
      ]),
    );
    const css = file(generate({ document: d, config: DEFAULT_CONFIG }), 'style');
    expect(css).toContain('--token-ff0000: #00ff00;');
    expect(css).toContain('--color-ff0000: #ff0000;');
    expect(css).not.toMatch(/--color-ff0000: #00ff00/);
  });
  it('keeps generated type names clear of imported symbols', () => {
    resetIds();
    const row = () =>
      node('Event Emitter', 'board', { w: 100, h: 20, layout: flex() }, [text('T', 'x')]);
    const d = doc(
      node('List', 'board', { w: 100, h: 100, layout: flex({ direction: 'column' }) }, [
        row(),
        row(),
        row(),
        node('Button/Go', 'board', { w: 80, h: 30, fill: '#111111', layout: flex() }, [
          text('L', 'Go'),
        ]),
      ]),
    );
    const ts = file(generate({ document: d, config: DEFAULT_CONFIG }), 'component');
    expect(ts).toContain('export interface EventEmitterItem {');
    expect(ts).not.toMatch(/interface EventEmitter \{/);
  });
});

describe('warnings for unsupported input', () => {
  it('reports vector artwork, unknown shapes, multiple fills and absolute layouts', () => {
    const r = gen('unsupported-elements');
    const rules = r.findings.map((f) => f.rule);
    expect(rules).toEqual(
      expect.arrayContaining(['LC-STYLE-003', 'LC-SHAPE-001', 'LC-STYLE-002', 'LC-LAYOUT-001']),
    );
    expect(file(r, 'template')).toContain('aria-hidden="true"');
  });
  it('generates an empty board as an empty element', () => {
    expect(file(gen('empty-board'), 'template')).toBe('<div class="empty-board"></div>\n');
  });
  it('reports truncated selections and hidden nodes', () => {
    resetIds();
    const d = doc(node('R', 'board', {}, [node('H', 'board', { hidden: true })]));
    d.truncatedNodes = 3;
    const r = generate({ document: d, config: DEFAULT_CONFIG });
    expect(r.findings.some((f) => f.rule === 'LC-LIMIT-001')).toBe(true);
    expect(r.stats.hiddenSkipped).toBe(1);
  });
  it('warns about mixed text styles and gradient strokes', () => {
    resetIds();
    const t = text('T', 'x');
    t.text!.typography.mixed = true;
    const b = node(
      'Heading/H1',
      'board',
      {
        w: 50,
        h: 20,
        strokes: [
          { opacity: 1, width: 1, style: 'solid', alignment: 'inner' },
          { color: '#000000', opacity: 1, width: 1, style: 'solid', alignment: 'inner' },
        ],
      },
      [t],
    );
    const rules = generate({ document: doc(b), config: DEFAULT_CONFIG }).findings.map(
      (f) => f.rule,
    );
    expect(rules).toEqual(expect.arrayContaining(['LC-STYLE-005', 'LC-STYLE-001', 'LC-STYLE-006']));
  });
  it('notes image fills and image elements', () => {
    resetIds();
    const bg = node('Hero', 'board', { w: 50, h: 50, fills: [{ opacity: 1, image: true }] });
    expect(
      generate({ document: doc(bg), config: DEFAULT_CONFIG }).findings.some(
        (f) => f.rule === 'LC-ASSET-001',
      ),
    ).toBe(true);
    const pic = node('Rectangle 5', 'rectangle', {
      w: 50,
      h: 50,
      fills: [{ opacity: 1, image: true }],
    });
    const r = generate({ document: doc(pic), config: DEFAULT_CONFIG });
    expect(file(r, 'template')).toContain('<img');
    expect(r.findings.map((f) => f.rule)).toEqual(
      expect.arrayContaining(['LC-A11Y-002', 'LC-ASSET-002']),
    );
  });
  it('suggests names for look-alike buttons', () => {
    resetIds();
    const b = node('Frame 4', 'board', { w: 80, h: 40, fill: '#123456', radius: [6, 6, 6, 6] }, [
      text('t', 'Go'),
    ]);
    expect(
      generate({ document: doc(b), config: DEFAULT_CONFIG }).findings.some(
        (f) => f.rule === 'LC-SEM-001',
      ),
    ).toBe(true);
  });
  it('labels icon-only buttons', () => {
    resetIds();
    const b = node('Button/Close', 'board', { w: 40, h: 40, fill: '#ddd' }, [
      node('Icon', 'path', { w: 10, h: 10 }),
    ]);
    const r = generate({ document: doc(b), config: DEFAULT_CONFIG });
    expect(r.findings.some((f) => f.rule === 'LC-A11Y-004')).toBe(true);
    expect(file(r, 'template')).toContain('aria-label="Close"');
  });
});

describe('custom component mappings', () => {
  const cfg = (): GeneratorConfig => {
    const base = { ...DEFAULT_CONFIG, ...mappedFixture.config(DEFAULT_CONFIG) };
    return parseConfig(base, DEFAULT_CONFIG).config;
  };
  it('renders mapped selectors with inputs, outputs and projected text', () => {
    const r = generate({ document: mappedFixture(), config: cfg() });
    const html = file(r, 'template');
    expect(html).toContain(
      '<app-button variant="primary" [size]="2" (clicked)="action.emit()">Save</app-button>',
    );
    expect(file(r, 'component')).toContain(
      "import { ButtonComponent } from '../ui/button.component';",
    );
    expect(file(r, 'component')).toContain('@Output() readonly action = new EventEmitter<void>();');
    expect(file(r, 'module')).toContain('imports: [ButtonComponent]');
    expect(file(r, 'spec')).toMatch(/imports: \[\w+Module\]/);
    expect(html).not.toContain('<button');
  });
  it('standalone puts the import in the decorator', () => {
    const r = generate({
      document: mappedFixture(),
      config: { ...cfg(), architecture: 'standalone' },
    });
    expect(file(r, 'component')).toContain('imports: [ButtonComponent]');
  });
  it('notes mappings without an import', () => {
    const c = parseConfig({
      schemaVersion: 1,
      mappings: [{ designComponent: 'Button/*', selector: 'app-button' }],
    }).config;
    expect(
      generate({ document: mappedFixture(), config: c }).findings.some(
        (f) => f.rule === 'LC-MAP-001',
      ),
    ).toBe(true);
  });
});

describe('hostile design data', () => {
  const r = gen('hostile-input', { reactiveForms: true });
  const html = file(r, 'template');
  const all = joined(r);
  it('never emits executable template syntax from design text', () => {
    const tags = new Set([...html.matchAll(/<\/?([A-Za-z][\w-]*)/g)].map((m) => m[1]));
    expect([...tags].sort()).toEqual(['button', 'form', 'h1', 'img', 'input', 'label']);
    expect(html).not.toMatch(/<img src=x/);
    expect(html).not.toMatch(/@if \(true\)|@for \(a of b/);
    // Angular decodes entities before it looks for interpolations, so check the decoded template:
    // the only interpolations allowed are the literal-brace ones produced by the escaper.
    const decoded = html.replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)));
    const interpolations = [...decoded.matchAll(/\{\{(.*?)\}\}/g)].map((m) => m[1]);
    expect(interpolations.length).toBeGreaterThan(0);
    expect(interpolations.every((x) => x === " '{' " || x === " '}' ")).toBe(true);
    expect(decoded).not.toContain('{{ constructor');
  });
  it('keeps hostile strings inert in TypeScript and CSS', () => {
    expect(file(r, 'component')).not.toContain('alert(1)');
    expect(file(r, 'style')).not.toMatch(/<|script|url\(/);
    expect(all).not.toMatch(/<script/);
  });
  it('produces safe class names and identifiers', () => {
    expect(r.names.block).toMatch(/^[a-z][a-z0-9-]*$/);
    expect(
      [...html.matchAll(/class="([^"]*)"/g)].every((m) => /^[a-z0-9_ -]+$/.test(m[1] ?? '')),
    ).toBe(true);
  });
});

describe('identifier collisions', () => {
  it('keeps names unique and non-reserved', () => {
    resetIds();
    const btn = (label: string) =>
      node('Button/Primary', 'board', { w: 80, h: 40, fill: '#111111', layout: flex() }, [
        text('L', label),
      ]);
    const d = doc(
      node('Toolbar', 'board', { w: 300, h: 100, layout: flex({ direction: 'column' }) }, [
        btn('Save'),
        btn('Save'),
        btn('Class'),
        node('Input/Text', 'board', { w: 100, h: 30 }, [text('p', 'new')]),
      ]),
    );
    const r = generate({ document: d, config: { ...DEFAULT_CONFIG, reactiveForms: true } });
    const ts = file(r, 'component');
    expect(ts).toContain('saveClicked');
    expect(ts).toContain('saveClicked2');
    expect(ts).toContain('newValue');
    const classes = [...file(r, 'template').matchAll(/class="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(classes).size).toBe(classes.length);
  });
});

describe('IR input edge cases', () => {
  it('handles a root without size and a zero-size document', () => {
    const d = {
      version: IR_VERSION,
      rootIsScreen: false,
      truncatedNodes: 0,
      root: node('Root', 'text', {
        w: 0,
        h: 0,
        text: {
          characters: '',
          grow: 'fixed',
          typography: { family: 'A', size: 12, weight: 400, italic: false, align: 'left' },
        },
      }),
    };
    expect(() => generate({ document: d, config: DEFAULT_CONFIG })).not.toThrow();
  });
  it('wraps a multi-element selection', () => {
    resetIds();
    const d = doc(
      node('Selection', 'group', { w: 200, h: 100 }, [
        node('A', 'board', { x: 0, y: 0, w: 80, h: 100, childLayout: child() }),
        node('B', 'board', { x: 120, y: 0, w: 80, h: 100 }),
      ]),
    );
    expect(file(generate({ document: d, config: DEFAULT_CONFIG }), 'template')).toContain(
      'selection__a',
    );
  });
  it('indents with a custom unit for nested content', () => {
    expect(file(gen('login-form', { indent: 4 }), 'template')).toContain('\n    <h1');
  });
  it('pads long attribute lists onto separate lines', () => {
    expect(file(gen('login-form'), 'template')).toMatch(/<input\n {4}class=/);
  });
  it('uses fixed paddings', () => {
    expect(pad(4)).toEqual({ top: 4, right: 4, bottom: 4, left: 4 });
  });
});
