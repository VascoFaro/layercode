// Builds a release candidate package under release/: plugin zip, source archive, SBOMs, checksums, manifest.
// It never publishes anything.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rel = join(root, 'release');
const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { cwd: root, stdio: 'pipe', ...opts });
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const name = `layercode-${pkg.version}`;

rmSync(rel, { recursive: true, force: true });
mkdirSync(rel, { recursive: true });
run('node', ['scripts/build.mjs']);
run('node', ['scripts/verify-dist.mjs']);

// Plugin package: deterministic stored zip of dist/.
const tmp = join(root, 'coverage', 'zip-entry.mjs');
mkdirSync(dirname(tmp), { recursive: true });
await build({
  entryPoints: [join(root, 'src/core/zip.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: tmp,
  logLevel: 'error',
});
const { createZip } = await import(pathToFileURL(tmp).href);
const entries = readdirSync(join(root, 'dist'))
  .sort()
  .map((f) => ({
    path: `${name}/${f}`,
    content: new Uint8Array(readFileSync(join(root, 'dist', f))),
  }));
writeFileSync(join(rel, `${name}-plugin.zip`), createZip(entries));

// Source archive of the committed tree (HEAD).
run('git', [
  'archive',
  '--format=tar.gz',
  `--prefix=${name}-src/`,
  '-o',
  join(rel, `${name}-source.tar.gz`),
  'HEAD',
]);

// SBOMs: runtime bundle has no runtime dependencies; the dev SBOM lists the build toolchain.
const sbom = (file, extra) =>
  writeFileSync(
    join(rel, file),
    run('npx', [
      'cyclonedx-npm',
      '--output-format',
      'JSON',
      '--spec-version',
      '1.5',
      '--output-reproducible',
      ...extra,
    ]),
  );
sbom(`${name}-sbom-runtime.cdx.json`, ['--omit', 'dev']);
sbom(`${name}-sbom-dev.cdx.json`, []);

// Checksums.
const lines = readdirSync(rel)
  .sort()
  .map(
    (f) =>
      `${createHash('sha256')
        .update(readFileSync(join(rel, f)))
        .digest('hex')}  ${f}`,
  );
writeFileSync(join(rel, 'SHA256SUMS'), lines.join('\n') + '\n');
console.log(lines.join('\n'));
