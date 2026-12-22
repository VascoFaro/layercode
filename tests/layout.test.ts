import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../src/core/config';
import { placementDecls, planContainer } from '../src/core/layout';
import type { StyleCtx } from '../src/core/style';
import { child, flex, node, pad } from './builders';

const ctx: StyleCtx = { color: (h) => h, len: (n) => (n === 0 ? '0' : `${n}px`) };
const plan = (n: ReturnType<typeof node>, cfg = DEFAULT_CONFIG) => planContainer(n, cfg, ctx);
const d = (decls: [string, string][]) => Object.fromEntries(decls);
const box = (x: number, y: number, w = 40, h = 20) =>
  node('B', 'rectangle', { x, y, w, h, fill: '#ccc' });

describe('native layouts', () => {
  it('maps flex properties', () => {
    const n = node(
      'N',
      'board',
      {
        layout: flex({
          direction: 'column',
          rowGap: 8,
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: pad(4, 8),
          wrap: false,
        }),
      },
      [box(0, 0)],
    );
    expect(d(plan(n).decls)).toEqual({
      display: 'flex',
      'flex-direction': 'column',
      'justify-content': 'space-between',
      'align-items': 'center',
      gap: '8px',
      padding: '4px 8px',
    });
  });
  it('uses the main-axis gap for non-wrapping flex and both gaps when wrapping', () => {
    const base = { rowGap: 4, columnGap: 10 };
    expect(
      d(plan(node('N', 'board', { layout: flex({ ...base }) }, [box(0, 0)])).decls)['gap'],
    ).toBe('10px');
    expect(
      d(plan(node('N', 'board', { layout: flex({ ...base, wrap: true }) }, [box(0, 0)])).decls),
    ).toMatchObject({ gap: '4px 10px', 'flex-wrap': 'wrap' });
  });
  it('maps grid tracks and orders children by cell', () => {
    const cell = (r: number, c: number) =>
      node(`c${r}${c}`, 'board', {
        childLayout: child({ cell: { row: r, rowSpan: 1, column: c, columnSpan: 2 } }),
      });
    const kids = [cell(2, 1), cell(1, 2), cell(1, 1)];
    const n = node(
      'G',
      'board',
      {
        layout: {
          ...flex({ columnGap: 4, rowGap: 4 }),
          kind: 'grid',
          columns: [
            { type: 'flex', value: 1 },
            { type: 'flex', value: 1 },
            { type: 'flex', value: 1 },
          ],
          rows: [
            { type: 'fixed', value: 30 },
            { type: 'percent', value: 50 },
            { type: 'auto', value: null },
          ],
        },
      },
      kids,
    );
    const p = plan(n);
    expect(d(p.decls)).toMatchObject({
      display: 'grid',
      'grid-template-columns': 'repeat(3, 1fr)',
      'grid-template-rows': '30px 50% auto',
      gap: '4px',
    });
    expect(p.ordered.map((x) => x.name)).toEqual(['c11', 'c12', 'c21']);
    const placed = placementDecls(
      kids[2] as never,
      p,
      plan(kids[2] as never),
      DEFAULT_CONFIG,
      ctx,
      { isRoot: false },
    );
    expect(d(placed)['grid-area']).toBe('1 / 1 / span 1 / span 2');
  });
  it('orders flex children visually, ignoring array order', () => {
    const a = box(100, 0);
    const b = box(0, 0);
    const n = node('N', 'board', { layout: flex() }, [a, b]);
    expect(plan(n).ordered).toEqual([b, a]);
  });
  it('adds position: relative when a child is absolutely placed', () => {
    const abs = node('Badge', 'board', { childLayout: child({ absolute: true, zIndex: 2 }) });
    const n = node('N', 'board', { layout: flex() }, [box(0, 0), abs]);
    expect(d(plan(n).decls)['position']).toBe('relative');
    const p = placementDecls(abs, plan(n), plan(abs), DEFAULT_CONFIG, ctx, { isRoot: false });
    expect(d(p)).toMatchObject({ position: 'absolute', left: '0', top: '0', 'z-index': '2' });
  });
});

describe('layout inference', () => {
  it('infers a column with uniform gap and start alignment', () => {
    const n = node('N', 'board', { w: 200, h: 100 }, [
      box(10, 10, 100, 20),
      box(10, 40, 80, 20),
      box(10, 70, 60, 20),
    ]);
    const p = plan(n);
    expect(p.inferred).toBe(true);
    expect(d(p.decls)).toMatchObject({
      display: 'flex',
      'flex-direction': 'column',
      'align-items': 'flex-start',
      gap: '10px',
      padding: '10px 0 10px 10px',
    });
    expect(p.autoHeight).toBe(true);
  });
  it('infers a row and falls back to margins for uneven gaps', () => {
    const n = node('N', 'board', { w: 300, h: 40 }, [
      box(0, 10, 50, 20),
      box(60, 10, 50, 20),
      box(150, 10, 50, 20),
    ]);
    const p = plan(n);
    expect(d(p.decls)['flex-direction']).toBeUndefined();
    expect(d(p.decls)['gap']).toBeUndefined();
    expect([...p.childExtra.values()]).toEqual([
      [['margin-left', '10px']],
      [['margin-left', '40px']],
    ]);
  });
  it('centres a single centred child', () => {
    const n = node('N', 'board', { w: 100, h: 40 }, [box(30, 10, 40, 20)]);
    expect(d(plan(n).decls)).toMatchObject({
      'justify-content': 'center',
      'align-items': 'center',
    });
  });
  it('uses padding for a single off-centre child and refuses overflow', () => {
    const n = node('N', 'board', { w: 100, h: 40 }, [box(8, 4, 40, 20)]);
    expect(d(plan(n).decls)['padding']).toBe('4px 52px 16px 8px');
    const overflow = node('N', 'board', { w: 50, h: 40 }, [box(8, 4, 80, 20)]);
    expect(plan(overflow).flow).toBe('absolute');
  });
  it('supports centre and end alignment', () => {
    const centred = node('N', 'board', { w: 100, h: 100 }, [box(30, 0, 40), box(20, 30, 60)]);
    expect(d(plan(centred).decls)['align-items']).toBe('center');
    const end = node('N', 'board', { w: 100, h: 100 }, [box(60, 0, 40), box(40, 30, 60)]);
    expect(d(plan(end).decls)['align-items']).toBe('flex-end');
  });
  it('falls back to absolute positioning when ambiguous or overlapping', () => {
    const diagonal = node('N', 'board', { w: 200, h: 200 }, [box(0, 0), box(100, 100)]);
    expect(plan(diagonal).flow).toBe('absolute');
    expect(plan(diagonal).inferenceNote).toMatch(/absolutely/);
    const overlap = node('N', 'board', { w: 200, h: 200 }, [
      box(0, 0, 100, 100),
      box(50, 50, 100, 100),
    ]);
    expect(plan(overlap).flow).toBe('absolute');
    const misaligned = node('N', 'board', { w: 200, h: 200 }, [box(0, 0), box(13, 40)]);
    expect(plan(misaligned).flow).toBe('absolute');
  });
  it('can be disabled and ignores hidden children', () => {
    const n = node('N', 'board', { w: 100, h: 100 }, [box(0, 0), box(0, 30)]);
    expect(plan(n, { ...DEFAULT_CONFIG, inferLayout: false }).flow).toBe('absolute');
    const hidden = box(500, 500);
    hidden.hidden = true;
    expect(
      plan(node('N', 'board', { w: 100, h: 100 }, [box(0, 0), box(0, 30), hidden])).inferred,
    ).toBe(true);
    expect(plan(node('Empty', 'board')).decls).toEqual([]);
  });
});

describe('placement and sizing', () => {
  const parent = node('P', 'board', { layout: flex() }, []);
  const pp = plan(parent);
  const place = (n: ReturnType<typeof node>, p = pp, cfg = DEFAULT_CONFIG, isRoot = false) =>
    d(placementDecls(n, p, plan(n), cfg, ctx, { isRoot }));
  it('emits fixed, fill and auto sizing', () => {
    expect(place(node('A', 'board', { w: 50, h: 20, childLayout: child() }))).toMatchObject({
      width: '50px',
      height: '20px',
    });
    expect(
      place(
        node('A', 'board', {
          childLayout: child({ horizontalSizing: 'fill', verticalSizing: 'auto' }),
        }),
      ),
    ).toMatchObject({ flex: '1 1 0', 'min-width': '0' });
    expect(
      place(
        node('A', 'board', {
          childLayout: child({ verticalSizing: 'fill', horizontalSizing: 'auto' }),
        }),
      ),
    ).toMatchObject({ 'align-self': 'stretch' });
  });
  it('emits margins, limits and align-self', () => {
    const r = place(
      node('A', 'board', {
        childLayout: child({
          margin: { top: 1, right: 2, bottom: 3, left: 4 },
          minWidth: 10,
          maxWidth: 20,
          minHeight: 5,
          maxHeight: 9,
          alignSelf: 'end',
        }),
      }),
    );
    expect(r).toMatchObject({
      margin: '1px 2px 3px 4px',
      'min-width': '10px',
      'max-width': '20px',
      'min-height': '5px',
      'max-height': '9px',
      'align-self': 'flex-end',
    });
  });
  it('sizes the root according to the responsive setting', () => {
    const root = node('R', 'board', { w: 640, h: 100 });
    expect(place(root, null as never, DEFAULT_CONFIG, true)).toMatchObject({
      width: '640px',
      height: '100px',
    });
    expect(
      place(root, null as never, { ...DEFAULT_CONFIG, responsive: 'fluid' }, true),
    ).toMatchObject({ width: '100%', 'max-width': '640px' });
  });
  it('handles text growth and hugging boards', () => {
    const t = node('T', 'text', {
      w: 80,
      h: 20,
      text: {
        characters: 'x',
        grow: 'auto-width',
        typography: { family: 'A', size: 1, weight: 400, italic: false, align: 'left' },
      },
    });
    expect(place(t)).toEqual({});
    t.text!.grow = 'auto-height';
    expect(place(t)).toEqual({ width: '80px' });
    const hug = node('H', 'board', {
      selfSizing: { horizontal: 'auto', vertical: 'fix' },
      w: 10,
      h: 10,
    });
    expect(place(hug)).toEqual({ height: '10px' });
  });
  it('positions children of non-flow containers absolutely', () => {
    const abs = plan(
      node('A', 'board', { w: 100, h: 100 }, [box(0, 0, 10, 10), box(50, 50, 10, 10)]),
    );
    expect(abs.flow).toBe('absolute');
    expect(place(box(5, 7, 10, 10), abs)).toMatchObject({
      position: 'absolute',
      left: '5px',
      top: '7px',
    });
  });
  it('places auto children of grids at the start', () => {
    const grid = plan(node('G', 'board', { layout: { ...flex(), kind: 'grid' } }, []));
    expect(
      place(
        node('A', 'board', {
          childLayout: child({ horizontalSizing: 'auto', verticalSizing: 'auto' }),
        }),
        grid,
      ),
    ).toEqual({ 'justify-self': 'start', 'align-self': 'start' });
  });
});
