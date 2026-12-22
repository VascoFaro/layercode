import { CONFIG_SCHEMA_VERSION, type GeneratorConfig } from './config';
import type { GeneratedFile } from './generate';
import { cmp } from './contract';
import { sha256Hex } from './sha256';

export const GENERATOR_NAME = 'layercode';
/** Kept in step with package.json by a unit test. */
export const GENERATOR_VERSION = '0.1.0-rc.3';
export const MANIFEST_FILE = 'layercode.manifest.json';
export const MANIFEST_SCHEMA = 1;

export interface Manifest {
  schema: typeof MANIFEST_SCHEMA;
  generator: { name: string; version: string };
  configSchemaVersion: number;
  profile: string;
  architecture: string;
  angularMajor: number;
  /** SHA-256 of the exported configuration file contents, when one is exported alongside. */
  configSha256?: string;
  files: { path: string; role: string; sha256: string; bytes: number }[];
}

/**
 * Describes what was generated so a later regeneration can tell untouched files from files a
 * developer edited. There are no timestamps: identical input yields an identical manifest.
 */
export function buildManifest(
  files: readonly GeneratedFile[],
  config: GeneratorConfig,
  configText?: string,
): Manifest {
  return {
    schema: MANIFEST_SCHEMA,
    generator: { name: GENERATOR_NAME, version: GENERATOR_VERSION },
    configSchemaVersion: CONFIG_SCHEMA_VERSION,
    profile: config.profile,
    architecture: config.architecture,
    angularMajor: config.angularMajor,
    ...(configText === undefined ? {} : { configSha256: sha256Hex(configText) }),
    files: [...files]
      .sort((a, b) => cmp(a.path, b.path))
      .map((f) => ({
        path: f.path,
        role: f.role,
        sha256: sha256Hex(f.content),
        bytes: new TextEncoder().encode(f.content).length,
      })),
  };
}

export function manifestJson(m: Manifest): string {
  return `${JSON.stringify(m, null, 2)}\n`;
}

export type FileState = 'unchanged' | 'modified' | 'missing' | 'new';

/** Compares a manifest with the current content of files (path → text) found in a project. */
export function compareWithManifest(
  manifest: Manifest,
  current: ReadonlyMap<string, string>,
): { path: string; state: FileState }[] {
  const known = new Set(manifest.files.map((f) => f.path));
  const out: { path: string; state: FileState }[] = manifest.files.map((f) => {
    const text = current.get(f.path);
    const state: FileState =
      text === undefined ? 'missing' : sha256Hex(text) === f.sha256 ? 'unchanged' : 'modified';
    return { path: f.path, state };
  });
  for (const p of [...current.keys()].sort())
    if (!known.has(p)) out.push({ path: p, state: 'new' });
  return out;
}
