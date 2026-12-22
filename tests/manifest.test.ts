import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../src/core/config';
import { exportEntries } from '../src/core/export';
import { generate } from '../src/core/generate';
import {
  buildManifest,
  compareWithManifest,
  GENERATOR_VERSION,
  manifestJson,
} from '../src/core/manifest';
import { sha256Hex } from '../src/core/sha256';
import { fixtures } from './fixtures';

describe('sha256', () => {
  it('matches the platform implementation', () => {
    for (const text of [
      '',
      'abc',
      'a'.repeat(55),
      'a'.repeat(56),
      'a'.repeat(64),
      'héllo ✓ {{x}}'.repeat(50),
    ]) {
      expect(sha256Hex(text)).toBe(createHash('sha256').update(text).digest('hex'));
    }
  });
});

describe('generation manifest', () => {
  const result = generate({ document: fixtures['inventory-list']!(), config: DEFAULT_CONFIG });
  it('tracks the generator version in package.json', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
    expect(GENERATOR_VERSION).toBe(pkg.version);
  });
  it('is deterministic and hashes every file', () => {
    const a = manifestJson(buildManifest(result.files, DEFAULT_CONFIG, 'cfg'));
    const b = manifestJson(buildManifest(result.files, DEFAULT_CONFIG, 'cfg'));
    expect(a).toBe(b);
    const m = JSON.parse(a) as { files: { path: string; sha256: string }[] };
    expect(m.files.map((f) => f.path)).toEqual([...m.files.map((f) => f.path)].sort());
    expect(m.files).toHaveLength(result.files.length);
    expect(a).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
  });
  it('is part of the report export and detects edits', () => {
    const entries = exportEntries(result, DEFAULT_CONFIG, 'component-with-reports');
    const entry = entries.find((e) => e.path.endsWith('layercode.manifest.json'));
    expect(entry).toBeDefined();
    const m = buildManifest(result.files, DEFAULT_CONFIG);
    const current = new Map(result.files.map((f) => [f.path, f.content]));
    current.set(result.files[0]!.path, `${result.files[0]!.content}// edited`);
    current.set('extra.ts', 'x');
    current.delete(result.files[1]!.path);
    const states = Object.fromEntries(
      compareWithManifest(m, current).map((s) => [s.path, s.state]),
    );
    expect(states[result.files[0]!.path]).toBe('modified');
    expect(states[result.files[1]!.path]).toBe('missing');
    expect(states['extra.ts']).toBe('new');
  });
});
