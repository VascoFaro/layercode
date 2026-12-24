import type { IRDocument } from '../core/ir';
import { validateDocument } from '../core/validate';

/** Messages are plain, structured-cloneable objects tagged with a fixed source marker. */
const SOURCE = 'layercode' as const;

export type PluginToUi =
  | {
      source: typeof SOURCE;
      type: 'selection';
      seq: number;
      document: IRDocument | null;
      selectionCount: number;
      error?: string;
    }
  | { source: typeof SOURCE; type: 'theme'; theme: 'light' | 'dark' }
  | { source: typeof SOURCE; type: 'navigate-result'; ok: boolean };

export type UiToPlugin =
  | { source: typeof SOURCE; type: 'ui-ready' }
  | { source: typeof SOURCE; type: 'refresh' }
  | { source: typeof SOURCE; type: 'live'; enabled: boolean }
  | { source: typeof SOURCE; type: 'select-node'; id: string };

export const toUi = {
  selection: (
    seq: number,
    document: IRDocument | null,
    selectionCount: number,
    error?: string,
  ): PluginToUi => ({
    source: SOURCE,
    type: 'selection',
    seq,
    document,
    selectionCount,
    ...(error ? { error } : {}),
  }),
  theme: (theme: 'light' | 'dark'): PluginToUi => ({ source: SOURCE, type: 'theme', theme }),
  navigateResult: (ok: boolean): PluginToUi => ({ source: SOURCE, type: 'navigate-result', ok }),
};

export const toPlugin = {
  ready: (): UiToPlugin => ({ source: SOURCE, type: 'ui-ready' }),
  refresh: (): UiToPlugin => ({ source: SOURCE, type: 'refresh' }),
  live: (enabled: boolean): UiToPlugin => ({ source: SOURCE, type: 'live', enabled }),
  selectNode: (id: string): UiToPlugin => ({ source: SOURCE, type: 'select-node', id }),
};

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Validates a message received by the UI. Anything unexpected returns null. */
export function parsePluginMessage(data: unknown): PluginToUi | null {
  if (!isObj(data) || data['source'] !== SOURCE) return null;
  switch (data['type']) {
    case 'theme':
      return data['theme'] === 'dark' || data['theme'] === 'light'
        ? toUi.theme(data['theme'])
        : null;
    case 'navigate-result':
      return typeof data['ok'] === 'boolean' ? toUi.navigateResult(data['ok']) : null;
    case 'selection': {
      const seq = data['seq'];
      const count = data['selectionCount'];
      if (typeof seq !== 'number' || !Number.isInteger(seq) || typeof count !== 'number')
        return null;
      if (!Number.isFinite(count)) return null;
      const n = Math.max(0, Math.floor(count));
      const error = typeof data['error'] === 'string' ? data['error'].slice(0, 200) : undefined;
      if (data['document'] === null) return toUi.selection(seq, null, n, error);
      const { document } = validateDocument(data['document']);
      return document
        ? toUi.selection(seq, document, n, error)
        : toUi.selection(seq, null, n, 'The design data could not be validated.');
    }
    default:
      return null;
  }
}

/** Validates a message received by the plugin sandbox. */
export function parseUiMessage(data: unknown): UiToPlugin | null {
  if (!isObj(data) || data['source'] !== SOURCE) return null;
  switch (data['type']) {
    case 'ui-ready':
      return toPlugin.ready();
    case 'refresh':
      return toPlugin.refresh();
    case 'live':
      return typeof data['enabled'] === 'boolean' ? toPlugin.live(data['enabled']) : null;
    case 'select-node':
      return typeof data['id'] === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(data['id'])
        ? toPlugin.selectNode(data['id'])
        : null;
    default:
      return null;
  }
}
