import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, type GeneratorConfig } from '../src/core/config';
import { generate, type GenerationResult } from '../src/core/generate';
import { realWorldFixtures } from './realworld-fixtures';

function config(mode: 'functional' | 'presentation' = 'functional'): GeneratorConfig {
  return {
    ...DEFAULT_CONFIG,
    interactions: { ...DEFAULT_CONFIG.interactions, mode },
  };
}

function run(name: string, mode: 'functional' | 'presentation' = 'functional'): GenerationResult {
  const make = (realWorldFixtures as Record<string, () => never>)[name];
  if (!make) throw new Error(`no fixture ${name}`);
  return generate({ document: make(), config: config(mode) });
}

const text = (r: GenerationResult, role: string): string =>
  r.files.find((f) => f.role === role)?.content ?? '';
const allFiles = (r: GenerationResult): string => r.files.map((f) => f.content).join('\n');

describe('collection identity and state', () => {
  const r = run('equipment-inventory');
  const ts = text(r, 'component');
  it('derives selection from the current data by the track key', () => {
    expect(ts).toMatch(/Key\(.*\): string \{\s*return String\(/);
    expect(ts).toContain('removedDeviceRows');
    expect(ts).toContain('setSelectedDeviceRows');
    expect(ts).not.toMatch(/\.includes\(device\)/);
  });
  it('emits the refresh regression specs', () => {
    const spec = r.files
      .filter((f) => f.path.endsWith('.spec.ts'))
      .map((f) => f.content)
      .join('\n');
    expect(spec).toContain('should keep the selected');
    expect(spec).toContain('should not remove');
    expect(spec).toContain('no longer contains');
  });
  it('reports a list without a unique identifier and falls back to references', () => {
    const rules = run('crud-interface').findings.map((f) => f.rule);
    expect(rules).toContain('LC-INT-009');
    expect(text(run('crud-interface'), 'component')).not.toContain('removedDeviceRows');
  });
});

describe('design pagination and counts', () => {
  const r = run('equipment-inventory');
  const html = text(r, 'template');
  const ts = text(r, 'component');
  it('binds the design pagination without generating a second one', () => {
    expect(html).not.toContain('aria-label="Pagination"');
    expect(html.match(/^\s*Previous\s*$/gm)?.length).toBe(1);
    expect(html.match(/^\s*Next\s*$/gm)?.length).toBe(1);
    expect(html).not.toContain('Page 1 of 1');
    expect(html).not.toContain('Showing 1–4 of 4 devices');
    expect(ts).toContain('hasNextDeviceRowsPage');
  });
  it('derives the overview counts and keeps ambiguous ones with a diagnostic', () => {
    expect(html).toContain('{{ totalDevicesCount() }}');
    expect(html).toContain('{{ onlineCount() }}');
    expect(html).toContain('{{ offlineCount() }}');
    expect(html).toContain('{{ maintenanceCount() }}');
    expect(html).toContain('Open alerts');
    expect(r.findings.map((f) => f.rule)).toContain('LC-INT-010');
  });
  it('keeps the design content in presentation mode', () => {
    const p = run('equipment-inventory', 'presentation');
    expect(allFiles(p)).toContain('Showing 1–4 of 4 devices');
    expect(allFiles(p)).not.toContain('totalDevicesCount');
  });
  it('is deterministic', () => {
    expect(allFiles(run('equipment-inventory'))).toBe(allFiles(r));
  });
});

describe('accessibility', () => {
  it('keeps design contrast as diagnostics and names the controls', () => {
    const r = run('equipment-inventory');
    expect(allFiles(r)).toMatch(/aria-label="/);
    expect(r.findings.every((f) => f.rule.length > 0)).toBe(true);
  });
});

describe('final hardening', () => {
  const inv = run('equipment-inventory');
  const component = text(inv, 'component');
  const spec = inv.files.find((f) => f.role === 'spec')?.content ?? '';
  it('reconciles selection when rows leave the data, announcing it only when something changed', () => {
    expect(component).toMatch(/effect\(\(\) => \{[\s\S]*untracked\(/);
    expect(component).toContain('if (kept.length !== keys.length)');
    expect(spec).toContain('should not select');
    expect(spec).toContain('again when the data brings them back');
  });
  it('never selects or removes rows with a missing or duplicate identifier', () => {
    expect(component).toContain('AmbiguousKeys');
    expect(component).toMatch(/if \(!this\.\w+Identifiable\(/);
    expect(spec).toContain('without a usable identifier');
  });
  it('confirms removal only for the rows selected when the dialog opened', () => {
    expect(component).toMatch(/pending\w+Removal/);
    expect(spec).toContain('selected when the dialog opened');
  });
  it('binds caption, value and description cards and keeps the description', () => {
    const r = run('kpi-two-lists');
    const html = text(r, 'template');
    expect(html).toContain('{{ onlineCount() }}');
    expect(html).toContain('{{ offlineCount() }}');
    expect(html).toContain('Reporting in the last hour');
    // "Total" is ambiguous with two lists: kept as designed, reported once.
    expect(html).not.toContain('totalDevicesCount');
    expect(r.findings.filter((f) => f.rule === 'LC-INT-010')).toHaveLength(1);
  });
  it('tells several generated pagers apart and tests each one', () => {
    const r = run('kpi-two-lists');
    const html = text(r, 'template');
    expect(html).toContain('aria-label="Pagination of device table rows"');
    expect(html).toContain('aria-label="Pagination of alert table rows"');
    const s = r.files.find((f) => f.role === 'spec')?.content ?? '';
    expect(s).toContain('Pagination of alert table rows');
  });
  it('handles unusual characters in a list without Auto Layout', () => {
    const r = run('plain-large-list');
    const out = allFiles(r);
    // Data stays inside quoted strings; the template only interpolates it.
    expect(text(r, 'component')).toContain(`name: 'R&D <Lab> "Unit"'`);
    expect(text(r, 'template')).not.toContain('<Lab>');
    expect(text(r, 'template')).not.toContain('{{ braces }}');
    expect(out).not.toContain('\u2028');
  });
});
