// Measures generation and export time for synthetic selections. Prints a JSON report and a table.
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { pathToFileURL } from 'node:url';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'coverage', 'bench-entry.mjs');
mkdirSync(dirname(out), { recursive: true });
await build({
  entryPoints: [join(root, 'scripts/bench-entry.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: out,
  logLevel: 'error',
});
const { run } = await import(pathToFileURL(out).href);
const SIZES = [10, 50, 100, 250, 500, 1000, 2000];
const rows = run(SIZES, 7);
const distinctRows = run(SIZES, 7, true);
const report = {
  node: process.version,
  cpu: cpus()[0]?.model ?? 'unknown',
  cores: cpus().length,
  repeats: 7,
  statistic: 'median',
  rows,
  distinctRows,
};
writeFileSync(join(root, 'coverage', 'bench.json'), JSON.stringify(report, null, 2) + '\n');
console.log(`node ${report.node}, ${report.cpu} x${report.cores}, median of 7 runs`);
console.log('layers | generate ms | export ms | output chars | zip bytes | files');
for (const [label, set] of [
  ['identical rows (folded into lists)', rows],
  ['distinct rows (nothing folds)', distinctRows],
]) {
  console.log(`\n${label}`);
  for (const r of set)
    console.log(
      `${r.layers} | ${r.generateMs} | ${r.exportMs} | ${r.outputChars} | ${r.zipBytes} | ${r.files}`,
    );
}
