// Reproducibility check: builds the plugin from a fresh clone of HEAD (npm ci, no caches from this
// working tree) and compares every file of its dist/ with the dist/ of this working tree.
// Exits non-zero on any difference. Requires a clean tree (the clone holds committed files only).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { npmCommand } from './node-tools.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sh = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'pipe', maxBuffer: 1 << 28 });
const hashes = (dir) =>
  Object.fromEntries(
    readdirSync(dir)
      .sort()
      .map((f) => [
        f,
        createHash('sha256')
          .update(readFileSync(join(dir, f)))
          .digest('hex'),
      ]),
  );

if (sh('git', ['status', '--porcelain'], root).toString().trim() !== '') {
  console.error('Working tree is dirty: commit first so the clone matches what is compared.');
  process.exit(2);
}
const work = mkdtempSync(join(tmpdir(), 'layercode-repro-'));
try {
  sh('git', ['clone', '--quiet', '--no-hardlinks', root, join(work, 'clone')], root);
  const clone = join(work, 'clone');
  const [npm, npmArgs, npmOptions] = npmCommand([
    'ci',
    '--no-audit',
    '--no-fund',
    '--loglevel=error',
  ]);
  execFileSync(npm, npmArgs, { ...npmOptions, cwd: clone, stdio: 'pipe', maxBuffer: 1 << 28 });
  sh(process.execPath, ['scripts/build.mjs'], clone);
  sh(process.execPath, ['scripts/build.mjs'], root);
  const a = hashes(join(root, 'dist'));
  const b = hashes(join(clone, 'dist'));
  const names = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  const diff = names.filter((n) => a[n] !== b[n]);
  for (const n of names)
    console.log(`${a[n] === b[n] ? 'same' : 'DIFF'}  ${n}  ${(b[n] ?? 'missing').slice(0, 16)}`);
  if (diff.length > 0) {
    console.error(`Not reproducible: ${diff.join(', ')}`);
    process.exit(1);
  }
  console.log(`Reproducible: ${names.length} files identical between this tree and a fresh clone.`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
