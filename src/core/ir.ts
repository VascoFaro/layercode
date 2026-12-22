/**
 * Versioned intermediate representation (IR) of a design selection.
 * Nothing in this file (or anywhere under src/core) depends on Penpot.
 */
export const IR_VERSION = 1 as const;

export type NodeKind =
  | 'board'
  | 'group'
  | 'rectangle'
  | 'ellipse'
  | 'path'
  | 'text'
  | 'image'
  | 'svg'
  | 'boolean'
  | 'unknown';

export interface IRBox {
  /** Position relative to the parent node, in design pixels. */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface IRGradient {
  type: 'linear' | 'radial';
  stops: { color: string; opacity: number; offset: number }[];
  /** Normalised 0..1 start and end points in the node's box. */
  start: { x: number; y: number };
  end: { x: number; y: number };
}

export interface IRPaint {
  /** Hex colour (#rrggbb), absent for gradients and images. */
  color?: string;
  opacity: number;
  gradient?: IRGradient;
  /** True when the paint is an image fill; the image itself is never embedded. */
  image?: boolean;
  /** Name of a library colour this paint references, when known. */
  tokenName?: string;
}

export interface IRStroke extends IRPaint {
  width: number;
  style: 'solid' | 'dashed' | 'dotted';
  alignment: 'center' | 'inner' | 'outer';
  /** Per-side widths when the design uses individual side strokes. */
  sides?: { top: number; right: number; bottom: number; left: number };
}

export interface IRShadow {
  inset: boolean;
  x: number;
  y: number;
  blur: number;
  spread: number;
  color: string;
  opacity: number;
}

export interface IRTypography {
  family: string;
  size: number;
  weight: number;
  italic: boolean;
  /** Unitless multiplier. */
  lineHeight?: number;
  /** Pixels. */
  letterSpacing?: number;
  transform?: 'uppercase' | 'lowercase' | 'capitalize';
  decoration?: 'underline' | 'line-through';
  align: 'left' | 'center' | 'right' | 'justify';
  /** True when the text mixes several styles; only the first style is represented. */
  mixed?: boolean;
}

export type TrackType = 'flex' | 'fixed' | 'percent' | 'auto';

export interface IRLayout {
  kind: 'flex' | 'grid';
  direction: 'row' | 'row-reverse' | 'column' | 'column-reverse';
  wrap: boolean;
  alignItems?: 'start' | 'end' | 'center' | 'stretch';
  justifyContent?:
    'start' | 'center' | 'end' | 'space-between' | 'space-around' | 'space-evenly' | 'stretch';
  rowGap: number;
  columnGap: number;
  padding: { top: number; right: number; bottom: number; left: number };
  rows?: { type: TrackType; value: number | null }[];
  columns?: { type: TrackType; value: number | null }[];
}

export interface IRChildLayout {
  absolute: boolean;
  zIndex: number;
  horizontalSizing: 'auto' | 'fill' | 'fix';
  verticalSizing: 'auto' | 'fill' | 'fix';
  alignSelf: 'auto' | 'start' | 'center' | 'end' | 'stretch';
  margin: { top: number; right: number; bottom: number; left: number };
  minWidth: number | null;
  maxWidth: number | null;
  minHeight: number | null;
  maxHeight: number | null;
  /** 1-based grid cell, only for children of grid layouts. */
  cell?: { row: number; rowSpan: number; column: number; columnSpan: number };
}

export interface IRComponentInfo {
  /** Library component name, e.g. "Button/Primary". */
  name?: string;
  isInstance: boolean;
  isMain: boolean;
}

export interface IRNode {
  id: string;
  name: string;
  kind: NodeKind;
  box: IRBox;
  rotation?: number;
  hidden?: boolean;
  opacity: number;
  radius: [number, number, number, number];
  fills: IRPaint[];
  strokes: IRStroke[];
  shadows: IRShadow[];
  blur?: number;
  clipContent?: boolean;
  text?: {
    characters: string;
    typography: IRTypography;
    grow: 'fixed' | 'auto-width' | 'auto-height';
  };
  /** Hug/fixed sizing of a board that has its own layout. */
  selfSizing?: { horizontal: 'auto' | 'fix'; vertical: 'auto' | 'fix' };
  layout?: IRLayout;
  childLayout?: IRChildLayout;
  component?: IRComponentInfo;
  /** Design-token names keyed by property, when the design uses tokens. */
  tokens?: Record<string, string>;
  children: IRNode[];
}

export interface IRDocument {
  version: typeof IR_VERSION;
  root: IRNode;
  /** True when the root is a top-level board (a screen). */
  rootIsScreen: boolean;
  /** Number of nodes dropped because an extraction limit was reached. */
  truncatedNodes: number;
}

export const IR_LIMITS = {
  maxNodes: 2000,
  maxDepth: 32,
  maxTextLength: 5000,
  maxNameLength: 120,
} as const;
