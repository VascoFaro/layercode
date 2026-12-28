// Builds examples/inventory-app (needs `npm ci` there), serves the result locally and drives it in
// headless Chromium. Fails on console errors, on any non-local request and on wrong behaviour.
import { execFileSync, spawn } from 'node:child_process';
import { packageBin } from './node-tools.mjs';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const app = join(root, 'examples/inventory-app');
if (!existsSync(join(app, 'node_modules/@angular/cli/package.json'))) {
  console.error('Run `npm ci` in examples/inventory-app first.');
  process.exit(2);
}
execFileSync(process.execPath, [packageBin(app, '@angular/cli', 'ng'), 'build'], {
  cwd: app,
  stdio: 'inherit',
});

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

  // Manage page: generated table and form (functional interaction mode), handwritten glue only.
  await page.click('a[href="#/manage"], a:has-text("Manage")');
  await page.waitForSelector('app-stock-manager');
  const rows = '.stock-manager__stock-row';
  const pager = async () => (await page.textContent('.stock-manager__pager')) ?? '';
  const names = async () => page.locator(`${rows} .stock-manager__name`).allTextContents();
  await expectSoon(
    async () => (await page.locator(rows).count()) === 5 && /Page 1 of 5/.test(await pager()),
    'generated table shows the first page of five rows after the loading state',
  );
  await expectSoon(
    async () =>
      !(await page.locator('app-stock-manager p[role=status]:has-text("Loading")').isVisible()),
    'generated loading state is hidden once the store has loaded',
  );

  const search = page.locator('app-stock-manager input[type=search]');
  await search.fill('item 1');
  await expectSoon(
    async () => (await page.locator(rows).count()) === 5 && /Page 1 of 2/.test(await pager()),
    'search "item 1" matches items 10..19 and paging follows (two pages)',
  );
  await search.fill('ZZZ');
  await expectSoon(
    async () =>
      (await page.locator(rows).count()) === 0 &&
      (await page.locator('app-stock-manager p:has-text("No results match")').isVisible()),
    'empty result state is shown',
  );
  await search.fill('');

  await page.selectOption('app-stock-manager .stock-manager__toolbar select', 'archived');
  await expectSoon(
    async () => (await page.locator(rows).count()) === 5 && /Page 1 of 2/.test(await pager()),
    'status filter keeps the six archived items (two pages)',
  );
  await search.fill('item 0');
  await expectSoon(
    async () => JSON.stringify((await names()).map((t) => t.trim())) === '["Item 04","Item 08"]',
    'search and status filter combine (archived items 04 and 08)',
  );
  await page.click('app-stock-manager button:has-text("Reset filters")');
  await expectSoon(
    async () => (await page.locator(rows).count()) === 5 && /Page 1 of 5/.test(await pager()),
    'reset clears the search and the filter',
  );

  await page.click('.stock-manager__name-head button');
  await page.click('.stock-manager__name-head button');
  await expectSoon(
    async () =>
      (await page.getAttribute('.stock-manager__name-head', 'aria-sort')) === 'descending' &&
      (await names())[0]?.trim() === 'Item 25',
    'header sorting toggles to descending with aria-sort',
  );
  await page.click('.stock-manager__name-head button');
  await expectSoon(
    async () => (await names())[0]?.trim() === 'Item 01',
    'sorting back to ascending',
  );

  await page.click('.stock-manager__pager button:has-text("Next")');
  await expectSoon(async () => /Page 2 of 5/.test(await pager()), 'pagination moves to page 2');
  await search.fill('item');
  await expectSoon(async () => /Page 1 of 5/.test(await pager()), 'searching returns to page 1');
  await search.fill('');

  await page.locator(`${rows} input[type=checkbox]`).first().check();
  await expectSoon(
    async () => /1 selected/.test((await page.textContent('.selection')) ?? ''),
    'row selection emits the typed selection',
  );
  await page.check('app-stock-manager label:has-text("Select all on this page") input');
  await expectSoon(
    async () => /5 selected/.test((await page.textContent('.selection')) ?? ''),
    'select all selects the visible page',
  );

  const dialog = page.locator('app-stock-manager dialog');
  await page.locator(`${rows} button:has-text("Remove")`).first().click();
  await expectSoon(async () => dialog.evaluate((d) => d.open), 'remove opens the native dialog');
  await expectSoon(
    async () =>
      (await page.evaluate(() => document.activeElement?.textContent?.trim())) === 'Cancel',
    'focus moves to the cancel button',
  );
  await page.keyboard.press('Escape');
  await expectSoon(
    async () => !(await dialog.evaluate((d) => d.open)) && (await names())[0]?.trim() === 'Item 01',
    'Escape closes the dialog without removing the row',
  );
  await page.locator(`${rows} button:has-text("Remove")`).first().click();
  await page.click('app-stock-manager dialog button:text-is("Remove")');
  await expectSoon(
    async () =>
      (await names())[0]?.trim() === 'Item 02' &&
      (await page.locator('app-stock-manager [role=status]:has-text("Item removed.")').count()) ===
        1,
    'confirming removes the row through the store and shows a toast',
  );

  const form = 'app-stock-form form';
  await page.click(`${form} button[type=submit]`);
  await expectSoon(
    async () => await page.locator(`${form} p:has-text("This field is required.")`).isVisible(),
    'form validation shows a message for the required name',
  );
  await page.fill(`${form} input[name=name]`, 'Added item');
  await page.fill(`${form} input[name=quantity]`, '-1');
  await page.click(`${form} button[type=submit]`);
  await expectSoon(
    async () => await page.locator(`${form} p:has-text("Enter 0 or more.")`).isVisible(),
    'form validation rejects a negative quantity',
  );
  await page.fill(`${form} input[name=quantity]`, '9');
  await page.click(`${form} button[type=submit]`);
  await expectSoon(
    async () =>
      (await page.locator(`${form} [role=status]:has-text("The item was added.")`).isVisible()) &&
      (await page.inputValue(`${form} input[name=name]`)) === '',
    'a valid form is emitted, confirmed and reset',
  );
  await search.fill('added');
  await expectSoon(
    async () => JSON.stringify((await names()).map((t) => t.trim())) === '["Added item"]',
    'the added item reaches the generated table',
  );

  await page.click('a:has-text("Form")');
  await page.waitForSelector('app-sign-in form');
  await page.fill('[id^="sign-in-email--"]', 'user@example.com');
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
