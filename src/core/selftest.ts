import {
  DEFAULT_CONFIG,
  parseConfig,
  profileConfig,
  serializeConfig,
  type ProfileName,
} from './config';
import { exportZip } from './export';
import { generate } from './generate';
import type { IRDocument } from './ir';
import { IR_VERSION } from './ir';
import { GENERATOR_VERSION, MANIFEST_SCHEMA } from './manifest';
import { crc32 } from './zip';

/**
 * Offline self-test on caller-supplied synthetic data. It performs no input/output of any kind
 * (no network, no storage, no timers): it only runs the pure generator and inspects the results.
 * A passing self-test says nothing about network isolation.
 */
export interface SelfTestCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export interface SelfTestResult {
  ok: boolean;
  checks: SelfTestCheck[];
}

const PROFILES: ProfileName[] = ['ngmodule', 'standalone', 'minimal'];

const u32 = (b: Uint8Array, o: number): number =>
  ((b[o] ?? 0) | ((b[o + 1] ?? 0) << 8) | ((b[o + 2] ?? 0) << 16) | ((b[o + 3] ?? 0) << 24)) >>> 0;
const u16 = (b: Uint8Array, o: number): number => (b[o] ?? 0) | ((b[o + 1] ?? 0) << 8);

/** Walks a stored-method ZIP, verifies the CRC-32 of every entry and returns the entry count. */
export function verifyZip(zip: Uint8Array): { entries: number; problems: string[] } {
  const problems: string[] = [];
  let offset = 0;
  let entries = 0;
  while (offset + 30 <= zip.length && u32(zip, offset) === 0x04034b50) {
    const method = u16(zip, offset + 8);
    const crc = u32(zip, offset + 14);
    const size = u32(zip, offset + 18);
    const nameLen = u16(zip, offset + 26);
    const extraLen = u16(zip, offset + 28);
    const start = offset + 30 + nameLen + extraLen;
    const name = new TextDecoder().decode(zip.subarray(offset + 30, offset + 30 + nameLen));
    if (method !== 0) problems.push(`${name}: unexpected compression method`);
    if (start + size > zip.length) {
      problems.push(`${name}: truncated`);
      break;
    }
    if (crc32(zip.subarray(start, start + size)) !== crc) problems.push(`${name}: CRC mismatch`);
    entries += 1;
    offset = start + size;
  }
  if (u32(zip, offset) !== 0x02014b50) problems.push('central directory not found');
  const end = zip.length - 22;
  if (end < 0 || u32(zip, end) !== 0x06054b50) problems.push('end of central directory missing');
  else if (u16(zip, end + 10) !== entries)
    problems.push('entry count does not match the directory');
  return { entries, problems };
}

export function runSelfTest(document: IRDocument): SelfTestResult {
  const checks: SelfTestCheck[] = [];
  const run = (name: string, fn: () => string): void => {
    try {
      checks.push({ name, ok: true, detail: fn() });
    } catch (error) {
      checks.push({
        name,
        ok: false,
        detail: error instanceof Error ? error.message : String(error),
      });
    }
  };
  const need = (cond: boolean, message: string): void => {
    if (!cond) throw new Error(message);
  };

  run('Schema and version', () => {
    need(document.version === IR_VERSION, 'unexpected IR version');
    return `IR schema ${IR_VERSION}, manifest schema ${MANIFEST_SCHEMA}, generator ${GENERATOR_VERSION}`;
  });

  run('Config round trip', () => {
    const text = serializeConfig(DEFAULT_CONFIG);
    const parsed = parseConfig(JSON.parse(text) as unknown);
    need(parsed.errors.length === 0, `parse errors: ${parsed.errors.join('; ')}`);
    need(serializeConfig(parsed.config) === text, 'serialisation is not stable');
    return `${text.length} bytes`;
  });

  for (const profile of PROFILES) {
    run(`Generation: ${profile}`, () => {
      const config = profileConfig(profile);
      const a = generate({ document, config });
      const b = generate({ document, config });
      need(a.files.length > 0, 'no files generated');
      need(JSON.stringify(a.files) === JSON.stringify(b.files), 'output differs between runs');
      return `${a.files.length} files, identical on repeat`;
    });
  }

  run('Export and ZIP integrity', () => {
    const config = profileConfig('ngmodule');
    const result = generate({ document, config });
    const zip = exportZip(result, config, 'component-with-reports');
    const again = exportZip(generate({ document, config }), config, 'component-with-reports');
    const check = verifyZip(zip);
    need(check.problems.length === 0, check.problems.join('; '));
    need(
      zip.length === again.length && zip.every((v, i) => v === again[i]),
      'archive bytes differ',
    );
    return `${check.entries} entries, ${zip.length} bytes, CRC verified, reproducible`;
  });

  return { ok: checks.every((c) => c.ok), checks };
}
