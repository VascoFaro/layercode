import {
  IR_VERSION,
  type IRChildLayout,
  type IRDocument,
  type IRLayout,
  type IRNode,
  type IRPaint,
  type IRTypography,
} from '../src/core/ir';

let counter = 0;

export function resetIds(): void {
  counter = 0;
}

const solid = (color: string, opacity = 1): IRPaint => ({ color, opacity });

export interface NodeOpts extends Partial<Omit<IRNode, 'box' | 'children'>> {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  fill?: string;
}

export function node(
  name: string,
  kind: IRNode['kind'],
  o: NodeOpts = {},
  children: IRNode[] = [],
): IRNode {
  counter += 1;
  const { x = 0, y = 0, w = 100, h = 40, fill, ...rest } = o;
  return {
    id: `n${counter}`,
    name,
    kind,
    box: { x, y, width: w, height: h },
    opacity: 1,
    radius: [0, 0, 0, 0],
    fills: fill ? [solid(fill)] : [],
    strokes: [],
    shadows: [],
    children,
    ...rest,
  };
}

export const typo = (o: Partial<IRTypography> = {}): IRTypography => ({
  family: 'Inter',
  size: 14,
  weight: 400,
  italic: false,
  align: 'left',
  ...o,
});

export function text(
  name: string,
  characters: string,
  o: NodeOpts & { t?: Partial<IRTypography>; color?: string } = {},
): IRNode {
  const { t, color = '#1a1a1a', ...rest } = o;
  return node(name, 'text', {
    w: 80,
    h: 20,
    fills: [solid(color)],
    ...rest,
    text: { characters, typography: typo(t), grow: 'auto-width' },
  });
}

export const flex = (o: Partial<IRLayout> = {}): IRLayout => ({
  kind: 'flex',
  direction: 'row',
  wrap: false,
  rowGap: 0,
  columnGap: 0,
  padding: { top: 0, right: 0, bottom: 0, left: 0 },
  ...o,
});

export const pad = (v: number, h = v) => ({ top: v, right: h, bottom: v, left: h });

export const child = (o: Partial<IRChildLayout> = {}): IRChildLayout => ({
  absolute: false,
  zIndex: 0,
  horizontalSizing: 'fix',
  verticalSizing: 'fix',
  alignSelf: 'auto',
  margin: { top: 0, right: 0, bottom: 0, left: 0 },
  minWidth: null,
  maxWidth: null,
  minHeight: null,
  maxHeight: null,
  ...o,
});

/** Positions children of native flex layouts along the main axis, in array order. */
export function placeFlex(n: IRNode): IRNode {
  n.children.forEach(placeFlex);
  const l = n.layout;
  if (l && l.kind === 'flex' && !l.wrap) {
    const column = l.direction.startsWith('column');
    let cursor = column ? l.padding.top : l.padding.left;
    const gap = column ? l.rowGap : l.columnGap;
    for (const c of n.children) {
      if (c.childLayout?.absolute) continue;
      if (column) {
        c.box.y = cursor;
        cursor += c.box.height + gap;
      } else {
        c.box.x = cursor;
        cursor += c.box.width + gap;
      }
    }
  }
  return n;
}

export function doc(root: IRNode, screen = false): IRDocument {
  return { version: IR_VERSION, root: placeFlex(root), rootIsScreen: screen, truncatedNodes: 0 };
}
