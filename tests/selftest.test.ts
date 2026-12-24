import { describe, expect, it } from 'vitest';
import { profileConfig } from '../src/core/config';
import { exportZip } from '../src/core/export';
import { generate } from '../src/core/generate';
import { runSelfTest, verifyZip } from '../src/core/selftest';
import { sampleDocument } from '../src/ui/sample';
import { buildReport } from '../src/ui/diagnostics-panel';
import { DEFAULT_CONFIG } from '../src/core/config';
import { fixtures } from './fixtures';

describe('self-test', () => {
  it('passes on the built-in synthetic document and runs every check', () => {
    const r = runSelfTest(sampleDocument());
    expect(r.checks.filter((c) => !c.ok)).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.checks.map((c) => c.name)).toEqual([
      'Schema and version',
      'Config round trip',
      'Generation: ngmodule',
      'Generation: standalone',
      'Generation: minimal',
      'Export and ZIP integrity',
    ]);
  });

  it('passes on every synthetic fixture', () => {
    for (const [name, make] of Object.entries(fixtures)) {
      const r = runSelfTest(make());
      expect(
        r.checks.filter((c) => !c.ok),
        name,
      ).toEqual([]);
    }
  });

  it('reports a schema mismatch as a failure instead of throwing', () => {
    const doc = { ...sampleDocument(), version: 99 } as never;
    const r = runSelfTest(doc);
    expect(r.ok).toBe(false);
    expect(r.checks[0]?.ok).toBe(false);
  });
});

describe('verifyZip', () => {
  const config = profileConfig('ngmodule');
  const zip = exportZip(generate({ document: sampleDocument(), config }), config, 'component');

  it('accepts an untouched archive', () => {
    const r = verifyZip(zip);
    expect(r.problems).toEqual([]);
    expect(r.entries).toBeGreaterThan(3);
  });

  it('detects a flipped payload byte through the CRC', () => {
    const bad = zip.slice();
    // First local header: 30 fixed bytes, then name and extra field, then the payload.
    const nameLen = (bad[26] as number) | ((bad[27] as number) << 8);
    const extraLen = (bad[28] as number) | ((bad[29] as number) << 8);
    const payload = 30 + nameLen + extraLen;
    bad[payload] = (bad[payload] as number) ^ 0xff;
    expect(verifyZip(bad).problems.join(' ')).toMatch(/CRC mismatch/);
  });

  it('detects a truncated archive', () => {
    expect(verifyZip(zip.slice(0, zip.length - 30)).problems.length).toBeGreaterThan(0);
  });
});

describe('diagnostic report', () => {
  const deps = {
    getConfig: () => DEFAULT_CONFIG,
    connected: () => true,
    copy: async () => true,
    download: () => 'started' as const,
  };

  it('contains versions and capability flags but no design or endpoint data', () => {
    // jsdom-free: capability probing needs window, so provide the minimum.
    const g = globalThis as unknown as { window?: unknown };
    g.window = { top: {} };
    try {
      const text = JSON.stringify(buildReport(deps));
      expect(text).toContain('declaredPermissions');
      expect(text).toContain('"configValid":true');
      expect(text).not.toMatch(/https?:\/\//);
      expect(text).not.toContain('Login');
    } finally {
      delete g.window;
    }
  });
});
