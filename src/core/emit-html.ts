import type { GeneratorConfig } from './config';
import {
  escapeTemplateAttr,
  escapeTemplateText,
  needsLiteralBinding,
  templateStringLiteral,
} from './security';
import type { ViewAttr, ViewElement, ViewNode } from './view';

const ATTR_NAME =
  /^(?:\*?[A-Za-z][A-Za-z0-9-]*|\[[A-Za-z][A-Za-z0-9-]*(?:\.[A-Za-z0-9_%-]+)*\]|\([A-Za-z][A-Za-z0-9-]*(?:\.[a-z]+)?\)|#[a-z][A-Za-z0-9]*)$/;
/** Targets that would turn a value into markup, script or a navigation, whatever the expression. */
const FORBIDDEN_TARGET =
  /^(?:attr\.)?(?:on|innerhtml$|outerhtml$|srcdoc$|href$|src$|action$|formaction$|style$)/i;
const FORBIDDEN_WORD = new Set([
  'constructor',
  'prototype',
  '__proto__',
  'window',
  'document',
  'globalThis',
  'eval',
  'Function',
]);
const TOKEN =
  /\s*(?:([A-Za-z_$][\w$]*)|(\d+(?:\.\d+)?)|('[A-Za-z0-9 _.,:-]*')|(===|!==|&&|\|\||\?\?|\?\.|<=|>=|[!().,<>?:;-]))/y;

/**
 * Accepts the small expression language the generator itself writes: identifiers, member access,
 * calls, comparisons, `!`, `&&`, `||`, `??`, ternaries, numbers and short literals of safe
 * characters. There is no assignment, indexing, object literal or string concatenation, and
 * design text never reaches an expression.
 */
export function isSafeExpression(expr: string): boolean {
  if (expr.length > 400) return false;
  TOKEN.lastIndex = 0;
  let pos = 0;
  while (pos < expr.length) {
    TOKEN.lastIndex = pos;
    const m = TOKEN.exec(expr);
    if (!m || m.index !== pos || m[0].length === 0) return /^\s*$/.test(expr.slice(pos));
    if (m[1] && FORBIDDEN_WORD.has(m[1])) return false;
    pos += m[0].length;
  }
  return true;
}
const EXPR =
  /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*|\(\))*(?:\.emit\((?:[A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*)?\))?$|^(?:true|false|-?\d+(?:\.\d+)?)$|^let [A-Za-z_$][\w$]* of [A-Za-z_$][\w$]*(?:\(\))?(?:; trackBy: [A-Za-z_$][\w$]*)?$|^[A-Za-z_$][\w$]*\(\$event\)$/;

const INTERP = /^[A-Za-z_$][\w$]*(?:\(\))?(?:\??\.[A-Za-z_$][\w$]*)*$/;
function checkInterp(expr: string): string {
  if (!INTERP.test(expr) && !(isSafeExpression(expr) && !expr.includes(';')))
    throw new Error(`Unsafe interpolation expression: ${expr}`);
  return expr;
}

export function indentUnit(config: Pick<GeneratorConfig, 'indent'>): string {
  return config.indent === 'tab' ? '\t' : ' '.repeat(config.indent);
}

function attrToString(a: ViewAttr, tag: string): string {
  if (!ATTR_NAME.test(a.name)) throw new Error(`Unsafe attribute name: ${a.name}`);
  // Event handler attributes would run text as script in the browser.
  if (/^on/i.test(a.name)) throw new Error(`Unsafe attribute name: ${a.name}`);
  if (a.value === null) return a.name;
  if (a.kind === 'binding') {
    const target = a.name.replace(/^[[(]|[\])]$/g, '');
    if (a.name.startsWith('[') && FORBIDDEN_TARGET.test(target))
      throw new Error(`Unsafe binding target: ${a.name}`);
    if (!EXPR.test(a.value) && !isSafeExpression(a.value))
      throw new Error(`Unsafe binding expression: ${a.value}`);
    return `${a.name}="${a.value}"`;
  }
  if (a.name.startsWith('#')) throw new Error(`Template references take no value: ${a.name}`);
  if (needsLiteralBinding(a.value)) {
    if (!/^[A-Za-z][A-Za-z0-9-]*$/.test(a.name)) throw new Error(`Unsafe attribute: ${a.name}`);
    // Custom elements receive the value as an input; native elements as an attribute.
    const target = tag.includes('-') ? `[${a.name}]` : `[attr.${a.name}]`;
    return `${target}="${templateStringLiteral(a.value)}"`;
  }
  return `${a.name}="${escapeTemplateAttr(a.value)}"`;
}

function inlineChildren(children: ViewNode[]): string | null {
  const parts: string[] = [];
  for (const c of children) {
    if (c.type === 'text') parts.push(escapeTemplateText(c.text));
    else if (c.type === 'interp') parts.push(`{{ ${checkInterp(c.expr)} }}`);
    else if (c.type === 'br') parts.push('<br />');
    else return null;
  }
  return parts.join('');
}

class HtmlWriter {
  lines: string[] = [];

  constructor(
    private readonly unit: string,
    private readonly flow: GeneratorConfig['controlFlow'],
  ) {}

  node(n: ViewNode, depth: number, extraAttrs: ViewAttr[] = []): void {
    const pad = this.unit.repeat(depth);
    switch (n.type) {
      case 'text':
        this.lines.push(pad + escapeTemplateText(n.text));
        return;
      case 'interp':
        this.lines.push(`${pad}{{ ${checkInterp(n.expr)} }}`);
        return;
      case 'br':
        this.lines.push(`${pad}<br />`);
        return;
      case 'repeat':
        this.repeat(n, depth);
        return;
      case 'element':
        this.element(n, depth, extraAttrs);
    }
  }

  private repeat(n: Extract<ViewNode, { type: 'repeat' }>, depth: number): void {
    const pad = this.unit.repeat(depth);
    if (
      !/^[a-z][A-Za-z0-9]*$/.test(n.itemVar) ||
      !isSafeExpression(n.listExpr) ||
      !isSafeExpression(n.track)
    )
      throw new Error(`Unsafe repeat: ${n.itemVar} of ${n.listExpr}`);
    if (this.flow === 'blocks') {
      this.lines.push(`${pad}@for (${n.itemVar} of ${n.listExpr}; track ${n.track}) {`);
      n.children.forEach((c) => this.node(c, depth + 1));
      this.lines.push(`${pad}}`);
      return;
    }
    const attr: ViewAttr = {
      name: '*ngFor',
      value: `let ${n.itemVar} of ${n.listExpr}${n.trackFn ? `; trackBy: ${n.trackFn}` : ''}`,
      kind: 'binding',
    };
    n.children.forEach((c, i) => this.node(c, depth, i === 0 ? [attr] : []));
  }

  private element(el: ViewElement, depth: number, extra: ViewAttr[]): void {
    const pad = this.unit.repeat(depth);
    const attrs: string[] = [];
    if (el.classes.length) attrs.push(`class="${el.classes.join(' ')}"`);
    for (const a of [...extra, ...el.attrs]) attrs.push(attrToString(a, el.tag));
    const open = (selfClose: boolean): string[] => {
      const single = `${pad}<${el.tag}${attrs.length ? ` ${attrs.join(' ')}` : ''}${selfClose ? ' />' : '>'}`;
      if (single.length <= 100 || attrs.length < 2) return [single];
      return [
        `${pad}<${el.tag}`,
        ...attrs.map((a) => `${pad}${this.unit}${a}`),
        `${pad}${selfClose ? '/>' : '>'}`,
      ];
    };
    if (el.void) {
      this.lines.push(...open(true));
      return;
    }
    if (el.children.length === 0) {
      const o = open(false);
      const last = o.length - 1;
      o[last] = `${o[last]}</${el.tag}>`;
      this.lines.push(...o);
      return;
    }
    const inline = inlineChildren(el.children);
    const o = open(false);
    if (
      inline !== null &&
      o.length === 1 &&
      (o[0] as string).length + inline.length + el.tag.length + 3 <= 100
    ) {
      this.lines.push(`${o[0]}${inline}</${el.tag}>`);
      return;
    }
    this.lines.push(...o);
    el.children.forEach((c) => this.node(c, depth + 1));
    this.lines.push(`${pad}</${el.tag}>`);
  }
}

export function emitHtml(root: ViewElement, config: GeneratorConfig): string {
  const w = new HtmlWriter(indentUnit(config), config.controlFlow);
  w.node(root, 0);
  return `${w.lines.join('\n')}\n`;
}
