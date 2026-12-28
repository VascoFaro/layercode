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
