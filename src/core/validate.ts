import {
  IR_LIMITS,
  IR_VERSION,
  type IRBox,
  type IRChildLayout,
  type IRDocument,
  type IRGradient,
  type IRLayout,
  type IRNode,
  type IRPaint,
  type IRShadow,
  type IRStroke,
  type IRTypography,
  type NodeKind,
  type TrackType,
} from './ir';
import { isHexColor, stripControlChars } from './security';

type Obj = Record<string, unknown>;

const KINDS: readonly NodeKind[] = [
  'board',
  'group',
  'rectangle',
  'ellipse',
  'path',
  'text',
  'image',
  'svg',
  'boolean',
  'unknown',
];
const COORD_LIMIT = 1_000_000;

class Reader {
  errors: string[] = [];
  count = 0;
  truncated = 0;
}

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function num(v: unknown, fallback = 0, min = -COORD_LIMIT, max = COORD_LIMIT): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
}

function oneOf<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

function str(v: unknown, max: number): string {
  return typeof v === 'string' ? stripControlChars(v).slice(0, max) : '';
}

function readBox(v: unknown): IRBox {
  const o = isObj(v) ? v : {};
  return {
    x: num(o['x']),
    y: num(o['y']),
    width: num(o['width'], 0, 0),
    height: num(o['height'], 0, 0),
  };
}

function readPaint(v: unknown): IRPaint | null {
  if (!isObj(v)) return null;
  const paint: IRPaint = { opacity: num(v['opacity'], 1, 0, 1) };
  if (isHexColor(v['color'])) paint.color = v['color'].toLowerCase();
  if (v['image'] === true) paint.image = true;
  if (typeof v['tokenName'] === 'string') paint.tokenName = str(v['tokenName'], 60);
  const g = v['gradient'];
  if (isObj(g) && Array.isArray(g['stops'])) {
    const stops = g['stops']
      .slice(0, 12)
      .filter(isObj)
      .filter((s) => isHexColor(s['color']))
      .map((s) => ({
        color: String(s['color']).toLowerCase(),
        opacity: num(s['opacity'], 1, 0, 1),
        offset: num(s['offset'], 0, 0, 1),
      }));
    if (stops.length >= 2) {
      const pt = (p: unknown) => ({
        x: num(isObj(p) ? p['x'] : 0, 0, -10, 10),
        y: num(isObj(p) ? p['y'] : 0, 0, -10, 10),
      });
      const gradient: IRGradient = {
        type: oneOf(g['type'], ['linear', 'radial'], 'linear'),
        stops,
        start: pt(g['start']),
        end: pt(g['end']),
      };
      paint.gradient = gradient;
    }
  }
  if (!paint.color && !paint.gradient && !paint.image) return null;
  return paint;
}

function readStroke(v: unknown): IRStroke | null {
  const paint = readPaint(v);
  if (!paint || !isObj(v)) return null;
  const stroke: IRStroke = {
    ...paint,
    width: num(v['width'], 1, 0, 1000),
    style: oneOf(v['style'], ['solid', 'dashed', 'dotted'], 'solid'),
    alignment: oneOf(v['alignment'], ['center', 'inner', 'outer'], 'inner'),
  };
  const s = v['sides'];
  if (isObj(s)) {
    stroke.sides = {
      top: num(s['top'], 0, 0, 1000),
      right: num(s['right'], 0, 0, 1000),
      bottom: num(s['bottom'], 0, 0, 1000),
      left: num(s['left'], 0, 0, 1000),
    };
  }
  return stroke;
}

function readShadow(v: unknown): IRShadow | null {
  if (!isObj(v) || !isHexColor(v['color'])) return null;
  return {
    inset: v['inset'] === true,
    x: num(v['x']),
    y: num(v['y']),
    blur: num(v['blur'], 0, 0, 1000),
    spread: num(v['spread'], 0, -1000, 1000),
    color: v['color'].toLowerCase(),
    opacity: num(v['opacity'], 1, 0, 1),
  };
}

function readTypography(v: unknown): IRTypography {
  const o = isObj(v) ? v : {};
  const t: IRTypography = {
    family: str(o['family'], 80) || 'sans-serif',
    size: num(o['size'], 16, 1, 1000),
    weight: num(o['weight'], 400, 1, 1000),
    italic: o['italic'] === true,
    align: oneOf(o['align'], ['left', 'center', 'right', 'justify'], 'left'),
  };
  if (typeof o['lineHeight'] === 'number') t.lineHeight = num(o['lineHeight'], 1, 0.1, 20);
  if (typeof o['letterSpacing'] === 'number')
    t.letterSpacing = num(o['letterSpacing'], 0, -100, 100);
  if (
    o['transform'] === 'uppercase' ||
    o['transform'] === 'lowercase' ||
    o['transform'] === 'capitalize'
  )
    t.transform = o['transform'];
  if (o['decoration'] === 'underline' || o['decoration'] === 'line-through')
    t.decoration = o['decoration'];
  if (o['mixed'] === true) t.mixed = true;
  return t;
}

const TRACKS: readonly TrackType[] = ['flex', 'fixed', 'percent', 'auto'];

function readTracks(v: unknown): IRLayout['rows'] {
  if (!Array.isArray(v)) return undefined;
  return v
    .slice(0, 50)
    .filter(isObj)
    .map((t) => ({
      type: oneOf(t['type'], TRACKS, 'auto'),
      value:
        typeof t['value'] === 'number' && Number.isFinite(t['value'])
          ? num(t['value'], 0, 0, 100000)
          : null,
    }));
}

function sides(
  v: unknown,
  max: number,
): { top: number; right: number; bottom: number; left: number } {
  const o = isObj(v) ? v : {};
  return {
    top: num(o['top'], 0, -max, max),
    right: num(o['right'], 0, -max, max),
    bottom: num(o['bottom'], 0, -max, max),
    left: num(o['left'], 0, -max, max),
  };
}

function readLayout(v: unknown): IRLayout | undefined {
  if (!isObj(v)) return undefined;
  const kind = oneOf(v['kind'], ['flex', 'grid'], 'flex');
  const layout: IRLayout = {
    kind,
    direction: oneOf(v['direction'], ['row', 'row-reverse', 'column', 'column-reverse'], 'row'),
    wrap: v['wrap'] === true,
    rowGap: num(v['rowGap'], 0, 0, 10000),
    columnGap: num(v['columnGap'], 0, 0, 10000),
    padding: sides(v['padding'], 10000),
  };
  if (typeof v['alignItems'] === 'string')
    layout.alignItems = oneOf<NonNullable<IRLayout['alignItems']>>(
      v['alignItems'],
      ['start', 'end', 'center', 'stretch'],
      'start',
    );
  if (typeof v['justifyContent'] === 'string') {
    layout.justifyContent = oneOf<NonNullable<IRLayout['justifyContent']>>(
      v['justifyContent'],
      ['start', 'center', 'end', 'space-between', 'space-around', 'space-evenly', 'stretch'],
      'start',
    );
  }
  const rows = readTracks(v['rows']);
  const columns = readTracks(v['columns']);
  if (rows) layout.rows = rows;
  if (columns) layout.columns = columns;
  return layout;
}

function readChildLayout(v: unknown): IRChildLayout | undefined {
  if (!isObj(v)) return undefined;
  const nullable = (x: unknown) =>
    typeof x === 'number' && Number.isFinite(x) ? num(x, 0, 0, 100000) : null;
  const c: IRChildLayout = {
    absolute: v['absolute'] === true,
    zIndex: num(v['zIndex'], 0, -10000, 10000),
    horizontalSizing: oneOf(v['horizontalSizing'], ['auto', 'fill', 'fix'], 'fix'),
    verticalSizing: oneOf(v['verticalSizing'], ['auto', 'fill', 'fix'], 'fix'),
    alignSelf: oneOf(v['alignSelf'], ['auto', 'start', 'center', 'end', 'stretch'], 'auto'),
    margin: sides(v['margin'], 10000),
    minWidth: nullable(v['minWidth']),
    maxWidth: nullable(v['maxWidth']),
    minHeight: nullable(v['minHeight']),
    maxHeight: nullable(v['maxHeight']),
  };
  const cell = v['cell'];
  if (isObj(cell)) {
    c.cell = {
      row: num(cell['row'], 1, 1, 1000),
      rowSpan: num(cell['rowSpan'], 1, 1, 1000),
      column: num(cell['column'], 1, 1, 1000),
      columnSpan: num(cell['columnSpan'], 1, 1, 1000),
    };
  }
  return c;
}

function readNode(v: unknown, depth: number, r: Reader): IRNode | null {
  if (!isObj(v)) {
    r.errors.push('A node is not an object.');
    return null;
  }
  if (r.count >= IR_LIMITS.maxNodes || depth > IR_LIMITS.maxDepth) {
    r.truncated += 1;
    return null;
  }
  r.count += 1;
  const kind = oneOf(v['kind'], KINDS, 'unknown');
  const rad = Array.isArray(v['radius']) ? v['radius'] : [];
  const node: IRNode = {
    id: str(v['id'], 80),
    name: str(v['name'], IR_LIMITS.maxNameLength),
    kind,
    box: readBox(v['box']),
    opacity: num(v['opacity'], 1, 0, 1),
    radius: [
      num(rad[0], 0, 0, 10000),
      num(rad[1], 0, 0, 10000),
      num(rad[2], 0, 0, 10000),
      num(rad[3], 0, 0, 10000),
    ],
    fills: (Array.isArray(v['fills']) ? v['fills'] : [])
      .slice(0, 8)
      .map(readPaint)
      .filter((p): p is IRPaint => p !== null),
    strokes: (Array.isArray(v['strokes']) ? v['strokes'] : [])
      .slice(0, 4)
      .map(readStroke)
      .filter((p): p is IRStroke => p !== null),
    shadows: (Array.isArray(v['shadows']) ? v['shadows'] : [])
      .slice(0, 6)
      .map(readShadow)
      .filter((p): p is IRShadow => p !== null),
    children: [],
  };
  if (!node.id) node.id = `n${r.count}`;
  if (typeof v['rotation'] === 'number') node.rotation = num(v['rotation'], 0, -360, 360);
  if (v['hidden'] === true) node.hidden = true;
  if (typeof v['blur'] === 'number') node.blur = num(v['blur'], 0, 0, 1000);
  if (v['clipContent'] === true) node.clipContent = true;
  if (isObj(v['text'])) {
    node.text = {
      characters: str(v['text']['characters'], IR_LIMITS.maxTextLength),
      typography: readTypography(v['text']['typography']),
      grow: oneOf(v['text']['grow'], ['fixed', 'auto-width', 'auto-height'], 'auto-height'),
    };
  }
  if (isObj(v['selfSizing'])) {
    node.selfSizing = {
      horizontal: oneOf(v['selfSizing']['horizontal'], ['auto', 'fix'], 'fix'),
      vertical: oneOf(v['selfSizing']['vertical'], ['auto', 'fix'], 'fix'),
    };
  }
  const layout = readLayout(v['layout']);
  if (layout) node.layout = layout;
  const childLayout = readChildLayout(v['childLayout']);
  if (childLayout) node.childLayout = childLayout;
  if (isObj(v['component'])) {
    const name = str(v['component']['name'], IR_LIMITS.maxNameLength);
    node.component = {
      ...(name ? { name } : {}),
      isInstance: v['component']['isInstance'] === true,
      isMain: v['component']['isMain'] === true,
    };
  }
  if (isObj(v['tokens'])) {
    const tokens: Record<string, string> = {};
    for (const [k, t] of Object.entries(v['tokens']).slice(0, 40)) {
      if (/^[a-z][A-Za-z0-9-]{0,40}$/.test(k) && typeof t === 'string') tokens[k] = str(t, 80);
    }
    node.tokens = tokens;
  }
  if (Array.isArray(v['children'])) {
    for (const c of v['children']) {
      const child = readNode(c, depth + 1, r);
      if (child) node.children.push(child);
    }
  }
  return node;
}

export interface ValidationResult {
  document: IRDocument | null;
  errors: string[];
}

/** Rebuilds an untrusted value into a well-formed IR document, or reports why it cannot. */
export function validateDocument(input: unknown): ValidationResult {
  if (!isObj(input)) return { document: null, errors: ['Document is not an object.'] };
  if (input['version'] !== IR_VERSION) {
    return { document: null, errors: [`Unsupported IR version: ${String(input['version'])}.`] };
  }
  const r = new Reader();
  const root = readNode(input['root'], 0, r);
  if (!root)
    return { document: null, errors: r.errors.length ? r.errors : ['Document has no root node.'] };
  const carried =
    typeof input['truncatedNodes'] === 'number' ? num(input['truncatedNodes'], 0, 0, 1e9) : 0;
  return {
    document: {
      version: IR_VERSION,
      root,
      rootIsScreen: input['rootIsScreen'] === true,
      truncatedNodes: r.truncated + carried,
    },
    errors: r.errors,
  };
}

/** Deterministic JSON serialisation with sorted keys. */
export function serializeDocument(doc: IRDocument): string {
  const sort = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sort);
    if (isObj(v)) {
      return Object.fromEntries(
        Object.keys(v)
          .sort()
          .map((k) => [k, sort(v[k])]),
      );
    }
    return v;
  };
  return JSON.stringify(sort(doc), null, 2);
}
