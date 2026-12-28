import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, type GeneratorConfig } from '../src/core/config';
import { generate, type GenerationResult } from '../src/core/generate';
import type { IRDocument, IRNode } from '../src/core/ir';
import { doc, flex, node, pad, resetIds, text } from './builders';
import { boundConfig } from './bound';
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
