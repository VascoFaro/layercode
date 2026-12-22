import type { BuildOutput } from './build';
import type { GeneratorConfig } from './config';
import type { Finding, Severity } from './findings';
import type { IRDocument, IRNode } from './ir';
import { isGenericName } from './semantic';
import type { ViewElement, ViewNode } from './view';

/**
 * Transparent, rule-based static analysis. It inspects the design and the generated view
 * model; it never compiles Angular code (see docs/angular-compatibility.md for compiler checks).
 */

function luminance(hex: string): number {
  const full = hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex;
  const channel = (i: number) => {
    const v = parseInt(full.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const BLOCK_TAGS = new Set([
  'div',
  'p',
  'ul',
  'ol',
  'li',
  'section',
  'nav',
  'header',
  'footer',
  'form',
  'main',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'table',
]);
const INTERACTIVE = new Set(['button', 'a', 'input', 'select', 'textarea']);

type Add = (
  rule: string,
  severity: Severity,
  message: string,
  node: IRNode | null,
  fix: string,
) => void;

function walkIr(
  node: IRNode,
  bg: string | null,
  visit: (n: IRNode, bg: string | null) => void,
): void {
  if (node.hidden) return;
  visit(node, bg);
  const fill = node.fills[0];
  const nextBg =
    node.kind !== 'text' && fill?.color && fill.opacity >= 0.995 && !fill.gradient
      ? fill.color
      : bg;
  node.children.forEach((c) => walkIr(c, nextBg, visit));
}

function viewDepth(n: ViewNode): number {
  if (n.type === 'element') return 1 + Math.max(0, ...n.children.map(viewDepth));
  if (n.type === 'repeat') return Math.max(0, ...n.children.map(viewDepth));
  return 0;
}

function walkView(
  n: ViewNode,
  ancestors: ViewElement[],
  visit: (el: ViewElement, ancestors: ViewElement[]) => void,
): void {
  if (n.type === 'element') {
    visit(n, ancestors);
    n.children.forEach((c) => walkView(c, [...ancestors, n], visit));
  } else if (n.type === 'repeat') n.children.forEach((c) => walkView(c, ancestors, visit));
}

export function analyzeQuality(
  doc: IRDocument,
  out: BuildOutput,
  config: GeneratorConfig,
): Finding[] {
  const findings: Finding[] = [];
  const nodesById = new Map<string, IRNode>();
  walkIr(doc.root, null, (n) => nodesById.set(n.id, n));
  const add: Add = (rule, severity, message, node, fix) => {
    findings.push({
      rule,
      severity,
      message,
      ...(node ? { nodeId: node.id, nodeName: node.name } : {}),
      fix,
      profile: 'all',
    });
  };

  // Structure
  const depth = viewDepth(out.root);
  if (depth > 8) {
    add(
      'LC-STRUCT-001',
      'warning',
      `The generated template is ${depth} levels deep.`,
      doc.root,
      'Flatten nested groups in the design or split deeply nested parts into separate components.',
    );
  }
  walkIr(doc.root, null, (n) => {
    const kids = n.children.filter((c) => !c.hidden);
    const decorative =
      n.fills.length === 0 &&
      n.strokes.length === 0 &&
      n.shadows.length === 0 &&
      n.radius.every((r) => r === 0) &&
      !n.layout &&
      n.opacity === 1;
    if (n !== doc.root && n.kind === 'group' && kids.length === 1 && decorative && !n.component) {
      add(
        'LC-STRUCT-002',
        'suggestion',
        'This group only wraps a single element and adds no visual styling.',
        n,
        'Ungroup the element in the design to remove the extra wrapper.',
      );
    }
    if (n.kind === 'unknown')
      add(
        'LC-SHAPE-001',
        'warning',
        'This shape type is not supported and was generated as a plain container.',
        n,
        'Convert the shape to a board, rectangle or text layer.',
      );
  });

  // Accessibility
  if (config.accessibilityChecks) {
    walkIr(doc.root, null, (n, bg) => {
      if (n.kind !== 'text' || !n.text) return;
      const fg = n.fills[0];
      if (!fg?.color || fg.opacity < 0.995 || !bg) return;
      const t = n.text.typography;
      const large = t.size >= 24 || (t.size >= 18.66 && t.weight >= 700);
      const ratio = contrastRatio(fg.color, bg);
      const need = large ? 3 : 4.5;
      if (ratio < need) {
        add(
          'LC-A11Y-005',
          'warning',
          `Text contrast is ${ratio.toFixed(2)}:1 against its background (needs ${need}:1).`,
          n,
          'Use a darker or lighter text colour, or change the background.',
        );
      }
    });
    const levels: number[] = [];
    walkView(out.root, [], (el) => {
      const m = /^h([1-6])$/.exec(el.tag);
      if (m?.[1]) levels.push(Number(m[1]));
    });
    levels.forEach((lvl, i) => {
      const prev = levels[i - 1];
      if (prev !== undefined && lvl > prev + 1) {
        add(
          'LC-A11Y-003',
          'suggestion',
          `Heading level jumps from h${prev} to h${lvl}.`,
          doc.root,
          'Use consecutive heading levels (Heading/H1, Heading/H2, …).',
        );
      }
    });
    walkView(out.root, [], (el) => {
      if (!INTERACTIVE.has(el.tag)) return;
      const node = nodesById.get(el.irId);
      if (node && (node.box.height < 24 || node.box.width < 24) && node.box.width > 0) {
        add(
          'LC-A11Y-007',
          'suggestion',
          'The interactive element is smaller than 24 by 24 CSS pixels.',
          node,
          'Increase the target size in the design (WCAG 2.2 target size).',
        );
      }
    });
  }

  // HTML validity
  const ids = new Map<string, number>();
  walkView(out.root, [], (el, anc) => {
    const id = el.attrs.find((a) => a.name === 'id')?.value;
    if (id) ids.set(id, (ids.get(id) ?? 0) + 1);
    const parent = anc[anc.length - 1];
    if (
      parent &&
      BLOCK_TAGS.has(el.tag) &&
      (parent.tag === 'p' || parent.tag === 'button' || parent.tag === 'span')
    ) {
      add(
        'LC-HTML-001',
        'error',
        `<${el.tag}> is not valid inside <${parent.tag}>.`,
        nodesById.get(el.irId) ?? null,
        'Restructure the layers so that block content is not nested in phrasing-only elements.',
      );
    }
    if (
      parent &&
      INTERACTIVE.has(el.tag) &&
      INTERACTIVE.has(parent.tag) &&
      !(parent.tag === 'form')
    ) {
      add(
        'LC-HTML-003',
        'error',
        `Interactive <${el.tag}> is nested inside interactive <${parent.tag}>.`,
        nodesById.get(el.irId) ?? null,
        'Move the nested control out of the parent control.',
      );
    }
  });
  for (const [id, n] of ids) {
    if (n > 1)
      add(
        'LC-HTML-002',
        'error',
        `The id "${id}" is used ${n} times.`,
        null,
        'Make labels unique so each control gets its own id.',
      );
  }

  // CSS
  const decls = new Map<string, number>();
  let absolute = 0;
  for (const r of out.rules) {
    if (r.suffix === '' && r.decls.length > 1) {
      const key = r.decls
        .map(([p, v]) => `${p}:${v}`)
        .sort()
        .join(';');
      decls.set(key, (decls.get(key) ?? 0) + 1);
    }
    if (r.decls.some(([p, v]) => p === 'position' && v === 'absolute')) absolute += 1;
  }
  const duplicates = [...decls.values()].filter((n) => n > 1).length;
  if (duplicates > 0) {
    add(
      'LC-CSS-001',
      'info',
      `${duplicates} set(s) of identical declarations were merged into shared selectors.`,
      null,
      'Consider introducing a shared utility class or a reusable component for the repeated style.',
    );
  }
  if (absolute >= 5 && absolute / Math.max(1, out.rules.length) > 0.3) {
    add(
      'LC-CSS-002',
      'warning',
      `${absolute} elements are absolutely positioned.`,
      doc.root,
      'Use auto layout (flex or grid) in the design where elements are not intentionally overlapping.',
    );
  }
  const generic = [...nodesById.values()].filter(
    (n) => n !== doc.root && n.kind !== 'text' && isGenericName(n.name),
  ).length;
  if (generic >= 3) {
    add(
      'LC-NAME-001',
      'suggestion',
      `${generic} layers have default names, so class names fall back to role names.`,
      doc.root,
      'Name layers meaningfully (for example "Card/Default" or "Title") to get readable class names.',
    );
  }

  // Responsiveness
  if (out.mode === 'screen' && config.responsive === 'fixed' && doc.root.box.width > 0) {
    add(
      'LC-RESP-001',
      'suggestion',
      `The screen is generated with a fixed width of ${Math.round(doc.root.box.width)}px.`,
      doc.root,
      'Switch responsive behaviour to "fluid" in the settings or add breakpoints manually; the design contains no responsive rules.',
    );
  }
  if (out.mode === 'screen' && doc.rootIsScreen === false) {
    add(
      'LC-MODE-001',
      'info',
      'Screen mode was selected for a selection that is not a top-level board.',
      doc.root,
      'Select a top-level board for screen output.',
    );
  }
  return findings;
}
