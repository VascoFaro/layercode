// Builds examples/inventory-app (needs `npm ci` there), serves the result locally and drives it in
// headless Chromium. Fails on console errors, on any non-local request and on wrong behaviour.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const app = join(root, 'examples/inventory-app');
if (!existsSync(join(app, 'node_modules/.bin/ng'))) {
  console.error('Run `npm ci` in examples/inventory-app first.');
  process.exit(2);
}
execFileSync(join(app, 'node_modules/.bin/ng'), ['build'], { cwd: app, stdio: 'inherit' });

const PORT = process.env.EXAMPLE_PORT ?? '4410';
const server = spawn('node', [join(root, 'scripts/serve.mjs'), join(app, 'dist/browser')], {
  env: { ...process.env, PORT, INDEX: 'index.html' },
  stdio: 'ignore',
});
const chromium_ = (() => {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const base = '/opt/pw-browsers';
  for (const d of existsSync(base) ? readdirSync(base).filter((n) => /^chromium-\d+$/.test(n)) : [])
    for (const sub of ['chrome-linux64', 'chrome-linux']) {
      const p = join(base, d, sub, 'chrome');
      if (existsSync(p)) return p;
    }
  throw new Error('No Chromium found; set CHROMIUM_PATH.');
})();

const problems = [];
const report = (cond, message) => {
  if (!cond) problems.push(message);
  console.log(`${cond ? 'PASS' : 'FAIL'} ${message}`);
};
/** Re-evaluates a condition for up to two seconds so that change detection can settle. */
const expectSoon = async (check, message) => {
  const deadline = Date.now() + 2000;
  let ok = false;
  while (!ok && Date.now() < deadline) {
    ok = Boolean(await check().catch(() => false));
    if (!ok) await new Promise((r) => setTimeout(r, 100));
  }
  report(ok, message);
};
let browser;
try {
  await new Promise((r) => setTimeout(r, 1200));
  browser = await chromium.launch({ executablePath: chromium_, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  const remote = [];
  const errors = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (
      !['localhost', '127.0.0.1'].includes(u.hostname) &&
      !['data:', 'blob:'].includes(u.protocol)
    )
      remote.push(r.url());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const base = `http://localhost:${PORT}/`;
  await page.goto(base);
  await page.waitForSelector('app-inventory');
  await expectSoon(
    async () => (await page.locator('.inventory__inventory-row').count()) === 3,
    'overview shows the three mock rows through the generated container',
  );
  await expectSoon(
    async () => page.url().endsWith('#/overview'),
    'router redirects to the overview (hash location)',
  );

  await page.click('a[href="#/manage"], a:has-text("Manage")');
  await page.waitForSelector('table');
  await expectSoon(
    async () => (await page.locator('tbody tr').count()) === 5,
    'manage page shows one page of five rows',
  );
  await expectSoon(
    async () => /25 of 25/.test((await page.textContent('caption')) ?? ''),
    'caption shows the total',
  );

  await page.fill('input[type=search]', 'item 1');
  await expectSoon(
    async () => (await page.locator('tbody tr').count()) === 5,
    'search "item 1" matches items 10..19 (first page of five)',
  );
  await expectSoon(
    async () => /10 of 25/.test((await page.textContent('caption')) ?? ''),
    'search narrows to 10 matches',
  );
  await page.fill('input[type=search]', 'zzz');
  await expectSoon(
    async () => /No items match/.test((await page.textContent('tbody')) ?? ''),
    'empty result is explained',
  );
  await page.fill('input[type=search]', '');

  await page.selectOption('select', 'archived');
  await expectSoon(
    async () => /6 of 25/.test((await page.textContent('caption')) ?? ''),
    'status filter shows the six archived items',
  );
  await page.selectOption('select', 'all');

  await page.click('text=Next');
  await expectSoon(
    async () => /Page 2 of 5/.test((await page.textContent('.pager')) ?? ''),
    'pagination moves to page 2',
  );
  await expectSoon(
    async () => await page.locator('text=Previous').isEnabled(),
    'previous is enabled on page 2',
  );

  await page.click('form button[type=submit]');
  await expectSoon(
    async () => await page.locator('[role=alert]').isVisible(),
    'form rejects an empty name',
  );
  await page.fill('input[name=name]', 'Added item');
  await page.fill('input[name=quantity]', '9');
  await page.click('form button[type=submit]');
  await expectSoon(
    async () => /26 items|of 26/.test((await page.textContent('caption')) ?? ''),
    'form adds an item',
  );

  await page.click('tbody tr:first-child button');
  await expectSoon(
    async () => await page.locator('[role=dialog]').isVisible(),
    'remove opens the confirmation dialog',
  );
  await page.click('[role=dialog] >> text=Cancel');
  await expectSoon(
    async () => !(await page.locator('[role=dialog]').count()),
    'cancel closes the dialog without removing',
  );
  await page.click('tbody tr:first-child button');
  await page.click('[role=dialog] button:text-is("Remove")');
  await expectSoon(
    async () => /of 25/.test((await page.textContent('caption')) ?? ''),
    'confirming removes the item',
  );

  await page.click('a:has-text("Form")');
  await page.waitForSelector('app-sign-in form');
  await page.fill('#sign-in-email', 'user@example.com');
  await page.check('input[name=rememberMe]');
  await page.click('app-sign-in button[type=submit]');
  await expectSoon(
    async () =>
      /user@example\.com, remember me: true/.test((await page.textContent('.result')) ?? ''),
    'second generated component (Reactive Forms) emits its typed value',
  );

  report(errors.length === 0, `no console or page errors ${errors.join(' | ')}`);
  report(remote.length === 0, `no non-local requests ${remote.join(', ')}`);
} finally {
  await browser?.close();
  server.kill();
}
process.exit(problems.length > 0 ? 1 : 0);
