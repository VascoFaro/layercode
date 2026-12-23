import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parsePluginMessage, parseUiMessage, toPlugin, toUi } from '../src/penpot/messages';
import { createPlugin, type PenpotApi } from '../src/penpot/plugin';
import type { ShapeLike } from '../src/penpot/extract';

type Handler = (e: never) => void;

class FakePenpot implements PenpotApi {
  selection: ShapeLike[] = [];
  theme: 'light' | 'dark' = 'light';
  currentPage = { getShapeById: (id: string): ShapeLike | null => this.shapes.get(id) ?? null };
  library = { local: { colors: [{ id: 'c1', name: 'Brand' }] } };
  shapes = new Map<string, ShapeLike>();
  sent: unknown[] = [];
  opened: { name: string; url: string }[] = [];
  private uiHandler: ((m: unknown) => void) | null = null;
  private listeners = new Map<
    symbol,
    { type: string; cb: Handler; props?: Record<string, unknown> }
  >();
  ui = {
    open: (name: string, url: string) => void this.opened.push({ name, url }),
    sendMessage: (m: unknown) => void this.sent.push(m),
    onMessage: <T>(cb: (m: T) => void) => {
      this.uiHandler = cb as (m: unknown) => void;
    },
  };
  on(type: string, cb: Handler, props?: Record<string, unknown>): symbol {
    const id = Symbol(type);
    this.listeners.set(id, { type, cb, ...(props ? { props } : {}) });
    return id;
  }
  off(id: symbol): void {
    this.listeners.delete(id);
  }
  emit(type: string, event?: unknown): void {
    for (const l of [...this.listeners.values()]) if (l.type === type) l.cb(event as never);
  }
  count(type?: string): number {
    return [...this.listeners.values()].filter((l) => !type || l.type === type).length;
  }
  fromUi(m: unknown): void {
    this.uiHandler?.(m);
  }
  selectionMessages(): {
    seq: number;
    document: { root: { name: string } } | null;
    selectionCount: number;
  }[] {
    return this.sent.filter(
      (m): m is never => (m as { type?: string }).type === 'selection',
    ) as never;
  }
}

const board = (id: string, name: string, children: ShapeLike[] = []): ShapeLike => ({
  id,
  name,
  type: 'board',
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  fills: [],
  strokes: [],
  shadows: [],
  children,
});

describe('plugin controller', () => {
  let p: FakePenpot;
  let timers: (() => void)[];
  const make = (extra = {}) =>
    createPlugin(p, {
      setTimeout: (fn) => {
        timers.push(fn);
        return timers.length;
      },
      clearTimeout: (h) => {
        timers[(h as number) - 1] = () => undefined;
      },
      ...extra,
    });
  const flush = () => {
    const t = timers;
    timers = [];
    t.forEach((fn) => fn());
  };

  beforeEach(() => {
    p = new FakePenpot();
    timers = [];
  });

  it('opens the UI and answers the ready handshake with theme and selection', () => {
    p.theme = 'dark';
    p.selection = [board('a', 'Alpha')];
    make();
    expect(p.opened).toEqual([{ name: 'LayerCode', url: 'ui.html?theme=dark' }]);
    p.fromUi(toPlugin.ready());
    expect(p.sent[0]).toEqual(toUi.theme('dark'));
    expect(p.selectionMessages()[0]?.document?.root.name).toBe('Alpha');
  });

  it('keeps working when the host rejects some event registrations', () => {
    const original = p.on.bind(p);
    p.on = (type, cb, props) => {
      if (type === 'filechange' || type === 'themechange') throw new Error(`unknown event ${type}`);
      return original(type, cb, props);
    };
    p.selection = [board('a', 'Alpha')];
    expect(() => make()).not.toThrow();
    expect(p.count('selectionchange')).toBe(1);
    expect(p.count('filechange')).toBe(0);
    p.fromUi(toPlugin.ready());
    expect(p.selectionMessages()[0]?.document?.root.name).toBe('Alpha');
    p.emit('selectionchange');
    flush();
    expect(p.selectionMessages().length).toBeGreaterThan(1);
  });

  it('debounces selection changes into one update', () => {
    make();
    p.fromUi(toPlugin.ready());
    p.sent.length = 0;
    p.selection = [board('a', 'A')];
    p.emit('selectionchange');
    p.selection = [board('b', 'B')];
    p.emit('selectionchange');
    flush();
    const msgs = p.selectionMessages();
    expect(msgs).toHaveLength(1);
    expect(msgs[0]?.document?.root.name).toBe('B');
  });

  it('clears stale output immediately when the selection becomes empty', () => {
    make();
    p.fromUi(toPlugin.ready());
    p.selection = [board('a', 'A')];
    p.emit('selectionchange');
    flush();
    p.sent.length = 0;
    p.selection = [];
    p.emit('selectionchange');
    const msgs = p.selectionMessages();
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toMatchObject({ document: null, selectionCount: 0 });
    flush();
    expect(p.selectionMessages()).toHaveLength(1);
  });

  it('sequence numbers increase so the UI can discard stale messages', () => {
    make();
    p.fromUi(toPlugin.ready());
    p.fromUi(toPlugin.refresh());
    p.fromUi(toPlugin.refresh());
    const seqs = p.selectionMessages().map((m) => m.seq);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    expect(new Set(seqs).size).toBe(seqs.length);
  });

  it('observes the selected shape and descendants, and cleans up on selection change', () => {
    make();
    const tree = board('root', 'Root', [board('c1', 'C1', [board('g1', 'G1')]), board('c2', 'C2')]);
    p.selection = [tree];
    p.emit('selectionchange');
    expect(p.count('shapechange')).toBe(4);
    p.selection = [board('x', 'X')];
    p.emit('selectionchange');
    expect(p.count('shapechange')).toBe(1);
    p.selection = [];
    p.emit('selectionchange');
    expect(p.count('shapechange')).toBe(0);
  });

  it('bounds the number of observed shapes', () => {
    make({ maxObservedShapes: 3 });
    p.selection = [
      board(
        'r',
        'R',
        Array.from({ length: 20 }, (_, i) => board(`k${i}`, `K${i}`)),
      ),
    ];
    p.emit('selectionchange');
    expect(p.count('shapechange')).toBe(3);
  });

  it('regenerates on shape changes and content saves', () => {
    make();
    p.fromUi(toPlugin.ready());
    p.selection = [board('a', 'A')];
    p.emit('selectionchange');
    flush();
    p.sent.length = 0;
    p.emit('shapechange');
    flush();
    p.emit('contentsave');
    flush();
    expect(p.selectionMessages()).toHaveLength(2);
  });

  it('pauses and resumes live updates', () => {
    make();
    p.fromUi(toPlugin.ready());
    p.fromUi(toPlugin.live(false));
    p.sent.length = 0;
    p.selection = [board('a', 'A')];
    p.emit('selectionchange');
    flush();
    expect(p.selectionMessages()).toHaveLength(1);
    expect(p.selectionMessages()[0]?.document).toBeNull();
    p.emit('contentsave');
    flush();
    expect(p.selectionMessages()).toHaveLength(1);
    p.fromUi(toPlugin.live(true));
    expect(p.selectionMessages().at(-1)?.document?.root.name).toBe('A');
  });

  it('drops an update scheduled just before pausing', () => {
    make();
    p.fromUi(toPlugin.ready());
    p.selection = [board('a', 'A')];
    p.emit('selectionchange');
    flush();
    p.sent.length = 0;
    p.emit('shapechange');
    p.fromUi(toPlugin.live(false));
    flush();
    expect(p.selectionMessages()).toHaveLength(0);
  });

  it('observes children added to the selected board after a save', () => {
    make();
    p.fromUi(toPlugin.ready());
    const parent = board('a', 'A');
    p.selection = [parent];
    p.emit('selectionchange');
    flush();
    const before = p.count('shapechange');
    (parent as { children?: ShapeLike[] }).children = [board('b', 'B')];
    p.emit('contentsave');
    flush();
    expect(p.count('shapechange')).toBe(before + 1);
  });

  it('forwards theme changes', () => {
    make();
    p.emit('themechange', 'dark');
    expect(p.sent).toContainEqual(toUi.theme('dark'));
  });

  it('removes every listener on finish and ignores later events', () => {
    const c = make();
    p.selection = [board('a', 'A', [board('b', 'B')])];
    p.emit('selectionchange');
    expect(c.listenerCount()).toBeGreaterThan(5);
    p.emit('finish');
    expect(p.count()).toBe(0);
    expect(c.listenerCount()).toBe(0);
    p.sent.length = 0;
    p.fromUi(toPlugin.refresh());
    expect(p.sent).toEqual([]);
  });

  it('can be disposed explicitly', () => {
    const c = make();
    c.dispose();
    expect(p.count()).toBe(0);
  });

  it('selects nodes on request and reports failures', () => {
    make();
    const target = board('abc-123', 'Target');
    p.shapes.set('abc-123', target);
    p.fromUi(toPlugin.selectNode('abc-123'));
    expect(p.selection).toEqual([target]);
    expect(p.sent.at(-1)).toEqual(toUi.navigateResult(true));
    p.fromUi(toPlugin.selectNode('missing'));
    expect(p.sent.at(-1)).toEqual(toUi.navigateResult(false));
    p.currentPage.getShapeById = () => {
      throw new Error('boom');
    };
    p.fromUi(toPlugin.selectNode('abc'));
    expect(p.sent.at(-1)).toEqual(toUi.navigateResult(false));
  });

  it('reports extraction failures without throwing', () => {
    make();
    p.fromUi(toPlugin.ready());
    p.sent.length = 0;
    const broken = {
      get name(): string {
        throw new Error('boom');
      },
      id: 'x',
      type: 'board',
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    } as unknown as ShapeLike;
    p.selection = [broken];
    p.fromUi(toPlugin.refresh());
    const m = p.sent.at(-1) as { error?: string; document: unknown };
    expect(m.document).toBeNull();
    expect(m.error).toMatch(/could not be read/);
  });

  it('ignores malformed UI messages', () => {
    make();
    const before = p.sent.length;
    for (const bad of [
      null,
      'x',
      5,
      {},
      { source: 'other', type: 'refresh' },
      { source: 'layercode', type: 'nope' },
      { source: 'layercode', type: 'live', enabled: 'yes' },
      { source: 'layercode', type: 'select-node', id: '../../x' },
    ])
      p.fromUi(bad);
    expect(p.sent.length).toBe(before);
  });

  it('uses real timers by default', async () => {
    vi.useFakeTimers();
    const c = createPlugin(p);
    p.fromUi(toPlugin.ready());
    p.sent.length = 0;
    p.selection = [board('a', 'A')];
    p.emit('selectionchange');
    p.emit('selectionchange');
    await vi.advanceTimersByTimeAsync(200);
    expect(p.selectionMessages()).toHaveLength(1);
    c.dispose();
    vi.useRealTimers();
  });
});

describe('message validation', () => {
  it('accepts well-formed plugin messages and rejects others', () => {
    expect(parsePluginMessage(toUi.theme('dark'))).toEqual(toUi.theme('dark'));
    expect(parsePluginMessage(toUi.navigateResult(true))).toEqual(toUi.navigateResult(true));
    expect(parsePluginMessage(toUi.selection(1, null, 0))).toEqual(toUi.selection(1, null, 0));
    for (const bad of [
      null,
      1,
      'x',
      { type: 'theme', theme: 'dark' },
      { source: 'layercode', type: 'theme', theme: 'blue' },
      { source: 'layercode', type: 'selection', seq: 'x', selectionCount: 0, document: null },
      { source: 'layercode', type: 'selection', seq: 1, selectionCount: NaN, document: null },
      { source: 'layercode', type: 'selection', seq: 1, selectionCount: Infinity, document: null },
      { source: 'layercode', type: 'navigate-result', ok: 'y' },
      { source: 'layercode', type: 'other' },
    ]) {
      expect(parsePluginMessage(bad)).toBeNull();
    }
  });
  it('re-validates documents arriving from the sandbox', () => {
    const bad = parsePluginMessage({
      source: 'layercode',
      type: 'selection',
      seq: 1,
      selectionCount: -3.5,
      document: { version: 99 },
    });
    expect(bad).toMatchObject({ selectionCount: 0 });
    expect(bad).toMatchObject({
      type: 'selection',
      document: null,
      error: 'The design data could not be validated.',
    });
    const good = parsePluginMessage({
      source: 'layercode',
      type: 'selection',
      seq: 2,
      selectionCount: 1,
      error: 'e'.repeat(500),
      document: { version: 1, root: { name: 'X', kind: 'board', children: [] } },
    });
    expect(good).toMatchObject({ type: 'selection', document: { root: { name: 'X' } } });
    expect((good as { error: string }).error).toHaveLength(200);
  });
  it('parses every UI message type', () => {
    expect(parseUiMessage(toPlugin.ready())).toEqual(toPlugin.ready());
    expect(parseUiMessage(toPlugin.live(true))).toEqual(toPlugin.live(true));
    expect(parseUiMessage(toPlugin.selectNode('a-1'))).toEqual(toPlugin.selectNode('a-1'));
  });
});
