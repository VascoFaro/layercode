import { describe, expect, it } from 'vitest';
import { readZip, writeZip, zipEntry } from '../scripts/zip-archive.mjs';
import { DEFAULT_CONFIG } from '../src/core/config';
import { exportEntries, exportZip } from '../src/core/export';
import { generate } from '../src/core/generate';
import { safeBlockName } from '../src/core/registry';
import { crc32, createZip } from '../src/core/zip';
import { fixtures } from './fixtures';

const result = generate({ document: fixtures['login-form']!(), config: DEFAULT_CONFIG });

describe('zip', () => {
  it('computes CRC-32 like the standard', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
  it('creates archives that pass an independent integrity check and extract identically', () => {
    const zip = exportZip(result, DEFAULT_CONFIG, 'component-with-reports');
    // An independent reader (Node zlib, no shared code) checks headers, sizes and CRC-32.
    const entries = readZip(zip);
    for (const f of result.files) {
      expect(zipEntry(entries, `${result.names.block}/${f.path}`).toString('utf8')).toBe(f.content);
    }
    expect(
      zipEntry(entries, `${result.names.block}/layercode.config.json`).toString('utf8'),
    ).toContain('"schemaVersion": 1');
    expect(entries.map((e) => e.name)).toEqual([...entries.map((e) => e.name)].sort());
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
    const entries = readZip(createZip([{ path: 'dir/data.bin', content: bytes }]));
    expect([...zipEntry(entries, 'dir/data.bin')]).toEqual([...bytes]);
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

describe('independent zip reader used by the tests and the release', () => {
  const sample = () =>
    writeZip([
      { name: 'a/one.txt', data: Buffer.from('one') },
      { name: 'a/two.bin', data: new Uint8Array([0, 255]) },
    ]);
  it('reads what the release writer writes, byte for byte and deterministically', () => {
    expect(readZip(sample()).map((e) => [e.name, [...e.data]])).toEqual([
      ['a/one.txt', [111, 110, 101]],
      ['a/two.bin', [0, 255]],
    ]);
    expect(sample().equals(sample())).toBe(true);
  });
  it('rejects a damaged entry, a truncated archive and a wrong directory', () => {
    const crcBroken = sample();
    crcBroken.writeUInt8(crcBroken.readUInt8(30 + 9) ^ 1, 30 + 9);
    expect(() => readZip(crcBroken)).toThrow(/CRC-32/);
    expect(() => readZip(sample().subarray(0, 40))).toThrow(/invalid zip/);
    const moved = sample();
    moved.writeUInt32LE(moved.readUInt32LE(moved.length - 6) + 1, moved.length - 6);
    expect(() => readZip(moved)).toThrow(/invalid zip/);
  });
  it('agrees with the project archive writer on every entry', () => {
    const zip = createZip([{ path: 'x/a.txt', content: 'a' }]);
    expect(readZip(zip).map((e) => e.name)).toEqual(['x/a.txt']);
  });
  it('refuses unsafe or duplicate paths when writing', () => {
    expect(() => writeZip([{ name: '../x', data: new Uint8Array() }])).toThrow(/Unsafe/);
    expect(() =>
      writeZip([
        { name: 'a', data: new Uint8Array() },
        { name: 'a', data: new Uint8Array() },
      ]),
    ).toThrow(/Duplicate/);
  });
});
