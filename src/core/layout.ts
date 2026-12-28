import type { GeneratorConfig } from './config';
import type { IRNode, IRLayout } from './ir';
import { num, px } from './security';
import type { StyleCtx } from './style';
import type { Decl } from './view';

export type Flow = 'row' | 'column' | 'grid' | 'absolute';

export interface ContainerPlan {
  flow: Flow;
  decls: Decl[];
  inferred: boolean;
  /** Children in DOM order (visually sorted for flow layouts). */
  ordered: IRNode[];
  /** The container's own size on these axes is content-driven. */
  autoWidth: boolean;
  autoHeight: boolean;
  /** Extra per-child declarations (inferred spacing). */
  childExtra: Map<string, Decl[]>;
  alignItems: string;
  /** Why an inference was not made, for diagnostics. */
  inferenceNote?: string;
}

const FLEX_VALUE: Record<string, string> = {
  start: 'flex-start',
  end: 'flex-end',
  center: 'center',
  stretch: 'stretch',
  'space-between': 'space-between',
  'space-around': 'space-around',
  'space-evenly': 'space-evenly',
};

const TOL = 1;

function visible(node: IRNode): IRNode[] {
  return node.children.filter((c) => !c.hidden);
}

function paddingDecl(
  p: { top: number; right: number; bottom: number; left: number },
  ctx: StyleCtx,
): Decl | null {
  const { top, right, bottom, left } = p;
  if (top === 0 && right === 0 && bottom === 0 && left === 0) return null;
  const v = (n: number) => (n === 0 ? '0' : ctx.len(n));
  if (top === bottom && left === right) {
    return ['padding', top === left ? v(top) : `${v(top)} ${v(left)}`];
  }
  return ['padding', `${v(top)} ${v(right)} ${v(bottom)} ${v(left)}`];
}

function trackList(tracks: NonNullable<IRLayout['rows']>, ctx: StyleCtx): string {
  const one = (t: (typeof tracks)[number]): string => {
    switch (t.type) {
      case 'fixed':
        return ctx.len(t.value ?? 0);
      case 'percent':
        return `${num(t.value ?? 0, 2)}%`;
      case 'flex':
        return `${num(t.value ?? 1, 2)}fr`;
      default:
        return 'auto';
    }
  };
  const list = tracks.map(one);
  if (list.length > 2 && list.every((x) => x === list[0]))
    return `repeat(${list.length}, ${list[0]})`;
  return list.join(' ');
}

function gapDecl(row: number, col: number, ctx: StyleCtx): Decl | null {
  if (row === 0 && col === 0) return null;
  return [
    'gap',
    row === col
      ? ctx.len(row)
      : `${row === 0 ? '0' : ctx.len(row)} ${col === 0 ? '0' : ctx.len(col)}`,
  ];
}

function nativePlan(node: IRNode, layout: IRLayout, ctx: StyleCtx): ContainerPlan {
  const kids = visible(node);
  const decls: Decl[] = [];
  if (layout.kind === 'grid') {
    decls.push(['display', 'grid']);
    if (layout.columns?.length)
      decls.push(['grid-template-columns', trackList(layout.columns, ctx)]);
    if (layout.rows?.length) decls.push(['grid-template-rows', trackList(layout.rows, ctx)]);
    const gap = gapDecl(layout.rowGap, layout.columnGap, ctx);
    if (gap) decls.push(gap);
    const pad = paddingDecl(layout.padding, ctx);
    if (pad) decls.push(pad);
    const ordered = [...kids].sort(
      (a, b) =>
        (a.childLayout?.cell?.row ?? 0) - (b.childLayout?.cell?.row ?? 0) ||
        (a.childLayout?.cell?.column ?? 0) - (b.childLayout?.cell?.column ?? 0),
    );
    return {
      flow: 'grid',
      decls,
      inferred: false,
      ordered,
      autoWidth: false,
      autoHeight: false,
      childExtra: new Map(),
      alignItems: 'stretch',
    };
  }
  const column = layout.direction.startsWith('column');
  decls.push(['display', 'flex']);
  if (column) decls.push(['flex-direction', 'column']);
  if (layout.wrap) decls.push(['flex-wrap', 'wrap']);
  const mainGap = column ? layout.rowGap : layout.columnGap;
  const gap = layout.wrap
    ? gapDecl(layout.rowGap, layout.columnGap, ctx)
    : gapDecl(mainGap, mainGap, ctx);
  const justify = layout.justifyContent ?? 'start';
  const align = layout.alignItems ?? 'start';
  if (justify !== 'start') decls.push(['justify-content', FLEX_VALUE[justify] ?? 'flex-start']);
  if (align !== 'stretch') decls.push(['align-items', FLEX_VALUE[align] ?? 'flex-start']);
  if (gap) decls.push(gap);
  const pad = paddingDecl(layout.padding, ctx);
  if (pad) decls.push(pad);
  // Penpot's child order and CSS order can differ; DOM order follows the visual order.
  const ordered = [...kids].sort((a, b) => {
    const flowKids = (n: IRNode) => !n.childLayout?.absolute;
    if (!flowKids(a) || !flowKids(b)) return 0;
    const dy = a.box.y - b.box.y;
    const dx = a.box.x - b.box.x;
    if (layout.wrap) return Math.abs(dy) > TOL ? dy : dx;
    return column ? dy : dx;
  });
  return {
    flow: column ? 'column' : 'row',
    decls,
    inferred: false,
    ordered,
    autoWidth: false,
    autoHeight: false,
    childExtra: new Map(),
    alignItems: align,
  };
}

function absolutePlan(node: IRNode, note?: string): ContainerPlan {
  const kids = visible(node);
  const plan: ContainerPlan = {
    flow: 'absolute',
    decls: kids.length > 0 ? [['position', 'relative']] : [],
    inferred: false,
    ordered: kids,
    autoWidth: false,
    autoHeight: false,
    childExtra: new Map(),
    alignItems: 'stretch',
  };
  if (note) plan.inferenceNote = note;
  return plan;
}

const end = (n: IRNode, axis: 'x' | 'y') =>
  axis === 'x' ? n.box.x + n.box.width : n.box.y + n.box.height;
const size = (n: IRNode, axis: 'x' | 'y') => (axis === 'x' ? n.box.width : n.box.height);

function nonOverlapping(sorted: IRNode[], axis: 'x' | 'y'): boolean {
  let maxEnd = -Infinity;
  for (const n of sorted) {
    if (n.box[axis] < maxEnd - TOL) return false;
    maxEnd = Math.max(maxEnd, end(n, axis));
  }
  return true;
}

function allEqual(values: number[]): boolean {
  return values.every((v) => Math.abs(v - (values[0] ?? 0)) <= TOL);
}

/** Infers a flex layout from geometry. Returns null unless the evidence is unambiguous. */
function inferPlan(node: IRNode, ctx: StyleCtx): ContainerPlan | null {
  const kids = visible(node);
  const W = node.box.width;
  const H = node.box.height;
  if (kids.length === 0) return null;
  if (kids.length === 1) {
    const c = kids[0] as IRNode;
    const cx = c.box.x + c.box.width / 2;
    const cy = c.box.y + c.box.height / 2;
    if (Math.abs(cx - W / 2) <= TOL && Math.abs(cy - H / 2) <= TOL) {
      return {
        flow: 'row',
        decls: [
          ['display', 'flex'],
          ['justify-content', 'center'],
          ['align-items', 'center'],
        ],
        inferred: true,
        ordered: kids,
        autoWidth: false,
        autoHeight: false,
        childExtra: new Map(),
        alignItems: 'center',
      };
    }
    const pad = { top: c.box.y, left: c.box.x, right: W - end(c, 'x'), bottom: H - end(c, 'y') };
    if (Object.values(pad).some((v) => v < -TOL)) return null;
    const clamp = {
      top: Math.max(0, pad.top),
      left: Math.max(0, pad.left),
      right: Math.max(0, pad.right),
      bottom: Math.max(0, pad.bottom),
    };
    const decls: Decl[] = [['display', 'flex']];
    const p = paddingDecl(clamp, ctx);
    if (p) decls.push(p);
    return {
      flow: 'row',
      decls,
      inferred: true,
      ordered: kids,
      autoWidth: true,
      autoHeight: true,
      childExtra: new Map(),
      alignItems: 'start',
    };
  }
  const byY = [...kids].sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
  const byX = [...kids].sort((a, b) => a.box.x - b.box.x || a.box.y - b.box.y);
  const colOk = nonOverlapping(byY, 'y');
  const rowOk = nonOverlapping(byX, 'x');
  if (colOk === rowOk) return null;
  const main: 'x' | 'y' = colOk ? 'y' : 'x';
  const cross: 'x' | 'y' = colOk ? 'x' : 'y';
  const sorted = colOk ? byY : byX;
  const starts = sorted.map((n) => n.box[cross]);
  const ends = sorted.map((n) => end(n, cross));
  const centers = sorted.map((n) => n.box[cross] + size(n, cross) / 2);
  let align: 'start' | 'end' | 'center';
  if (allEqual(starts)) align = 'start';
  else if (allEqual(ends)) align = 'end';
  else if (allEqual(centers)) align = 'center';
  else return null;

  const parentMain = main === 'x' ? W : H;
  const parentCross = cross === 'x' ? W : H;
  const first = sorted[0] as IRNode;
  const last = sorted[sorted.length - 1] as IRNode;
  const padMainStart = first.box[main];
  const padMainEnd = parentMain - end(last, main);
  if (padMainStart < -TOL || padMainEnd < -TOL) return null;
  let padCrossStart = 0;
  let padCrossEnd = 0;
  if (align === 'start') padCrossStart = Math.min(...starts);
  if (align === 'end') padCrossEnd = parentCross - Math.max(...ends);
  if (padCrossStart < -TOL || padCrossEnd < -TOL) return null;

  const gaps = sorted.slice(1).map((n, i) => n.box[main] - end(sorted[i] as IRNode, main));
  const meanGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const uniform = gaps.every((g) => Math.abs(g - meanGap) <= TOL);
  const childExtra = new Map<string, Decl[]>();
  const decls: Decl[] = [['display', 'flex']];
  if (main === 'y') decls.push(['flex-direction', 'column']);
  if (align !== 'start') decls.push(['align-items', align === 'end' ? 'flex-end' : 'center']);
  else decls.push(['align-items', 'flex-start']);
  if (uniform && meanGap > TOL) decls.push(['gap', ctx.len(Math.round(meanGap * 100) / 100)]);
  else if (!uniform) {
    sorted.slice(1).forEach((n, i) => {
      const g = gaps[i] ?? 0;
      if (g > TOL) childExtra.set(n.id, [[main === 'y' ? 'margin-top' : 'margin-left', px(g)]]);
    });
  }
  const pad =
    main === 'y'
      ? { top: padMainStart, bottom: padMainEnd, left: padCrossStart, right: padCrossEnd }
      : { left: padMainStart, right: padMainEnd, top: padCrossStart, bottom: padCrossEnd };
  const p = paddingDecl(
    {
      top: Math.max(0, pad.top),
      right: Math.max(0, pad.right),
      bottom: Math.max(0, pad.bottom),
      left: Math.max(0, pad.left),
    },
    ctx,
  );
  if (p) decls.push(p);
  return {
    flow: colOk ? 'column' : 'row',
    decls,
    inferred: true,
    ordered: sorted,
    autoWidth: main === 'x',
    autoHeight: main === 'y',
    childExtra,
    alignItems: align === 'start' ? 'flex-start' : align,
  };
}

export function planContainer(node: IRNode, config: GeneratorConfig, ctx: StyleCtx): ContainerPlan {
  const kids = visible(node);
  if (node.layout) return withAbsolute(nativePlan(node, node.layout, ctx), kids);
  if (kids.length === 0) return absolutePlan(node);
  if (!config.inferLayout) return absolutePlan(node);
  // Children that opted out of flow (explicit overlays) are never inferred away.
  const inferred = inferPlan(node, ctx);
  if (inferred) return inferred;
  return absolutePlan(
    node,
    kids.length > 1
      ? 'Layout could not be inferred reliably; children are positioned absolutely.'
      : undefined,
  );
}

function withAbsolute(plan: ContainerPlan, kids: IRNode[]): ContainerPlan {
  if (kids.some((k) => k.childLayout?.absolute) && !plan.decls.some(([p]) => p === 'position')) {
    plan.decls.push(['position', 'relative']);
  }
  return plan;
}

const ALIGN_SELF: Record<string, string> = {
  start: 'flex-start',
  end: 'flex-end',
  center: 'center',
  stretch: 'stretch',
};

/** Placement and sizing declarations for a node inside its parent's layout. */
/** Fixed widths below this (icons, short buttons) do not shrink in a fluid row. */
const FLUID_SHRINK_MIN = 120;

function round(n: number): string {
  return String(Math.round(n * 100) / 100);
}

export function placementDecls(
  node: IRNode,
  parent: ContainerPlan | null,
  plan: ContainerPlan,
  config: GeneratorConfig,
  ctx: StyleCtx,
  opts: { widthOverride?: 'auto'; isRoot: boolean; fixed?: boolean },
): Decl[] {
  const d: Decl[] = [];
  // Fluid layouts keep the design size as an upper bound and shrink below it; tables (fixed)
  // keep their columns and scroll instead.
  const fluid = config.responsive === 'fluid' && !opts.fixed;
  const cl = node.childLayout;
  const W = node.box.width;
  const H = node.box.height;

  if (cl?.absolute && parent) {
    d.push(['position', 'absolute'], ['left', px(node.box.x)], ['top', px(node.box.y)]);
    if (cl.zIndex) d.push(['z-index', String(cl.zIndex)]);
  } else if (parent?.flow === 'absolute') {
    d.push(['position', 'absolute'], ['left', px(node.box.x)], ['top', px(node.box.y)]);
  }

  let h: 'fix' | 'fill' | 'auto' = 'fix';
  let v: 'fix' | 'fill' | 'auto' = 'fix';
  const inLayout = parent !== null && parent.flow !== 'absolute' && !cl?.absolute;
  if (inLayout && cl) {
    h = cl.horizontalSizing;
    v = cl.verticalSizing;
  }
  if (node.selfSizing) {
    if (node.selfSizing.horizontal === 'auto' && h === 'fix') h = 'auto';
    if (node.selfSizing.vertical === 'auto' && v === 'fix') v = 'auto';
  }
  if (node.kind === 'text' && node.text) {
    if (node.text.grow === 'auto-width') {
      h = h === 'fill' ? 'fill' : 'auto';
      v = 'auto';
    } else if (node.text.grow === 'auto-height' && v === 'fix') v = 'auto';
  }
  if (plan.autoWidth && h === 'fix') h = 'auto';
  if (plan.autoHeight && v === 'fix') v = 'auto';
  if (opts.widthOverride === 'auto') h = 'auto';

  const pf = parent?.flow;
  const mainRow = pf === 'row';
  const mainCol = pf === 'column';
  const isFlex = mainRow || mainCol;
  const isImage = node.kind === 'image' || Boolean(node.fills[0]?.image);
  const ownFlow =
    plan.flow !== 'absolute' && node.kind !== 'text' && node.children.some((c) => !c.hidden);

  const dim = (axis: 'w' | 'h', mode: 'fix' | 'fill' | 'auto'): void => {
    const prop = axis === 'w' ? 'width' : 'height';
    const value = axis === 'w' ? W : H;
    if (mode === 'fix') {
      if (value <= 0) return;
      if (fluid && inLayout && !opts.isRoot) {
        if (axis === 'w' && mainCol) {
          d.push(['width', '100%'], ['max-width', ctx.len(value)]);
          if (isImage && v === 'fix' && H > 0)
            d.push(['height', 'auto'], ['aspect-ratio', `${round(W)} / ${round(H)}`]);
          return;
        }
        if (axis === 'w' && mainRow && value >= FLUID_SHRINK_MIN) {
          d.push(['flex', `0 1 ${ctx.len(value)}`], ['min-width', '0']);
          return;
        }
        if (axis === 'h' && isImage && mainCol && h === 'fix' && W > 0) return;
      }
      // Content that wraps on a narrow screen (also a long value in a table cell) needs room.
      if (config.responsive === 'fluid' && axis === 'h' && ownFlow) {
        d.push(['min-height', ctx.len(value)]);
        return;
      }
      d.push([prop, ctx.len(value)]);
    } else if (mode === 'fill') {
      const isMain = (axis === 'w' && mainRow) || (axis === 'h' && mainCol);
      if (isFlex && isMain)
        d.push(['flex', '1 1 0'], [axis === 'w' ? 'min-width' : 'min-height', '0']);
      else if (isFlex && parent?.alignItems !== 'stretch') d.push(['align-self', 'stretch']);
      else if (pf === 'grid') {
        /* grid items stretch by default */
      } else d.push([prop, '100%']);
    } else if (pf === 'grid') {
      d.push([axis === 'w' ? 'justify-self' : 'align-self', 'start']);
    }
  };

  if (opts.isRoot && config.responsive === 'fluid') {
    if (h === 'fix' && W > 0) d.push(['width', '100%'], ['max-width', ctx.len(W)]);
    else dim('w', h);
    dim('h', v);
  } else {
    dim('w', h);
    dim('h', v);
  }

  if (cl) {
    if (cl.alignSelf !== 'auto' && isFlex)
      d.push(['align-self', ALIGN_SELF[cl.alignSelf] ?? 'auto']);
    const m = cl.margin;
    if (m.top || m.right || m.bottom || m.left) {
      d.push(['margin', `${px(m.top)} ${px(m.right)} ${px(m.bottom)} ${px(m.left)}`]);
    }
    if (cl.minWidth !== null) d.push(['min-width', ctx.len(cl.minWidth)]);
    if (cl.maxWidth !== null) d.push(['max-width', ctx.len(cl.maxWidth)]);
    if (cl.minHeight !== null) d.push(['min-height', ctx.len(cl.minHeight)]);
    if (cl.maxHeight !== null) d.push(['max-height', ctx.len(cl.maxHeight)]);
    if (cl.cell && pf === 'grid') {
      const c = cl.cell;
      d.push(['grid-area', `${c.row} / ${c.column} / span ${c.rowSpan} / span ${c.columnSpan}`]);
    }
  }
  return d;
}
