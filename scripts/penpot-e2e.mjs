// Opt-in acceptance test against a REAL Penpot instance (see docs/penpot-compatibility.md).
// Requires: a running Penpot (default http://localhost:9001, e.g. integration/penpot/docker-compose.yml),
// a built plugin (npm run build) and a Chromium (CHROMIUM_PATH or /opt/pw-browsers).
// It registers a throw-away local account, installs the plugin from its manifest URL, drives the
// real UI and writes coverage/penpot-e2e-report.json. It never contacts anything but localhost.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PENPOT = process.env.PENPOT_URL ?? 'http://localhost:9001';
const LC_PORT = process.env.LC_PORT ?? '4400';
const HELPER_PORT = process.env.HELPER_PORT ?? '4401';
const LC_URL = `http://localhost:${LC_PORT}`;
const HELPER_URL = `http://localhost:${HELPER_PORT}`;
const PASSWORD = `Local-${Date.now()}-only`;
const EMAIL = `tester-${Date.now()}@example.com`;
const results = [];
const observations = {};

function chromePath() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const base = '/opt/pw-browsers';
  for (const d of existsSync(base) ? readdirSync(base).filter((n) => /^chromium-\d+$/.test(n)) : [])
    for (const sub of ['chrome-linux64', 'chrome-linux']) {
      const p = join(base, d, sub, 'chrome');
      if (existsSync(p)) return p;
    }
  throw new Error('No Chromium found; set CHROMIUM_PATH.');
}

const servers = [];
function serve(folder, port) {
  const child = spawn('node', [join(root, 'scripts/serve.mjs'), folder], {
    env: { ...process.env, PORT: port },
    stdio: 'ignore',
  });
  servers.push(child);
}

async function check(name, fn) {
  const started = Date.now();
  try {
    const detail = await fn();
    results.push({ name, status: 'pass', ms: Date.now() - started, detail: detail ?? '' });
    console.log(`PASS ${name}`);
  } catch (error) {
    results.push({
      name,
      status: 'fail',
      ms: Date.now() - started,
      detail: String(error?.message ?? error).slice(0, 600),
    });
    console.log(`FAIL ${name}: ${String(error?.message ?? error).slice(0, 300)}`);
  }
}

async function rpc(page, name, body) {
  return page.evaluate(
    async ([n, b]) =>
      (
        await fetch('/api/rpc/command/' + n, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify(b),
        })
      ).json(),
    [name, body],
  );
}

async function register() {
  const post = async (n, b) =>
    (
      await fetch(`${PENPOT}/api/rpc/command/${n}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(b),
      })
    ).json();
  const prepared = await post('prepare-register-profile', {
    email: EMAIL,
    password: PASSWORD,
    fullname: 'Local Tester',
  });
  if (!prepared.token)
    throw new Error(
      'Registration is disabled or failed: ' + JSON.stringify(prepared).slice(0, 200),
    );
  await post('register-profile', { token: prepared.token, fullname: 'Local Tester' });
}

async function newSession(browser, { offline = false } = {}) {
  const context = await browser.newContext({
    viewport: { width: 1500, height: 900 },
    permissions: ['clipboard-read', 'clipboard-write'],
    acceptDownloads: true,
  });
  const external = [];
  const seen = [];
  if (offline) {
    // Everything except local origins fails, as on a machine without Internet access.
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (['localhost', '127.0.0.1'].includes(url.hostname)) return route.continue();
      external.push(url.origin);
      return route.abort('internetdisconnected');
    });
  }
  const page = await context.newPage();
  const downloads = [];
  const hook = (pg) => pg.on('download', (d) => downloads.push(d));
  hook(page);
  context.on('page', hook);
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (['blob:', 'data:'].includes(u.protocol)) return;
    if (!['localhost', '127.0.0.1'].includes(u.hostname)) {
      if (!offline) external.push(u.origin + ' (' + r.url().slice(0, 80) + ')');
    } else seen.push(`${u.origin}${u.pathname}`);
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  return { context, page, external, seen, errors, downloads };
}

async function login(page) {
  await page.goto(`${PENPOT}/#/auth/login`);
  await page.waitForSelector('input[type=email], input#email', { timeout: 90000 });
  await page.fill('input[type=email], input#email', EMAIL);
  await page.fill('input[type=password]', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/dashboard/, { timeout: 90000 });
}

async function openFile(page, fileId, teamId) {
  await page.goto(`${PENPOT}/#/workspace?team-id=${teamId}&file-id=${fileId}`);
  await page.waitForSelector('text=Page 1', { timeout: 90000 });
  await page.waitForTimeout(4000);
}

const manager = async (page) => {
  const input = page.locator('input[placeholder="Write a plugin URL"]');
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (await input.isVisible().catch(() => false)) return;
    // Focus the workspace itself (a plugin window may hold the keyboard focus).
    const toolbar = page.locator('[title*="lugin" i], [aria-label*="lugin" i]').first();
    if (attempt % 2 === 1 && (await toolbar.count()) > 0) await toolbar.click().catch(() => {});
    else {
      await page.keyboard.press('Control+Alt+p');
    }
    await page.waitForTimeout(1500);
  }
  await input.waitFor({ timeout: 5000 });
};
const pluginRowButton = (page, name) =>
  page.locator(
    `xpath=//*[normalize-space(text())="${name}"]/ancestor::div[.//button[contains(translate(.,"OPEN","open"),"open")]][1]//button[contains(translate(.,"OPEN","open"),"open")]`,
  );

async function install(page, url) {
  await manager(page);
  const known = {
    [`${HELPER_URL}/manifest.json`]: 'LayerCode test helper',
    [`${LC_URL}/manifest.json`]: 'LayerCode',
  }[url];
  if ((await pluginRowButton(page, known).count()) > 0)
    return 'already installed: Read the content (profile persisted from the online run)';
  await page.fill('input[placeholder="Write a plugin URL"]', url);
  await page.click('button:has-text("Install")');
  const allow = page.getByRole('button', { name: /allow/i }).first();
  await allow.waitFor({ timeout: 20000 });
  const prompt = await page
    .locator('[role=dialog], [class*=modal]')
    .first()
    .innerText()
    .catch(() => '');
  await allow.click();
  await page.waitForTimeout(2500);
  return prompt;
}

async function openPlugin(page, name, urlPart) {
  await manager(page);
  await pluginRowButton(page, name).first().click();
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const f = page.frames().find((fr) => fr.url().includes(urlPart));
    if (f) {
      await f.waitForLoadState('domcontentloaded');
      return f;
    }
    await page.waitForTimeout(200);
  }
  throw new Error(`${name} frame did not appear`);
}

const layer = (page, name) => page.locator(`[class*=sidebar] >> text="${name}"`).first();
const waitText = (frame, selector, re, timeout = 15000) =>
  frame.waitForFunction(
    ([s, r]) => new RegExp(r).test(document.querySelector(s)?.textContent ?? ''),
    [selector, re.source],
    { timeout },
  );

async function scenario(browser, offline) {
  const tag = offline ? 'offline: ' : '';
  const s = await newSession(browser, { offline });
  const { page } = s;
  let teamId;
  let fileId;
  await check(`${tag}login and create file`, async () => {
    await login(page);
    const profile = await rpc(page, 'get-profile', {});
    teamId = profile.defaultTeamId;
    const file = await rpc(page, 'create-file', {
      name: 'LayerCode acceptance',
      'project-id': profile.defaultProjectId,
    });
    fileId = file.id;
    await openFile(page, fileId, teamId);
  });
  let lc;
  let helper;
  await check(`${tag}install helper and LayerCode from manifest URLs`, async () => {
    const hp = await install(page, `${HELPER_URL}/manifest.json`);
    const lp = await install(page, `${LC_URL}/manifest.json`);
    if (!/already installed/.test(lp))
      observations[`${tag}permissionPrompt`] = lp.replace(/\s+/g, ' ').slice(0, 300);
    if (/modif|write/i.test(lp))
      throw new Error('LayerCode asked for more than read access: ' + lp.slice(0, 200));
    if (!/already installed/.test(lp) && !/read/i.test(lp))
      throw new Error('Unexpected permission prompt: ' + lp.slice(0, 200));
    if (!/already installed/.test(hp) && !/modif/i.test(hp))
      throw new Error('Helper prompt unexpected');
    await page.keyboard.press('Escape');
  });
  await check(`${tag}build the synthetic design with the helper plugin`, async () => {
    helper = await openPlugin(page, 'LayerCode test helper', `:${HELPER_PORT}/ui.html`);
    await helper.click('#build');
    await waitText(helper, '#result', /built/);
    await page.waitForSelector('text=Inventory row', { timeout: 15000 });
  });
  await check(`${tag}open LayerCode (window, icon, first launch)`, async () => {
    await page.screenshot({ path: join(root, 'coverage/penpot-debug-1.png') });
    lc = await openPlugin(page, 'LayerCode', `:${LC_PORT}/ui.html`);
    await lc.waitForSelector('#main');
    if (!s.seen.some((u) => u.endsWith('/icon.png'))) throw new Error('icon.png was not requested');
  });
  await check(`${tag}selecting a board generates Angular source`, async () => {
    await layer(page, 'Login form').click();
    await waitText(lc, '#selection-label', /Login form/);
    await lc.waitForSelector('.viewer');
    if (process.env.SCREENSHOT_DIR)
      await page.screenshot({ path: join(process.env.SCREENSHOT_DIR, 'penpot-selection.png') });
    const code = await lc.textContent('.viewer');
    if (!/<button/.test(code) || !/Sign in/.test(code))
      throw new Error('unexpected code: ' + code.slice(0, 200));
    return (await lc.textContent('#status')).trim();
  });
  await check(`${tag}repeated rows become a list`, async () => {
    await layer(page, 'Inventory').click();
    await waitText(lc, '#selection-label', /Inventory/);
    await lc.waitForFunction(
      () => /@for/.test(document.querySelector('.viewer')?.textContent ?? ''),
      null,
      { timeout: 15000 },
    );
  });
  await check(`${tag}nested selection (child layer)`, async () => {
    await layer(page, 'Login form').click();
    await waitText(lc, '#selection-label', /Login form/);
    await page.keyboard.press('Enter');
    await lc.waitForFunction(
      () => !/Login form/.test(document.querySelector('#selection-label')?.textContent ?? ''),
      null,
      { timeout: 15000 },
    );
    return (await lc.textContent('#selection-label')).trim();
  });
  await check(`${tag}live update after a text change (edited in the Penpot UI)`, async () => {
    await layer(page, 'Heading').click();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Control+a');
    await page.keyboard.type('Welcome back');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await layer(page, 'Login form').click();
    await waitText(lc, '#selection-label', /Login form/);
    await lc.waitForFunction(
      () => /Welcome back/.test(document.querySelector('.viewer')?.textContent ?? ''),
      null,
      { timeout: 15000 },
    );
  });
  await check(`${tag}live update after a size change (edited in the Penpot UI)`, async () => {
    await layer(page, 'Login form').click();
    // The measures panel has no stable label, so find the numeric field currently showing the width.
    const handle = await page.evaluateHandle(() =>
      [...document.querySelectorAll('input')].find(
        (i) => i.value === '320' && i.getBoundingClientRect().x > 1100,
      ),
    );
    const width = handle.asElement();
    if (!width) throw new Error('width field not found in the design panel');
    await width.fill('400');
    await width.press('Enter');
    await lc.click('[data-role=style]');
    await lc.waitForFunction(
      () => /400px/.test(document.querySelector('.viewer')?.textContent ?? ''),
      null,
      { timeout: 15000 },
    );
  });
  await check(`${tag}copy to clipboard`, async () => {
    await lc.click('#copy');
    await lc.waitForFunction(
      () => /Cop(ied|y failed)/.test(document.querySelector('#copy')?.textContent ?? ''),
      null,
      { timeout: 5000 },
    );
    const label = (await lc.textContent('#copy')).trim();
    const sandbox = await page.evaluate(() => {
      const out = [];
      const walk = (root) => {
        root.querySelectorAll('*').forEach((el) => {
          if (el.tagName === 'IFRAME')
            out.push(
              `${el.src} | sandbox=${el.getAttribute('sandbox')} | allow=${el.getAttribute('allow')}`,
            );
          if (el.shadowRoot) walk(el.shadowRoot);
        });
      };
      walk(document);
      return out;
    });
    observations[`${tag}iframeAttributes`] = sandbox;
    if (label !== 'Copied')
      throw new Error(
        `Copy button reported "${label}"; iframe attributes: ${JSON.stringify(sandbox)}`,
      );
    const clip = await page
      .evaluate(() => navigator.clipboard.readText())
      .catch((e) => 'unreadable: ' + e.message);
    return 'button said Copied; clipboard length ' + String(clip).length;
  });
  await check(`${tag}download a file and export a ZIP`, async () => {
    const nextDownload = async (trigger) => {
      const before = s.downloads.length;
      await trigger();
      const deadline = Date.now() + 15000;
      while (s.downloads.length === before && Date.now() < deadline) await page.waitForTimeout(200);
      if (s.downloads.length === before) throw new Error('no download event after clicking');
      return s.downloads[before];
    };
    const d1 = await nextDownload(() => lc.click('#download'));
    const d2 = await nextDownload(() => lc.click('#zip'));
    const dir = mkdtempSync(join(tmpdir(), 'lc-e2e-'));
    const zip = join(dir, d2.suggestedFilename());
    await d2.saveAs(zip);
    const listing = execFileSync('unzip', ['-l', zip]).toString();
    rmSync(dir, { recursive: true, force: true });
    if (!/\.component\.ts/.test(listing)) throw new Error('zip listing: ' + listing.slice(0, 200));
    return `${d1.suggestedFilename()} and ${d2.suggestedFilename()}`;
  });
  await check(`${tag}adding and opening another page clears the selection`, async () => {
    await layer(page, 'Login form').click();
    await waitText(lc, '#selection-label', /Login form/);
    await page
      .locator('[class*=sidebar] [title*="dd page" i], [class*=sidebar] [aria-label*="dd page" i]')
      .first()
      .click();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(1000);
    await page.locator('[class*=sidebar] >> text="Page 2"').first().click();
    await page.waitForTimeout(1500);
    try {
      await waitText(lc, '#selection-label', /Nothing selected|Waiting/);
    } catch {
      await page.screenshot({ path: join(root, 'coverage/penpot-debug-page.png') });
      throw new Error('label stayed: ' + (await lc.textContent('#selection-label')));
    }
  });
  await check(`${tag}browser refresh keeps the plugin installed and working`, async () => {
    await page.reload();
    await page.waitForSelector('text=Page 1', { timeout: 90000 });
    await page.waitForTimeout(4000);
    const f = await openPlugin(page, 'LayerCode', `:${LC_PORT}/ui.html`);
    await f.waitForSelector('#main');
    await page
      .locator('text=Page 1')
      .first()
      .click()
      .catch(() => {});
    await layer(page, 'Login form')
      .click()
      .catch(() => {});
    await waitText(f, '#selection-label', /Login form|Nothing selected/);
  });
  observations[`${tag}externalRequests`] = [...new Set(s.external)];
  observations[`${tag}pluginHostRequests`] = [
    ...new Set(s.seen.filter((u) => u.includes(`:${LC_PORT}/`))),
  ].sort();
  observations[`${tag}pageErrors`] = s.errors;
  await check(`${tag}no requests left the local machine`, async () => {
    if (!offline && s.external.length > 0)
      throw new Error('external origins contacted: ' + [...new Set(s.external)].join(', '));
    if (
      s.seen.some(
        (u) =>
          u.includes(`:${LC_PORT}/`) &&
          !/\/(manifest\.json|plugin\.js|ui\.html|ui\.js|ui\.css|icon\.(png|svg))$/.test(u),
      )
    )
      throw new Error('unexpected plugin-host request');
    return offline ? `blocked attempts: ${[...new Set(s.external)].join(', ') || 'none'}` : 'none';
  });
  await s.context.close();
}

async function main() {
  mkdirSync(join(root, 'coverage'), { recursive: true });
  serve(join(root, 'dist'), LC_PORT);
  serve(join(root, 'integration/penpot/helper-plugin'), HELPER_PORT);
  await new Promise((r) => setTimeout(r, 1500));
  const meta = {};
  const browser = await chromium.launch({ executablePath: chromePath(), args: ['--no-sandbox'] });
  try {
    meta.browser = browser.version();
    const ok = await fetch(PENPOT)
      .then((r) => r.ok)
      .catch(() => false);
    if (!ok) throw new Error(`Penpot is not reachable at ${PENPOT}`);
    await register();
    await scenario(browser, false);
    if (!process.env.SKIP_OFFLINE) await scenario(browser, true);
  } finally {
    await browser.close();
    for (const s of servers) s.kill();
  }
  const failed = results.filter((r) => r.status === 'fail');
  const report = {
    penpot: PENPOT,
    ...meta,
    passed: results.length - failed.length,
    failed: failed.length,
    results,
    observations,
  };
  writeFileSync(
    join(root, 'coverage/penpot-e2e-report.json'),
    JSON.stringify(report, null, 2) + '\n',
  );
  console.log(
    `\n${report.passed} passed, ${report.failed} failed. Report: coverage/penpot-e2e-report.json`,
  );
  process.exit(failed.length > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  for (const s of servers) s.kill();
  process.exit(2);
});
