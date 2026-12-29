import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, type GeneratorConfig } from '../src/core/config';
import { generate, type GenerationResult } from '../src/core/generate';
import type { IRDocument, IRNode } from '../src/core/ir';
import { doc, flex, node, pad, resetIds, text } from './builders';
import { boundConfig } from './bound';
import { interactionFixtures } from './interaction-fixtures';
import { realWorldFixtures } from './realworld-fixtures';

type Mode = GeneratorConfig['interactions']['mode'];

function config(
  mode: Mode = 'presentation',
  extra: Partial<GeneratorConfig> = {},
): GeneratorConfig {
  return {
    ...DEFAULT_CONFIG,
    ...extra,
    interactions: { ...DEFAULT_CONFIG.interactions, ...(extra.interactions ?? {}), mode },
  };
}

function run(design: IRDocument, cfg: GeneratorConfig = config()): GenerationResult {
  return generate({ document: design, config: cfg });
}

function file(r: GenerationResult, role: string): string {
  const f = r.files.find((x) => x.role === role);
  if (!f) throw new Error(`no ${role} file`);
  return f.content;
}

const rules = (r: GenerationResult) => r.findings.map((f) => f.rule);

/** A list of `n` rows; `vary(i)` changes row i. Text widths follow their content like Penpot. */
function rows(
  n: number,
  vary: (i: number) => {
    fill?: string;
    status?: string;
    color?: string;
    size?: number;
  } = () => ({}),
  extra: { componentNames?: (i: number) => string } = {},
): IRDocument {
  resetIds();
  const statuses = ['Online', 'Offline', 'Online', 'Maintenance', 'Offline', 'Online'];
  const items: IRNode[] = [];
  for (let i = 0; i < n; i += 1) {
    const v = vary(i);
    const status = v.status ?? (statuses[i % statuses.length] as string);
    const name = `Device ${String.fromCharCode(65 + i)}${'x'.repeat(i)}`;
    const compName = extra.componentNames?.(i);
    items.push(
      node(
        compName ?? 'Device row',
        'board',
        {
          w: 600,
          h: 40,
          ...(v.fill ? { fill: v.fill } : {}),
          layout: flex({ alignItems: 'center', columnGap: 12, padding: pad(0, 12) }),
          ...(compName ? { component: { name: compName, isInstance: true, isMain: false } } : {}),
        },
        [
          text('Device ID', `DEV-00${i + 1}`, { w: 70 }),
          text('Name', name, { w: name.length * 8, ...(v.size ? { t: { size: v.size } } : {}) }),
          text('Status', status, { w: status.length * 8, color: v.color ?? '#1a1a1a' }),
        ],
      ),
    );
  }
  return doc(
    node('Devices', 'board', { w: 640, h: 400, layout: flex({ direction: 'column' }) }, items),
  );
}

describe('repeated rows with visual variations', () => {
  it('folds the equipment dashboard rows into one typed list tracked by the device id', () => {
    const r = run(realWorldFixtures['equipment-dashboard']!());
    const html = file(r, 'template');
    const ts = file(r, 'component');
    expect(html).toMatch(
      /@for \(deviceRow of deviceRows; track deviceRow\.deviceId; let deviceRowOdd = \$odd\) \{/,
    );
    expect(html.match(/role="row"/g)?.length).toBe(2); // the header row and the row template
    expect(ts).toContain('export interface DeviceRow {');
    expect(ts).toMatch(/deviceId: 'DEV-004'/);
    expect(rules(r)).toContain('LC-REPEAT-001');
    expect(rules(r)).not.toContain('LC-REPEAT-003');
  });

  it('keeps alternating backgrounds with an odd-row class', () => {
    const r = run(rows(4, (i) => ({ fill: i % 2 === 0 ? '#ffffff' : '#f1f3f4' })));
    const html = file(r, 'template');
    expect(html).toContain('let deviceRowOdd = $odd');
    expect(html).toContain('[class.devices__device-row--odd]="deviceRowOdd"');
    const css = file(r, 'style');
    expect(css).toMatch(
      /&__device-row\.devices__device-row--odd \{\s+background-color: (?:#f1f3f4|var\(--color-f1f3f4\));/,
    );
    expect(file(r, 'spec')).toContain("const expected: string[] = ['', 'odd', '', 'odd'];");
  });

  it('writes the odd-row variable for *ngFor too', () => {
    const r = run(
      rows(3, (i) => ({ fill: i % 2 === 0 ? '#ffffff' : '#f1f3f4' })),
      config('presentation', { controlFlow: 'directives' }),
    );
    expect(file(r, 'template')).toMatch(
      /\*ngFor="let deviceRow of deviceRows; let deviceRowOdd = odd/,
    );
  });

  it('keeps status colours through a lookup of the design values', () => {
    const colour: Record<string, string> = {
      Online: '#137333',
      Offline: '#c5221f',
      Maintenance: '#b06000',
    };
    const statuses = ['Online', 'Offline', 'Online', 'Maintenance'];
    const r = run(rows(4, (i) => ({ status: statuses[i], color: colour[statuses[i] as string] })));
    const html = file(r, 'template');
    const ts = file(r, 'component');
    expect(html).toContain('[attr.data-status]="statusVariant(deviceRow.status)"');
    expect(ts).toContain('private readonly statusVariants = new Map<string, string>([');
    expect(ts).toContain("['Maintenance', 'maintenance'],");
    expect(ts).toContain(
      'statusVariant(value: string | number | boolean | null | undefined): string | null {',
    );
    const css = file(r, 'style');
    expect(css).toMatch(/\[data-status="offline"\] \{\s+color: (?:#c5221f|var\(--color-c5221f\));/);
    expect(css).toMatch(
      /\[data-status="maintenance"\] \{\s+color: (?:#b06000|var\(--color-b06000\));/,
    );
    expect(file(r, 'spec')).toContain(
      "const expected: string[] = ['online', 'offline', 'online', 'maintenance'];",
    );
  });

  it('explains a background by a repeated value in the row', () => {
    const statuses = ['Online', 'Offline', 'Offline', 'Online'];
    const r = run(
      rows(4, (i) => ({
        status: statuses[i],
        fill: statuses[i] === 'Online' ? '#e6f4ea' : '#fce8e6',
      })),
    );
    expect(file(r, 'template')).toContain('[attr.data-status]="statusVariant(deviceRow.status)"');
    expect(file(r, 'style')).toMatch(
      /&__device-row\[data-status="offline"\] \{\s+background-color: (?:#fce8e6|var\(--color-fce8e6\));/,
    );
  });

  it('accepts rows whose auto-width text widths differ', () => {
    const r = run(rows(3));
    expect(file(r, 'template')).toContain('@for (deviceRow of deviceRows;');
  });

  it('accepts instances of one component in different variants', () => {
    const r = run(
      rows(4, (i) => ({ fill: i % 2 === 0 ? '#ffffff' : '#f8f9fa' }), {
        componentNames: (i) => (i % 2 === 0 ? 'Device row/Default' : 'Device row/Alternate'),
      }),
    );
    expect(file(r, 'template')).toContain('@for (');
  });

  it('keeps rows separate and reports why when a colour change has no explanation', () => {
    const fills = ['#ffffff', '#fef7e0', '#e8f0fe', '#fce8e6'];
    const r = run(rows(4, (i) => ({ fill: fills[i] })));
    expect(file(r, 'template')).not.toContain('@for');
    const finding = r.findings.find((f) => f.rule === 'LC-REPEAT-003');
    expect(finding?.message).toContain('the background of "Device row" changes');
    expect(rules(r).filter((x) => x === 'LC-REPEAT-003')).toHaveLength(1);
  });

  it('never folds rows that differ in structure or typography', () => {
    const r = run(rows(4, (i) => ({ size: i === 2 ? 18 : 14 })));
    expect(file(r, 'template')).not.toContain('@for');
    expect(rules(r)).not.toContain('LC-REPEAT-003');
  });

  it('never folds unrelated siblings', () => {
    resetIds();
    const r = run(
      doc(
        node('Page', 'board', { w: 400, h: 300, layout: flex({ direction: 'column' }) }, [
          node('Card', 'board', { w: 400, h: 60, layout: flex() }, [text('Title', 'One')]),
          node('Card', 'board', { w: 400, h: 60, layout: flex() }, [
            text('Title', 'Two'),
            text('Body', 'x'),
          ]),
          node('Card', 'board', { w: 400, h: 60, layout: flex() }, [text('Title', 'Three')]),
        ]),
      ),
    );
    expect(file(r, 'template')).not.toContain('@for');
  });

  it('turns hostile design values into slugs and string literals only', () => {
    const evil = ['"]{}</style><script>x</script>', "a'b", '"]{}</style><script>x</script>', "a'b"];
    const colour = (s: string) => (s.startsWith('"') ? '#c5221f' : '#137333');
    const r = run(rows(4, (i) => ({ status: evil[i], color: colour(evil[i] as string) })));
    const css = file(r, 'style');
    const ts = file(r, 'component');
    expect(ts).toContain("['a\\'b', 'a-b'],");
    expect(css).not.toContain('<');
    // Only values that look different from the first row get a rule; selectors are slugs.
    expect(css).toMatch(/\[data-status="a-b"\]/);
    expect(ts).toContain("['\"]{}</style><script>x</script>', 'style-script-x-script'],");
    expect(file(r, 'template')).not.toContain('<script');
  });

  it('uses the bound model property for the variant of a bound list', () => {
    const colour: Record<string, string> = {
      Online: '#137333',
      Offline: '#c5221f',
      Maintenance: '#b06000',
    };
    const statuses = ['Online', 'Offline', 'Online', 'Maintenance'];
    const design = rows(4, (i) => ({ status: statuses[i], color: colour[statuses[i] as string] }));
    const cfg = boundConfig(config(), {
      bindings: {
        'Device row': {
          model: 'Stock',
          trackBy: 'id',
          fields: { deviceId: 'id', name: 'name', status: 'status' },
        },
      },
    });
    const r = run(design, cfg);
    const html = file(r, 'template');
    expect(html).toContain('track deviceRow.id');
    expect(html).toContain('[attr.data-status]="statusVariant(deviceRow.status)"');
    // Bound lists have no sample rows, so the variant is not checked against sample data.
    expect(file(r, 'spec')).not.toContain('should style device rows by status');
  });
});

describe('table semantics', () => {
  it('gives a Status column cells and a column header, never a live region', () => {
    const r = run(realWorldFixtures['equipment-dashboard']!());
    const html = file(r, 'template');
    expect(html).not.toContain('role="status"');
    expect(html).toContain('role="columnheader"');
    expect(html).toMatch(/class="equipment-dashboard__status" role="cell"/);
  });

  it('makes the identifier column the row header', () => {
    const html = file(run(realWorldFixtures['equipment-dashboard']!()), 'template');
    expect(html).toMatch(/class="equipment-dashboard__device-id" role="rowheader"/);
    expect(html.match(/role="rowheader"/g)).toHaveLength(1);
  });

  it('finds the row header by position, whatever the layer order (Penpot lists stacking order)', () => {
    const design = realWorldFixtures['equipment-dashboard']!();
    const reverse = (n: IRNode): void => {
      n.children.reverse();
      n.children.forEach(reverse);
    };
    reverse(design.root);
    const html = file(run(design), 'template');
    expect(html).toMatch(/class="equipment-dashboard__device-id" role="rowheader"/);
    expect(html.match(/role="rowheader"/g)).toHaveLength(1);
    expect(html).toMatch(/@for \(deviceRow of deviceRows; track deviceRow\.deviceId/);
  });

  it('keeps status roles outside tables', () => {
    resetIds();
    const r = run(
      doc(
        node('Panel', 'board', { w: 300, h: 80, layout: flex() }, [
          node('Status', 'board', { w: 120, h: 24, layout: flex() }, [text('Label', 'Saved')]),
        ]),
      ),
    );
    expect(file(r, 'template')).toContain('role="status"');
  });
});

describe('intent of actions and dialogs', () => {
  it('reads the verb and the objects of a label', async () => {
    const { intentOf, matchScore, dialogIntent } = await import('../src/core/interactions/intent');
    expect(intentOf('Add device')).toEqual({ verb: 'create', objects: new Set(['device']) });
    expect(intentOf('Delete selected devices').verb).toBe('remove');
    expect(intentOf('constructor toString').verb).toBeNull();
    const removeDialog = dialogIntent('Remove device', 'Remove device?', 'Remove');
    expect(matchScore(intentOf('Add device'), removeDialog)).toBe(0);
    expect(matchScore(intentOf('Remove device'), removeDialog)).toBe(2);
    expect(matchScore(intentOf('Delete'), removeDialog)).toBe(1);
    expect(matchScore(intentOf('Remove user'), removeDialog)).toBe(0);
    expect(matchScore(intentOf('Devices'), removeDialog)).toBe(0);
    expect(matchScore(intentOf('Cancel'), dialogIntent('Cancel order', 'Cancel?', 'Yes'))).toBe(0);
    expect(matchScore(intentOf('Anything'), removeDialog, true)).toBe(3);
  });
});

/** Toolbar buttons and dialogs without any list. */
function actionsDesign(buttons: string[], dialogs: [string, string][]): IRDocument {
  resetIds();
  const btn = (name: string) =>
    node(
      name,
      'board',
      { w: 140, h: 36, fill: '#ffffff', layout: flex({ alignItems: 'center' }) },
      [text('Label', name.split('/')[1] ?? name)],
    );
  const dlg = ([name, title]: [string, string]) =>
    node(
      name,
      'board',
      { w: 360, h: 160, fill: '#ffffff', layout: flex({ direction: 'column', rowGap: 8 }) },
      [
        text('Heading/H2', title, { w: 300 }),
        node('Actions', 'board', { w: 300, h: 40, layout: flex({ columnGap: 8 }) }, [
          btn('Button/Cancel'),
          btn('Button/Confirm'),
        ]),
      ],
    );
  return doc(
    node('Page', 'board', { w: 800, h: 600, layout: flex({ direction: 'column', rowGap: 12 }) }, [
      node('Toolbar', 'board', { w: 760, h: 40, layout: flex({ columnGap: 8 }) }, buttons.map(btn)),
      ...dialogs.map(dlg),
    ]),
  );
}

describe('dialog association', () => {
  const functional = config('functional');
  const method = (ts: string, name: string) => {
    const at = ts.indexOf(`  ${name}(`);
    return at < 0 ? '' : ts.slice(at, ts.indexOf('\n  }', at));
  };

  it('never opens the Remove device dialog from Add device, and tests that', () => {
    const r = run(realWorldFixtures['equipment-dashboard']!(), functional);
    const html = file(r, 'template');
    expect(html).toMatch(
      /class="equipment-dashboard__button-add-device"[^>]*\(click\)="addDeviceClicked\.emit\(\)"/s,
    );
    expect(file(r, 'spec')).toContain(`it('should not open "Remove device?" from "Add device"'`);
    expect(file(r, 'spec')).not.toContain('should open "Remove device?" from "Add device"');
  });

  it('opens the matching confirmation from Remove device and emits only on confirm', () => {
    const r = run(
      actionsDesign(
        ['Button/Add device', 'Button/Remove device'],
        [['Dialog/Remove device', 'Remove device?']],
      ),
      functional,
    );
    const ts = file(r, 'component');
    const onRemove = method(ts, 'onRemoveDeviceClicked');
    expect(onRemove).toContain(
      "this.pendingDialogRemoveDeviceDialogAction.set('removeDeviceClicked');",
    );
    expect(onRemove).toContain('this.openDialogRemoveDeviceDialog();');
    expect(onRemove).not.toContain('.emit(');
    const confirm = method(ts, 'confirmDialogRemoveDeviceDialog');
    expect(confirm).toContain("if (action === 'removeDeviceClicked') {");
    expect(confirm).toContain('this.removeDeviceClicked.emit();');
    expect(method(ts, 'cancelDialogRemoveDeviceDialog')).not.toContain('removeDeviceClicked.emit');
    // Confirm and cancel are distinct typed events.
    expect(ts).toContain(
      '@Output() readonly dialogRemoveDeviceDialogConfirmed = new EventEmitter<void>();',
    );
    expect(ts).toContain(
      '@Output() readonly dialogRemoveDeviceDialogCancelled = new EventEmitter<void>();',
    );
    const spec = file(r, 'spec');
    expect(spec).toContain(
      'should emit removeDeviceClicked only after "Remove device" is confirmed',
    );
    expect(spec).toContain('should not emit removeDeviceClicked when "Remove device" is cancelled');
    expect(spec).not.toContain('should emit removeDeviceClicked when clicked');
  });

  it('opens each CRUD dialog from its own action only', () => {
    const r = run(realWorldFixtures['crud-interface']!(), functional);
    const ts = file(r, 'component');
    expect(method(ts, 'onAddUserClicked')).toContain('this.openDialogAddUserDialog();');
    expect(method(ts, 'onEditUserClicked')).toContain('this.openDialogEditUserDialog();');
    expect(method(ts, 'onDeleteUserClicked')).toContain('this.openDialogDeleteUserDialog();');
    const spec = file(r, 'spec');
    for (const [from, to] of [
      ['Add user', 'Edit user'],
      ['Add user', 'Delete user?'],
      ['Edit user', 'Add user'],
      ['Delete user', 'Add user'],
    ])
      expect(spec).toContain(`should not open "${to}" from "${from}"`);
  });

  it('removes the selected rows only after confirmation', () => {
    const r = run(realWorldFixtures['equipment-dashboard']!(), functional);
    const ts = file(r, 'component');
    const html = file(r, 'template');
    expect(html).toContain('[disabled]="!hasSelectedDeviceRows()"');
    expect(ts).toContain(
      '@Output() readonly removeDeviceRequested = new EventEmitter<readonly DeviceRow[]>();',
    );
    expect(method(ts, 'onRemoveDeviceClicked')).not.toContain('removeSelected');
    expect(method(ts, 'confirmDialogRemoveDeviceDialog')).toContain(
      'this.removeSelectedDeviceRows();',
    );
    expect(method(ts, 'removeSelectedDeviceRows')).toContain(
      'this.removeDeviceRequested.emit(rows);',
    );
    expect(file(r, 'spec')).toContain(
      'should keep the selected device rows when removal is cancelled',
    );
  });

  it('does not guess when an action fits several dialogs', () => {
    const r = run(
      actionsDesign(
        ['Button/Remove'],
        [
          ['Dialog/Remove device', 'Remove device?'],
          ['Dialog/Remove user', 'Remove user?'],
        ],
      ),
      functional,
    );
    expect(file(r, 'component')).not.toContain('onRemoveClicked');
    expect(rules(r)).toContain('LC-INT-008');
  });

  it('follows explicit associations by layer name and by toggle', () => {
    const byName = run(
      actionsDesign(['Button/Proceed'], [['Dialog/Proceed', 'Are you sure?']]),
      functional,
    );
    expect(file(byName, 'component')).toContain('this.openDialogProceedDialog();');
    const design = () =>
      actionsDesign(['Button/Add device'], [['Dialog/Remove device', 'Remove device?']]);
    const auto = run(design(), functional);
    expect(file(auto, 'component')).not.toContain('openDialogRemoveDeviceDialog();\n  }');
    const id = auto.interactions.candidates.find((c) => c.id.endsWith(':open-dialog'))
      ?.id as string;
    const forced = run(
      design(),
      config('functional', {
        interactions: { ...DEFAULT_CONFIG.interactions, toggles: { [id]: true } },
      }),
    );
    expect(file(forced, 'component')).toContain('this.openDialogRemoveDeviceDialog();');
  });

  it('reports a dialog that no action opens', () => {
    const r = run(
      actionsDesign(['Button/Export'], [['Dialog/Remove device', 'Remove device?']]),
      functional,
    );
    expect(rules(r)).toContain('LC-INT-007');
  });

  it('confirms a row action with the dialog about the same list', () => {
    const r = run(interactionFixtures['stock-manager']!(), functional);
    expect(file(r, 'component')).toContain('pendingDialogRemoveItemDialogStock');
  });
});

describe('filter state', () => {
  const functional = config('functional');

  it('makes the design reset button reset the search and filters', () => {
    const r = run(realWorldFixtures['equipment-dashboard']!(), functional);
    const html = file(r, 'template');
    const ts = file(r, 'component');
    expect(html).toMatch(
      /button-reset-filters"\s+type="button"\s+\(click\)="resetDeviceRowsFilters\(\)"/,
    );
    expect(html.match(/Reset filters/g)).toHaveLength(1);
    expect(ts).not.toContain('resetFiltersClicked');
    expect(ts).toContain(
      "this.updateDeviceRowsQuery({ search: '', page: 1, filters: { status: '' } });",
    );
    expect(file(r, 'spec')).toContain('should reset the search and filters of deviceRows');
  });

  it('resets the local query in the typed events mode too', () => {
    const r = run(realWorldFixtures['equipment-dashboard']!(), config('events'));
    expect(file(r, 'template')).toContain('(click)="resetDeviceRowsFilters()"');
    expect(file(r, 'template')).toContain('[value]="deviceRowsActiveQuery().search"');
  });

  it('keeps the design label for an enabled "All" choice', () => {
    const r = run(realWorldFixtures['equipment-dashboard']!(), functional);
    expect(file(r, 'template')).toMatch(
      /<option value="" \[selected\]="deviceRowsActiveQuery\(\)\.filters\.status === ''">\s+All statuses\s+<\/option>/,
    );
    const p = run(realWorldFixtures['equipment-dashboard']!());
    expect(file(p, 'template')).toMatch(/<option value="" selected>All statuses<\/option>/);
    expect(file(p, 'template')).not.toMatch(/<option value="" disabled[^>]*>All statuses/);
  });

  it('drops a selected value that the rows no longer contain', () => {
    const r = run(realWorldFixtures['equipment-dashboard']!(), functional);
    const ts = file(r, 'component');
    expect(ts).toContain(
      "const status = this.deviceRowsStatusOptions().includes(current.filters.status) ? current.filters.status : '';",
    );
    expect(file(r, 'spec')).toContain(
      'should drop a status filter that the deviceRows no longer contain',
    );
  });

  it('offers the values found in the list instead of a lone placeholder', () => {
    const r = run(realWorldFixtures['equipment-dashboard']!());
    const html = file(r, 'template');
    expect(html).toContain('<option value="Maintenance">Maintenance</option>');
    expect(html).toContain('<option value="Offline">Offline</option>');
    expect(rules(r)).toContain('LC-SEM-006');
    expect(rules(r)).not.toContain('LC-SEM-004');
  });
});

describe('valid HTML structure', () => {
  it('never puts block content inside a paragraph or heading', () => {
    for (const name of Object.keys(realWorldFixtures))
      for (const mode of ['presentation', 'events', 'functional'] as const) {
        const html = file(run(realWorldFixtures[name]!(), config(mode)), 'template');
        expect(html, `${name} ${mode}`).not.toMatch(
          /<p\b[^>]*>\s*<(div|header|nav|section|ul|p|h\d)\b/,
        );
        expect(html, `${name} ${mode}`).not.toMatch(/<h\d\b[^>]*>\s*<(div|p|ul)\b/);
      }
  });
});

describe('multiple instances on one page', () => {
  const designs = { ...interactionFixtures, ...realWorldFixtures };
  it('binds every generated id to a per-instance value and points references at it', () => {
    let checked = 0;
    for (const name of Object.keys(designs))
      for (const mode of ['presentation', 'events', 'functional'] as const) {
        const r = run(designs[name]!(), config(mode));
        const html = file(r, 'template');
        const ts = file(r, 'component');
        // No fixed id or id reference outside repeated rows.
        expect(html, `${name} ${mode}`).not.toMatch(
          /\s(id|for|aria-(labelledby|describedby|controls))="/,
        );
        const keys = [...html.matchAll(/="domIds\.(\w+)"/g)].map((m) => m[1] as string);
        for (const k of keys)
          expect(ts, `${name} ${mode} ${k}`).toMatch(new RegExp(`\\n\\s+${k}: `));
        if (keys.length) {
          checked += 1;
          expect(ts).toContain('private readonly instanceId = String((nextInstanceId += 1));');
          expect(ts.match(/let nextInstanceId = 0;/g)).toHaveLength(1);
          expect(file(r, 'spec')).toContain('should give every instance its own element ids');
          // Specs find elements by the id prefix, never by the exact id of the first instance.
          expect(file(r, 'spec'), `${name} ${mode}`).not.toMatch(/['"`]#[a-z][a-z0-9-]*['"`]/);
        }
      }
    expect(checked).toBeGreaterThan(10);
  });

  it('keeps each id distinct from a longer id that starts with it', () => {
    const r = run(designs['validated-form']!(), config('functional'));
    const ts = file(r, 'component');
    const values = [...ts.matchAll(/: '([a-z0-9-]+)--' \+ this\.instanceId/g)].map((m) => m[1]!);
    expect(values.length).toBeGreaterThan(1);
    for (const a of values)
      for (const b of values) if (a !== b) expect(`${b}--`.startsWith(`${a}--`)).toBe(false);
  });
});

/** Declarations of the first rule whose selector list names `cls` (exactly). */
function ruleFor(css: string, cls: string): string {
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (m[1] as string).split(',').map((x) => x.trim());
    if (selectors.includes(`.${cls}`)) return m[2] as string;
  }
  throw new Error(`no rule for .${cls}`);
}

describe('responsive output', () => {
  const fluid = (mode: Mode = 'functional') =>
    config(mode, { responsive: 'fluid', styleFormat: 'css' });
  const css = (r: GenerationResult) => file(r, 'style');

  it('keeps fixed sizes when fixed is selected (fixture snapshots pin the exact output)', () => {
    for (const name of Object.keys(realWorldFixtures)) {
      const fixed = css(run(realWorldFixtures[name]!(), config('functional')));
      expect(fixed, name).not.toMatch(
        /overflow-wrap|calc\(100v|flex: 0 1 |aspect-ratio|width: 100%/,
      );
    }
    const r = run(
      realWorldFixtures['equipment-dashboard']!(),
      config('functional', { styleFormat: 'css' }),
    );
    expect(ruleFor(css(r), 'equipment-dashboard')).toContain('width: 800px;');
    expect(ruleFor(css(r), 'equipment-dashboard__row-header')).toMatch(/\n\s+height: 44px;/);
    expect(ruleFor(css(r), 'equipment-dashboard__device-id')).toMatch(/\n\s+height: 44px;/);
    expect(ruleFor(css(r), 'equipment-dashboard__device-id-2')).toContain('white-space: nowrap;');
  });

  it('lets blocks shrink below their design width, which stays the upper bound', () => {
    const r = run(realWorldFixtures['validated-form']!(), fluid());
    const root = ruleFor(css(r), 'form-register-device');
    expect(root).toContain('width: 100%;');
    expect(root).toContain('max-width: 420px;');
    expect(root).toContain('min-height: 520px;');
    expect(root).not.toMatch(/\sheight: 520px/);
    const field = ruleFor(css(r), 'form-register-device__container');
    expect(field).toContain('width: 100%;');
    expect(field).toContain('max-width: 372px;');
  });

  it('wraps toolbars and lets wide items in a row shrink, but never squeezes small ones', () => {
    const r = run(realWorldFixtures['validated-form']!(), fluid());
    expect(ruleFor(css(r), 'form-register-device__actions')).toContain('flex-wrap: wrap;');
    expect(ruleFor(css(r), 'form-register-device__button-register')).toContain('flex: 0 1 120px;');
    expect(ruleFor(css(r), 'form-register-device__button-reset')).toContain('width: 96px;');
  });

  it('scrolls tables horizontally and keeps their column widths, while long values wrap', () => {
    const r = run(realWorldFixtures['equipment-dashboard']!(), fluid());
    const table = ruleFor(css(r), 'equipment-dashboard__table-equipment');
    expect(table).toContain('overflow-x: auto;');
    expect(table).toContain('max-width: 760px;');
    const row = ruleFor(css(r), 'equipment-dashboard__row-header');
    expect(row).toContain('width: 760px;');
    expect(row).not.toContain('flex-wrap');
    const cell = ruleFor(css(r), 'equipment-dashboard__device-id');
    expect(cell).toContain('width: 120px;');
    expect(cell).toContain('min-height: 44px;');
    const text = ruleFor(css(r), 'equipment-dashboard__device-id-2');
    expect(text).toContain('overflow-wrap: anywhere;');
    expect(text).not.toContain('nowrap');
  });

  it('keeps dialogs inside a small screen and scrolls their content', () => {
    const r = run(realWorldFixtures['equipment-dashboard']!(), fluid());
    const dialog = ruleFor(css(r), 'equipment-dashboard__dialog-remove-device');
    expect(dialog).toMatch(/max-width: min\(\d+px, calc\(100vw - 2rem\)\);/);
    expect(dialog).toContain('max-height: calc(100vh - 2rem);');
    expect(dialog).toContain('overflow: auto;');
  });

  it('keeps the aspect ratio of images that shrink', () => {
    resetIds();
    const design = doc(
      node('Article', 'board', { w: 640, h: 400, layout: flex({ direction: 'column' }) }, [
        node('Photo', 'image', { w: 600, h: 300 }),
        text('Caption', 'A caption', { w: 600 }),
      ]),
    );
    const out = css(run(design, fluid('presentation')));
    expect(out).toMatch(
      /width: 100%;\s+max-width: 600px;\s+height: auto;\s+aspect-ratio: 600 \/ 300;/,
    );
  });
});

describe('long values and unusual names', () => {
  it('generates safe names and literal text from unusual layer names and values', () => {
    for (const mode of ['presentation', 'events', 'functional'] as const) {
      const r = run(realWorldFixtures['long-values']!(), config(mode));
      const ts = file(r, 'component');
      const html = file(r, 'template');
      expect(ts).toContain('export class ResumeAssetsV22026Component');
      expect(ts).toMatch(/readonly classValue: string;/);
      expect(ts).toMatch(/readonly constructorValue: string;/);
      expect(ts).not.toMatch(/readonly (class|constructor): /);
      expect(ts).toContain("'SN-0000000000000000000000000000000000001'");
      expect(ts).toContain("'O\\'Brien & Sons'");
      expect(html).toContain('Assets &amp; &quot;tools&quot; &lt;beta&gt;');
      expect(html).not.toContain('<beta>');
    }
  });

  it('opens the delete confirmation from "Delete asset" only, never from "Add asset"', () => {
    const r = run(realWorldFixtures['long-values']!(), config('functional'));
    const html = file(r, 'template');
    expect(html).toMatch(/\(click\)="addAssetClicked\.emit\(\)"/);
    expect(html).toMatch(/\(click\)="onDeleteAssetClicked\(\)"/);
    expect(file(r, 'component')).toMatch(
      /onDeleteAssetClicked\(\): void \{\n(?:\s+this\.pending\w+\.set\(this\.[^\n]*\n)?\s+this\.pending\w+\.set\('deleteAssetClicked'\);/,
    );
  });
});
