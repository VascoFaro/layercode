import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../src/core/config';
import { generate } from '../src/core/generate';
import { contrastRatio } from '../src/core/quality';
import { qualityReportJson, qualityReportMarkdown } from '../src/core/report';
import { sortFindings, dedupeFindings } from '../src/core/findings';
import { doc, flex, node, resetIds, text } from './builders';
import { fixtures } from './fixtures';

const rules = (d: ReturnType<typeof doc>, cfg = DEFAULT_CONFIG) =>
  generate({ document: d, config: cfg }).findings;
const ids = (d: ReturnType<typeof doc>, cfg = DEFAULT_CONFIG) => rules(d, cfg).map((f) => f.rule);

describe('quality rules', () => {
  it('computes WCAG contrast ratios', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 1);
    expect(contrastRatio('#777777', '#ffffff')).toBeLessThan(4.5);
    expect(contrastRatio('#fff', '#fff')).toBe(1);
  });
  it('reports low text contrast with a fix, only when a background is known', () => {
    resetIds();
    const bad = doc(
      node('Card', 'board', { w: 100, h: 40, fill: '#ffffff', layout: flex() }, [
        text('T', 'Hi', { color: '#cccccc' }),
      ]),
    );
    const f = rules(bad).find((x) => x.rule === 'LC-A11Y-005');
    expect(f?.severity).toBe('warning');
    expect(f?.fix).toBeTruthy();
    expect(f?.nodeId).toBeTruthy();
    const noBg = doc(
      node('Card', 'board', { w: 100, h: 40, layout: flex() }, [
        text('T', 'Hi', { color: '#cccccc' }),
      ]),
    );
    expect(ids(noBg)).not.toContain('LC-A11Y-005');
    const large = doc(
      node('Card', 'board', { w: 100, h: 40, fill: '#ffffff', layout: flex() }, [
        text('T', 'Hi', { color: '#888888', t: { size: 28 } }),
      ]),
    );
    expect(ids(large)).not.toContain('LC-A11Y-005');
  });
  it('can disable accessibility checks', () => {
    resetIds();
    const bad = doc(
      node('Card', 'board', { w: 100, h: 40, fill: '#ffffff', layout: flex() }, [
        text('T', 'Hi', { color: '#cccccc' }),
      ]),
    );
    expect(ids(bad, { ...DEFAULT_CONFIG, accessibilityChecks: false })).not.toContain(
      'LC-A11Y-005',
    );
  });
  it('flags heading level jumps and small targets', () => {
    resetIds();
    const h = (n: string, c: string) =>
      node(n, 'text', {
        w: 50,
        h: 20,
        text: {
          characters: c,
          grow: 'auto-width',
          typography: { family: 'A', size: 12, weight: 400, italic: false, align: 'left' },
        },
      });
    const d = doc(
      node('Page', 'board', { w: 100, h: 100, layout: flex({ direction: 'column' }) }, [
        h('Heading/H1', 'a'),
        h('Heading/H4', 'b'),
        node('Button/Tiny', 'board', { w: 16, h: 16, fill: '#111111', layout: flex() }, [
          text('l', 'x'),
        ]),
      ]),
    );
    expect(ids(d)).toEqual(expect.arrayContaining(['LC-A11Y-003', 'LC-A11Y-007']));
  });
  it('flags unnecessary wrappers and deep nesting', () => {
    resetIds();
    let inner = node('Leaf', 'board', { w: 10, h: 10, fill: '#111111' });
    for (let i = 0; i < 10; i += 1) inner = node(`G${i}`, 'group', { w: 10, h: 10 }, [inner]);
    const found = ids(doc(node('Root', 'board', { w: 10, h: 10 }, [inner])));
    expect(found).toContain('LC-STRUCT-001');
    expect(found).toContain('LC-STRUCT-002');
  });
  it('flags invalid HTML nesting and duplicate ids', () => {
    resetIds();
    const d = doc(
      node('Button/Primary', 'board', { w: 100, h: 40, fill: '#111111' }, [
        node('Section/Inner', 'board', { w: 10, h: 10 }),
        node('Button/Nested', 'board', { w: 10, h: 10 }, [text('t', 'x')]),
      ]),
    );
    const found = ids(d);
    expect(found).toContain('LC-HTML-001');
    expect(found).toContain('LC-HTML-003');
  });
  it('flags excessive absolute positioning', () => {
    resetIds();
    const kids = Array.from({ length: 6 }, (_, i) =>
      node(`P${i}`, 'rectangle', { x: i * 10, y: i * 10, w: 50, h: 50, fill: '#abcdef' }),
    );
    expect(ids(doc(node('Free', 'board', { w: 200, h: 200 }, kids)))).toContain('LC-CSS-002');
  });
  it('suggests fluid sizing for fixed screens and notes non-top-level screens', () => {
    expect(ids(fixtures['settings-page']!())).toContain('LC-RESP-001');
    const fluid = generate({
      document: fixtures['settings-page']!(),
      config: { ...DEFAULT_CONFIG, responsive: 'fluid' },
    });
    expect(fluid.findings.map((f) => f.rule)).not.toContain('LC-RESP-001');
    expect(ids(fixtures['simple-button']!(), { ...DEFAULT_CONFIG, mode: 'screen' })).toContain(
      'LC-MODE-001',
    );
  });
  it('suggests naming layers when many have default names', () => {
    resetIds();
    const kids = Array.from({ length: 4 }, (_, i) =>
      node(`Frame ${i}`, 'board', { y: i * 30, w: 50, h: 20, fill: '#eeeeee', layout: flex() }, [
        text('T', String(i)),
      ]),
    );
    expect(
      ids(
        doc(node('Root', 'board', { w: 100, h: 130, layout: flex({ direction: 'column' }) }, kids)),
      ),
    ).toContain('LC-NAME-001');
  });
  it('gives every finding an id, severity, message, fix and profile', () => {
    for (const name of Object.keys(fixtures)) {
      for (const f of rules(fixtures[name]!())) {
        expect(f.rule).toMatch(/^LC-[A-Z0-9]+-\d{3}$/);
        expect(['error', 'warning', 'suggestion', 'info']).toContain(f.severity);
        expect(f.message.length).toBeGreaterThan(5);
        expect(f.fix.length).toBeGreaterThan(5);
        expect(['all', 'ngmodule', 'standalone']).toContain(f.profile);
      }
    }
  });
  it('sorts by severity and removes duplicates', () => {
    const base = { fix: 'x', profile: 'all' as const };
    const list = [
      { rule: 'B', severity: 'info' as const, message: 'm', ...base },
      { rule: 'A', severity: 'error' as const, message: 'm', ...base },
      { rule: 'A', severity: 'error' as const, message: 'm', ...base },
    ];
    expect(sortFindings(dedupeFindings(list)).map((f) => f.rule)).toEqual(['A', 'B']);
  });
});

describe('quality reports', () => {
  const r = generate({ document: fixtures['unsupported-elements']!(), config: DEFAULT_CONFIG });
  it('renders JSON that states it is static analysis', () => {
    const json = JSON.parse(qualityReportJson(r)) as {
      note: string;
      counts: Record<string, number>;
      findings: unknown[];
    };
    expect(json.note).toMatch(/Static analysis only/);
    expect(json.findings.length).toBe(r.findings.length);
    expect(Object.values(json.counts).reduce((a, b) => a + b, 0)).toBe(r.findings.length);
  });
  it('renders Markdown with rule ids and fixes', () => {
    const md = qualityReportMarkdown(r);
    expect(md).toContain('LC-SHAPE-001');
    expect(md).toContain('- Fix:');
    expect(qualityReportMarkdown({ ...r, findings: [] })).toContain('No findings.');
  });
  it('neutralises untrusted element names in Markdown reports', () => {
    const f = r.findings[0]!;
    const md = qualityReportMarkdown({
      ...r,
      findings: [{ ...f, nodeName: 'x\n\n# Injected\n<img src=x onerror=1>' }],
    });
    expect(md).not.toMatch(/^# Injected/m);
    expect(md).not.toMatch(/(^|[^\\])<img/);
  });
});
