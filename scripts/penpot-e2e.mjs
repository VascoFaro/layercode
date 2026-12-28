// Opt-in acceptance test against a REAL Penpot instance (see docs/penpot-compatibility.md).
// Requires a running Penpot (default http://localhost:9001, see integration/penpot/penpot.sh), a built
// plugin (npm run build) and a Chromium (CHROMIUM_PATH, /opt/pw-browsers or /ms-playwright).
// It registers throw-away local accounts, installs the plugin from its manifest URL, drives the real
// Penpot UI and writes a JSON report (REPORT_FILE, default coverage/penpot-e2e-report.json).
//
// Environment:
//   PENPOT_URL     Penpot address (default http://localhost:9001)
//   LC_URL         plugin host; when set, the script does not serve dist/ itself (default http://localhost:4400)
//   HELPER_URL     test-helper plugin host (default http://localhost:4401, served by this script)
//   LOCAL_HOSTS    extra host names that count as internal (comma separated)
//   RESTART_CMD    shell command that restarts Penpot; enables the server-restart pass
//   CYCLES         plugin open/close cycles (default 50)
//   SKIP_OFFLINE   skip the pass with browser-level blocking of non-internal requests
//   ENV_LABEL      free text describing the environment, copied into the report
import { spawn, execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PENPOT = process.env.PENPOT_URL ?? 'http://localhost:9001';
const LC_URL = process.env.LC_URL ?? 'http://localhost:4400';
const HELPER_URL = process.env.HELPER_URL ?? 'http://localhost:4401';
const LC_ORIGIN = new URL(LC_URL).origin;
const HELPER_ORIGIN = new URL(HELPER_URL).origin;
const CYCLES = Number(process.env.CYCLES ?? 50);
const INTERNAL = new Set([
  'localhost',
  '127.0.0.1',
  new URL(PENPOT).hostname,
  new URL(LC_URL).hostname,
  new URL(HELPER_URL).hostname,
  ...(process.env.LOCAL_HOSTS ?? '').split(',').filter(Boolean),
]);
const stamp = Date.now();
const PASSWORD = `Local-${stamp}-only`;
const USERS = [`tester-${stamp}@example.com`, `tester-${stamp}-b@example.com`];
const REPORT_FILE = process.env.REPORT_FILE ?? join(root, 'coverage/penpot-e2e-report.json');
const results = [];
const observations = {};

function chromePath() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  for (const base of ['/opt/pw-browsers', '/ms-playwright'])
    for (const d of existsSync(base)
      ? readdirSync(base).filter((n) => /^chromium-\d+$/.test(n))
      : [])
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

async function register(email) {
  const post = async (n, b) =>
    (
      await fetch(`${PENPOT}/api/rpc/command/${n}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(b),
      })
    ).json();
  const prepared = await post('prepare-register-profile', {
    email,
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
      if (INTERNAL.has(url.hostname) || ['blob:', 'data:'].includes(url.protocol))
        return route.continue();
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
    if (!INTERNAL.has(u.hostname)) {
      if (!offline) external.push(u.origin + ' (' + r.url().slice(0, 80) + ')');
    } else seen.push(`${u.origin}${u.pathname}`);
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  return { context, page, external, seen, errors, downloads };
}

async function login(page, email = USERS[0]) {
  await page.goto(`${PENPOT}/#/auth/login`);
  await page.waitForSelector('input[type=email], input#email', { timeout: 90000 });
  await page.fill('input[type=email], input#email', email);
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
  if ((await pluginRowButton(page, known).count()) > 0) return 'already installed';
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

async function openPlugin(page, name, origin) {
  const urlPart = `${origin}/ui.html`;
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

/** Clicks the close button in the header of the plugin window titled `name`. */
async function closePlugin(page, name) {
  await page.locator(`.header:has(h1:text-is("${name}")) button`).first().click();
}

/** Plugin iframes currently in the page, including those inside shadow roots. */
const pluginFrames = (page) =>
  page.evaluate(() => {
    let n = 0;
    const walk = (r) =>
      r.querySelectorAll('*').forEach((e) => {
        if (e.tagName === 'IFRAME' && !/rasterizer|render/.test(e.getAttribute('src') ?? ''))
          n += 1;
        if (e.shadowRoot) walk(e.shadowRoot);
      });
    walk(document);
    return n;
  });

/** JS heap of the Penpot page (where plugin sandboxes run) after a forced garbage collection. */
async function heapUsed(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  await cdp.send('HeapProfiler.collectGarbage');
  await cdp.send('HeapProfiler.collectGarbage');
  const { usedSize } = await cdp.send('Runtime.getHeapUsage');
  await cdp.detach();
  return usedSize;
}

/** Minimal check of a stored ZIP: signature and a component file name in the central directory. */
function zipHasComponent(bytes) {
  const text = Buffer.from(bytes).toString('latin1');
  return text.startsWith('PK\u0003\u0004') && /\.component\.ts/.test(text);
}

const viewerHas = (frame, re, timeout = 15000) =>
  frame.waitForFunction(
    (r) => new RegExp(r).test(document.querySelector('.viewer')?.textContent ?? ''),
    re.source,
    { timeout },
  );

async function showFile(frame, role) {
  await frame.click(`[data-role=${role}]`);
  await frame.waitForSelector('.viewer');
}

async function selectAndWait(page, lc, name) {
  await layer(page, name).click();
  await waitText(lc, '#selection-label', new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  await lc.waitForSelector('.viewer');
}

async function createAndOpenFile(page, name) {
  const profile = await rpc(page, 'get-profile', {});
  const file = await rpc(page, 'create-file', {
    name,
    'project-id': profile.defaultProjectId,
  });
  await openFile(page, file.id, profile.defaultTeamId);
  return { fileId: file.id, teamId: profile.defaultTeamId };
}

async function helperAction(helper, action, expected) {
  await helper.click(`#${action}`);
  await waitText(helper, '#result', new RegExp(`${expected}|error`));
  const result = (await helper.textContent('#result')).trim();
  if (result.startsWith('error')) throw new Error(`helper ${action}: ${result}`);
  return result;
}

function networkChecks(tag, s, offline) {
  observations[`${tag}externalRequests`] = [...new Set(s.external)];
  observations[`${tag}pluginHostRequests`] = [
    ...new Set(s.seen.filter((u) => u.startsWith(LC_ORIGIN + '/'))),
  ].sort();
  observations[`${tag}pageErrors`] = s.errors;
  return check(`${tag}no requests left the internal hosts`, async () => {
    if (s.external.length > 0) {
      const list = [...new Set(s.external)].join(', ');
      throw new Error(`${offline ? 'blocked attempts' : 'external requests'}: ${list}`);
    }
    if (
      s.seen.some(
        (u) =>
          u.startsWith(LC_ORIGIN + '/') &&
          !/\/(manifest\.json|plugin\.js|ui\.html|ui\.js|ui\.css|icon\.(png|svg))$/.test(u),
      )
    )
      throw new Error('unexpected plugin-host request');
    return 'none';
  });
}

/** Main pass: one user, a fresh file, every interaction that needs the real Penpot workspace. */
async function mainPass(browser) {
  const tag = '';
  const s = await newSession(browser);
  const { page } = s;
  let file;
  let lc;
  let helper;
  await check('login and create a file', async () => {
    await login(page);
    file = await createAndOpenFile(page, 'LayerCode acceptance');
  });
  await check(
    'install the helper and LayerCode from manifest URLs (first installation)',
    async () => {
      const hp = await install(page, `${HELPER_URL}/manifest.json`);
      const lp = await install(page, `${LC_URL}/manifest.json`);
      observations.permissionPrompt = lp.replace(/\s+/g, ' ').slice(0, 300);
      if (/modif|write/i.test(lp))
        throw new Error('LayerCode asked for more than read access: ' + lp);
      if (!/read/i.test(lp)) throw new Error('Unexpected permission prompt: ' + lp.slice(0, 200));
      if (!/modif/i.test(hp)) throw new Error('Helper prompt unexpected');
      await page.keyboard.press('Escape');
      return observations.permissionPrompt;
    },
  );
  await check('build the synthetic design (flex, grid, component, image, token)', async () => {
    helper = await openPlugin(page, 'LayerCode test helper', HELPER_ORIGIN);
    const done = [];
    done.push(await helperAction(helper, 'build', 'built'));
    done.push(await helperAction(helper, 'grid', 'grid built'));
    done.push(await helperAction(helper, 'component', 'component built'));
    done.push(await helperAction(helper, 'image', 'image built'));
    done.push(await helperAction(helper, 'token', 'token applied'));
    done.push(await helperAction(helper, 'realworld', 'realworld built'));
    await page.waitForSelector('text=Inventory row', { timeout: 15000 });
    return done.join(', ');
  });
  await check('open LayerCode (window, icon, first launch)', async () => {
    lc = await openPlugin(page, 'LayerCode', LC_ORIGIN);
    await lc.waitForSelector('#main');
    if (!s.seen.some((u) => u.endsWith('/icon.png'))) throw new Error('icon.png was not requested');
  });
  await check('selecting a board generates Angular source', async () => {
    await selectAndWait(page, lc, 'Login form');
    if (process.env.SCREENSHOT_DIR)
      await page.screenshot({ path: join(process.env.SCREENSHOT_DIR, 'penpot-selection.png') });
    const code = await lc.textContent('.viewer');
    if (!/<button/.test(code) || !/Sign in/.test(code))
      throw new Error('unexpected code: ' + code.slice(0, 200));
    return (await lc.textContent('#status')).trim();
  });
  await check('flex layout becomes CSS flexbox', async () => {
    await showFile(lc, 'style');
    await viewerHas(lc, /display: flex;[\s\S]*flex-direction: column/);
    await showFile(lc, 'template');
  });
  await check('repeated rows become a list', async () => {
    await selectAndWait(page, lc, 'Inventory');
    await viewerHas(lc, /@for/);
  });
  await check('Interactions tab: functional mode makes the list searchable and paged', async () => {
    // Still on "Inventory". Switch modes in the plugin's own UI, read the code, then restore.
    await lc.click('[data-view=interactions]');
    await lc.check('#ix-mode-functional');
    await waitText(lc, '#main', /Mode: Functional/);
    await lc.click('[data-view=code]');
    await showFile(lc, 'template');
    await viewerHas(lc, /aria-label="Pagination"/);
    await lc.click('[data-view=interactions]');
    await lc.check('#ix-mode-presentation');
    await lc.click('[data-view=code]');
    await showFile(lc, 'template');
    await lc.waitForFunction(
      () => !/Pagination/.test(document.querySelector('.viewer')?.textContent ?? ''),
    );
  });
  await check('real-world dashboard: equipment rows become a typed list in a table', async () => {
    await selectAndWait(page, lc, 'Equipment dashboard');
    await showFile(lc, 'template');
    await viewerHas(lc, /@for \(deviceRow of deviceRows; track deviceRow\.deviceId/);
    const code = await lc.textContent('.viewer');
    const missing = [
      /role="columnheader"/,
      /role="rowheader"/,
      /role="cell"/,
      /\[class\.[a-z0-9_-]+--odd\]="deviceRowOdd"/,
      /\[attr\.data-status\]="statusVariant\(deviceRow\.status\)"/,
    ].filter((re) => !re.test(code));
    if (missing.length) throw new Error('missing: ' + missing.map(String).join(', '));
    // A "Status" column is table data, not a live region.
    if (/role="status"/.test(code)) throw new Error('a table cell is announced as a live region');
    return 'typed rows, alternating rows and status colours, table roles';
  });
  await check('real-world dashboard: "Add device" never opens "Remove device"', async () => {
    await lc.click('[data-view=interactions]');
    await lc.check('#ix-mode-functional');
    await waitText(lc, '#main', /Mode: Functional/);
    await lc.click('[data-view=code]');
    await showFile(lc, 'template');
    await viewerHas(lc, /\(click\)="addDeviceClicked\.emit\(\)"/);
    const code = await lc.textContent('.viewer');
    const add = /<button[^>]*add-device[^>]*>/s.exec(code)?.[0] ?? '';
    if (/open\w*Dialog/.test(add)) throw new Error('"Add device" opens a dialog: ' + add);
    if (
      !/\(click\)="removeSelectedDeviceRows\(\)"|\(click\)="onRemoveDeviceClicked\(\)"/.test(code)
    )
      throw new Error('"Remove device" does not ask for confirmation first');
    if (!/<dialog[^>]*dialog-remove-device/.test(code))
      throw new Error('the confirmation is not a native dialog');
    await lc.click('[data-view=interactions]');
    await lc.check('#ix-mode-presentation');
    await lc.click('[data-view=code]');
    await showFile(lc, 'template');
    return 'add emits its own event; remove asks for confirmation';
  });
  await check('grid layout becomes CSS grid', async () => {
    await selectAndWait(page, lc, 'Card grid');
    await showFile(lc, 'style');
    await viewerHas(lc, /display: grid/);
    const css = await lc.textContent('.viewer');
    await showFile(lc, 'template');
    return (css.match(/grid-template-columns:[^;]*/) ?? ['(no columns)'])[0];
  });
  await check('component instance generates code', async () => {
    await selectAndWait(page, lc, 'Badge host');
    await viewerHas(lc, /New/);
    return (await lc.textContent('#status')).trim();
  });
  await check('applied colour token is named in the styles', async () => {
    await selectAndWait(page, lc, 'Token card');
    await showFile(lc, 'style');
    await viewerHas(lc, /brand/i);
    const css = await lc.textContent('.viewer');
    await showFile(lc, 'template');
    return (css.match(/[^\n]*brand[^\n]*/i) ?? [''])[0].trim();
  });
  await check('image fill is reported, not exported', async () => {
    await selectAndWait(page, lc, 'Image card');
    const status = (await lc.textContent('#status')).trim();
    await lc.click('[data-view=quality]');
    await lc.waitForSelector('#main');
    const quality = (await lc.textContent('#main')) ?? '';
    await lc.click('[data-view=code]');
    if (!/image/i.test(quality)) throw new Error('no image finding: ' + quality.slice(0, 300));
    return `${status}; finding mentions the image`;
  });
  await check('nested selection (child layer)', async () => {
    await selectAndWait(page, lc, 'Login form');
    await page.keyboard.press('Enter');
    await lc.waitForFunction(
      () => !/Login form/.test(document.querySelector('#selection-label')?.textContent ?? ''),
      null,
      { timeout: 15000 },
    );
    return (await lc.textContent('#selection-label')).trim();
  });
  await check('live update after a text change (edited in the Penpot UI)', async () => {
    await layer(page, 'Heading').click();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Control+a');
    await page.keyboard.type('Welcome back');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await selectAndWait(page, lc, 'Login form');
    await viewerHas(lc, /Welcome back/);
  });
  await check('live update after a size change (edited in the Penpot UI)', async () => {
    await layer(page, 'Login form').click();
    const handle = await page.evaluateHandle(() =>
      [...document.querySelectorAll('input')].find(
        (i) => i.value === '320' && i.getBoundingClientRect().x > 1100,
      ),
    );
    const width = handle.asElement();
    if (!width) throw new Error('width field not found in the design panel');
    await width.fill('400');
    await width.press('Enter');
    await showFile(lc, 'style');
    await viewerHas(lc, /400px/);
    await showFile(lc, 'template');
  });
  await check('copy the current file and all files', async () => {
    await lc.click('#copy');
    await waitText(lc, '#copy', /Cop(ied|y failed)/, 5000);
    const label = (await lc.textContent('#copy')).trim();
    if (label !== 'Copied') throw new Error(`Copy reported "${label}"`);
    const one = await readClipboard(page);
    const shown = await lc.evaluate(() =>
      [...document.querySelectorAll('.viewer .lc')].map((n) => n.textContent).join(''),
    );
    if (one.trim() !== shown.trim()) throw new Error('clipboard differs from the shown file');
    await lc.click('#copy-all');
    await waitText(lc, '#export-help', /Copied \d+ files/, 5000);
    const all = await readClipboard(page);
    const files = (all.match(/^===== .+ =====$/gm) ?? []).length;
    if (files < 3) throw new Error('copy all produced ' + files + ' files');
    return `clipboard matches the shown file; copy all holds ${files} files`;
  });
  await check('individual download and ZIP export', async () => {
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
    const path = await d2.path();
    if (!zipHasComponent(readFileSync(path))) throw new Error('ZIP content unexpected');
    const help = (await lc.textContent('#export-help')) ?? '';
    if (!/If no file was saved/.test(help)) throw new Error('copy fallback note missing: ' + help);
    const leftover = browser.contexts().flatMap((c) => c.pages()).length;
    return `${d1.suggestedFilename()} and ${d2.suggestedFilename()}; open pages afterwards: ${leftover}`;
  });
  observations.iframeAttributes = await page.evaluate(() => {
    const out = [];
    const walk = (r) =>
      r.querySelectorAll('*').forEach((el) => {
        if (el.tagName === 'IFRAME')
          out.push(
            `${el.src} | sandbox=${el.getAttribute('sandbox')} | allow=${el.getAttribute('allow')}`,
          );
        if (el.shadowRoot) walk(el.shadowRoot);
      });
    walk(document);
    return out;
  });
  await check('adding and opening another page clears the selection', async () => {
    await selectAndWait(page, lc, 'Login form');
    await page
      .locator('[class*=sidebar] [title*="dd page" i], [class*=sidebar] [aria-label*="dd page" i]')
      .first()
      .click();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(1000);
    await page.locator('[class*=sidebar] >> text="Page 2"').first().click();
    await waitText(lc, '#selection-label', /Nothing selected|Waiting/);
    if (
      (await lc.locator('.viewer').count()) > 0 &&
      /Welcome back/.test(await lc.textContent('.viewer'))
    )
      throw new Error('stale code of the previous page is still shown');
    await page.locator('[class*=sidebar] >> text="Page 1"').first().click();
    await page.waitForTimeout(1500);
  });
  await check(`plugin lifecycle: ${CYCLES} open and close cycles`, async () => {
    await closePlugin(page, 'LayerCode');
    await page.waitForTimeout(1000);
    const before = await heapUsed(page);
    for (let i = 0; i < CYCLES; i += 1) {
      const f = await openPlugin(page, 'LayerCode', LC_ORIGIN);
      await f.waitForSelector('#main');
      await closePlugin(page, 'LayerCode');
      await page.waitForFunction(
        (origin) => {
          let open = 0;
          const walk = (r) =>
            r.querySelectorAll('*').forEach((e) => {
              if (e.tagName === 'IFRAME' && (e.getAttribute('src') ?? '').startsWith(origin))
                open += 1;
              if (e.shadowRoot) walk(e.shadowRoot);
            });
          walk(document);
          return open === 0;
        },
        LC_ORIGIN,
        { timeout: 10000 },
      );
    }
    await page.waitForTimeout(1500);
    const after = await heapUsed(page);
    const frames = await pluginFrames(page);
    observations.lifecycle = {
      cycles: CYCLES,
      heapBefore: before,
      heapAfter: after,
      pluginFramesAfterClose: frames,
    };
    const growth = (after - before) / (1024 * 1024);
    if (frames !== 0) throw new Error(`${frames} plugin frames remain after closing`);
    if (growth > 25) throw new Error(`page heap grew by ${growth.toFixed(1)} MiB`);
    return `heap ${(before / 1048576).toFixed(1)} -> ${(after / 1048576).toFixed(1)} MiB; no plugin frames left`;
  });
  await check(
    'after the cycles: one fresh instance, one update per change, no stale result',
    async () => {
      lc = await openPlugin(page, 'LayerCode', LC_ORIGIN);
      await lc.waitForSelector('#main');
      await lc.evaluate(() => {
        window.__lcSelections = 0;
        window.addEventListener('message', (e) => {
          if (e.data && e.data.type === 'selection' && e.data.document) window.__lcSelections += 1;
        });
      });
      await selectAndWait(page, lc, 'Inventory');
      await viewerHas(lc, /@for/);
      await page.waitForTimeout(2000);
      const n = await lc.evaluate(() => window.__lcSelections);
      if (n < 1 || n > 2) throw new Error(`${n} selection updates for one change`);
      const label = (await lc.textContent('#selection-label')).trim();
      if (label !== 'Inventory') throw new Error('label ' + label);
      return `${n} update(s) for one selection change`;
    },
  );
  await check('switching to another file shows no stale result', async () => {
    const other = await createAndOpenFile(page, 'LayerCode second file');
    const f = await openPlugin(page, 'LayerCode', LC_ORIGIN);
    await waitText(f, '#selection-label', /Nothing selected|Waiting/);
    if ((await f.locator('.viewer').count()) > 0) throw new Error('code shown without a selection');
    await openFile(page, file.fileId, file.teamId);
    observations.secondFile = other.fileId;
  });
  await check('browser refresh keeps the plugin installed and working', async () => {
    await page.reload();
    await page.waitForSelector('text=Page 1', { timeout: 90000 });
    await page.waitForTimeout(3000);
    lc = await openPlugin(page, 'LayerCode', LC_ORIGIN);
    await selectAndWait(page, lc, 'Login form');
  });
  await networkChecks(tag, s, false);
  await s.context.close();
  return file;
}

/** Re-opens the existing document in a new browser and checks generation still works. */
async function reopenPass(
  launch,
  tag,
  file,
  { offline = false, popups = true, reinstall = false } = {},
) {
  // Chromium's own switch that blocks every new window, as a strict browser policy would.
  const browser = await launch(popups ? [] : ['--block-new-web-contents'], !popups);
  const s = await newSession(browser, { offline });
  const { page } = s;
  try {
    let lc;
    await check(`${tag}new browser, login, reopen the existing document`, async () => {
      await login(page);
      await openFile(page, file.fileId, file.teamId);
    });
    if (reinstall)
      await check(`${tag}remove and reinstall LayerCode`, async () => {
        await manager(page);
        const row = page.locator('.main_ui_workspace_plugins__plugins-list-element', {
          has: page.locator('text="LayerCode"'),
        });
        await row.locator('[aria-label="Remove plugin"] button').click();
        await page.waitForTimeout(1000);
        if ((await pluginRowButton(page, 'LayerCode').count()) > 0) throw new Error('still listed');
        await page.keyboard.press('Escape');
        const prompt = await install(page, `${LC_URL}/manifest.json`);
        if (/modif|write/i.test(prompt)) throw new Error('prompt: ' + prompt);
        await page.keyboard.press('Escape');
        return prompt.replace(/\s+/g, ' ').slice(0, 120);
      });
    await check(`${tag}open LayerCode and generate`, async () => {
      lc = await openPlugin(page, 'LayerCode', LC_ORIGIN);
      await selectAndWait(page, lc, 'Login form');
      await viewerHas(lc, /Welcome back/);
    });
    if (!popups)
      await check(`${tag}download fallback note shown; copying still works`, async () => {
        // Chromium blocking new windows still hands back a live window object, so the plugin cannot
        // detect the block; it must then name the copy fallback after every download attempt.
        await lc.click('#download');
        await waitText(
          lc,
          '#export-help',
          /blocked the download window|If no file was saved/,
          5000,
        );
        await lc.click('#zip');
        await waitText(lc, '#export-help', /Nothing was saved|If no file was saved/, 5000);
        const shown = (await lc.textContent('#export-help')) ?? '';
        await page.waitForTimeout(3000);
        // Recorded, not asserted: Chromium lets a click-initiated pop-up through even when new
        // windows are blocked, so a download may still arrive. What must hold is the fallback.
        const arrived = s.downloads.length;
        await lc.click('#copy-all');
        await waitText(lc, '#export-help', /Copied \d+ files/, 5000);
        const all = await readClipboard(page);
        if (!/===== login-form\.component\.ts =====/.test(all))
          throw new Error('copy all incomplete');
        return `downloads that still arrived: ${arrived}; help shown: "${shown.slice(0, 70)}…"; copy all complete`;
      });
    else
      await check(`${tag}copy and ZIP export`, async () => {
        await lc.click('#copy');
        await waitText(lc, '#copy', /Copied/, 5000);
        const before = s.downloads.length;
        await lc.click('#zip');
        const deadline = Date.now() + 15000;
        while (s.downloads.length === before && Date.now() < deadline)
          await page.waitForTimeout(200);
        if (s.downloads.length === before) throw new Error('no ZIP download');
        if (!zipHasComponent(readFileSync(await s.downloads[before].path())))
          throw new Error('ZIP content unexpected');
      });
    await networkChecks(tag, s, offline);
  } finally {
    await s.context.close();
    await browser.close();
  }
}

/** Two accounts work at the same time, each with LayerCode open on its own file. */
async function multiUserPass(browser) {
  const a = await newSession(browser);
  const b = await newSession(browser);
  try {
    await check(
      'multi-user: second account installs and both generate at the same time',
      async () => {
        await Promise.all([login(a.page, USERS[0]), login(b.page, USERS[1])]);
        const fa = await rpc(a.page, 'get-profile', {});
        const files = await rpc(a.page, 'get-project-files', { 'project-id': fa.defaultProjectId });
        const first = files.find((f) => f.name === 'LayerCode acceptance');
        await openFile(a.page, first.id, fa.defaultTeamId);
        await createAndOpenFile(b.page, 'Second user file');
        await install(b.page, `${HELPER_URL}/manifest.json`);
        await install(b.page, `${LC_URL}/manifest.json`);
        await b.page.keyboard.press('Escape');
        const helper = await openPlugin(b.page, 'LayerCode test helper', HELPER_ORIGIN);
        await helperAction(helper, 'build', 'built');
        const [la, lb] = await Promise.all([
          openPlugin(a.page, 'LayerCode', LC_ORIGIN),
          openPlugin(b.page, 'LayerCode', LC_ORIGIN),
        ]);
        await Promise.all([
          selectAndWait(a.page, la, 'Inventory'),
          selectAndWait(b.page, lb, 'Login form'),
        ]);
        await viewerHas(la, /@for/);
        await viewerHas(lb, /Sign in/);
        if (/@for/.test(await lb.textContent('.viewer')))
          throw new Error('second user sees the first user result');
        return 'user A: Inventory list, user B: Login form';
      },
    );
  } finally {
    await a.context.close();
    await b.context.close();
  }
}

/**
 * Reads the clipboard. Plain-HTTP Penpot on a non-local host is not a secure context, so the
 * Clipboard API is missing there; the text is then pasted into a temporary field, as a user would.
 */
async function readClipboard(page) {
  if (await page.evaluate(() => window.isSecureContext && !!navigator.clipboard))
    return page.evaluate(() => navigator.clipboard.readText());
  await page.evaluate(() => {
    const t = document.createElement('textarea');
    t.id = 'lc-e2e-paste';
    t.style.cssText = 'position:fixed;top:0;left:0;width:10px;height:10px;z-index:2147483647';
    document.body.append(t);
    t.focus();
  });
  await page.keyboard.press('Control+V');
  return page.evaluate(() => {
    const t = document.getElementById('lc-e2e-paste');
    const v = t.value;
    t.remove();
    return v;
  });
}

async function waitForPenpot() {
  const deadline = Date.now() + 300000;
  while (Date.now() < deadline) {
    const ok = await fetch(`${PENPOT}/api/rpc/command/get-profile`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: '{}',
    })
      .then((r) => r.ok)
      .catch(() => false);
    if (ok) return;
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error(`Penpot is not reachable at ${PENPOT}`);
}

async function main() {
  mkdirSync(dirname(REPORT_FILE), { recursive: true });
  if (!process.env.LC_URL) serve(join(root, 'dist'), new URL(LC_URL).port);
  if (!process.env.HELPER_URL)
    serve(join(root, 'integration/penpot/helper-plugin'), new URL(HELPER_URL).port);
  await new Promise((r) => setTimeout(r, 1500));
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const meta = {
    version: pkg.version,
    commit:
      process.env.COMMIT ??
      (() => {
        try {
          const head = execSync('git rev-parse HEAD', { cwd: root }).toString().trim();
          const dirty = execSync('git status --porcelain', { cwd: root }).toString().trim();
          return dirty ? `${head}+uncommitted-changes` : head;
        } catch {
          return 'unknown';
        }
      })(),
    date: new Date().toISOString(),
    environment: process.env.ENV_LABEL ?? 'unspecified',
    penpot: PENPOT,
    pluginHost: LC_URL,
  };
  // Playwright disables Chromium's pop-up blocker by default; the blocked pass turns it back on.
  const launch = (args = [], blocker = false) =>
    chromium.launch({
      executablePath: chromePath(),
      args: ['--no-sandbox', ...args],
      ignoreDefaultArgs: blocker ? ['--disable-popup-blocking'] : [],
    });
  const browser = await launch();
  try {
    meta.browser = browser.version();
    await waitForPenpot();
    meta.penpotVersion =
      (
        await fetch(`${PENPOT}/version.txt`)
          .then((r) => (r.ok ? r.text() : ''))
          .catch(() => '')
      ).trim() || 'unknown';
    for (const u of USERS) await register(u);
    const file = await mainPass(browser);
    await multiUserPass(browser);
    await reopenPass(launch, 'pop-up blocker on, new windows blocked: ', file, { popups: false });
    if (!process.env.SKIP_OFFLINE)
      await reopenPass(launch, 'browser-level offline: ', file, { offline: true, reinstall: true });
    if (process.env.RESTART_CMD) {
      await check('Penpot server restart', async () => {
        execSync(process.env.RESTART_CMD, { stdio: 'ignore' });
        await waitForPenpot();
      });
      await reopenPass(launch, 'after Penpot restart: ', file);
    }
  } finally {
    await browser.close();
    for (const s of servers) s.kill();
  }
  const failed = results.filter((r) => r.status === 'fail');
  const report = {
    ...meta,
    passed: results.length - failed.length,
    failed: failed.length,
    results,
    observations,
  };
  writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2) + '\n');
  console.log(`\n${report.passed} passed, ${report.failed} failed. Report: ${REPORT_FILE}`);
  process.exit(failed.length > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  for (const s of servers) s.kill();
  process.exit(2);
});
