import type { IRGradient, IRNode, IRPaint, IRStroke, IRTypography } from './ir';
import { cssFontFamily, num, px } from './security';
import type { Decl } from './view';

export interface StyleCtx {
  color(hex: string, opacity: number, tokenName?: string): string;
  len(value: number): string;
}

export function colorLiteral(hex: string, opacity: number): string {
  const full = hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex;
  if (opacity >= 0.995) return full.toLowerCase();
  const r = parseInt(full.slice(1, 3), 16);
  const g = parseInt(full.slice(3, 5), 16);
  const b = parseInt(full.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${num(opacity, 2)})`;
}

export function gradientCss(g: IRGradient, ctx: StyleCtx): string {
  const stops = g.stops
    .map((s) => `${ctx.color(s.color, s.opacity)} ${num(s.offset * 100, 1)}%`)
    .join(', ');
  if (g.type === 'radial') return `radial-gradient(${stops})`;
  const dx = g.end.x - g.start.x;
  const dy = g.end.y - g.start.y;
  const angle = Math.round(((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360);
  return `linear-gradient(${angle}deg, ${stops})`;
}

/** CSS value for a solid or gradient paint, or null for image-only paints. */
export function paintValue(p: IRPaint, ctx: StyleCtx, tokenName?: string): string | null {
  if (p.gradient) return gradientCss(p.gradient, ctx);
  if (p.color) return ctx.color(p.color, p.opacity, tokenName ?? p.tokenName);
  return null;
}

export function typographyDecls(t: IRTypography, color: string | null, ctx: StyleCtx): Decl[] {
  const d: Decl[] = [];
  const family = cssFontFamily(t.family);
  d.push(['font-family', family ? `${family}, sans-serif` : 'sans-serif']);
  d.push(['font-size', ctx.len(t.size)]);
  if (t.weight !== 400) d.push(['font-weight', String(Math.round(t.weight))]);
  if (t.italic) d.push(['font-style', 'italic']);
  if (t.lineHeight !== undefined) d.push(['line-height', num(t.lineHeight, 3)]);
  if (t.letterSpacing) d.push(['letter-spacing', px(t.letterSpacing)]);
  if (t.transform) d.push(['text-transform', t.transform]);
  if (t.decoration) d.push(['text-decoration', t.decoration]);
  if (t.align !== 'left') d.push(['text-align', t.align]);
  if (color) d.push(['color', color]);
  return d;
}

function strokeDecls(s: IRStroke, ctx: StyleCtx, tokenName?: string): Decl[] {
  const color = s.color ? ctx.color(s.color, s.opacity, tokenName ?? s.tokenName) : null;
  if (!color || s.width <= 0) return [];
  if (s.alignment === 'outer') {
    return [
      ['outline', `${px(s.width)} ${s.style} ${color}`],
      ['outline-offset', '0'],
    ];
  }
  if (s.sides) {
    const { top, right, bottom, left } = s.sides;
    return [
      ['border-style', s.style],
      ['border-color', color],
      ['border-width', `${px(top)} ${px(right)} ${px(bottom)} ${px(left)}`],
    ];
  }
  return [['border', `${px(s.width)} ${s.style} ${color}`]];
}

function radiusValue(node: IRNode, ctx: StyleCtx): string | null {
  if (node.kind === 'ellipse') return '50%';
  const [tl, tr, br, bl] = node.radius;
  if (tl === 0 && tr === 0 && br === 0 && bl === 0) return null;
  if (tl === tr && tr === br && br === bl) return ctx.len(tl);
  return [tl, tr, br, bl].map((v) => ctx.len(v)).join(' ');
}

/** Visual (non-layout) declarations of a node: background, border, radius, shadow, opacity. */
export function appearanceDecls(node: IRNode, ctx: StyleCtx): Decl[] {
  const d: Decl[] = [];
  const isText = node.kind === 'text';
  const fill = node.fills[0];
  if (fill && !isText) {
    const v = paintValue(fill, ctx, node.tokens?.['fill']);
    if (v) d.push([fill.gradient ? 'background' : 'background-color', v]);
  }
  const stroke = node.strokes[0];
  if (stroke && !isText) d.push(...strokeDecls(stroke, ctx, node.tokens?.['stroke-color']));
  const radius = isText ? null : radiusValue(node, ctx);
  if (radius) d.push(['border-radius', radius]);
  if (node.shadows.length > 0) {
    if (isText) {
      const s = node.shadows
        .filter((x) => !x.inset)
        .map((x) => `${px(x.x)} ${px(x.y)} ${px(x.blur)} ${ctx.color(x.color, x.opacity)}`);
      if (s.length) d.push(['text-shadow', s.join(', ')]);
    } else {
      const s = node.shadows.map(
        (x) =>
          `${x.inset ? 'inset ' : ''}${px(x.x)} ${px(x.y)} ${px(x.blur)} ${px(x.spread)} ${ctx.color(x.color, x.opacity)}`,
      );
      d.push(['box-shadow', s.join(', ')]);
    }
  }
  if (node.opacity < 0.995) d.push(['opacity', num(node.opacity, 2)]);
  if (node.blur) d.push(['filter', `blur(${px(node.blur)})`]);
  if (node.clipContent) d.push(['overflow', 'hidden']);
  if (node.rotation) d.push(['transform', `rotate(${num(node.rotation, 2)}deg)`]);
  return d;
}

export function textColor(node: IRNode, ctx: StyleCtx): string | null {
  const fill = node.fills[0];
  if (!fill) return null;
  return paintValue(fill, ctx, node.tokens?.['fill']);
}
