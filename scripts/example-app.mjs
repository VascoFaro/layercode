// Regenerates the LayerCode-generated part of examples/inventory-app from a synthetic design.
// `node scripts/example-app.mjs` writes the files; `--check` fails when the committed files differ.
import { build } from 'esbuild';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const target = join(root, 'examples/inventory-app/src/app/generated');
const out = join(root, 'coverage', 'example-app-entry.mjs');
await build({
  entryPoints: [join(root, 'scripts/example-entry.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: out,
  logLevel: 'error',
});
const { exampleFiles } = await import(pathToFileURL(out).href);
const keep = (p) => !/\.spec\.ts$|manifest\.json$|README\.md$|\.module\.ts$/.test(p);
const files = exampleFiles('standalone').filter((f) => keep(f.path) && f.content.length > 0);
const check = process.argv.includes('--check');
let drift = 0;
for (const f of files) {
  const path = join(target, f.path);
  const current = existsSync(path) ? readFileSync(path, 'utf8') : null;
  if (current === f.content) continue;
  if (check) {
    console.error(`differs: ${f.path}`);
    drift += 1;
  } else {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, f.content);
  }
}
if (drift > 0) process.exit(1);
console.log(
  check
    ? `${files.length} generated files are in sync.`
    : `Wrote ${files.length} files to ${target}`,
);
