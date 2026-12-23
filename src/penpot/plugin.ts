import type { IRDocument } from '../core/ir';
import { extractSelection, type ShapeLike } from './extract';
import { parseUiMessage, toUi, type PluginToUi } from './messages';

/** The subset of the Penpot plugin API used by LayerCode (all members exist in @penpot/plugin-types). */
export interface PenpotApi {
  ui: {
    open(name: string, url: string, options?: { width: number; height: number }): void;
    sendMessage(message: unknown): void;
    onMessage<T>(callback: (message: T) => void): void;
  };
  selection: ShapeLike[];
  theme: 'light' | 'dark';
  on(type: string, callback: (event: never) => void, props?: { [key: string]: unknown }): symbol;
  off(listenerId: symbol): void;
  library: { local: { colors: { id: string; name: string }[] } };
  currentPage: { getShapeById(id: string): ShapeLike | null } | null;
}

export interface PluginOptions {
  debounceMs?: number;
  /** Maximum number of descendant shapes that receive their own change listener. */
  maxObservedShapes?: number;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
}

export interface PluginController {
  /** Number of active Penpot listeners; used to verify cleanup. */
  listenerCount(): number;
  dispose(): void;
}

const UI_SIZE = { width: 460, height: 680 };

function collect(shapes: ShapeLike[], limit: number, out: ShapeLike[] = []): ShapeLike[] {
  for (const s of shapes) {
    if (out.length >= limit) break;
    out.push(s);
    if (s.children) collect(s.children, limit, out);
  }
  return out;
}

export function createPlugin(penpot: PenpotApi, options: PluginOptions = {}): PluginController {
  const debounceMs = options.debounceMs ?? 150;
  const maxObserved = options.maxObservedShapes ?? 100;
  const schedule = options.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const cancel = options.clearTimeout ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));

  const globalListeners: symbol[] = [];
  let shapeListeners: symbol[] = [];
  let timer: unknown = null;
  let seq = 0;
  let live = true;
  let disposed = false;

  const send = (m: PluginToUi): void => penpot.ui.sendMessage(m);

  /**
   * Registers a Penpot event listener. A host that does not know an event (or throws while
   * registering) must not stop the plugin from starting: the listener is skipped and the manual
   * refresh button keeps working.
   */
  const listen = (
    type: string,
    callback: (event: never) => void,
    props?: { [key: string]: unknown },
  ): symbol[] => {
    try {
      return [penpot.on(type, callback, props)];
    } catch {
      return [];
    }
  };

  const colorName = (refId: string): string | undefined =>
    penpot.library.local.colors.find((c) => c.id === refId)?.name;

  const publish = (): void => {
    if (disposed) return;
    seq += 1;
    const selection = penpot.selection;
    let document: IRDocument | null = null;
    let error: string | undefined;
    try {
      document = extractSelection(selection, { colorName });
    } catch {
      error = 'The selection could not be read.';
    }
    send(toUi.selection(seq, document, selection.length, error));
  };

  const requestUpdate = (): void => {
    if (disposed || !live) return;
    if (timer !== null) cancel(timer);
    timer = schedule(() => {
      timer = null;
      publish();
    }, debounceMs);
  };

  const unobserveShapes = (): void => {
    for (const id of shapeListeners) penpot.off(id);
    shapeListeners = [];
  };

  const observeSelection = (): void => {
    unobserveShapes();
    for (const s of collect(penpot.selection, maxObserved)) {
      shapeListeners.push(
        ...listen('shapechange', requestUpdate as (event: never) => void, { shapeId: s.id }),
      );
    }
  };

  const onSelectionChange = (): void => {
    observeSelection();
    // Clear stale output immediately; the fresh document follows after the debounce.
    if (penpot.selection.length === 0) {
      if (timer !== null) cancel(timer);
      timer = null;
      publish();
      return;
    }
    if (live) requestUpdate();
    else {
      seq += 1;
      send(
        toUi.selection(
          seq,
          null,
          penpot.selection.length,
          'Live generation is paused. Press refresh to update.',
        ),
      );
    }
  };

  globalListeners.push(
    ...listen('selectionchange', onSelectionChange as (event: never) => void),
    // A save can add children to the selected board: observe them too, then update.
    ...listen('contentsave', (() => {
      if (disposed) return;
      observeSelection();
      requestUpdate();
    }) as (event: never) => void),
    ...listen('pagechange', onSelectionChange as (event: never) => void),
    ...listen('filechange', onSelectionChange as (event: never) => void),
    ...listen('themechange', ((theme: 'light' | 'dark') => send(toUi.theme(theme))) as (
      event: never,
    ) => void),
  );

  const dispose = (): void => {
    disposed = true;
    if (timer !== null) cancel(timer);
    timer = null;
    unobserveShapes();
    for (const id of globalListeners) penpot.off(id);
    globalListeners.length = 0;
  };
  globalListeners.push(...listen('finish', dispose as (event: never) => void));

  penpot.ui.onMessage<unknown>((raw) => {
    const msg = parseUiMessage(raw);
    if (!msg || disposed) return;
    switch (msg.type) {
      case 'ui-ready':
        send(toUi.theme(penpot.theme));
        observeSelection();
        publish();
        break;
      case 'refresh':
        publish();
        break;
      case 'live':
        live = msg.enabled;
        if (!live && timer !== null) {
          // A change seen just before pausing must not be published after it.
          cancel(timer);
          timer = null;
        }
        if (live) publish();
        break;
      case 'select-node': {
        let ok = false;
        try {
          const shape = penpot.currentPage?.getShapeById(msg.id);
          if (shape) {
            penpot.selection = [shape];
            ok = true;
          }
        } catch {
          ok = false;
        }
        send(toUi.navigateResult(ok));
        break;
      }
    }
  });

  penpot.ui.open('LayerCode', `ui.html?theme=${penpot.theme}`, UI_SIZE);
  return {
    listenerCount: () => globalListeners.length + shapeListeners.length,
    dispose,
  };
}
