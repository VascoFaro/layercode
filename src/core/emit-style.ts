import type { GeneratorConfig } from './config';
import { indentUnit } from './emit-html';
import type { TokenDef } from './build';
import type { Decl, StyleRule } from './view';

const ORDER = [
  'position',
  'left',
  'top',
  'z-index',
  'display',
  'flex-direction',
  'flex-wrap',
  'flex',
  'grid-template-columns',
  'grid-template-rows',
  'grid-area',
  'justify-content',
  'align-items',
  'align-self',
  'justify-self',
  'gap',
  'width',
  'min-width',
  'max-width',
  'height',
  'min-height',
  'max-height',
  'box-sizing',
  'margin',
  'padding',
  'overflow',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'line-height',
  'letter-spacing',
  'text-transform',
  'text-decoration',
  'text-align',
  'white-space',
  'color',
  'background-color',
  'background',
  'border',
  'border-style',
  'border-color',
  'border-width',
  'outline',
  'outline-offset',
  'border-radius',
  'box-shadow',
  'text-shadow',
  'opacity',
  'filter',
  'transform',
  'cursor',
];

const SAFE_VALUE = /^[^;{}<>\\]*$/;
const SAFE_PROP = /^[a-z][a-z-]*$/;

function rank(prop: string): number {
  const i = ORDER.indexOf(prop);
  return i === -1 ? ORDER.length : i;
}

function sortDecls(decls: Decl[]): Decl[] {
  return decls
    .filter(([p, v]) => SAFE_PROP.test(p) && SAFE_VALUE.test(v))
    .map((d, i) => ({ d, i }))
    .sort((a, b) => rank(a.d[0]) - rank(b.d[0]) || a.i - b.i)
    .map((x) => x.d);
}

interface Group {
  names: string[];
  suffix: string;
  decls: Decl[];
}

/** Merges rules that have identical declaration sets into grouped selectors. */
function consolidate(rules: StyleRule[], block: string): Group[] {
  const groups: Group[] = [];
  const index = new Map<string, Group>();
  for (const r of rules) {
    const decls = sortDecls(r.decls);
    if (decls.length === 0) continue;
    const key =
      r.className === block && r.suffix === ''
        ? '<root>'
        : `${r.suffix}|${decls.map(([p, v]) => `${p}:${v}`).join(';')}`;
    const existing = index.get(key);
    if (existing) existing.names.push(r.className);
    else {
      const g: Group = { names: [r.className], suffix: r.suffix, decls };
      index.set(key, g);
      groups.push(g);
    }
  }
  return groups;
}

export function emitStyles(
  rules: StyleRule[],
  tokens: TokenDef[],
  block: string,
  config: GeneratorConfig,
  options: { hidden?: boolean } = {},
): string {
  const u = indentUnit(config);
  const out: string[] = [];
  const hostDecls = (decls: Decl[], pad: string) => decls.map(([p, v]) => `${pad}${p}: ${v};`);
  out.push(':host {', ...hostDecls([['display', 'block']], u));
  for (const t of tokens) {
    if (/^--[a-z0-9-]+$/.test(t.name) && SAFE_VALUE.test(t.value))
      out.push(`${u}${t.name}: ${t.value};`);
  }
  out.push('}', '', '*,', '*::before,', '*::after {', `${u}box-sizing: border-box;`, '}');
  // Generated layout rules set `display`, which would otherwise override the `hidden` attribute.
  if (options.hidden) out.push('', '[hidden] {', `${u}display: none !important;`, '}');

  const groups = consolidate(rules, block);
  if (config.styleFormat === 'css') {
    for (const g of groups) {
      out.push(
        '',
        `${g.names.map((n) => `.${n}${g.suffix}`).join(',\n')} {`,
        ...hostDecls(g.decls, u),
        '}',
      );
    }
    return `${out.join('\n')}\n`;
  }
  const rootGroup = groups.find(
    (g) => g.names.length === 1 && g.names[0] === block && g.suffix === '',
  );
  out.push('', `.${block} {`);
  if (rootGroup) out.push(...hostDecls(rootGroup.decls, u));
  let first = !rootGroup;
  for (const g of groups) {
    if (g === rootGroup) continue;
    if (!first) out.push('');
    first = false;
    const selector = g.names.map((n) => `&${n.slice(block.length)}${g.suffix}`).join(`,\n${u}`);
    out.push(`${u}${selector} {`, ...hostDecls(g.decls, u + u), `${u}}`);
  }
  out.push('}');
  return `${out.join('\n')}\n`;
}
