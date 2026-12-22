// Runs the full local validation chain and prints a pass/fail summary.
import { spawnSync } from 'node:child_process';
const steps = [
  ['typecheck', 'npm', ['run', '-s', 'typecheck']],
  ['lint', 'npm', ['run', '-s', 'lint']],
  ['format', 'npm', ['run', '-s', 'format']],
  ['test+coverage', 'npm', ['run', '-s', 'test:coverage']],
  ['compat', 'node', ['scripts/compat.mjs']],
  ['build', 'npm', ['run', '-s', 'build']],
  ['verify:dist', 'npm', ['run', '-s', 'verify:dist']],
  ['audit', 'npm', ['audit', '--omit=dev']],
];
const results = [];
for (const [label, cmd, args] of steps) {
  const r = spawnSync(cmd, args, {
    stdio: 'inherit',
    env: { ...process.env, REQUIRE_BROWSER: process.env.REQUIRE_BROWSER ?? '' },
  });
  results.push([label, r.status === 0]);
}
console.log('\nValidation summary');
for (const [l, ok] of results) console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}`);
process.exit(results.every(([, ok]) => ok) ? 0 : 1);
