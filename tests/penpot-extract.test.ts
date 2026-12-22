import { describe, expect, it } from 'vitest';
import { extractSelection, type ShapeLike } from '../src/penpot/extract';
import { validateDocument } from '../src/core/validate';

let n = 0;
const shape = (o: Partial<ShapeLike> & { type: string }): ShapeLike => {
  n += 1;
  return { id: `s${n}`, name: o.type, x: 0, y: 0, width: 100, height: 50, ...o };
};

describe('extractSelection', () => {
  it('returns null for an empty selection', () => {
    expect(extractSelection([])).toBeNull();
  });

  it('maps boards with flex layout, fills, strokes, shadows and radius', () => {
    const board = shape({
      type: 'board',
      name: 'Card/Default',
      x: 100,
      y: 200,
      width: 300,
      height: 120,
      rotation: 0,
      opacity: 0.9,
      clipContent: true,
      borderRadiusTopLeft: 8,
      borderRadiusTopRight: 8,
      borderRadiusBottomRight: 4,
      borderRadiusBottomLeft: 4,
      fills: [{ fillColor: '#FFFFFF', fillOpacity: 1, fillColorRefId: 'c1' }],
      strokes: [
        {
          strokeColor: '#000000',
          strokeWidth: 2,
          strokeStyle: 'dashed',
          strokeAlignment: 'outer',
          strokeOpacity: 0.5,
        },
      ],
      shadows: [
        {
          style: 'drop-shadow',
          offsetX: 1,
          offsetY: 2,
          blur: 3,
          spread: 0,
          color: { color: '#000000', opacity: 0.2 },
        },
        { hidden: true, color: { color: '#111111' } },
      ],
      blur: { value: 4 },
      horizontalSizing: 'auto',
      verticalSizing: 'fix',
      flex: {
        dir: 'column',
        wrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        rowGap: 8,
        columnGap: 4,
        topPadding: 1,
        rightPadding: 2,
        bottomPadding: 3,
        leftPadding: 4,
      },
      tokens: { fill: 'color.surface', 'font-size': 'ignored' },
      isComponentInstance: () => true,
      isComponentMainInstance: () => false,
      isComponentHead: () => true,
      componentRefShape: () => ({ name: 'Card/Default' }),
      children: [],
    });
    const doc = extractSelection([board], {
      colorName: (id) => (id === 'c1' ? 'Surface' : undefined),
    });
    const root = doc!.root;
    expect(doc!.rootIsScreen).toBe(true);
    expect(root.box).toEqual({ x: 0, y: 0, width: 300, height: 120 });
    expect(root.fills).toEqual([{ color: '#ffffff', opacity: 1, tokenName: 'Surface' }]);
    expect(root.strokes[0]).toMatchObject({
      width: 2,
      style: 'dashed',
      alignment: 'outer',
      opacity: 0.5,
    });
    expect(root.shadows).toHaveLength(1);
    expect(root.radius).toEqual([8, 8, 4, 4]);
    expect(root.layout).toMatchObject({
      kind: 'flex',
      direction: 'column',
      wrap: true,
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: { top: 1, right: 2, bottom: 3, left: 4 },
    });
    expect(root.selfSizing).toEqual({ horizontal: 'auto', vertical: 'fix' });
    expect(root.component).toEqual({ name: 'Card/Default', isInstance: true, isMain: false });
    expect(root.tokens).toEqual({ fill: 'color.surface' });
    expect(root.blur).toBe(4);
    expect(root.clipContent).toBe(true);
    expect(validateDocument(JSON.parse(JSON.stringify(doc))).errors).toEqual([]);
  });

  it('computes child positions relative to the parent and maps child layout', () => {
    const child = shape({
      type: 'rectangle',
      x: 110,
      y: 230,
      width: 20,
      height: 20,
      parentX: 10,
      parentY: 30,
      layoutChild: {
        absolute: true,
        zIndex: 3,
        horizontalSizing: 'fill',
        verticalSizing: 'auto',
        alignSelf: 'end',
        topMargin: 1,
        rightMargin: 2,
        bottomMargin: 3,
        leftMargin: 4,
        minWidth: 5,
        maxWidth: null,
      },
      layoutCell: { row: 2, column: 3 },
    });
    const fallback = shape({ type: 'ellipse', x: 150, y: 260, width: 10, height: 10 });
    const board = shape({
      type: 'board',
      x: 100,
      y: 200,
      children: [child, fallback],
      grid: {
        dir: 'row',
        rows: [{ type: 'fixed', value: 10 }],
        columns: [{ type: 'flex', value: 1 }],
        rowGap: 1,
        columnGap: 2,
      },
    });
    const root = extractSelection([board])!.root;
    expect(root.children[0]!.box).toMatchObject({ x: 10, y: 30 });
    expect(root.children[1]!.box).toMatchObject({ x: 50, y: 60 });
    expect(root.children[0]!.childLayout).toMatchObject({
      absolute: true,
      zIndex: 3,
      horizontalSizing: 'fill',
      alignSelf: 'end',
      margin: { top: 1, right: 2, bottom: 3, left: 4 },
      minWidth: 5,
      maxWidth: null,
      cell: { row: 2, rowSpan: 1, column: 3, columnSpan: 1 },
    });
    expect(root.layout).toMatchObject({
      kind: 'grid',
      rows: [{ type: 'fixed', value: 10 }],
      columns: [{ type: 'flex', value: 1 }],
    });
    expect(root.children[1]!.kind).toBe('ellipse');
  });

  it('extracts text typography, converting string values and handling mixed styles', () => {
    const plain = shape({
      type: 'text',
      characters: 'Hello',
      growType: 'auto-width',
      fontFamily: 'Inter',
      fontSize: '16',
      fontWeight: '700',
      fontStyle: 'italic',
      lineHeight: '1.5',
      letterSpacing: '2',
      textTransform: 'uppercase',
      textDecoration: 'underline',
      align: 'center',
      fills: [{ fillColor: '#111111' }],
    });
    const t = extractSelection([plain])!.root.text!;
    expect(t.typography).toMatchObject({
      family: 'Inter',
      size: 16,
      weight: 700,
      italic: true,
      lineHeight: 1.5,
      letterSpacing: 2,
      transform: 'uppercase',
      decoration: 'underline',
      align: 'center',
    });
    expect(t.grow).toBe('auto-width');
    const mixed = shape({
      type: 'text',
      characters: 'AB',
      fontFamily: 'mixed',
      fontSize: 'mixed',
      fontWeight: 'mixed',
      fontStyle: 'mixed',
      lineHeight: 'mixed',
      letterSpacing: 'mixed',
      textTransform: 'mixed',
      textDecoration: 'mixed',
      align: 'mixed',
      fills: 'mixed',
      getRange: () => ({
        fontFamily: 'Roboto',
        fontSize: '12',
        fontWeight: '400',
        fontStyle: 'normal',
        lineHeight: '1.2',
        letterSpacing: '0',
        textTransform: null,
        textDecoration: null,
        align: 'left',
        fills: [{ fillColor: '#222222' }],
      }),
    });
    const m = extractSelection([mixed])!.root;
    expect(m.text!.typography).toMatchObject({ family: 'Roboto', size: 12, mixed: true });
    expect(m.fills[0]?.color).toBe('#222222');
    expect(m.text!.grow).toBe('auto-height');
  });

  it('wraps multiple selected shapes into a virtual group', () => {
    const a = shape({ type: 'board', x: 10, y: 10, width: 50, height: 50 });
    const b = shape({ type: 'board', x: 100, y: 30, width: 50, height: 70 });
    const doc = extractSelection([a, b])!;
    expect(doc.root).toMatchObject({
      id: 'selection',
      kind: 'group',
      box: { width: 140, height: 90 },
    });
    expect(doc.root.children.map((c) => c.box.x)).toEqual([0, 90]);
    expect(doc.rootIsScreen).toBe(false);
  });

  it('treats only top-level boards as screens', () => {
    const page = shape({ type: 'board', name: 'root', parent: null });
    expect(extractSelection([shape({ type: 'board', parent: page })])!.rootIsScreen).toBe(true);
    const inner = shape({ type: 'board', parent: shape({ type: 'board', parent: page }) });
    expect(extractSelection([inner])!.rootIsScreen).toBe(false);
  });

  it('enforces node, depth and time limits', () => {
    const deep = (d: number): ShapeLike =>
      shape({ type: 'group', children: d > 0 ? [deep(d - 1)] : [] });
    const doc = extractSelection([deep(50)], { maxDepth: 10 })!;
    expect(doc.truncatedNodes).toBeGreaterThan(0);
    const wide = shape({
      type: 'board',
      children: Array.from({ length: 30 }, () => shape({ type: 'rectangle' })),
    });
    expect(extractSelection([wide], { maxNodes: 10 })!.truncatedNodes).toBe(21);
    let t = 0;
    const timed = extractSelection([wide], { budgetMs: 5, now: () => (t += 2) })!;
    expect(timed.truncatedNodes).toBeGreaterThan(0);
    expect(
      extractSelection([shape({ type: 'board' })], { now: () => Number.NaN })!.truncatedNodes,
    ).toBe(0);
  });

  it('survives component API errors and unknown types', () => {
    const s = shape({
      type: 'mystery',
      isComponentInstance: () => {
        throw new Error('boom');
      },
    });
    const root = extractSelection([s])!.root;
    expect(root.kind).toBe('unknown');
    expect(root.component).toBeUndefined();
  });

  it('ignores invalid colours and gradients with too few stops', () => {
    const s = shape({
      type: 'rectangle',
      fills: [
        { fillColor: 'red' },
        {
          fillColorGradient: {
            type: 'linear',
            startX: 0,
            startY: 0,
            endX: 1,
            endY: 1,
            stops: [{ color: '#000000', offset: 0 }],
          },
        },
        { fillImage: {} },
        {
          fillColorGradient: {
            type: 'radial',
            startX: 0,
            startY: 0,
            endX: 1,
            endY: 1,
            stops: [
              { color: '#000000', offset: 0 },
              { color: '#ffffff', opacity: 0.5, offset: 1 },
            ],
          },
        },
      ],
    });
    const fills = extractSelection([s])!.root.fills;
    expect(fills).toHaveLength(2);
    expect(fills[0]).toMatchObject({ image: true });
    expect(fills[1]?.gradient?.type).toBe('radial');
  });

  it('maps per-side strokes', () => {
    const s = shape({
      type: 'board',
      strokes: [
        {
          strokeColor: '#000000',
          strokeWidthType: 'multiple',
          strokeWidthTop: 1,
          strokeWidthBottom: 3,
        },
        { strokeColorGradient: undefined },
      ],
    });
    expect(extractSelection([s])!.root.strokes).toHaveLength(1);
    expect(extractSelection([s])!.root.strokes[0]!.sides).toEqual({
      top: 1,
      right: 0,
      bottom: 3,
      left: 0,
    });
  });
});
