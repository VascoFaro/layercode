import { DEFAULT_CONFIG, type GeneratorConfig, type InspectionMode } from '../core/config';
import { exportZip, type ExportMode } from '../core/export';
import type { Finding, Severity } from '../core/findings';
import {
  defaultComponentName,
  generate,
  type GeneratedFile,
  type GenerationResult,
} from '../core/generate';
import type { IRDocument, IRNode } from '../core/ir';
import { qualityReportJson, qualityReportMarkdown } from '../core/report';
import { classify } from '../core/semantic';
import { parsePluginMessage, toPlugin } from '../penpot/messages';
import { clear, h } from './dom';
import { highlight, type Language } from './highlight';
import { sampleDocument } from './sample';
import { dataPanel } from './data-panel';
import { diagnosticsPanel } from './diagnostics-panel';
import { interactionsPanel } from './interactions-panel';
import { createSettings } from './settings';

type View = 'code' | 'inspect' | 'quality' | 'data' | 'diagnostics' | 'interactions';

interface State {
  document: IRDocument | null;
  selectionCount: number;
  seq: number;
  config: GeneratorConfig;
  componentName: string;
  nameTouched: boolean;
  exportMode: ExportMode;
  view: View;
  fileRole: GeneratedFile['role'];
  filePath: string | null;
  live: boolean;
  result: GenerationResult | null;
  error: string | null;
  notice: string | null;
  connected: boolean;
  preview: boolean;
  filter: 'all' | Severity | 'a11y';
}

const standalone = window.parent === window;
const state: State = {
  document: null,
  selectionCount: 0,
  seq: -1,
  config: DEFAULT_CONFIG,
  componentName: '',
  nameTouched: false,
  exportMode: 'component',
  view: 'code',
  fileRole: 'template',
  filePath: null,
  live: true,
  result: null,
  error: null,
  notice: null,
  connected: false,
  preview: standalone,
  filter: 'all',
};

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
};

const ROLE_LABEL: Record<GeneratedFile['role'], string> = {
  template: 'HTML',
  style: 'Styles',
  component: 'TypeScript',
  module: 'Module',
  spec: 'Tests',
  model: 'Models',
  integration: 'Integration',
  'integration-spec': 'Integration tests',
  'integration-template': 'Container HTML',
};
const ROLE_ORDER: GeneratedFile['role'][] = [
  'template',
  'style',
  'component',
  'module',
  'spec',
  'model',
];

// ---- theme -----------------------------------------------------------------------------------

function setTheme(theme: 'light' | 'dark'): void {
  document.documentElement.dataset['theme'] = theme;
}
// Penpot moves the UI query of manifest v2 plugins into the URL fragment, so read both.
const themeParam =
  new URLSearchParams(location.search).get('theme') ??
  new URLSearchParams(location.hash.replace(/^#\/?\??/, '')).get('theme');
setTheme(
  themeParam === 'dark' || themeParam === 'light'
    ? themeParam
    : window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light',
);

// ---- generation ------------------------------------------------------------------------------

let regenTimer: number | undefined;
function scheduleGenerate(): void {
  window.clearTimeout(regenTimer);
  regenTimer = window.setTimeout(runGenerate, 40);
}

/** Generates the current selection with a configuration; the caller handles errors. */
function generateWith(config: GeneratorConfig): GenerationResult | null {
  if (!state.document) return null;
  return generate({
    document: state.document,
    config: { ...config },
    ...(state.componentName ? { componentName: state.componentName } : {}),
  });
}

function runGenerate(): void {
  if (!state.document) {
    state.result = null;
    renderAll();
    return;
  }
  try {
    state.result = generateWith(state.config);
    state.error = null;
  } catch (e) {
    state.result = null;
    state.error = e instanceof Error ? e.message : 'Generation failed.';
  }
  renderAll();
}

// ---- messaging -------------------------------------------------------------------------------

window.addEventListener('message', (event: MessageEvent) => {
  // Only the embedding Penpot window may talk to the UI; in preview mode there is no host at all.
  if (standalone || event.source !== window.parent) return;
  const msg = parsePluginMessage(event.data);
  if (!msg) return;
  state.connected = true;
  if (msg.type === 'theme') setTheme(msg.theme);
  else if (msg.type === 'selection') {
    if (msg.seq <= state.seq) return; // stale
    state.seq = msg.seq;
    state.preview = false;
    state.document = msg.document;
    state.selectionCount = msg.selectionCount;
    state.notice = msg.error ?? null;
    if (msg.document && !state.nameTouched)
      state.componentName = defaultComponentName(msg.document);
    if (!msg.document) state.result = null;
    scheduleGenerate();
  } else if (msg.type === 'navigate-result') {
    state.notice = msg.ok ? null : 'The element could not be selected in Penpot.';
    renderFooter();
  }
});

function post(message: ReturnType<(typeof toPlugin)[keyof typeof toPlugin]>): void {
  // The target origin of the Penpot host is not known at build time. Messages carry no secrets.
  if (!standalone) window.parent.postMessage(message, '*');
}

// ---- clipboard & download --------------------------------------------------------------------

/** Synchronous selection-based copy; works inside sandboxed frames where the async API may be blocked. */
function copyWithSelection(text: string): boolean {
  const area = h('textarea', { 'aria-hidden': 'true', class: 'visually-hidden' });
  area.value = text;
  document.body.append(area);
  area.select();
  let ok: boolean;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

async function copyText(text: string): Promise<boolean> {
  if (copyWithSelection(text)) return true;
  try {
    // The permission prompt of the async API can stay pending in frames, so never wait for it indefinitely.
    await Promise.race([
      navigator.clipboard.writeText(text),
      new Promise<never>((_, reject) => window.setTimeout(reject, 1500)),
    ]);
    return true;
  } catch {
    return false;
  }
}

/**
 * - `started`: a normal download link was used (standalone tab).
 * - `unconfirmed`: a pop-up was used; browsers that block new windows can still hand back a live
 *   window object (observed in Chromium with new windows blocked), so success cannot be confirmed.
 * - `blocked`: the browser refused the pop-up outright.
 */
type DownloadOutcome = 'started' | 'unconfirmed' | 'blocked';

/**
 * Saves a file through the browser, only ever from a user click.
 *
 * Penpot hosts the plugin in a sandboxed iframe without `allow-downloads` (observed in Penpot
 * 2.18), so a download link clicked inside the frame is silently dropped. The sandbox Penpot sets
 * does include `allow-popups` and `allow-popups-to-escape-sandbox`, so when embedded the link is
 * clicked in a blank pop-up of the same origin that is closed again right away. Nothing is loaded
 * into the pop-up, the blob URL is revoked shortly after, and the pop-up's `opener` is cleared.
 *
 * If the browser refuses the pop-up the download is reported as blocked. Some blocking modes still
 * return a window object, so a pop-up download is reported as unconfirmed and the caller always
 * shows how to copy instead; copying needs no pop-up and no permission.
 * Standalone (own tab) a normal download link is used.
 */
function downloadBlob(name: string, data: BlobPart, type: string): DownloadOutcome {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const revoke = (): void => {
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  const clickAnchor = (doc: Document): void => {
    const a = doc.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    a.className = 'visually-hidden';
    doc.body.append(a);
    a.click();
    a.remove();
  };
  if (window.top === window) {
    clickAnchor(document);
    revoke();
    return 'started';
  }
  let popup: Window | null;
  try {
    popup = window.open('', '_blank');
  } catch {
    popup = null;
  }
  if (!popup) {
    URL.revokeObjectURL(url);
    return 'blocked';
  }
  try {
    clickAnchor(popup.document);
    popup.opener = null;
    const opened = popup;
    window.setTimeout(() => opened.close(), 1500);
    revoke();
    return 'unconfirmed';
  } catch {
    popup.close();
    URL.revokeObjectURL(url);
    return 'blocked';
  }
}

const BLOCKED_HELP =
  'The browser blocked the download window (pop-ups are disabled for this site). Nothing was saved. Use "Copy" or "Copy all" and paste into your editor, or ask for pop-ups to be allowed for the Penpot site.';
const UNCONFIRMED_HELP =
  'A download window was opened briefly. If no file was saved, this browser blocks pop-ups or downloads for the Penpot site: use "Copy" or "Copy all" and paste into your editor instead.';
const COPY_HELP =
  'Copying was refused by the browser. Select the code in the viewer and press Ctrl+C (⌘C on macOS).';

/** Help text for a download outcome; null when nothing needs explaining. */
function downloadHelp(outcome: DownloadOutcome): string | null {
  if (outcome === 'blocked') return BLOCKED_HELP;
  if (outcome === 'unconfirmed') return UNCONFIRMED_HELP;
  return null;
}

/** Shows (or clears) the export help line under the footer. */
function exportHelp(text: string | null): void {
  const box = $('export-help');
  box.textContent = text ?? '';
  box.hidden = text === null;
}

/** All generated files in one text, each preceded by a marker line with its path. */
function allFilesText(result: GenerationResult): string {
  return result.files.map((f) => `===== ${f.path} =====\n${f.content}`).join('\n');
}

// ---- rendering -------------------------------------------------------------------------------

function currentFile(): GeneratedFile | null {
  const files = state.result?.files ?? [];
  return (
    files.find((f) => f.path === state.filePath) ??
    files.find((f) => f.role === state.fileRole) ??
    files[0] ??
    null
  );
}

function renderAll(): void {
  syncControls();
  renderHeader();
  renderTabs();
  renderMain();
  renderFooter();
}

function renderHeader(): void {
  const label = $('selection-label');
  if (state.preview) label.textContent = 'Preview mode — sample design';
  else if (!state.connected) label.textContent = 'Waiting for Penpot…';
  else if (state.selectionCount === 0) label.textContent = 'Nothing selected';
  else if (state.document)
    label.textContent = `${state.document.root.name}${state.selectionCount > 1 ? ` (+${state.selectionCount - 1} more)` : ''}`;
  else label.textContent = `${state.selectionCount} selected`;
}

function renderTabs(): void {
  const files = state.result?.files ?? [];
  const bar = $('file-tabs');
  clear(bar);
  bar.hidden = state.view !== 'code';
  const current = currentFile();
  const ordered = ROLE_ORDER.flatMap((role) =>
    files.filter((x) => x.role === role).sort((a, b) => a.path.localeCompare(b.path)),
  );
  ordered.forEach((f) => {
    const role = f.role;
    const unique = files.filter((x) => x.role === role).length === 1;
    const selected = current?.path === f.path;
    bar.append(
      h(
        'button',
        {
          role: 'tab',
          type: 'button',
          class: 'tab',
          'aria-selected': String(selected),
          tabindex: selected ? '0' : '-1',
          'data-role': role,
          title: f.path,
          onclick: () => {
            state.fileRole = role;
            state.filePath = f.path;
            renderAll();
          },
        },
        unique ? ROLE_LABEL[role] : f.path,
      ),
    );
  });
  document.querySelectorAll<HTMLButtonElement>('#view-tabs button').forEach((b) => {
    const on = b.dataset['view'] === state.view;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  });
  const q = $('quality-count');
  const n =
    state.result?.findings.filter((f) => f.severity === 'error' || f.severity === 'warning')
      .length ?? 0;
  q.textContent = n > 0 ? String(n) : '';
  q.hidden = n === 0;
}

function renderMain(): void {
  const main = $('main');
  // Panels are rebuilt after every regeneration: remember the focused control to restore it.
  const focused = main.contains(document.activeElement) ? document.activeElement?.id : '';
  clear(main);
  main.setAttribute('aria-busy', 'false');
  if (state.error) {
    main.append(
      h(
        'div',
        { class: 'state state--error', role: 'alert' },
        h('strong', {}, 'Generation failed'),
        h('p', {}, state.error),
      ),
    );
    return;
  }
  if (state.view === 'data') {
    main.append(
      dataPanel({
        getConfig: () => state.config,
        setConfig: (c) => {
          state.config = c;
          syncControls();
          scheduleGenerate();
        },
        findings: () => state.result?.findings ?? [],
        rerender: renderMain,
      }),
    );
    return;
  }
  if (state.view === 'interactions') {
    main.append(
      interactionsPanel({
        getConfig: () => state.config,
        setConfig: (c) => {
          // Regenerate right away so the rebuilt panel never shows the previous result.
          window.clearTimeout(regenTimer);
          state.config = c;
          syncControls();
          runGenerate();
        },
        result: () => state.result,
        trial: (c) => {
          try {
            return generateWith(c);
          } catch {
            return null;
          }
        },
        showCode: () => {
          state.view = 'code';
          state.fileRole = 'component';
          state.filePath = null;
          renderAll();
        },
      }),
    );
    if (focused) document.getElementById(focused)?.focus();
    return;
  }
  if (state.view === 'diagnostics') {
    main.append(
      diagnosticsPanel({
        getConfig: () => state.config,
        connected: () => state.connected,
        copy: copyText,
        download: (name, text) => downloadBlob(name, text, 'application/json'),
      }),
    );
    return;
  }
  if (!state.result) {
    main.append(emptyState());
    return;
  }
  if (state.view === 'code') main.append(codeView(currentFile()));
  else if (state.view === 'inspect') main.append(inspectView());
  else main.append(qualityView(state.result));
}

function emptyState(): HTMLElement {
  if (!state.connected && !state.preview)
    return h(
      'div',
      { class: 'state', role: 'status' },
      h('strong', {}, 'Connecting to Penpot…'),
      h('p', {}, 'The inspector updates as soon as the plugin reports the current selection.'),
    );
  if (state.selectionCount > 0)
    return h(
      'div',
      { class: 'state', role: 'status' },
      h('strong', {}, state.notice ?? 'Preparing output…'),
    );
  return h(
    'div',
    { class: 'state', role: 'status' },
    h('strong', {}, 'Select an element in Penpot'),
    h('p', {}, 'Pick a board, component or layer to see the generated Angular code.'),
  );
}

function codeView(file: GeneratedFile | null): HTMLElement {
  if (!file) return h('div', { class: 'state' }, 'No file');
  const lines = highlight(file.content, file.language as Language);
  const code = h('code', { class: 'code' });
  const frag = document.createDocumentFragment();
  lines.forEach((tokens, i) => {
    const line = h(
      'span',
      { class: 'line' },
      h('span', { class: 'ln', 'aria-hidden': 'true' }, String(i + 1)),
    );
    const content = h('span', { class: 'lc' });
    for (const t of tokens)
      content.append(
        t.cls === 'plain'
          ? document.createTextNode(t.text)
          : h('span', { class: `tok-${t.cls}` }, t.text),
      );
    content.append('\n');
    line.append(content);
    frag.append(line);
  });
  code.append(frag);
  const viewer = h(
    'pre',
    { class: 'viewer', tabindex: '0', role: 'region', 'aria-label': `Generated ${file.path}` },
    code,
  );
  return h('div', { class: 'code-wrap' }, searchBar(viewer), viewer);
}

/** Remembered while the page lives; never persisted and never sent anywhere. */
let searchText = '';

function searchBar(viewer: HTMLElement): HTMLElement {
  const count = h('span', { class: 'search-count', role: 'status', 'aria-live': 'polite' });
  const input = h('input', {
    type: 'search',
    id: 'code-search',
    class: 'search',
    placeholder: 'Search in file ( / )',
    'aria-label': 'Search in the shown file',
    value: searchText,
  }) as HTMLInputElement;
  let current = -1;
  const lines = (): HTMLElement[] => Array.from(viewer.querySelectorAll<HTMLElement>('.line'));
  const matches = (): HTMLElement[] => lines().filter((l) => l.classList.contains('match'));
  const apply = (): void => {
    searchText = input.value;
    const needle = searchText.toLowerCase();
    current = -1;
    for (const l of lines()) {
      const hit =
        needle.length > 0 &&
        (l.querySelector('.lc')?.textContent ?? '').toLowerCase().includes(needle);
      l.classList.toggle('match', hit);
      l.classList.remove('match-current');
    }
    const n = matches().length;
    count.textContent =
      needle.length === 0 ? '' : n === 0 ? 'No matches' : `${n} match${n === 1 ? '' : 'es'}`;
  };
  const step = (dir: 1 | -1): void => {
    const all = matches();
    if (all.length === 0) return;
    all[current]?.classList.remove('match-current');
    current =
      current < 0 ? (dir === 1 ? 0 : all.length - 1) : (current + dir + all.length) % all.length;
    const target = all[current] as HTMLElement;
    target.classList.add('match-current');
    target.scrollIntoView({ block: 'center' });
    count.textContent = `${current + 1} of ${all.length}`;
  };
  input.addEventListener('input', apply);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      step(e.shiftKey ? -1 : 1);
    } else if (e.key === 'Escape') {
      input.value = '';
      apply();
      viewer.focus();
    }
  });
  queueMicrotask(apply);
  return h('div', { class: 'search-bar' }, input, count);
}

const describeFill = (n: IRNode): string => {
  const f = n.fills[0];
  if (!f) return 'none';
  if (f.gradient) return `${f.gradient.type} gradient`;
  if (f.image) return 'image';
  return `${f.color ?? ''}${f.opacity < 1 ? ` @ ${Math.round(f.opacity * 100)}%` : ''}${f.tokenName ? ` (${f.tokenName})` : ''}`;
};

function propRow(k: string, v: string): HTMLElement {
  return h('div', { class: 'prop' }, h('dt', {}, k), h('dd', {}, v));
}

function inspectView(): HTMLElement {
  const doc = state.document;
  const wrap = h('div', { class: 'panel' });
  if (!doc) return wrap;
  const r = doc.root;
  const sem = classify(r, state.config);
  const lay = r.layout
    ? `${r.layout.kind} ${r.layout.direction}${r.layout.wrap ? ' wrap' : ''}, gap ${r.layout.rowGap}/${r.layout.columnGap}`
    : 'none (inferred when possible)';
  wrap.append(
    h(
      'section',
      {},
      h('h3', {}, 'Element'),
      h(
        'dl',
        {},
        propRow('Name', r.name),
        propRow('Type', r.kind),
        propRow('Size', `${Math.round(r.box.width)} × ${Math.round(r.box.height)}`),
        propRow('Mode', state.result?.mode ?? '–'),
        propRow('Component', r.component?.name ?? (r.component ? 'yes' : 'no')),
      ),
    ),
    h(
      'section',
      {},
      h('h3', {}, 'Design properties'),
      h(
        'dl',
        {},
        propRow('Fill', describeFill(r)),
        propRow(
          'Stroke',
          r.strokes[0] ? `${r.strokes[0].width}px ${r.strokes[0].color ?? ''}` : 'none',
        ),
        propRow('Radius', r.radius.join(' ')),
        propRow('Shadows', String(r.shadows.length)),
        propRow('Opacity', String(r.opacity)),
      ),
    ),
    h(
      'section',
      {},
      h('h3', {}, 'Layout'),
      h(
        'dl',
        {},
        propRow('Container', lay),
        propRow('Padding', r.layout ? Object.values(r.layout.padding).join(' ') : '–'),
      ),
    ),
    h(
      'section',
      {},
      h('h3', {}, 'Semantic mapping'),
      h('p', { class: 'hint' }, `Root recognised as “${sem.role}” (${sem.source}).`),
      semanticTree(r),
    ),
  );
  return wrap;
}

function semanticTree(root: IRNode): HTMLElement {
  const list = h('ul', { class: 'tree' });
  let count = 0;
  const walk = (n: IRNode, depth: number): void => {
    if (count >= 150 || n.hidden) return;
    count += 1;
    const s = classify(n, state.config);
    const item = h(
      'li',
      {},
      h('span', { class: 'tree__name' }, n.name || n.kind),
      ' ',
      h('span', { class: 'chip' }, s.mapping ? `→ <${s.mapping.selector}>` : s.role),
      s.source === 'default' ? '' : h('span', { class: 'hint' }, ` ${s.source}`),
    );
    item.style.paddingLeft = `${depth * 12}px`;
    list.append(item);
    n.children.forEach((c) => walk(c, depth + 1));
  };
  walk(root, 0);
  if (count >= 150) list.append(h('li', { class: 'hint' }, 'List truncated at 150 elements.'));
  return list;
}

const SEVERITY_LABEL: Record<Severity, string> = {
  error: 'Error',
  warning: 'Warning',
  suggestion: 'Suggestion',
  info: 'Info',
};

function qualityView(result: GenerationResult): HTMLElement {
  const wrap = h('div', { class: 'panel' });
  const select = h('select', {
    'aria-label': 'Filter findings',
    onchange: (e) => {
      state.filter = (e.target as HTMLSelectElement).value as State['filter'];
      renderMain();
    },
  });
  for (const [v, l] of [
    ['all', 'All findings'],
    ['error', 'Errors'],
    ['warning', 'Warnings'],
    ['suggestion', 'Suggestions'],
    ['info', 'Information'],
    ['a11y', 'Accessibility'],
  ]) {
    select.append(h('option', { value: v, selected: state.filter === v }, l));
  }
  const tools = h(
    'div',
    { class: 'toolbar' },
    select,
    h(
      'button',
      {
        type: 'button',
        onclick: () =>
          exportHelp(
            downloadHelp(
              downloadBlob(
                `${result.names.block}-quality-report.md`,
                qualityReportMarkdown(result),
                'text/markdown',
              ),
            ),
          ),
      },
      'Report (.md)',
    ),
    h(
      'button',
      {
        type: 'button',
        onclick: () =>
          exportHelp(
            downloadHelp(
              downloadBlob(
                `${result.names.block}-quality-report.json`,
                qualityReportJson(result),
                'application/json',
              ),
            ),
          ),
      },
      'Report (.json)',
    ),
  );
  wrap.append(
    tools,
    h(
      'p',
      { class: 'hint' },
      'Static analysis of the design and generated code. It does not run the Angular compiler.',
    ),
  );
  const shown = result.findings.filter(
    (f) =>
      state.filter === 'all' ||
      f.severity === state.filter ||
      (state.filter === 'a11y' && f.rule.includes('A11Y')),
  );
  if (shown.length === 0)
    wrap.append(h('div', { class: 'state', role: 'status' }, 'No findings in this category.'));
  const list = h('ul', { class: 'findings' });
  for (const f of shown) list.append(findingItem(f));
  wrap.append(list);
  return wrap;
}

function findingItem(f: Finding): HTMLElement {
  const nav =
    f.nodeId && !state.preview
      ? h(
          'button',
          {
            type: 'button',
            class: 'link',
            onclick: () => post(toPlugin.selectNode(f.nodeId as string)),
          },
          'Select in Penpot',
        )
      : null;
  return h(
    'li',
    { class: `finding finding--${f.severity}` },
    h(
      'div',
      { class: 'finding__head' },
      h('span', { class: 'badge' }, SEVERITY_LABEL[f.severity]),
      h('code', {}, f.rule),
      f.nodeName ? h('span', { class: 'hint' }, f.nodeName) : null,
    ),
    h('p', {}, f.message),
    h('p', { class: 'fix' }, `Fix: ${f.fix}`),
    nav,
  );
}

function renderFooter(): void {
  const file = currentFile();
  $('footer-file').textContent = state.view === 'code' && file ? file.path : '';
  const status = $('status');
  const r = state.result;
  if (state.error) status.textContent = 'Generation failed';
  else if (state.notice) status.textContent = state.notice;
  else if (r) {
    const issues = r.findings.filter(
      (f) => f.severity === 'error' || f.severity === 'warning',
    ).length;
    const applied = r.interactions.applied.length;
    const ix = applied > 0 ? ` · ${applied} interaction${applied === 1 ? '' : 's'} applied` : '';
    status.textContent = `${r.files.length} files · ${issues} issue${issues === 1 ? '' : 's'}${ix}${state.live ? '' : ' · live paused'}`;
  } else status.textContent = state.live ? 'Idle' : 'Live paused';
  for (const id of ['copy', 'copy-all', 'download', 'zip'])
    ($(id) as HTMLButtonElement).disabled = !r;
  ($('copy') as HTMLButtonElement).disabled = !file || state.view !== 'code';
  ($('download') as HTMLButtonElement).disabled = !file || state.view !== 'code';
}

function flash(btn: HTMLElement, text: string): void {
  const original = btn.dataset['label'] ?? btn.textContent ?? '';
  btn.dataset['label'] = original;
  btn.textContent = text;
  window.setTimeout(() => {
    btn.textContent = original;
  }, 1400);
}

// ---- setup -----------------------------------------------------------------------------------

function setup(): void {
  const settings = createSettings(
    document.body,
    () => state.config,
    (c) => {
      state.config = c;
      syncControls();
      scheduleGenerate();
    },
    (name, text) => downloadBlob(name, text, 'application/json'),
    copyText,
  );
  $('open-settings').addEventListener('click', () => settings.open());
  $('refresh').addEventListener('click', () => {
    if (state.preview) {
      state.document = sampleDocument();
      state.selectionCount = 1;
      scheduleGenerate();
    } else post(toPlugin.refresh());
  });
  $('live').addEventListener('change', (e) => {
    state.live = (e.target as HTMLInputElement).checked;
    post(toPlugin.live(state.live));
    renderFooter();
  });
  $('name').addEventListener('input', (e) => {
    state.componentName = (e.target as HTMLInputElement).value;
    state.nameTouched = state.componentName.trim() !== '';
    scheduleGenerate();
  });
  $('mode').addEventListener('change', (e) => {
    state.config = {
      ...state.config,
      mode: (e.target as HTMLSelectElement).value as InspectionMode,
    };
    scheduleGenerate();
  });
  $('arch').addEventListener('change', (e) => {
    state.config = {
      ...state.config,
      profile: 'custom',
      architecture: (e.target as HTMLSelectElement).value as GeneratorConfig['architecture'],
    };
    syncControls();
    scheduleGenerate();
  });
  $('export-mode').addEventListener('change', (e) => {
    state.exportMode = (e.target as HTMLSelectElement).value as ExportMode;
  });
  document.querySelectorAll<HTMLButtonElement>('#view-tabs button').forEach((b) =>
    b.addEventListener('click', () => {
      state.view = b.dataset['view'] as View;
      renderAll();
    }),
  );
  for (const barId of ['view-tabs', 'file-tabs']) {
    $(barId).addEventListener('keydown', (e) => {
      const tabs = Array.from($(barId).querySelectorAll<HTMLButtonElement>('[role=tab]'));
      const i = tabs.indexOf(document.activeElement as HTMLButtonElement);
      if (i < 0) return;
      const next =
        e.key === 'ArrowRight'
          ? i + 1
          : e.key === 'ArrowLeft'
            ? i - 1
            : e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? tabs.length - 1
                : -1;
      if (next < 0) return;
      e.preventDefault();
      const target = tabs[(next + tabs.length) % tabs.length];
      target?.click();
      $(barId).querySelector<HTMLButtonElement>('[aria-selected=true]')?.focus();
    });
  }
  // Keyboard shortcuts: "/" focuses the code search, Alt+1..6 switch the view.
  document.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement | null;
    const typing =
      !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
    if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const box = document.getElementById('code-search');
      if (box) {
        e.preventDefault();
        box.focus();
      }
      return;
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey && /^Digit[1-6]$/.test(e.code)) {
      const tab =
        document.querySelectorAll<HTMLButtonElement>('#view-tabs button')[
          Number(e.code.slice(5)) - 1
        ];
      if (tab) {
        e.preventDefault();
        tab.click();
      }
    }
  });
  $('copy').addEventListener('click', async (e) => {
    const f = currentFile();
    if (!f) return;
    const sel = window.getSelection()?.toString() ?? '';
    const ok = await copyText(
      sel.length > 0 && $('main').contains(window.getSelection()?.anchorNode ?? null)
        ? sel
        : f.content,
    );
    flash(e.currentTarget as HTMLElement, ok ? 'Copied' : 'Copy failed');
    exportHelp(ok ? null : COPY_HELP);
  });
  $('copy-all').addEventListener('click', async (e) => {
    if (!state.result) return;
    const ok = await copyText(allFilesText(state.result));
    flash(e.currentTarget as HTMLElement, ok ? 'Copied' : 'Copy failed');
    exportHelp(
      ok
        ? `Copied ${state.result.files.length} files; each starts with a "===== path =====" line.`
        : COPY_HELP,
    );
  });
  $('download').addEventListener('click', (e) => {
    const f = currentFile();
    if (!f) return;
    const outcome = downloadBlob(f.path, f.content, 'text/plain');
    flash(e.currentTarget as HTMLElement, outcome === 'blocked' ? 'Blocked' : 'Saving…');
    exportHelp(downloadHelp(outcome));
  });
  $('zip').addEventListener('click', (e) => {
    if (!state.result) return;
    let archive: Uint8Array<ArrayBuffer>;
    try {
      archive = exportZip(state.result, state.config, state.exportMode) as Uint8Array<ArrayBuffer>;
    } catch (err) {
      flash(e.currentTarget as HTMLElement, 'Export failed');
      exportHelp(`Export failed: ${err instanceof Error ? err.message : 'unknown error'}`);
      return;
    }
    const outcome = downloadBlob(`${state.result.names.block}.zip`, archive, 'application/zip');
    flash(e.currentTarget as HTMLElement, outcome === 'blocked' ? 'Blocked' : 'Saving…');
    exportHelp(downloadHelp(outcome));
  });
  syncControls();
  renderAll();
  if (state.preview) {
    state.document = sampleDocument();
    state.selectionCount = 1;
    state.componentName = defaultComponentName(state.document);
    syncControls();
    runGenerate();
  } else post(toPlugin.ready());
}

function syncControls(): void {
  const set = (id: string, value: string): void => {
    const el = $(id) as HTMLInputElement | HTMLSelectElement;
    if (el.value !== value) el.value = value;
  };
  set('mode', state.config.mode);
  set('arch', state.config.architecture);
  set('name', state.componentName);
  ($('live') as HTMLInputElement).checked = state.live;
}

setup();
