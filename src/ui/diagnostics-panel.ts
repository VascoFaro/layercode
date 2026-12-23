import { parseConfig, serializeConfig, type GeneratorConfig } from '../core/config';
import { IR_VERSION } from '../core/ir';
import { GENERATOR_NAME, GENERATOR_VERSION, MANIFEST_SCHEMA } from '../core/manifest';
import { runSelfTest, type SelfTestResult } from '../core/selftest';
import { clear, h } from './dom';
import { sampleDocument } from './sample';

export interface DiagnosticsDeps {
  getConfig(): GeneratorConfig;
  connected(): boolean;
  copy(text: string): Promise<boolean>;
  download(name: string, text: string): 'started' | 'unconfirmed' | 'blocked';
}

/** Survives re-renders of the tab. */
let lastResult: SelfTestResult | null = null;

/** Capabilities are detected by feature presence only: nothing is read, written or requested. */
function capabilities(): Record<string, boolean> {
  return {
    asyncClipboardApi: typeof navigator !== 'undefined' && !!navigator.clipboard?.writeText,
    blobUrls: typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function',
    embeddedInFrame: window.top !== window,
    textEncoder: typeof TextEncoder !== 'undefined',
  };
}

/**
 * The report holds versions, schema numbers, capability flags and the self-test outcome. It never
 * includes design content, the generated code, endpoint addresses, the user agent or any identifier.
 */
export function buildReport(deps: DiagnosticsDeps): Record<string, unknown> {
  const config = deps.getConfig();
  const text = serializeConfig(config);
  const validity = parseConfig(JSON.parse(text) as unknown);
  return {
    generator: GENERATOR_NAME,
    generatorVersion: GENERATOR_VERSION,
    irSchema: IR_VERSION,
    manifestSchema: MANIFEST_SCHEMA,
    declaredPermissions: ['content:read'],
    connectedToPenpot: deps.connected(),
    browser: capabilities(),
    storageUse: 'none (settings are not persisted; export and import them as JSON)',
    networkUse: 'none (this report does not probe the network and says nothing about isolation)',
    profile: config.profile,
    architecture: config.architecture,
    configValid: validity.errors.length === 0,
    configErrors: validity.errors,
    selfTest: lastResult
      ? { ok: lastResult.ok, checks: lastResult.checks.map((c) => ({ name: c.name, ok: c.ok })) }
      : 'not run',
  };
}

export function diagnosticsPanel(deps: DiagnosticsDeps): HTMLElement {
  const root = h('div', { class: 'data' });
  const status = h('p', { class: 'hint', role: 'status', 'aria-live': 'polite' });
  const list = h('ul', { class: 'selftest' });

  const showResult = (): void => {
    clear(list);
    for (const c of lastResult?.checks ?? [])
      list.append(h('li', {}, `${c.ok ? 'PASS' : 'FAIL'} · ${c.name} — ${c.detail}`));
  };
  showResult();

  const reportText = (): string => JSON.stringify(buildReport(deps), null, 2) + '\n';

  root.append(
    h('h3', {}, 'Diagnostics'),
    h(
      'p',
      { class: 'hint' },
      'Runs entirely inside this panel on built-in synthetic data. It does not contact any network address and does not prove that a deployment is isolated.',
    ),
    h(
      'button',
      {
        type: 'button',
        id: 'selftest-run',
        onclick: () => {
          lastResult = runSelfTest(sampleDocument());
          showResult();
          status.textContent = lastResult.ok ? 'Self-test passed.' : 'Self-test failed.';
        },
      },
      'Run self-test',
    ),
    list,
    h(
      'button',
      {
        type: 'button',
        onclick: async () => {
          status.textContent = (await deps.copy(reportText())) ? 'Report copied.' : 'Copy failed.';
        },
      },
      'Copy report',
    ),
    h(
      'button',
      {
        type: 'button',
        onclick: () => {
          status.textContent =
            deps.download('layercode-diagnostics.json', reportText()) === 'blocked'
              ? 'The browser blocked the download window. Use "Copy report" instead.'
              : 'Download started (check your downloads; copy the report if it did not arrive).';
        },
      },
      'Download report',
    ),
    status,
    h('pre', { class: 'diagnostics-report' }, reportText()),
  );
  return root;
}
