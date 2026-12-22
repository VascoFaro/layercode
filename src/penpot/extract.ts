import {
  IR_LIMITS,
  IR_VERSION,
  type IRChildLayout,
  type IRDocument,
  type IRLayout,
  type IRNode,
  type IRPaint,
  type IRShadow,
  type IRStroke,
  type IRTypography,
  type NodeKind,
} from '../core/ir';

/**
 * Structural subset of the Penpot Plugin API that LayerCode reads. Keeping this local means the
 * extraction logic can be tested with plain objects and never touches Penpot internals.
 * Every member below exists in @penpot/plugin-types.
 */
export interface GradientLike {
  type: 'linear' | 'radial';
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  stops: { color: string; opacity?: number; offset: number }[];
}
export interface FillLike {
  fillColor?: string;
  fillOpacity?: number;
  fillColorGradient?: GradientLike;
  fillColorRefId?: string;
  fillImage?: unknown;
}
export interface StrokeLike {
  strokeColor?: string;
  strokeOpacity?: number;
  strokeStyle?: string;
  strokeWidth?: number;
  strokeAlignment?: string;
  strokeColorRefId?: string;
  strokeColorGradient?: GradientLike;
  strokeImage?: unknown;
  strokeWidthTop?: number;
  strokeWidthRight?: number;
  strokeWidthBottom?: number;
  strokeWidthLeft?: number;
  strokeWidthType?: string;
}
export interface ShadowLike {
  style?: string;
  offsetX?: number;
  offsetY?: number;
  blur?: number;
  spread?: number;
  hidden?: boolean;
  color?: { color?: string; opacity?: number };
}
export interface LayoutLike {
  dir?: string;
  wrap?: string;
  alignItems?: string;
  justifyContent?: string;
  rowGap?: number;
  columnGap?: number;
  topPadding?: number;
  rightPadding?: number;
  bottomPadding?: number;
  leftPadding?: number;
  rows?: { type: string; value: number | null }[];
  columns?: { type: string; value: number | null }[];
}
export interface TextRangeLike {
  fontFamily?: string;
  fontSize?: string;
  fontWeight?: string;
  fontStyle?: string | null;
  lineHeight?: string;
  letterSpacing?: string;
  textTransform?: string | null;
  textDecoration?: string | null;
  align?: string | null;
  fills?: FillLike[] | 'mixed';
}
export interface ShapeLike {
  id: string;
  name: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  parentX?: number;
  parentY?: number;
  parent?: ShapeLike | null;
  hidden?: boolean;
  rotation?: number;
  opacity?: number;
  borderRadiusTopLeft?: number;
  borderRadiusTopRight?: number;
  borderRadiusBottomRight?: number;
  borderRadiusBottomLeft?: number;
  fills?: FillLike[] | 'mixed';
  strokes?: StrokeLike[];
  shadows?: ShadowLike[];
  blur?: { value?: number; hidden?: boolean };
  clipContent?: boolean;
  horizontalSizing?: string;
  verticalSizing?: string;
  flex?: LayoutLike;
  grid?: LayoutLike;
  layoutChild?: Record<string, unknown>;
  layoutCell?: { row?: number; rowSpan?: number; column?: number; columnSpan?: number };
  children?: ShapeLike[];
  characters?: string;
  growType?: string;
  fontFamily?: string;
  fontSize?: string;
  fontWeight?: string;
  fontStyle?: string | null;
  lineHeight?: string;
  letterSpacing?: string;
  textTransform?: string | null;
  textDecoration?: string | null;
  align?: string | null;
  getRange?(start: number, end: number): TextRangeLike;
  tokens?: Record<string, string>;
  isComponentInstance?(): boolean;
  isComponentMainInstance?(): boolean;
  isComponentHead?(): boolean;
  componentRefShape?(): { name: string } | null;
}

export interface ExtractOptions {
  /** Resolves a library colour id to its name. */
  colorName?: (refId: string) => string | undefined;
  maxNodes?: number;
  maxDepth?: number;
  /** Wall-clock budget for one extraction, in milliseconds. */
  budgetMs?: number;
  now?: () => number;
}

const KIND: Record<string, NodeKind> = {
  board: 'board',
  group: 'group',
  rectangle: 'rectangle',
  ellipse: 'ellipse',
  path: 'path',
  text: 'text',
  image: 'image',
  'svg-raw': 'svg',
  boolean: 'boolean',
};

const num = (v: unknown, fallback = 0): number => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : fallback;
};

function hex(color: string | undefined): string | undefined {
  return typeof color === 'string' && /^#[0-9a-fA-F]{6}$|^#[0-9a-fA-F]{3}$/.test(color)
    ? color.toLowerCase()
    : undefined;
}

function gradient(g: GradientLike): IRPaint['gradient'] {
  const stops = g.stops
    .map((s) => ({ color: hex(s.color) ?? '', opacity: s.opacity ?? 1, offset: s.offset }))
    .filter((s) => s.color !== '');
  if (stops.length < 2) return undefined;
  return {
    type: g.type,
    stops,
    start: { x: g.startX, y: g.startY },
    end: { x: g.endX, y: g.endY },
  };
}

function paintFrom(fill: FillLike, opts: ExtractOptions): IRPaint | null {
  const p: IRPaint = { opacity: fill.fillOpacity ?? 1 };
  const c = hex(fill.fillColor);
  if (c) p.color = c;
  if (fill.fillColorGradient) {
    const g = gradient(fill.fillColorGradient);
    if (g) p.gradient = g;
  }
  if (fill.fillImage) p.image = true;
  if (fill.fillColorRefId) {
    const name = opts.colorName?.(fill.fillColorRefId);
    if (name) p.tokenName = name;
  }
  return p.color || p.gradient || p.image ? p : null;
}

function strokeFrom(s: StrokeLike, opts: ExtractOptions): IRStroke | null {
  const color = hex(s.strokeColor);
  const base: IRStroke = {
    opacity: s.strokeOpacity ?? 1,
    width: num(s.strokeWidth, 1),
    style: s.strokeStyle === 'dashed' || s.strokeStyle === 'dotted' ? s.strokeStyle : 'solid',
    alignment:
      s.strokeAlignment === 'center' || s.strokeAlignment === 'outer' ? s.strokeAlignment : 'inner',
  };
  if (color) base.color = color;
  if (s.strokeColorRefId) {
    const name = opts.colorName?.(s.strokeColorRefId);
    if (name) base.tokenName = name;
  }
  if (s.strokeWidthType === 'multiple') {
    base.sides = {
      top: num(s.strokeWidthTop),
      right: num(s.strokeWidthRight),
      bottom: num(s.strokeWidthBottom),
      left: num(s.strokeWidthLeft),
    };
  }
  return base.color || s.strokeColorGradient || s.strokeImage ? base : null;
}

function shadowFrom(s: ShadowLike): IRShadow | null {
  const color = hex(s.color?.color);
  if (!color || s.hidden) return null;
  return {
    inset: s.style === 'inner-shadow',
    x: num(s.offsetX),
    y: num(s.offsetY),
    blur: num(s.blur),
    spread: num(s.spread),
    color,
    opacity: s.color?.opacity ?? 1,
  };
}

function layoutFrom(kind: 'flex' | 'grid', l: LayoutLike): IRLayout {
  const out: IRLayout = {
    kind,
    direction:
      (['row', 'row-reverse', 'column', 'column-reverse'] as const).find((d) => d === l.dir) ??
      'row',
    wrap: l.wrap === 'wrap',
    rowGap: num(l.rowGap),
    columnGap: num(l.columnGap),
    padding: {
      top: num(l.topPadding),
      right: num(l.rightPadding),
      bottom: num(l.bottomPadding),
      left: num(l.leftPadding),
    },
  };
  if (l.alignItems) out.alignItems = l.alignItems as NonNullable<IRLayout['alignItems']>;
  if (l.justifyContent)
    out.justifyContent = l.justifyContent as NonNullable<IRLayout['justifyContent']>;
  if (kind === 'grid') {
    const track = (t: { type: string; value: number | null }) => ({
      type: t.type as 'flex' | 'fixed' | 'percent' | 'auto',
      value: t.value,
    });
    if (l.rows) out.rows = l.rows.map(track);
    if (l.columns) out.columns = l.columns.map(track);
  }
  return out;
}

function childLayoutFrom(s: ShapeLike): IRChildLayout | undefined {
  const c = s.layoutChild;
  if (!c) return undefined;
  const n = (k: string): number | null => (typeof c[k] === 'number' ? (c[k] as number) : null);
  const m = (k: string) => num(c[k]);
  const out: IRChildLayout = {
    absolute: c['absolute'] === true,
    zIndex: m('zIndex'),
    horizontalSizing: (c['horizontalSizing'] as IRChildLayout['horizontalSizing']) ?? 'fix',
    verticalSizing: (c['verticalSizing'] as IRChildLayout['verticalSizing']) ?? 'fix',
    alignSelf: (c['alignSelf'] as IRChildLayout['alignSelf']) ?? 'auto',
    margin: {
      top: m('topMargin'),
      right: m('rightMargin'),
      bottom: m('bottomMargin'),
      left: m('leftMargin'),
    },
    minWidth: n('minWidth'),
    maxWidth: n('maxWidth'),
    minHeight: n('minHeight'),
    maxHeight: n('maxHeight'),
  };
  if (s.layoutCell) {
    out.cell = {
      row: s.layoutCell.row ?? 1,
      rowSpan: s.layoutCell.rowSpan ?? 1,
      column: s.layoutCell.column ?? 1,
      columnSpan: s.layoutCell.columnSpan ?? 1,
    };
  }
  return out;
}

const mixed = (v: unknown): boolean => v === 'mixed';

function typographyFrom(s: ShapeLike): { typography: IRTypography; fill: FillLike | null } {
  let fontSource: TextRangeLike = s;
  let isMixed = false;
  const keys = [
    'fontFamily',
    'fontSize',
    'fontWeight',
    'fontStyle',
    'lineHeight',
    'letterSpacing',
    'textTransform',
    'textDecoration',
    'align',
  ] as const;
  if (keys.some((k) => mixed(s[k])) || mixed(s.fills)) {
    isMixed = true;
    const first = s.getRange?.(0, 1);
    if (first) fontSource = first;
  }
  const pick = <K extends (typeof keys)[number]>(k: K): TextRangeLike[K] => {
    const own = s[k];
    return (mixed(own) ? fontSource[k] : own) as TextRangeLike[K];
  };
  const transform = pick('textTransform');
  const decoration = pick('textDecoration');
  const align = pick('align');
  const t: IRTypography = {
    family: String(pick('fontFamily') ?? 'sans-serif').slice(0, 80),
    size: num(pick('fontSize'), 16),
    weight: num(pick('fontWeight'), 400),
    italic: pick('fontStyle') === 'italic',
    align: align === 'center' || align === 'right' || align === 'justify' ? align : 'left',
  };
  const lh = num(pick('lineHeight'), 0);
  if (lh > 0) t.lineHeight = lh;
  const ls = num(pick('letterSpacing'), 0);
  if (ls !== 0) t.letterSpacing = ls;
  if (transform === 'uppercase' || transform === 'lowercase' || transform === 'capitalize')
    t.transform = transform;
  if (decoration === 'underline' || decoration === 'line-through') t.decoration = decoration;
  if (isMixed) t.mixed = true;
  const fills = mixed(s.fills) ? fontSource.fills : s.fills;
  const fill = Array.isArray(fills) ? (fills[0] ?? null) : null;
  return { typography: t, fill };
}

interface State {
  count: number;
  truncated: number;
  start: number;
  opts: Required<Pick<ExtractOptions, 'maxNodes' | 'maxDepth' | 'budgetMs'>> & ExtractOptions;
}

function componentInfo(s: ShapeLike): IRNode['component'] | undefined {
  try {
    const isInstance = s.isComponentInstance?.() === true;
    const isMain = s.isComponentMainInstance?.() === true;
    if (!isInstance && !isMain) return undefined;
    const ref = isInstance && s.isComponentHead?.() ? s.componentRefShape?.() : null;
    return { ...(ref?.name ? { name: ref.name } : {}), isInstance, isMain };
  } catch {
    return undefined;
  }
}

function extractNode(
  s: ShapeLike,
  rel: { x: number; y: number } | null,
  depth: number,
  st: State,
): IRNode | null {
  const now = st.opts.now ?? Date.now;
  if (
    st.count >= st.opts.maxNodes ||
    depth > st.opts.maxDepth ||
    now() - st.start > st.opts.budgetMs
  ) {
    st.truncated += 1;
    return null;
  }
  st.count += 1;
  const kind = KIND[s.type] ?? 'unknown';
  const px = rel?.x ?? 0;
  const py = rel?.y ?? 0;
  const fills = Array.isArray(s.fills) ? s.fills : [];
  const node: IRNode = {
    id: s.id,
    name: s.name.slice(0, IR_LIMITS.maxNameLength),
    kind,
    box: { x: px, y: py, width: num(s.width), height: num(s.height) },
    opacity: s.opacity ?? 1,
    radius: [
      num(s.borderRadiusTopLeft),
      num(s.borderRadiusTopRight),
      num(s.borderRadiusBottomRight),
      num(s.borderRadiusBottomLeft),
    ],
    fills: fills.map((f) => paintFrom(f, st.opts)).filter((p): p is IRPaint => p !== null),
    strokes: (s.strokes ?? [])
      .map((x) => strokeFrom(x, st.opts))
      .filter((p): p is IRStroke => p !== null),
    shadows: (s.shadows ?? []).map(shadowFrom).filter((p): p is IRShadow => p !== null),
    children: [],
  };
  if (s.hidden) node.hidden = true;
  if (s.rotation) node.rotation = s.rotation;
  if (s.blur && !s.blur.hidden && s.blur.value) node.blur = s.blur.value;
  if (s.clipContent) node.clipContent = true;
  const component = componentInfo(s);
  if (component) node.component = component;
  if (s.tokens) {
    const tokens: Record<string, string> = {};
    for (const key of ['fill', 'stroke-color']) {
      const v = s.tokens[key];
      if (typeof v === 'string' && v) tokens[key] = v;
    }
    if (Object.keys(tokens).length) node.tokens = tokens;
  }
  const lay = s.flex ? layoutFrom('flex', s.flex) : s.grid ? layoutFrom('grid', s.grid) : undefined;
  if (lay) node.layout = lay;
  if (s.horizontalSizing || s.verticalSizing) {
    node.selfSizing = {
      horizontal: s.horizontalSizing === 'auto' ? 'auto' : 'fix',
      vertical: s.verticalSizing === 'auto' ? 'auto' : 'fix',
    };
  }
  const cl = childLayoutFrom(s);
  if (cl) node.childLayout = cl;

  if (kind === 'text') {
    const { typography, fill } = typographyFrom(s);
    const grow = s.growType === 'auto-width' || s.growType === 'fixed' ? s.growType : 'auto-height';
    node.text = {
      characters: (s.characters ?? '').slice(0, IR_LIMITS.maxTextLength),
      typography,
      grow,
    };
    if (node.fills.length === 0 && fill) {
      const p = paintFrom(fill, st.opts);
      if (p) node.fills = [p];
    }
  }
  for (const c of s.children ?? []) {
    const child = extractNode(
      c,
      { x: num(c.parentX, c.x - s.x), y: num(c.parentY, c.y - s.y) },
      depth + 1,
      st,
    );
    if (child) node.children.push(child);
  }
  return node;
}

/** Converts the current Penpot selection into an IR document. Read-only. */
export function extractSelection(
  selection: ShapeLike[],
  opts: ExtractOptions = {},
): IRDocument | null {
  if (selection.length === 0) return null;
  const now = opts.now ?? Date.now;
  const st: State = {
    count: 0,
    truncated: 0,
    start: now(),
    opts: { maxNodes: IR_LIMITS.maxNodes, maxDepth: IR_LIMITS.maxDepth, budgetMs: 1500, ...opts },
  };
  const first = selection[0] as ShapeLike;
  if (selection.length === 1) {
    const root = extractNode(first, null, 0, st);
    if (!root) return null;
    const topLevel = first.type === 'board' && (!first.parent || !first.parent.parent);
    return { version: IR_VERSION, root, rootIsScreen: topLevel, truncatedNodes: st.truncated };
  }
  const minX = Math.min(...selection.map((s) => s.x));
  const minY = Math.min(...selection.map((s) => s.y));
  const maxX = Math.max(...selection.map((s) => s.x + s.width));
  const maxY = Math.max(...selection.map((s) => s.y + s.height));
  const children = selection
    .map((s) => extractNode(s, { x: s.x - minX, y: s.y - minY }, 1, st))
    .filter((n): n is IRNode => n !== null);
  const root: IRNode = {
    id: 'selection',
    name: 'Selection',
    kind: 'group',
    box: { x: 0, y: 0, width: maxX - minX, height: maxY - minY },
    opacity: 1,
    radius: [0, 0, 0, 0],
    fills: [],
    strokes: [],
    shadows: [],
    children,
  };
  return { version: IR_VERSION, root, rootIsScreen: false, truncatedNodes: st.truncated };
}
