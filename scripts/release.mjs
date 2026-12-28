// Builds the release candidate package under release/: plugin, source, example app, docs and security-review archives, SBOMs, compat inventory, reproducibility record and SHA256SUMS.
// It never publishes anything.
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEPLOYMENT_DOCS_PATHS,
  REVIEW_LICENSE_FILES,
  REVIEW_TOP_LEVEL_FILES,
  SECURITY_REVIEW_DOCS,
  pluginZipEntries,
} from './package-contents.mjs';
import { readZip, writeZip, zipEntry } from './zip-archive.mjs';
import { packageBin } from './node-tools.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
/** Stored, sorted-as-given, fixed-time archive of files under `cwd` (no zip command needed). */
const zipFiles = (out, cwd, names) =>
  writeFileSync(out, writeZip(names.map((n) => ({ name: n, data: readFileSync(join(cwd, n)) }))));
const rel = join(root, 'release');
const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { cwd: root, stdio: 'pipe', ...opts });
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const name = `layercode-${pkg.version}`;

if (
  !process.env.LAYERCODE_ALLOW_DIRTY &&
  run('git', ['status', '--porcelain']).toString().trim() !== ''
) {
  console.error(
    'Refusing to build a release from a dirty working tree (set LAYERCODE_ALLOW_DIRTY=1 to override for a local trial).',
  );
  process.exit(1);
}

rmSync(rel, { recursive: true, force: true });
mkdirSync(rel, { recursive: true });
run('node', ['scripts/build.mjs']);
run('node', ['scripts/verify-dist.mjs']);

// Plugin package: staged copy with fixed mtimes, zipped in sorted order without extra attributes.
const stage = join(root, 'coverage', 'stage');
rmSync(stage, { recursive: true, force: true });
mkdirSync(join(stage, name), { recursive: true });
const distFiles = readdirSync(join(root, 'dist')).sort();
const files = pluginZipEntries(distFiles);
for (const f of files)
  copyFileSync(join(root, distFiles.includes(f) ? 'dist' : '.', f), join(stage, name, f));
for (const f of files) utimesSync(join(stage, name, f), 315532800, 315532800);
zipFiles(
  join(rel, `${name}-plugin.zip`),
  stage,
  files.map((f) => `${name}/${f}`),
);
// Read the archive back with the independent reader: entries, sizes, CRC-32 and the licence.
const pluginEntries = readZip(readFileSync(join(rel, `${name}-plugin.zip`)));
const zipped = pluginEntries.map((e) => e.name);
if (JSON.stringify(zipped) !== JSON.stringify(files.map((f) => `${name}/${f}`))) {
  console.error(`Plugin archive has unexpected entries: ${zipped.join(', ')}`);
  process.exit(1);
}
if (!zipEntry(pluginEntries, `${name}/LICENSE`).equals(readFileSync(join(root, 'LICENSE')))) {
  console.error('Plugin archive LICENSE differs from LICENSE.');
  process.exit(1);
}

// Source archive of the committed tree (HEAD).
run('git', [
  'archive',
  '--format=tar.gz',
  `--prefix=${name}-src/`,
  '-o',
  join(rel, `${name}-source.tar.gz`),
  'HEAD',
]);

// Complete source as a zip as well (git archive stamps every entry with the commit time: reproducible).
run('git', [
  'archive',
  '--format=zip',
  `--prefix=${name}-src/`,
  '-o',
  join(rel, `${name}-source.zip`),
  'HEAD',
]);

// Runnable example application (sources only, no node_modules or build output). Archiving a tree
// (not a commit) would stamp entries with the current time, so pin them to the commit time.
const commitTime = run('git', ['log', '-1', '--format=%cI', 'HEAD']).toString().trim();
run('git', [
  'archive',
  `--mtime=${commitTime}`,
  '--format=zip',
  `--prefix=${name}-example-app/`,
  '-o',
  join(rel, `${name}-example-app.zip`),
  'HEAD:examples/inventory-app',
]);

// Deployment and documentation pack.
run('git', [
  'archive',
  '--format=zip',
  `--prefix=${name}-docs/`,
  '-o',
  join(rel, `${name}-deployment-docs.zip`),
  'HEAD',
  ...DEPLOYMENT_DOCS_PATHS,
]);

// Example generated output (deterministic, produced by the generator itself).
const exampleOut = join(root, 'coverage', 'example-entry.mjs');
await build({
  entryPoints: [join(root, 'scripts/example-entry.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: exampleOut,
  logLevel: 'error',
});
const { exampleFiles } = await import(pathToFileURL(exampleOut).href);
const exStage = join(root, 'coverage', 'stage-example');
rmSync(exStage, { recursive: true, force: true });
mkdirSync(join(exStage, `${name}-example`), { recursive: true });
const exNames = [];
for (const f of exampleFiles()) {
  writeFileSync(join(exStage, `${name}-example`, f.path), f.content);
  utimesSync(join(exStage, `${name}-example`, f.path), 315532800, 315532800);
  exNames.push(`${name}-example/${f.path}`);
}
zipFiles(join(rel, `${name}-example-output.zip`), exStage, exNames.sort());

// Security review pack: the documents a reviewer needs, with fixed mtimes.
const secStage = join(root, 'coverage', 'stage-security');
rmSync(secStage, { recursive: true, force: true });
mkdirSync(join(secStage, `${name}-security-review`), { recursive: true });
const secDocs = SECURITY_REVIEW_DOCS;
const secNames = [];
for (const d of secDocs) {
  const target = join(secStage, `${name}-security-review`, d.split('/').pop());
  copyFileSync(join(root, d), target);
  utimesSync(target, 315532800, 315532800);
  secNames.push(`${name}-security-review/${d.split('/').pop()}`);
}
zipFiles(join(rel, `${name}-security-review.zip`), secStage, secNames.sort());

// SBOMs: runtime bundle has no runtime dependencies; the dev SBOM lists the build toolchain.
const sbom = (file, extra) =>
  writeFileSync(
    join(rel, file),
    run(process.execPath, [
      packageBin(root, '@cyclonedx/cyclonedx-npm', 'cyclonedx-npm'),
      '--output-format',
      'JSON',
      '--spec-version',
      '1.5',
      '--output-reproducible',
      ...extra,
    ]),
  );
sbom(`${name}-sbom-runtime.cdx.json`, ['--omit', 'dev']);
sbom(`${name}-sbom-build-environment.cdx.json`, []);
// Both SBOMs must record LayerCode's own licence (MIT, read by cyclonedx-npm from package.json).
for (const file of [`${name}-sbom-runtime.cdx.json`, `${name}-sbom-build-environment.cdx.json`]) {
  const doc = JSON.parse(readFileSync(join(rel, file), 'utf8'));
  const ids = (doc.metadata?.component?.licenses ?? []).map((l) => l.license?.id ?? l.expression);
  if (!ids.includes('MIT')) {
    console.error(`${file}: root component does not record the MIT licence`);
    process.exit(1);
  }
}

// Inventory of the test-only compatibility environments and the example application (never shipped
// inside the plugin): name, version and integrity of every locked package.
const inventory = {};
for (const dir of ['compat/angular', 'compat/angular-current', 'examples/inventory-app']) {
  const lock = JSON.parse(readFileSync(join(root, dir, 'package-lock.json'), 'utf8'));
  inventory[dir] = Object.entries(lock.packages)
    .filter(([key]) => key !== '')
    .map(([key, m]) => ({
      name: key.replace(/^.*node_modules\//, ''),
      version: m.version,
      license: typeof m.license === 'string' ? m.license : null,
      integrity: m.integrity ?? null,
      dev: m.dev === true,
    }))
    .sort((a, b) => (a.name + a.version < b.name + b.version ? -1 : 1));
}
writeFileSync(
  join(rel, `${name}-compat-inventory.json`),
  JSON.stringify(inventory, null, 2) + '\n',
);

// Reproducibility: an independent clean build must match this tree's dist/ byte for byte.
if (!process.env.LAYERCODE_SKIP_REPRO) {
  const repro = run('node', ['scripts/repro-check.mjs']).toString();
  writeFileSync(join(rel, `${name}-reproducibility.txt`), repro);
}

// Consolidated review package: one folder a reviewer can read offline, zipped with fixed mtimes.
const reviewStage = join(root, 'coverage', 'stage-review');
rmSync(reviewStage, { recursive: true, force: true });
const review = join(reviewStage, 'LayerCode-Review');
const commit = run('git', ['rev-parse', 'HEAD']).toString().trim();
const put = (dir, src, as) => {
  mkdirSync(join(review, dir), { recursive: true });
  copyFileSync(src, join(review, dir, as ?? src.split('/').pop()));
};
put('runtime', join(rel, `${name}-plugin.zip`));
put('source', join(rel, `${name}-source.zip`));
put('source', join(rel, `${name}-example-app.zip`));
for (const d of readdirSync(join(root, 'docs')).filter((f) => f.endsWith('.md')))
  put('documentation', join(root, 'docs', d));
for (const f of ['README.md', 'CHANGELOG.md', 'ROADMAP.md']) put('documentation', join(root, f));
for (const f of [
  'SECURITY.md',
  'docs/security-review-summary.md',
  'docs/security-model.md',
  'docs/threat-model.md',
  'docs/dependency-policy.md',
  'docs/offline-verification.md',
])
  put('security', join(root, f));
for (const f of REVIEW_LICENSE_FILES) put('licenses', join(root, f));
for (const f of REVIEW_TOP_LEVEL_FILES) put('.', join(root, f));
put('sbom', join(rel, `${name}-sbom-runtime.cdx.json`));
put('sbom', join(rel, `${name}-sbom-build-environment.cdx.json`));
put('sbom', join(rel, `${name}-compat-inventory.json`));
put('validation', join(root, 'docs', 'validation-results.md'));
for (const f of readdirSync(join(root, 'docs', 'evidence')).sort())
  put('validation', join(root, 'docs', 'evidence', f));
if (!process.env.LAYERCODE_SKIP_REPRO) put('validation', join(rel, `${name}-reproducibility.txt`));
for (const f of [
  'docs/installation.md',
  'docs/local-acceptance-guide.md',
  'docs/deployment.md',
  'docs/uninstallation.md',
])
  put('deployment', join(root, f));
put('deployment', join(root, 'deploy', 'nginx', 'layercode.conf.template'));
put('deployment', join(root, 'deploy', 'iis', 'web.config'));
put('deployment', join(root, 'integration', 'penpot', 'airgap', 'external-locations.conf'));
writeFileSync(
  join(review, 'START-HERE.md'),
  readFileSync(join(root, 'scripts', 'review-start-here.md'), 'utf8')
    .replaceAll('{{VERSION}}', pkg.version)
    .replaceAll('{{COMMIT}}', commit)
    .replaceAll('{{NAME}}', name),
);
const walk = (dir, base = '') =>
  readdirSync(join(dir, base), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(dir, join(base, e.name)) : [join(base, e.name)],
  );
const reviewFiles = walk(review).sort();
mkdirSync(join(review, 'checksums'), { recursive: true });
writeFileSync(
  join(review, 'checksums', 'SHA256SUMS'),
  reviewFiles
    .map(
      (f) =>
        `${createHash('sha256')
          .update(readFileSync(join(review, f)))
          .digest('hex')}  ${f}`,
    )
    .join('\n') + '\n',
);
const allReview = walk(review).sort();
for (const f of allReview) utimesSync(join(review, f), 315532800, 315532800);
zipFiles(
  join(rel, `${name}-review-package.zip`),
  reviewStage,
  allReview.map((f) => `LayerCode-Review/${f}`),
);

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
