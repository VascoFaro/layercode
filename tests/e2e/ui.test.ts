import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  chromium,
  type Browser,
  type BrowserContext,
  type Frame,
  type Page,
} from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { toUi } from '../../src/penpot/messages';
import { doc, flex, node, resetIds, text } from '../builders';
import { interactionFixtures } from '../interaction-fixtures';
import { readZip } from '../../scripts/zip-archive.mjs';

const root = resolve(import.meta.dirname, '../..');
const PORT = 4571;
const BASE = `http://localhost:${PORT}`;

function findChromium(): string | undefined {
  if (process.env['CHROMIUM_PATH']) return process.env['CHROMIUM_PATH'];
  const base = '/opt/pw-browsers';
  if (!existsSync(base)) return undefined;
  for (const d of readdirSync(base).filter((n) => /^chromium-\d+$/.test(n))) {
    for (const dir of ['chrome-linux64', 'chrome-linux']) {
      const p = join(base, d, dir, 'chrome');
      if (existsSync(p)) return p;
    }
  }
  return undefined;
}

const executablePath = findChromium();
if (!executablePath && process.env['REQUIRE_BROWSER'])
  throw new Error('REQUIRE_BROWSER is set but no Chromium was found (set CHROMIUM_PATH).');
const runner = executablePath ? describe : describe.skip;

let server: ChildProcess;
let browser: Browser;
let context: BrowserContext;

const selectionMessage = (seq: number, name: string, count = 1) => {
  resetIds();
  const d = doc(
    node(name, 'board', { w: 200, h: 80, layout: flex({ direction: 'column' }) }, [
      text('Title', `Hello ${name}`),
    ]),
  );
  return toUi.selection(seq, d, count);
};

/** The sandbox Penpot 2.18 sets on the plugin iframe (observed), and the same without pop-ups. */
const PENPOT_SANDBOX =
  'allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-storage-access-by-user-activation allow-same-origin';
const NO_POPUP_SANDBOX = 'allow-scripts allow-forms allow-modals allow-same-origin';

async function embedded(sandbox?: string): Promise<{
  page: Page;
  send: (m: unknown) => Promise<void>;
  readySeen: () => Promise<number>;
}> {
  const page = await context.newPage();
  const sb = sandbox === undefined ? '' : ` sandbox="${sandbox}"`;
  await page.setContent(`<iframe id="f" title="plugin"${sb} style="width:460px;height:680px" src="${BASE}/ui.html?theme=light"></iframe>
    <script>window.received = []; window.addEventListener('message', (e) => window.received.push(e.data));</script>`);
  const frameEl = await page.waitForSelector('#f');
  const frame = (await frameEl.contentFrame())!;
  await frame.waitForSelector('#main');
  return {
    page,
    send: async (m) => {
      await page.evaluate(
        (msg) =>
          (document.getElementById('f') as HTMLIFrameElement).contentWindow!.postMessage(msg, '*'),
        m as never,
      );
    },
    readySeen: () =>
      page.evaluate(
        () =>
          (window as unknown as { received: { type: string }[] }).received.filter(
            (m) => m.type === 'ui-ready',
          ).length,
      ),
  };
}

const inFrame = async (page: Page) => (await (await page.waitForSelector('#f')).contentFrame())!;

/**
 * Sends one of the synthetic interaction fixtures as a Penpot selection. Penpot itself is never
 * available in this suite: the test page plays the host and posts the selection message.
 */
async function withFixture(name: string): Promise<{ page: Page; f: Frame }> {
  const { page, send } = await embedded();
  const f = await inFrame(page);
  await send(toUi.selection(1, interactionFixtures[name]!(), 1));
  await f.waitForSelector('.viewer');
  return { page, f };
}

/** Text of every generated file, read from the code viewer one file tab at a time. */
async function filesText(f: Frame): Promise<Record<string, string>> {
  await f.click('[data-view=code]');
  const paths = await f.$$eval('#file-tabs [role=tab]', (tabs) =>
    tabs.map((t) => t.getAttribute('title') ?? ''),
  );
  const out: Record<string, string> = {};
  for (const p of paths) {
    await f.click(`#file-tabs [title="${p}"]`);
    await f.waitForSelector(`.viewer[aria-label="Generated ${p}"]`);
    out[p] = (await f.textContent('.viewer')) ?? '';
  }
  return out;
}

async function componentCode(f: Frame): Promise<string> {
  await f.click('[data-view=code]');
  await f.click('#file-tabs [data-role=component]');
  await f.waitForSelector('.viewer[aria-label$=".component.ts"]');
  return (await f.textContent('.viewer')) ?? '';
}

const candidateBox = (id: string) => `[data-candidate="${id}"]`;

runner('inspector UI (Chromium)', () => {
  beforeAll(async () => {
    // Build into a separate folder so this suite never races the tests that read dist/.
    execFileSync('node', [join(root, 'scripts/build.mjs')], {
      stdio: 'pipe',
      env: { ...process.env, LAYERCODE_OUT_DIR: 'dist-e2e' },
    });
    server = spawn('node', [join(root, 'scripts/serve.mjs'), 'dist-e2e'], {
      env: { ...process.env, PORT: String(PORT) },
      stdio: 'pipe',
    });
    await new Promise<void>((res, rej) => {
      server.stdout?.on('data', (d: Buffer) => d.toString().includes('served') && res());
      server.on('error', rej);
      setTimeout(() => rej(new Error('server did not start')), 5000);
    });
    browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
    context = await browser.newContext({
      viewport: { width: 460, height: 680 },
      acceptDownloads: true,
    });
  });
  afterAll(async () => {
    await browser?.close();
    server?.kill();
  });

  it('renders generated code with line numbers in preview mode and reports no console errors', async () => {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.goto(`${BASE}/ui.html`);
    await page.waitForSelector('.viewer');
    expect(await page.textContent('.viewer')).toContain(
      '<form class="form-login" (submit)="onSubmit($event)">',
    );
    expect(await page.locator('.ln').first().textContent()).toBe('1');
    expect(await page.textContent('#selection-label')).toMatch(/Preview mode/);
    expect(await page.textContent('#status')).toMatch(/5 files/);
    expect(errors).toEqual([]);
    await page.close();
  });

  it('searches the shown file, jumps between matches and focuses the search with the slash key', async () => {
    const page = await context.newPage();
    await page.goto(`${BASE}/ui.html`);
    await page.waitForSelector('.viewer');
    await page.locator('.viewer').focus();
    await page.keyboard.press('/');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('code-search');
    await page.keyboard.type('button');
    const total = await page.locator('.line.match').count();
    expect(total).toBeGreaterThan(0);
    expect(await page.textContent('.search-count')).toBe(
      `${total} match${total === 1 ? '' : 'es'}`,
    );
    await page.keyboard.press('Enter');
    expect(await page.locator('.line.match-current').count()).toBe(1);
    // The line-number gutter is not searched, and Shift+Enter starts from the last match.
    await page.fill('#code-search', '7');
    const expected = await page.evaluate(
      () =>
        [...document.querySelectorAll('.line .lc')].filter((n) =>
          (n.textContent ?? '').includes('7'),
        ).length,
    );
    expect(await page.locator('.line.match').count()).toBe(expected);
    if (expected > 1) {
      await page.locator('#code-search').press('Shift+Enter');
      expect(await page.textContent('.search-count')).toBe(`${expected} of ${expected}`);
    }
    await page.fill('#code-search', 'zzz-not-present');
    expect(await page.textContent('.search-count')).toBe('No matches');
    expect(await page.locator('.line.match').count()).toBe(0);
    await page.close();
  });

  it('runs the offline self-test and builds a diagnostic report without design content', async () => {
    const page = await context.newPage();
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    await page.goto(`${BASE}/ui.html`);
    await page.waitForSelector('.viewer');
    await page.keyboard.press('Alt+5');
    await page.waitForSelector('#selftest-run');
    const before = requests.length;
    await page.click('#selftest-run');
    await page.waitForFunction(() => document.querySelectorAll('.selftest li').length >= 6);
    const items = await page.locator('.selftest li').allTextContents();
    expect(items.every((t) => t.startsWith('PASS'))).toBe(true);
    expect(requests.length).toBe(before);
    const report = JSON.parse((await page.textContent('.diagnostics-report')) ?? '{}');
    expect(report.declaredPermissions).toEqual(['content:read']);
    expect(report.configValid).toBe(true);
    expect(JSON.stringify(report)).not.toMatch(/Form|Sign in|https?:/);
    await page.close();
  });

  it('switches files with the keyboard and preserves the chosen file across settings changes', async () => {
    const page = await context.newPage();
    await page.goto(`${BASE}/ui.html`);
    await page.waitForSelector('.viewer');
    await page.focus('#file-tabs [aria-selected=true]');
    await page.keyboard.press('ArrowRight');
    expect(await page.getAttribute('#file-tabs [aria-selected=true]', 'data-role')).toBe('style');
    expect(await page.textContent('.viewer')).toContain(':host');
    await page.keyboard.press('End');
    expect(await page.getAttribute('#file-tabs [aria-selected=true]', 'data-role')).toBe('spec');
    await page.selectOption('#arch', 'standalone');
    await page.waitForFunction(() => !document.querySelector('#file-tabs [data-role=module]'));
    expect(await page.getAttribute('#file-tabs [aria-selected=true]', 'data-role')).toBe('spec');
    await page.close();
  });

  it('applies architecture and settings to the generated files', async () => {
    const page = await context.newPage();
    await page.goto(`${BASE}/ui.html`);
    await page.selectOption('#arch', 'standalone');
    await page.click('[data-role=component]');
    await page.waitForFunction(() =>
      document.querySelector('.viewer')?.textContent?.includes('standalone: true'),
    );
    await page.click('#open-settings');
    await page.selectOption('#set-styleFormat', 'css');
    await page.click('.settings__actions .primary');
    await page.waitForFunction(() =>
      document.querySelector('[data-role=style]')?.getAttribute('title')?.endsWith('.css'),
    );
    await page.close();
  });

  it('copies and downloads the current file and exports a valid ZIP', async () => {
    const page = await context.newPage();
    await page.goto(`${BASE}/ui.html`);
    await page.waitForSelector('.viewer');
    await page.click('#copy');
    await page.waitForFunction(() =>
      /Copied|Copy failed/.test(document.getElementById('copy')?.textContent ?? ''),
    );
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
    expect(file.suggestedFilename()).toBe('form-login.component.html');
    const [zip] = await Promise.all([page.waitForEvent('download'), page.click('#zip')]);
    expect(zip.suggestedFilename()).toBe('form-login.zip');
    const dir = mkdtempSync(join(tmpdir(), 'lc-e2e-'));
    try {
      const p = join(dir, 'x.zip');
      await zip.saveAs(p);
      // Independent integrity check (headers, sizes, CRC-32) of the downloaded archive.
      expect(readZip(readFileSync(p)).map((e) => e.name)).toContain(
        'form-login/form-login.component.ts',
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    await page.close();
  });

  it('honours the theme parameter and stays usable in a narrow panel', async () => {
    const page = await context.newPage();
    await page.setViewportSize({ width: 320, height: 600 });
    await page.goto(`${BASE}/ui.html?theme=dark`);
    await page.waitForSelector('.viewer');
    expect(await page.evaluate(() => document.documentElement.dataset['theme'])).toBe('dark');
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);
    await page.close();
  });

  it('loads with the URL shape Penpot uses for manifest v2 plugins', async () => {
    // Penpot adds cache-busting query parameters and moves the UI query into the fragment.
    const page = await context.newPage();
    const response = await page.goto(
      `${BASE}/ui.html?version=test&__penpot_plugin_resource_cache_bust=test#theme=dark`,
    );
    expect(response?.status()).toBe(200);
    await page.waitForSelector('.viewer');
    expect(await page.evaluate(() => document.documentElement.dataset['theme'])).toBe('dark');
    const manifest = await page.request.get(`${BASE}/manifest.json?version=test`);
    expect(manifest.status()).toBe(200);
    expect(manifest.headers()['access-control-allow-origin']).toBe('*');
    expect(manifest.headers()['cache-control']).toBe('no-store');
    expect((await manifest.json()) as { permissions: string[] }).toMatchObject({
      permissions: ['content:read'],
    });
    await page.close();
  });

  it('exposes accessible names, roles and a live status region', async () => {
    const page = await context.newPage();
    await page.goto(`${BASE}/ui.html`);
    await page.waitForSelector('.viewer');
    const unnamed = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('button, select, input, textarea')]
        .filter((el) => {
          if (el.hasAttribute('hidden') || (el as HTMLInputElement).type === 'file') return false;
          const labelled =
            (el as HTMLInputElement).labels?.length ||
            el.getAttribute('aria-label') ||
            el.textContent?.trim();
          return !labelled;
        })
        .map((el) => el.outerHTML.slice(0, 80)),
    );
    expect(unnamed).toEqual([]);
    expect(await page.getAttribute('#status', 'aria-live')).toBe('polite');
    expect(await page.locator('[role=tablist]').count()).toBe(2);
    expect(await page.getAttribute('.viewer', 'tabindex')).toBe('0');
    await page.close();
  });

  it('inside a Penpot-like sandbox without allow-downloads, saves through a pop-up', async () => {
    const { page, send } = await embedded(PENPOT_SANDBOX);
    const f = await inFrame(page);
    await send(selectionMessage(1, 'Alpha'));
    await f.waitForSelector('.viewer');
    const popup = context.waitForEvent('page');
    const download = new Promise<string>((resolve) =>
      context.once('page', (p) => p.once('download', (d) => resolve(d.suggestedFilename()))),
    );
    await f.click('#zip');
    await popup;
    expect(await download).toMatch(/\.zip$/);
    // A pop-up download cannot be confirmed from inside the frame, so the copy fallback is always named.
    expect(await f.textContent('#export-help')).toMatch(/If no file was saved.*Copy all/);
    await page.close();
  });

  it('with pop-ups blocked, reports the blocked download and keeps copying usable', async () => {
    const { page, send } = await embedded(NO_POPUP_SANDBOX);
    const f = await inFrame(page);
    await send(selectionMessage(1, 'Alpha'));
    await f.waitForSelector('.viewer');
    let popups = 0;
    context.on('page', () => (popups += 1));
    await f.click('#download');
    await f.waitForSelector('#export-help:not([hidden])');
    expect(await f.textContent('#export-help')).toMatch(/blocked the download window/);
    await f.click('#zip');
    expect(await f.textContent('#export-help')).toMatch(/Nothing was saved/);
    await f.click('#copy-all');
    await f.waitForFunction(() =>
      /Copied \d+ files/.test(document.querySelector('#export-help')?.textContent ?? ''),
    );
    expect(popups).toBe(0);
    await page.close();
  });

  it('follows Penpot messages: handshake, selection, live updates, stale and invalid messages, clearing', async () => {
    const { page, send, readySeen } = await embedded();
    const f = await inFrame(page);
    await page.waitForFunction(() =>
      (window as unknown as { received: { type: string }[] }).received.some(
        (m) => m.type === 'ui-ready',
      ),
    );
    expect(await readySeen()).toBe(1);
    expect(await f.textContent('#selection-label')).toBe('Waiting for Penpot…');

    await send(toUi.theme('dark'));
    await send(selectionMessage(1, 'Alpha'));
    await f.waitForSelector('.viewer');
    expect(await f.textContent('#selection-label')).toBe('Alpha');
    expect(await f.textContent('.viewer')).toContain('Hello Alpha');
    expect(await f.evaluate(() => document.documentElement.dataset['theme'])).toBe('dark');
    expect(await f.inputValue('#name')).toBe('alpha');

    await send(selectionMessage(3, 'Gamma'));
    await f.waitForFunction(() =>
      document.querySelector('.viewer')?.textContent?.includes('Hello Gamma'),
    );
    await send(selectionMessage(2, 'Stale'));
    await send({ type: 'selection', seq: 100 });
    await send('garbage');
    await f.waitForTimeout(150);
    expect(await f.textContent('.viewer')).toContain('Hello Gamma');
    expect(await f.textContent('.viewer')).not.toContain('Stale');

    await send({
      source: 'layercode',
      type: 'selection',
      seq: 99,
      selectionCount: 1,
      document: { version: 7 },
    });
    await f.waitForSelector('.state');
    expect(await f.locator('.viewer').count()).toBe(0);
    await send(toUi.selection(101, null, 0));
    await f.waitForFunction(() =>
      document.querySelector('#main')?.textContent?.includes('Select an element in Penpot'),
    );
    await f.waitForSelector('.state');
    expect(await f.textContent('#main')).toContain('Select an element in Penpot');
    expect(await f.locator('.viewer').count()).toBe(0);
    await page.close();
  });

  it('ignores messages in preview mode and messages from windows other than the parent', async () => {
    const page = await context.newPage();
    await page.goto(`${BASE}/ui.html`);
    await page.waitForSelector('.viewer');
    await page.evaluate((m) => window.postMessage(m, '*'), selectionMessage(1, 'Intruder'));
    await page.waitForTimeout(150);
    expect(await page.textContent('.viewer')).not.toContain('Intruder');
    await page.close();

    const { page: host, send } = await embedded();
    const f = await inFrame(host);
    await send(selectionMessage(1, 'Legit'));
    await f.waitForFunction(() =>
      document.querySelector('.viewer')?.textContent?.includes('Legit'),
    );
    await host.evaluate(
      (m) => {
        const sibling = document.createElement('iframe');
        document.body.append(sibling);
        const target = (document.getElementById('f') as HTMLIFrameElement).contentWindow!;
        // Posted with the sibling frame's window as the apparent source.
        (sibling.contentWindow as Window & { eval: (s: string) => void }).eval(
          `window.top.frames[0].postMessage(${JSON.stringify(m)}, '*')`,
        );
        void target;
      },
      selectionMessage(2, 'Sibling'),
    );
    await f.waitForTimeout(150);
    expect(await f.textContent('.viewer')).toContain('Legit');
    expect(await f.textContent('.viewer')).not.toContain('Sibling');
    await host.close();
  });

  it('renders hostile layer names and text as inert text', async () => {
    const { page, send } = await embedded();
    const f = await inFrame(page);
    let dialogs = 0;
    page.on('dialog', async (d) => {
      dialogs += 1;
      await d.dismiss();
    });
    resetIds();
    const evil = '<img src=x onerror=alert(1)><script>alert(2)</script>';
    const d = doc(
      node(`Card/${evil}`, 'board', { w: 100, h: 40, layout: flex() }, [
        text(evil, evil),
        node(`Button/${evil}`, 'board', { w: 60, h: 24, fill: '#111111' }, [text('l', evil)]),
      ]),
    );
    await send(toUi.selection(1, d, 1));
    await f.waitForSelector('.viewer');
    for (const tab of ['inspect', 'quality']) {
      await f.click(`[data-view=${tab}]`);
      await f.waitForTimeout(50);
    }
    await f.click('[data-view=code]');
    expect(await f.locator('img[src=x], script:not([src])').count()).toBe(0);
    expect(await f.locator('#selection-label').textContent()).toContain('<img');
    expect(dialogs).toBe(0);
    await page.close();
  });

  it('shows quality findings, filters them and offers navigation only inside Penpot', async () => {
    const { page, send } = await embedded();
    const f = await inFrame(page);
    resetIds();
    const d = doc(
      node('Misc', 'board', { w: 100, h: 100, fill: '#ffffff' }, [
        node('Mystery', 'unknown', { x: 10, y: 10, w: 10, h: 10 }),
      ]),
    );
    await send(toUi.selection(1, d, 1));
    await f.waitForSelector('.viewer');
    expect(await f.textContent('#quality-count')).toBe('1');
    await f.click('[data-view=quality]');
    expect(await f.textContent('.findings')).toContain('LC-SHAPE-001');
    await f.selectOption('select[aria-label="Filter findings"]', 'error');
    expect(await f.textContent('#main')).toContain('No findings in this category.');
    await f.selectOption('select[aria-label="Filter findings"]', 'warning');
    await f.click('.finding .link');
    await page.waitForFunction(() =>
      (window as unknown as { received: { type: string }[] }).received.some(
        (m) => m.type === 'select-node',
      ),
    );
    await page.close();
  });

  it('sends live toggle and refresh to the plugin', async () => {
    const { page, send } = await embedded();
    const f = await inFrame(page);
    await send(selectionMessage(1, 'Alpha'));
    await f.waitForSelector('.viewer');
    await f.uncheck('#live');
    await f.click('#refresh');
    // postMessage is asynchronous: wait for delivery instead of reading the log immediately.
    await page.waitForFunction(() =>
      (window as unknown as { received: { type: string }[] }).received.some(
        (m) => m.type === 'refresh',
      ),
    );
    const types = await page.evaluate(() =>
      (window as unknown as { received: { type: string; enabled?: boolean }[] }).received.map(
        (m) => m.type + (m.enabled === undefined ? '' : `:${m.enabled}`),
      ),
    );
    expect(types).toEqual(expect.arrayContaining(['ui-ready', 'live:false', 'refresh']));
    expect(await f.textContent('#status')).toMatch(/live paused/);
    await page.close();
  });

  it('makes no network requests beyond its own origin', async () => {
    const page = await context.newPage();
    const external: string[] = [];
    page.on('request', (r) => {
      if (!r.url().startsWith(BASE) && !r.url().startsWith('blob:') && !r.url().startsWith('data:'))
        external.push(r.url());
    });
    await page.goto(`${BASE}/ui.html`);
    await page.waitForSelector('.viewer');
    await page.click('#open-settings');
    await page.click('.settings__actions .primary');
    expect(external).toEqual([]);
    await page.close();
  });

  it('imports and exports settings', async () => {
    const page = await context.newPage();
    await page.goto(`${BASE}/ui.html`);
    await page.click('#open-settings');
    await page.setInputFiles('#set-import', {
      name: 'c.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({ schemaVersion: 1, prefix: 'kit', architecture: 'standalone' }),
      ),
    });
    await page.waitForFunction(() =>
      document.querySelector('.settings__status')?.textContent?.includes('imported'),
    );
    expect(await page.inputValue('#set-prefix')).toBe('kit');
    await page.setInputFiles('#set-import', {
      name: 'bad.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        '{"schemaVersion":1,"mappings":[{"designComponent":"A","selector":"x"}]}',
      ),
    });
    await page.waitForFunction(() =>
      document.querySelector('.settings__status')?.textContent?.startsWith('Not imported'),
    );
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('text=Export settings'),
    ]);
    expect(download.suggestedFilename()).toBe('layercode.config.json');
    await page.close();
  });
  it('announces a Data import only together with the updated contract (same task)', async () => {
    const page = await context.newPage();
    await page.goto(`${BASE}/ui.html`);
    await page.waitForSelector('.viewer');
    await page.click('[data-view=data]');
    await page.fill(
      '#data-paste',
      'openapi: 3.0.3\ninfo: {title: Demo, version: "1"}\npaths: {}\ncomponents:\n  schemas:\n    Task:\n      type: object\n      properties:\n        id: {type: string}\n',
    );
    // Click and read the DOM in the same task: no timer can run in between, so a deferred
    // re-render would leave the success status next to the stale "No contract yet." text.
    const seen = await page.evaluate(() => {
      const button = [...document.querySelectorAll('.data button')].find(
        (b) => b.textContent === 'Import OpenAPI',
      ) as HTMLButtonElement;
      button.click();
      const panel = document.querySelector('.data');
      return {
        status: panel?.querySelector('[role=status]')?.textContent ?? '',
        text: panel?.textContent ?? '',
      };
    });
    expect(seen.status).toMatch(/^Imported 1 models/);
    expect(seen.text).toContain('Current contract: 1 models');
    expect(seen.text).not.toContain('No contract yet.');
    await page.close();
  });
  it('imports a local OpenAPI document in the Data tab without network requests', async () => {
    const page = await context.newPage();
    const errors: string[] = [];
    const external: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('request', (r) => {
      if (!r.url().startsWith(BASE) && !r.url().startsWith('data:')) external.push(r.url());
    });
    await page.goto(`${BASE}/ui.html`);
    await page.waitForSelector('.viewer');
    await page.click('[data-view=data]');
    await page.fill(
      '#data-paste',
      'openapi: 3.0.3\ninfo: {title: Demo, version: "1"}\npaths: {}\ncomponents:\n  schemas:\n    Task:\n      type: object\n      required: [id]\n      properties:\n        id: {type: string}\n        done: {type: boolean}\n        extra: {$ref: "https://example.invalid/x.json"}\n',
    );
    await page.click('text=Import OpenAPI');
    await page.waitForFunction(() =>
      document.querySelector('.data [role=status]')?.textContent?.startsWith('Imported 1 models'),
    );
    expect(await page.textContent('.data')).toContain('Current contract: 1 models');
    expect(await page.textContent('.data')).toContain('1 warnings');
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
    await page.close();
  });
  it('lists interaction candidates, switches the mode and keeps presentation output unchanged', async () => {
    const { page, f } = await withFixture('interaction-table');
    const original = await filesText(f);
    expect(Object.keys(original).length).toBe(5);

    await f.click('[data-view=interactions]');
    expect(await f.isChecked('#ix-mode-presentation')).toBe(true);
    expect(await f.textContent('#ix-summary')).toMatch(/Interactions are off/);
    expect(await f.isVisible('#ix-off-note')).toBe(true);
    // In presentation mode the list is shown but cannot be changed.
    expect(await f.locator('.interactions__list:disabled').count()).toBe(1);
    expect(await f.isDisabled(candidateBox('collection:record:sort'))).toBe(true);
    expect(await f.locator('.interactions__group h4').allTextContents()).toContain(
      'Lists and tables',
    );
    expect(
      await f.locator('.interactions__item:has([data-candidate^="collection:"])').count(),
    ).toBe(7);
    expect(await f.textContent('#status')).not.toMatch(/interactions? applied/);

    await f.check('#ix-mode-functional');
    await f.waitForFunction(() =>
      /^5 of 8 interactions applied\.$/.test(
        document.getElementById('ix-summary')?.textContent ?? '',
      ),
    );
    expect(await f.textContent('#status')).toMatch(/5 interactions applied/);
    expect(await f.locator('.interactions__list:disabled').count()).toBe(0);
    expect(await f.isChecked(candidateBox('collection:record:sort'))).toBe(true);
    expect(await f.isChecked(candidateBox('collection:record:selection'))).toBe(false);
    const functional = await componentCode(f);
    expect(functional).toContain('= signal<');
    expect(functional).toContain('recordsQueryChange');
    expect(functional).toContain('sortBy');

    await f.click('[data-view=interactions]');
    await f.click(`.interactions__item:has(${candidateBox('collection:record:sort')}) .link`);
    expect(
      await f.textContent(
        `.interactions__item:has(${candidateBox('collection:record:sort')}) .interactions__preview`,
      ),
    ).toMatch(/^Switching off: .*records\.component\.ts −\d+ lines/);
    // Previewing does not change the configuration or the output.
    expect(await f.isChecked(candidateBox('collection:record:sort'))).toBe(true);

    await f.uncheck(candidateBox('collection:record:sort'));
    await f.waitForFunction(() =>
      /^4 of 8/.test(document.getElementById('ix-summary')?.textContent ?? ''),
    );
    expect(await f.evaluate(() => document.activeElement?.getAttribute('data-candidate'))).toBe(
      'collection:record:sort',
    );
    expect(await f.textContent('.interactions [role=status]')).toMatch(/Sorting \(Record\)/);
    const withoutSort = await componentCode(f);
    expect(withoutSort).not.toContain('sortBy');
    expect(withoutSort).toContain('recordsQueryChange');

    await f.click('[data-view=interactions]');
    await f.check('#ix-mode-presentation');
    await f.waitForFunction(() =>
      /Interactions are off/.test(document.getElementById('ix-summary')?.textContent ?? ''),
    );
    // The stored toggle stays visible (unchecked) while the list is disabled.
    expect(await f.isChecked(candidateBox('collection:record:sort'))).toBe(false);
    expect(await filesText(f)).toEqual(original);
    await page.close();
  });

  it('generates a native dialog in functional mode and removes it when unchecked', async () => {
    const { page, f } = await withFixture('interaction-showcase');
    expect(await componentCode(f)).not.toContain('showModal');
    await f.click('[data-view=interactions]');
    await f.check('#ix-mode-functional');
    await f.waitForFunction(() =>
      /interactions applied/.test(document.getElementById('ix-summary')?.textContent ?? ''),
    );
    expect(await f.locator('.interactions__group h4').allTextContents()).toEqual([
      'Inputs',
      'Dropdowns',
      'Buttons',
      'Dialogs',
      'Navigation and disclosure',
      'Feedback',
    ]);
    expect(await componentCode(f)).toContain('showModal');
    await f.click('[data-view=interactions]');
    await f.uncheck(candidateBox('dialog:dialog-delete-workspace'));
    await f.waitForFunction(
      (sel) => !(document.querySelector(sel) as HTMLInputElement | null)?.checked,
      candidateBox('dialog:dialog-delete-workspace'),
    );
    expect(await componentCode(f)).not.toContain('showModal');
    await page.close();
  });

  it('shows unavailable interactions disabled with the reason', async () => {
    const { page, f } = await withFixture('interaction-form');
    await f.click('[data-view=interactions]');
    await f.check('#ix-mode-events');
    await f.waitForFunction(() =>
      /interactions? applied/.test(document.getElementById('ix-summary')?.textContent ?? ''),
    );
    const box = candidateBox('form:form-account:validation');
    expect(await f.isDisabled(box)).toBe(true);
    expect(await f.isChecked(box)).toBe(false);
    const describedBy = await f.getAttribute(box, 'aria-describedby');
    expect(
      await f.evaluate((id) => document.getElementById(id!)?.textContent, describedBy),
    ).toMatch(/Unavailable: Turn on Reactive Forms/);
    await page.close();
  });

  it('operates the Interactions tab with the keyboard and names every control', async () => {
    const { page, f } = await withFixture('interaction-table');
    await f.click('[data-view=code]');
    await f.locator('.viewer').focus();
    await f.press('.viewer', 'Alt+6');
    await f.waitForSelector('#ix-mode-presentation');
    expect(await f.getAttribute('[data-view=interactions]', 'aria-selected')).toBe('true');
    await f.focus('#ix-mode-presentation');
    await page.keyboard.press('ArrowDown');
    await f.waitForFunction(
      () => (document.getElementById('ix-mode-events') as HTMLInputElement | null)?.checked,
    );
    await f.waitForFunction(() =>
      /interactions applied/.test(document.getElementById('ix-summary')?.textContent ?? ''),
    );
    expect(await f.evaluate(() => document.activeElement?.id)).toBe('ix-mode-events');
    await f.focus(candidateBox('collection:record:selection'));
    await page.keyboard.press('Space');
    await f.waitForFunction(() =>
      /^6 of \d+ interactions applied/.test(
        document.getElementById('ix-summary')?.textContent ?? '',
      ),
    );
    expect(await f.evaluate(() => document.activeElement?.getAttribute('data-candidate'))).toBe(
      'collection:record:selection',
    );
    expect(await f.locator('.interactions legend').allTextContents()).toEqual([
      'Interaction mode',
      'Generated interactions',
    ]);
    const unnamed = await f.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.interactions button, .interactions input')]
        .filter(
          (el) =>
            !(
              (el as HTMLInputElement).labels?.length ||
              el.getAttribute('aria-label') ||
              el.textContent?.trim()
            ),
        )
        .map((el) => el.id),
    );
    expect(unnamed).toEqual([]);
    await page.close();
  });

  it('round-trips interaction settings through settings import and export', async () => {
    const page = await context.newPage();
    await page.goto(`${BASE}/ui.html`);
    await page.waitForSelector('.viewer');
    await page.click('#open-settings');
    await page.setInputFiles('#set-import', {
      name: 'c.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          schemaVersion: 1,
          interactions: { mode: 'functional', toggles: { 'input:email:binding': true } },
        }),
      ),
    });
    await page.waitForFunction(() =>
      document.querySelector('.settings__status')?.textContent?.includes('imported'),
    );
    await page.setInputFiles('#set-import', {
      name: 'bad.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"schemaVersion":1,"interactions":{"mode":"scripted"}}'),
    });
    await page.waitForFunction(() =>
      /^Not imported: .*interactions\.mode/.test(
        document.querySelector('.settings__status')?.textContent ?? '',
      ),
    );
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('text=Export settings'),
    ]);
    const exported = JSON.parse(readFileSync((await download.path())!, 'utf8')) as {
      interactions: { mode: string; toggles: Record<string, boolean> };
    };
    expect(exported.interactions.mode).toBe('functional');
    expect(exported.interactions.toggles).toEqual({ 'input:email:binding': true });
    await page.click('.settings__actions .primary');
    await page.click('[data-view=interactions]');
    expect(await page.isChecked('#ix-mode-functional')).toBe(true);
    expect(await page.isChecked(candidateBox('input:email:binding'))).toBe(true);
    expect(await page.textContent('#status')).toMatch(/interactions? applied/);
    await page.close();
  });
});
