import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, parseConfig, type GeneratorConfig } from '../src/core/config';
import { emitHtml, isSafeExpression } from '../src/core/emit-html';
import { generate, type GenerationResult } from '../src/core/generate';
import { DEFAULT_INTERACTIONS, parseInteractions } from '../src/core/interactions/settings';
import type { ViewElement } from '../src/core/view';
import { boundConfig } from './bound';
import { fixtureNames, fixtures } from './fixtures';
import { interactionFixtureNames, interactionFixtures } from './interaction-fixtures';

type Mode = GeneratorConfig['interactions']['mode'];

function config(
  mode: Mode,
  extra: Partial<GeneratorConfig> = {},
  settings: Partial<GeneratorConfig['interactions']> = {},
): GeneratorConfig {
  return {
    ...DEFAULT_CONFIG,
    ...extra,
    interactions: { ...DEFAULT_CONFIG.interactions, ...settings, mode },
  };
}

const allDesigns: Record<string, () => ReturnType<(typeof fixtures)[string]>> = {
  ...fixtures,
  ...interactionFixtures,
};

function run(name: string, cfg: GeneratorConfig): GenerationResult {
  const make = allDesigns[name];
  if (!make) throw new Error(`unknown fixture ${name}`);
  return generate({ document: make(), config: cfg });
}

function file(r: GenerationResult, role: string): string {
  const f = r.files.find((x) => x.role === role);
  if (!f) throw new Error(`no ${role} file`);
  return f.content;
}

const ts = (r: GenerationResult) => file(r, 'component');
const html = (r: GenerationResult) => file(r, 'template');
const spec = (r: GenerationResult) => file(r, 'spec');
const scss = (r: GenerationResult) => file(r, 'style');

/** Names of class members declared at the first indentation level of the component class. */
function memberNames(source: string): string[] {
  const body = source.slice(source.indexOf('export class'));
  const names: string[] = [];
  for (const m of body.matchAll(
    /^ {2}(?:@\w+\([^)]*\) )?(?:private |protected )?(?:readonly )?(?:set |get )?([A-Za-z_][A-Za-z0-9_]*)\s*[(:=<?]/gm,
  ))
    names.push(m[1] as string);
  return names;
}

describe('interaction settings', () => {
  it('defaults to presentation only', () => {
    expect(DEFAULT_CONFIG.interactions).toEqual(DEFAULT_INTERACTIONS);
    expect(DEFAULT_INTERACTIONS.mode).toBe('presentation');
  });

  it('accepts a complete, valid configuration', () => {
    const errors: string[] = [];
    const s = parseInteractions(
      {
        mode: 'functional',
        toggles: { 'collection:record:selection': true, 'dialog:dialog-confirm': false },
        collections: {
          Record: {
            search: ['name'],
            sort: ['name', 'owner'],
            filters: [{ property: 'stage', kind: 'select', label: 'Stage' }],
            selection: 'multiple',
            pageSizes: [3, 6],
          },
        },
        options: { 'Select/Stage': ['Open', 'Done'] },
        validation: { email: { required: true, email: true, minLength: 5, maxLength: 80 } },
        debounceMs: 250,
        toastMs: 4000,
      },
      DEFAULT_INTERACTIONS,
      errors,
    );
    expect(errors).toEqual([]);
    expect(s.mode).toBe('functional');
    expect(s.collections['Record']?.pageSizes).toEqual([3, 6]);
    expect(s.validation['email']).toEqual({
      required: true,
      email: true,
      minLength: 5,
      maxLength: 80,
    });
  });

  it.each([
    [{ mode: 'auto' }, 'interactions.mode'],
    [{ toggles: { 'Not An Id': true } }, 'toggles'],
    [{ toggles: { 'collection:x:search': 'yes' } }, 'toggles'],
    [{ unknown: 1 }, 'not a known setting'],
    [{ debounceMs: -1 }, 'debounceMs'],
    [{ debounceMs: 1.5 }, 'debounceMs'],
    [{ toastMs: 999999 }, 'toastMs'],
    [{ collections: { Row: { pageSizes: [0] } } }, 'pageSizes'],
    [{ collections: { Row: { search: ['not valid'] } } }, 'camelCase'],
    [{ collections: { Row: { filters: [{ property: 'a', kind: 'regex', label: 'A' }] } } }, 'kind'],
    [{ collections: { Row: { selection: 'all' } } }, 'selection'],
    [{ collections: { Row: { script: 'alert(1)' } } }, 'not a known setting'],
    [{ options: { Select: ['ok', 'bad\u0000label'] } }, 'options'],
    [
      { validation: { email: { minLength: 9, maxLength: 3 } } },
      'minLength is greater than maxLength',
    ],
    [{ validation: { age: { min: 9, max: 3 } } }, 'min is greater than max'],
    [{ validation: { age: { pattern: '.*' } } }, 'not a known rule'],
    [{ validation: { 'bad key': { required: true } } }, 'camelCase'],
  ])('rejects invalid settings %j', (raw, message) => {
    const errors: string[] = [];
    parseInteractions(raw, DEFAULT_INTERACTIONS, errors);
    expect(errors.join('\n')).toContain(message);
  });

  it('is validated as part of the configuration and keeps the previous value on error', () => {
    const ok = parseConfig({ interactions: { mode: 'events' } });
    expect(ok.errors).toEqual([]);
    expect(ok.config.interactions.mode).toBe('events');
    const bad = parseConfig({ interactions: { mode: 'eval' } });
    expect(bad.errors.length).toBeGreaterThan(0);
    expect(bad.config.interactions.mode).toBe('presentation');
    expect(parseConfig({ interactions: 'functional' }).errors.join()).toContain(
      'must be an object',
    );
  });

  it('never treats setting values as code', () => {
    const cfg = parseConfig({
      interactions: {
        mode: 'functional',
        options: { 'Select/Stage': ["'); alert(1); ('", '{{ constructor }}', '<b>x</b>'] },
      },
    });
    expect(cfg.errors).toEqual([]);
    const r = run('interaction-table', cfg.config);
    // Labels are TypeScript string literals and are rendered by interpolation only.
    expect(html(r)).not.toContain('alert(1)');
    expect(html(r)).not.toContain('<b>');
  });
});

describe('presentation mode', () => {
  it.each([...fixtureNames, ...interactionFixtureNames])(
    '%s is generated exactly as before, with candidates listed but none applied',
    (name) => {
      const base = run(name, DEFAULT_CONFIG);
      const explicit = run(name, config('presentation'));
      expect(explicit.files).toEqual(base.files);
      expect(base.interactions.applied).toEqual([]);
      expect(base.interactions.mode).toBe('presentation');
      for (const f of base.files) expect(f.content).not.toContain('[hidden]');
    },
  );

  it('lists the available interactions of a design', () => {
    const ids = run('interaction-showcase', DEFAULT_CONFIG).interactions.candidates.map(
      (c) => c.id,
    );
    for (const prefix of [
      'toast:',
      'alert:',
      'dialog:',
      'menu:',
      'tabs:',
      'accordion:',
      'collapsible:',
      'select:',
      'nav:',
      'tooltip:',
      'progress:',
      'loading:',
    ])
      expect(ids.some((id) => id.startsWith(prefix))).toBe(true);
  });
});

describe('generated interaction code quality', () => {
  const variants: [string, Partial<GeneratorConfig>][] = [
    ['plain', {}],
    ['forms-signals', { reactiveForms: true, signals: true }],
    ['standalone', { architecture: 'standalone' } as Partial<GeneratorConfig>],
    [
      'css-directives',
      { styleFormat: 'css', controlFlow: 'directives', quote: 'double', indent: 4 },
    ],
  ];
  const cases: [string, Mode, string, Partial<GeneratorConfig>][] = [];
  for (const name of [...fixtureNames, ...interactionFixtureNames])
    for (const mode of ['events', 'functional'] as const)
      for (const [label, extra] of variants) cases.push([name, mode, label, extra]);

  it.each(cases)('%s (%s, %s) is typed, unique and deterministic', (name, mode, _label, extra) => {
    const cfg = config(mode, extra);
    const a = run(name, cfg);
    const b = run(name, cfg);
    expect(a.files).toEqual(b.files);
    for (const f of a.files) {
      if (f.language !== 'typescript') continue;
      expect(f.content).not.toMatch(/:\s*any\b|<any>|as any\b/);
      expect(f.content).not.toMatch(
        /\beval\(|new Function|innerHTML|localStorage|sessionStorage|fetch\(/,
      );
      // No empty methods.
      expect(f.content).not.toMatch(/\): void \{\s*\}/);
    }
    const names = memberNames(ts(a));
    expect(new Set(names).size).toBe(names.length);
    const imports = [...ts(a).matchAll(/^import \{([^}]+)\} from '([^']+)'/gm)].map((m) => m[2]);
    expect(new Set(imports).size).toBe(imports.length);
    for (const m of ts(a).matchAll(/^import \{([^}]+)\}/gm)) {
      const symbols = (m[1] as string)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      expect(new Set(symbols).size).toBe(symbols.length);
    }
    // Interactive output does not change OnPush, and hidden elements stay hidden.
    expect(ts(a)).toContain('ChangeDetectionStrategy.OnPush');
    if (html(a).includes('[hidden]')) expect(scss(a)).toContain('display: none !important');
  });
});

describe('collections', () => {
  it('combines search, filters, sorting and paging in one pipeline (functional)', () => {
    const r = run('interaction-table', config('functional'));
    const c = ts(r);
    expect(c).toMatch(/recordsMatches = computed/);
    expect(c).toMatch(/recordsSorted = computed[\s\S]*this\.recordsMatches\(\)/);
    expect(c).toMatch(/recordsPage = computed[\s\S]*this\.recordsSorted\(\)/);
    // Every query change resets to the first page, so filtering keeps the pager consistent.
    expect(c).toMatch(/onRecordsSearch[\s\S]*?page: 1/);
    expect(c).toMatch(/onRecordsStageFilter[\s\S]*?page: 1/);
    expect(c).toContain('.toLowerCase()');
    expect(html(r)).toContain('@for (record of recordsPage()');
    expect(html(r)).toContain('aria-sort');
    expect(html(r)).toContain('Page');
    expect(html(r)).toMatch(/hasRecords\(\) \|\| loadingState\(\)/);
    expect(spec(r)).toContain('should page through records');
  });

  it('emits a typed query and leaves the data to the parent in events mode', () => {
    const r = run('interaction-table', config('events'));
    const c = ts(r);
    expect(c).toMatch(/export interface RecordQuery \{/);
    expect(c).toContain('recordsQueryChange');
    expect(c).toContain('recordsTotal');
    expect(c).not.toContain('.toLowerCase().includes');
    expect(c).not.toMatch(/\.slice\(start, start \+ pageSize\)/);
  });

  it('adds row selection when it is turned on, and removes features that are turned off', () => {
    const on = run(
      'interaction-table',
      config(
        'functional',
        {},
        { toggles: { 'collection:record:selection': true, 'collection:record:pagination': false } },
      ),
    );
    expect(on.interactions.applied).toContain('collection:record:selection');
    expect(on.interactions.applied).not.toContain('collection:record:pagination');
    expect(html(on)).toContain('type="checkbox"');
    expect(html(on)).not.toContain('aria-label="Pagination"');
    expect(ts(on)).toMatch(/selectedRecords/i);
  });

  it('uses the configured fields, page sizes and filters', () => {
    const r = run(
      'interaction-table',
      config(
        'functional',
        {},
        {
          collections: { Record: { search: ['owner'], sort: ['name'], pageSizes: [2, 4] } },
        },
      ),
    );
    expect(ts(r)).toContain('pageSize: 2');
    expect(ts(r)).toMatch(/\[record\.owner\]\.some/);
    expect(html(r)).toContain('<option value="4"');
  });

  it('reports configured fields that the rows do not have', () => {
    const r = run(
      'interaction-table',
      config('functional', {}, { collections: { Record: { search: ['missing'] } } }),
    );
    expect(r.findings.map((f) => f.rule)).toContain('LC-INT-001');
  });

  it('removes rows only after the confirmation dialog in the functional example', () => {
    const r = run('inventory-list', config('functional'));
    expect(ts(r)).toContain('removedInventoryRows');
    expect(spec(r)).toMatch(/inventory/i);
  });

  it('works with a bound data contract', () => {
    const r = generate({
      document: fixtures['inventory-list']!(),
      config: boundConfig(config('functional')),
    });
    expect(r.interactions.applied.some((id) => id.startsWith('collection:'))).toBe(true);
    expect(ts(r)).not.toMatch(/:\s*any\b/);
  });

  it('does not treat cells of one row as a collection', () => {
    const r = run('data-table', config('functional'));
    expect(r.interactions.candidates.filter((c) => c.group === 'collection')).toEqual([]);
  });
});

describe('dropdowns', () => {
  it('generates typed options, selection state and change events', () => {
    const r = run('interaction-showcase', config('functional'));
    const c = ts(r);
    expect(c).toMatch(/export interface SelectOption \{/);
    expect(c).toMatch(/statusChange/);
    expect(html(r)).toContain('@for (option of statusOptionsState()');
    expect(html(r)).toContain('[disabled]="option.disabled ?? false"');
    expect(r.findings.map((f) => f.rule)).toContain('LC-INT-005');
  });

  it('supports multiple selection', () => {
    const r = run('interaction-showcase', config('functional'));
    expect(html(r)).toMatch(/<select[^>]*\n?[^>]*multiple/);
    expect(ts(r)).toMatch(
      /chooseTagsChange = new EventEmitter<readonly string\[\]>|chooseTagsChange = output<readonly string\[\]>/,
    );
  });

  it('uses configured option labels in the functional example', () => {
    const r = run(
      'interaction-showcase',
      config('functional', {}, { options: { 'Select/Status': ['Open', 'Done'] } }),
    );
    expect(ts(r)).toContain("label: 'Open'");
    expect(r.findings.filter((f) => f.rule === 'LC-INT-005')).toHaveLength(1);
  });

  it('drives a collection filter when the dropdown names a row field', () => {
    const r = run('interaction-table', config('functional'));
    expect(html(r)).toContain('(change)="onRecordsStageFilter($event)"');
    expect(r.interactions.applied).toContain('collection:record:filters');
  });
});

describe('dialogs and overlays', () => {
  it('uses a native dialog with focus, Escape and typed confirm and cancel events', () => {
    const r = run('modal-dialog', config('functional'));
    expect(html(r)).toMatch(/^<dialog/);
    expect(html(r)).toContain('(cancel)=');
    expect(html(r)).toContain('autofocus');
    expect(html(r)).toMatch(/\[attr\.aria-labelledby\]="domIds\.(\w+)"[\s\S]*\[id\]="domIds\.\1"/);
    expect(ts(r)).toContain('showModal()');
    expect(ts(r)).toMatch(/Confirmed = new EventEmitter<void>/);
    expect(ts(r)).toMatch(/Cancelled = new EventEmitter<void>/);
    expect(spec(r)).toContain("new Event('cancel'");
  });

  it('opens the dialog from a matching button', () => {
    const r = run('interaction-showcase', config('functional'));
    expect(r.interactions.applied.some((id) => id.endsWith(':open-dialog'))).toBe(true);
    expect(ts(r)).toMatch(/openDialogDeleteWorkspaceDialog\(\)/);
  });

  it('does not open dialogs by itself in events mode', () => {
    const r = run('interaction-showcase', config('events'));
    const trigger = r.interactions.candidates.find((c) => c.id.endsWith(':open-dialog'));
    expect(trigger?.unavailable).toBeTruthy();
  });

  it('generates toasts, alerts, loading, progress and tooltips', () => {
    const r = run('interaction-showcase', config('functional'));
    const h = html(r);
    expect(h).toContain('@for (toast of toasts(); track toast.id)');
    expect(h).toContain('role="alert"');
    expect(h).toContain('role="progressbar"');
    expect(h).toContain('[style.width.%]="progressPercent()"');
    expect(h).toContain('role="tooltip"');
    expect(h).toContain('(keydown.escape)="hideTooltip()"');
    expect(h).toContain('[hidden]="!loadingState()"');
  });
});

describe('navigation', () => {
  it('generates accessible tabs, accordion, collapsible sections, menus, toggles and navigation', () => {
    const r = run('interaction-showcase', config('functional'));
    const h = html(r);
    expect(h).toContain('role="tabpanel"');
    expect(h).toContain('[attr.tabindex]="activeTabsTab() === \'summary\' ? 0 : -1"');
    expect(h).toContain('role="region"');
    expect(h).toContain('aria-haspopup="menu"');
    expect(h).toContain('role="menuitem"');
    expect(h).toContain('[attr.aria-expanded]="sidebarFiltersVisible()"');
    expect(h).toContain(
      "[attr.aria-current]=\"currentNavMainItem() === 'overview' ? 'page' : null\"",
    );
    expect(ts(r)).toMatch(/export type TabsTab = 'summary' \| 'details' \| 'history';/);
  });
});

describe('forms', () => {
  it('generates validation messages and states with Reactive Forms', () => {
    const r = run('interaction-form', config('functional', { reactiveForms: true }));
    const c = ts(r);
    expect(c).toContain('Validators.required');
    expect(c).toContain('Validators.email');
    expect(c).toContain('markAllAsTouched()');
    expect(html(r)).toContain('[attr.aria-invalid]="showFieldError(\'email\')"');
    expect(html(r)).toContain('type="reset"');
    expect(html(r)).toContain("[type]=\"passwordVisible() ? 'text' : 'password'\"");
    expect(html(r)).toContain('type="date"');
    expect(html(r)).toContain('type="file"');
    // The generated submit test fills values that satisfy the validators.
    expect(spec(r)).toContain('component.form.patchValue(');
  });

  it('applies configured rules', () => {
    const r = run(
      'interaction-form',
      config(
        'functional',
        { reactiveForms: true },
        { validation: { password: { minLength: 8, maxLength: 64 } } },
      ),
    );
    expect(ts(r)).toContain('Validators.minLength(8)');
    expect(ts(r)).toContain('Validators.maxLength(64)');
  });

  it('explains that validation needs Reactive Forms', () => {
    const r = run('interaction-form', config('functional'));
    const v = r.interactions.candidates.find((c) => c.id.endsWith(':validation'));
    expect(v?.unavailable).toContain('Reactive Forms');
    expect(ts(r)).not.toContain('Validators');
  });
});

describe('template safety', () => {
  it.each([
    'value',
    'list()',
    'a?.b.c',
    "active() === 'summary' ? 0 : -1",
    '!open() && (count() > 1 || x ?? y)',
    'select($event, 1.5)',
  ])('accepts generated expression %s', (expr) => expect(isSafeExpression(expr)).toBe(true));

  it.each([
    'constructor.constructor("x")()',
    'a.__proto__',
    'window.alert(1)',
    'document.cookie',
    'a = 1',
    'a[0]',
    '`x`',
    "'a' + 'b'",
    "'<b>'",
    'x | async',
    '{ a: 1 }',
    'x'.repeat(401),
  ])('rejects %s', (expr) => expect(isSafeExpression(expr)).toBe(false));

  const tree = (attrs: ViewElement['attrs']): ViewElement =>
    ({
      type: 'element',
      tag: 'div',
      classes: [],
      attrs,
      children: [],
      void: false,
      irId: 'test',
    }) as unknown as ViewElement;

  it.each([
    ['[innerHTML]', 'x'],
    ['[attr.onclick]', 'x'],
    ['[attr.href]', 'x'],
    ['[srcdoc]', 'x'],
    ['[style]', 'x'],
    ['(click)', 'window.alert(1)'],
    ['onclick', 'x'],
  ])('refuses the binding %s', (name, value) => {
    const kind = name.startsWith('[') || name.startsWith('(') ? 'binding' : 'static';
    expect(() =>
      emitHtml(tree([{ name, value, kind } as ViewElement['attrs'][number]]), DEFAULT_CONFIG),
    ).toThrow();
  });

  it('keeps hostile design text inert in every mode', () => {
    for (const mode of ['events', 'functional'] as const)
      for (const extra of [{}, { reactiveForms: true, signals: true }]) {
        const r = run('hostile-input', config(mode, extra));
        const h = html(r);
        expect(h).not.toMatch(/<script|<img src=x|<[a-z][^>]*\son[a-z]+=/i);
        // Design text may name identifiers, but every binding stays within the safe grammar.
        for (const m of h.matchAll(/\[[^\]]+\]="([^"]*)"|\([^)]+\)="([^"]*)"/g)) {
          const expr = (m[1] ?? m[2]) as string;
          // Single string literals come from the presentation escaper, tested on its own.
          if (/^'.*'$/s.test(expr)) continue;
          expect(isSafeExpression(expr)).toBe(true);
          expect(expr).not.toMatch(/\bconstructor\b|DROP TABLE|\(1\)/);
        }
      }
  });
});

describe('review regressions', () => {
  type IRNode = ReturnType<(typeof fixtures)[string]>['root'];
  const visit = (n: IRNode, f: (n: IRNode) => void): void => {
    f(n);
    n.children.forEach((c) => visit(c, f));
  };
  const renamed = (name: string, map: (n: IRNode) => void) => {
    const d = allDesigns[name]!();
    visit(d.root, map);
    return d;
  };

  it('accepts rows and fields whose names look like browser globals', () => {
    const doc = renamed('interaction-table', (n) => {
      if (n.name === 'Record') n.name = 'Document';
      if (n.name === 'Stage') n.name = 'Window';
      if (n.name === 'Select/Stage') n.name = 'Select/Window';
    });
    const presentation = generate({
      document: doc,
      config: { ...DEFAULT_CONFIG, trackBy: 'name' } as GeneratorConfig,
    });
    expect(file(presentation, 'template')).toContain('@for (document of documents');
    for (const mode of ['events', 'functional'] as const) {
      const r = generate({ document: doc, config: config(mode) });
      expect(html(r)).toContain('filters.window');
    }
  });

  it('moves focus into an opened action menu and back to its trigger', () => {
    const r = run('interaction-showcase', config('functional'));
    expect(ts(r)).toMatch(
      /menu\.hidden = false;\s*menu\.querySelector<HTMLElement>\('\[role="menuitem"\]'\)\?\.focus\(\);/,
    );
    expect(html(r)).toContain('(keydown.escape)="actionMenuOpen.set(false)"');
    expect(spec(r)).toContain('expect(document.activeElement).toBe(');
  });

  it('sorts the generated test by a configured sortable field', () => {
    const r = run(
      'interaction-table',
      config('functional', {}, { collections: { Record: { sort: ['owner'] } } }),
    );
    expect(spec(r)).toContain("component.sortRecordsBy('owner')");
    expect(spec(r)).not.toContain("sortRecordsBy('name')");
  });

  it('confirms a row action only with a dialog about the same action', () => {
    const matching = run('stock-manager', config('functional'));
    expect(ts(matching)).toMatch(/pendingDialogRemoveItemDialog/);
    expect(spec(matching)).toContain('should ask before');
    expect(spec(matching)).not.toContain('should emit removeRequested when clicked');
    const other = generate({
      document: renamed('stock-manager', (n) => {
        if (n.text?.characters === 'Remove this item?')
          n.text.characters = 'Archive the workspace?';
        if (n.name === 'Dialog/Remove item') n.name = 'Dialog/Archive workspace';
      }),
      config: config('functional'),
    });
    expect(ts(other)).not.toMatch(/pendingDialog/);
    expect(ts(other)).toMatch(
      /requestRemoveRequested\(stockRow: StockRow\): void \{\s*this\.removeStockRow\(stockRow\);/,
    );
  });

  it('cancels a pending debounced search on reset', () => {
    const r = run(
      'interaction-table',
      config('functional', {}, { toggles: { 'collection:record:debounce': true } }),
    );
    expect(ts(r)).toMatch(
      /resetRecordsFilters\(\): void \{\s*clearTimeout\(this\.recordsSearchTimer\);\s*this\.recordsSearchText\.set\(''\);/,
    );
    expect(html(r)).toContain('[value]="recordsSearchText()"');
  });

  it('gives each component instance its own radio group', () => {
    const r = run(
      'interaction-table',
      config(
        'functional',
        {},
        {
          toggles: { 'collection:record:selection': true },
          collections: { Record: { selection: 'single' } },
        },
      ),
    );
    expect(html(r)).toContain('[name]="recordsSelectionGroup"');
    expect(ts(r)).toContain('let nextInstanceId = 0;');
    expect(ts(r)).toContain('String((nextInstanceId += 1))');
  });

  it('clamps the shown page when rows go away', () => {
    const r = run('stock-manager', config('functional'));
    expect(ts(r)).toMatch(/currentStockRowsPage = computed<number>/);
    expect(ts(r)).toMatch(
      /hasPreviousStockRowsPage = computed<boolean>\(\(\) => this\.currentStockRowsPage\(\) > 1\)/,
    );
    expect(ts(r)).toMatch(/if \(this\.stockRowsQuery\(\)\.page > this\.stockRowsPageCount\(\)\)/);
  });

  it('ignores inherited properties when layer names match them', () => {
    const doc = renamed('interaction-showcase', (n) => {
      if (n.name === 'Select/Status') n.name = 'toString';
    });
    expect(() => generate({ document: doc, config: config('functional') })).not.toThrow();
    for (const key of ['__proto__', 'constructor']) {
      const errors: string[] = [];
      parseInteractions(JSON.parse(`{"options":{"${key}":["a"]}}`), DEFAULT_INTERACTIONS, errors);
      expect(errors.length).toBeGreaterThan(0);
    }
  });
});
