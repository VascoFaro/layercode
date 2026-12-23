import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../src/core/config';
import { exportEntries, exportZip } from '../src/core/export';
import { generate } from '../src/core/generate';
import { safeBlockName } from '../src/core/registry';
import { crc32, createZip } from '../src/core/zip';
import { fixtures } from './fixtures';

const result = generate({ document: fixtures['login-form']!(), config: DEFAULT_CONFIG });

function withZip<T>(bytes: Uint8Array, fn: (path: string, dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'lc-zip-'));
  try {
    const p = join(dir, 'a.zip');
    writeFileSync(p, bytes);
    return fn(p, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('zip', () => {
  it('computes CRC-32 like the standard', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
  it('creates archives that pass an independent integrity check and extract identically', () => {
    const zip = exportZip(result, DEFAULT_CONFIG, 'component-with-reports');
    withZip(zip, (p, dir) => {
      expect(execFileSync('unzip', ['-tq', p]).toString()).toMatch(/No errors detected/);
      execFileSync('unzip', ['-qq', p, '-d', join(dir, 'out')]);
      for (const f of result.files) {
        expect(readFileSync(join(dir, 'out', result.names.block, f.path), 'utf8')).toBe(f.content);
      }
      expect(
        readFileSync(join(dir, 'out', result.names.block, 'layercode.config.json'), 'utf8'),
      ).toContain('"schemaVersion": 1');
    });
  });
  it('is deterministic and order independent', () => {
    const a = createZip([
      { path: 'b/x.txt', content: '1' },
      { path: 'a/y.txt', content: '2' },
    ]);
    const b = createZip([
      { path: 'a/y.txt', content: '2' },
      { path: 'b/x.txt', content: '1' },
    ]);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    expect(
      Buffer.from(exportZip(result, DEFAULT_CONFIG, 'component')).equals(
        Buffer.from(exportZip(result, DEFAULT_CONFIG, 'component')),
      ),
    ).toBe(true);
  });
  it('stores binary content and non-ASCII names safely', () => {
    const bytes = new Uint8Array([0, 1, 2, 255]);
    withZip(createZip([{ path: 'dir/data.bin', content: bytes }]), (p, dir) => {
      execFileSync('unzip', ['-qq', p, '-d', join(dir, 'o')]);
      expect([...readFileSync(join(dir, 'o', 'dir', 'data.bin'))]).toEqual([...bytes]);
    });
  });
  it.each(['../evil.txt', '/abs.txt', 'a/../b.txt', 'a\\b.txt', '', 'a//b.txt', '.hidden'])(
    'rejects unsafe path %j',
    (path) => {
      expect(() => createZip([{ path, content: 'x' }])).toThrow(/Unsafe/);
    },
  );
  it.each(['con', 'NUL.txt', 'a/com1.ts', 'lpt9', 'name.'])(
    'rejects a name Windows cannot create: %j',
    (path) => {
      expect(() => createZip([{ path, content: 'x' }])).toThrow(/Unsafe/);
    },
  );
  it('treats paths differing only in case as duplicates', () => {
    expect(() =>
      createZip([
        { path: 'a/Readme.md', content: '1' },
        { path: 'a/README.md', content: '2' },
      ]),
    ).toThrow(/Duplicate/);
  });
  it('renames a block that would be a Windows device name', () => {
    expect(safeBlockName('Con')).toBe('con-block');
    expect(safeBlockName('Console')).toBe('console');
  });
  it('rejects executable file types, duplicates and oversized archives', () => {
    expect(() => createZip([{ path: 'a/run.sh', content: '#!/bin/sh' }])).toThrow(/Executable/);
    expect(() => createZip([{ path: 'a/x.js', content: '' }])).toThrow(/Executable/);
    expect(() =>
      createZip([
        { path: 'a.txt', content: '1' },
        { path: 'a.txt', content: '2' },
      ]),
    ).toThrow(/Duplicate/);
    expect(() =>
      createZip(Array.from({ length: 501 }, (_, i) => ({ path: `f${i}.txt`, content: '' }))),
    ).toThrow(/Too many/);
    expect(() =>
      createZip([{ path: 'big.bin', content: new Uint8Array(33 * 1024 * 1024) }]),
    ).toThrow(/too large/);
  });
  it('places everything under a single component folder', () => {
    const entries = exportEntries(result, DEFAULT_CONFIG, 'component');
    expect(entries.every((e) => e.path.startsWith(`${result.names.block}/`))).toBe(true);
    expect(entries.map((e) => e.path)).not.toContain(`${result.names.block}/quality-report.md`);
    expect(
      exportEntries(result, DEFAULT_CONFIG, 'component-with-reports').map((e) => e.path),
    ).toEqual(expect.arrayContaining([`${result.names.block}/quality-report.json`]));
  });
});
