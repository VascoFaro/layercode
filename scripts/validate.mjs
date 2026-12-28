// Runs the full local validation chain and prints a pass/fail summary.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { npmCommand } from './node-tools.mjs';
const steps = [
  ['typecheck', 'npm', ['run', '-s', 'typecheck']],
  ['lint', 'npm', ['run', '-s', 'lint']],
  ['format', 'npm', ['run', '-s', 'format']],
  ['test+coverage', 'npm', ['run', '-s', 'test:coverage']],
  ['compat (baseline)', 'node', ['scripts/compat.mjs', '--env', 'angular']],
  ['compat (current)', 'node', ['scripts/compat.mjs', '--env', 'angular-current']],
  [
    'compat (default output on current)',
    'node',
    ['scripts/compat.mjs', '--env', 'angular-current', '--major', '18'],
  ],
  ['example app generated files in sync', 'node', ['scripts/example-app.mjs', '--check']],
  ['licence inventory up to date', 'node', ['scripts/license-inventory.mjs', '--check']],
  ['build', 'npm', ['run', '-s', 'build']],
  ['verify:dist', 'npm', ['run', '-s', 'verify:dist']],
  ['audit (toolchain)', 'npm', ['audit']],
  ['audit (current Angular env)', 'npm', ['audit', '--prefix', 'compat/angular-current']],
  ['audit (example app)', 'npm', ['audit', '--prefix', 'examples/inventory-app']],
];
if (existsSync('examples/inventory-app/node_modules/@angular/cli/package.json'))
  steps.push(['example app builds and behaves', 'node', ['scripts/example-app-check.mjs']]);
const results = [];
for (const [label, cmd, args] of steps) {
  const [command, argv, options] =
    cmd === 'npm' ? npmCommand(args) : [cmd === 'node' ? process.execPath : cmd, args, {}];
  const r = spawnSync(command, argv, {
    ...options,
    stdio: 'inherit',
    env: { ...process.env, REQUIRE_BROWSER: process.env.REQUIRE_BROWSER ?? '' },
  });
  results.push([label, r.status === 0]);
}
console.log('\nValidation summary');
for (const [l, ok] of results) console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}`);
process.exit(results.every(([, ok]) => ok) ? 0 : 1);
