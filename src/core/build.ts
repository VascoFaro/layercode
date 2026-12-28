import {
  GENERATED_SYMBOLS,
  type ComponentMapping,
  type GeneratorConfig,
  type ListBinding,
  type MappingImport,
} from './config';
import { resolvePropertyPath, type Contract } from './contract';
import { renderType } from './models';
import type { Finding } from './findings';
import type { IRDocument, IRNode } from './ir';
import { planContainer, placementDecls, type ContainerPlan } from './layout';
import { humanize, nameLabel, NameRegistry } from './registry';
import { classify, isGenericName, looksInteractive, type Role, type Semantic } from './semantic';
import {
  camelCase,
  kebabCase,
  pascalCase,
  escapeTemplateText,
  isReservedIdentifier,
} from './security';
import { appearanceDecls, textColor, typographyDecls, type StyleCtx } from './style';
import type { Decl, StyleRule, ViewAttr, ViewElement, ViewNode, ViewRepeat } from './view';

export type ResolvedMode = 'element' | 'component' | 'screen';

export interface InputDef {
  name: string;
  type: 'string' | 'boolean' | 'number';
  value: string | boolean | number;
}
export interface OutputDef {
  name: string;
  /** Payload type; omitted for outputs that carry no value. */
  payload?: string;
}
/** Submit handling for generated forms. */
export interface SubmitDef {
  output: string;
  /** Statements run before emitting when the form is invalid (the submission then stops). */
  invalid?: string[];
  /** Statements run after a successful emission. */
  after?: string[];
  /** Reactive forms emit the typed form value; plain forms emit nothing and cancel navigation. */
  reactive: boolean;
  /** Interface name for the emitted value (reactive only). */
  valueType: string;
}
export interface ControlDef {
  key: string;
  type: 'string' | 'boolean';
  /** Validator expressions built by the generator, e.g. `Validators.required`. */
  validators?: string[];
}
/** A generated click handler that the generated spec exercises. */
export interface ClickTarget {
  selector: string;
  output: string;
  /** For buttons in repeated rows: the list whose first item is the expected payload. */
  rowOf?: string;
}
export interface RepeatDef {
  listName: string;
  itemType: string;
  itemVar: string;
  /** True when the list is exposed as a component input (component mode). */
  asInput: boolean;
  fields: { name: string; values: string[] }[];
  /** Expression used to track rows; a stable field when one is configured. */
  track: string;
  /** `*ngFor` tracking method name, present when rows are tracked by a field. */
  trackFn?: string;
  /** Contract model the rows are typed with; no sample data or row interface is generated. */
  model?: string;
  /** Layer name of the first row (the key used by bindings and interaction settings). */
  rowLayer: string;
  /**
   * Set by the interaction layer when the list is held in a signal: the TypeScript expression
   * (without `this.`) that reads the current rows.
   */
  stateful?: { read: string; source?: string };
}
/**
 * A value-to-variant lookup for rows whose style follows a value ("Online" is green): the
 * component gets a `Map` from the design's values to safe variant names and a method that the
 * template calls to set a `data-*` attribute.
 */
export interface VariantMap {
  method: string;
  map: string;
  /** [design value, variant name]; variant names are lowercase slugs. */
  entries: [string, string][];
}

/** What the generated spec checks for a styled list: odd rows or value variants. */
export interface VariantCheck {
  listName: string;
  /** Class of the element that carries the variant. */
  selector: string;
  kind: 'odd' | 'attr';
  /** `[class.x--odd]` class or `data-*` attribute name. */
  name: string;
  /** Expected value per sample row (attribute value, or "odd"/"" for the odd class). */
  expected: string[];
}

export interface TokenDef {
  name: string;
  value: string;
}

export interface BuildOutput {
  root: ViewElement;
  rules: StyleRule[];
  tokens: TokenDef[];
  inputs: InputDef[];
  outputs: OutputDef[];
  controls: ControlDef[];
  repeats: RepeatDef[];
  variantMaps: VariantMap[];
  variantChecks: VariantCheck[];
  imports: MappingImport[];
  usesForms: boolean;
  hasFormElement: boolean;
  submit: SubmitDef | null;
  usesNgFor: boolean;
  mode: ResolvedMode;
  findings: Finding[];
  /** Elements that emit an output on click, for generated tests: [className|tag, output]. */
  clickTargets: ClickTarget[];
  hiddenSkipped: number;
  /** Name registries, so later stages can add members, classes and ids without collisions. */
  registry: {
    members: NameRegistry;
    classes: NameRegistry;
    types: NameRegistry;
    ids: NameRegistry;
  };
}

const PRIMITIVE: ReadonlySet<string> = new Set(['string', 'number', 'boolean']);
const CONTROL_ROLES = new Set<Role>(['input', 'select', 'textarea']);
/** Controls that a preceding label can name in addition to their own label text. */
const LABELLABLE_ROLES = new Set<Role>([...CONTROL_ROLES, 'checkbox']);
const TEXT_WIDGETS = new Set<Role>([
  'button',
  'heading',
  'paragraph',
  'link',
  'label',
  'badge',
  'status',
  'tab',
  'listitem',
]);
const INTERACTIVE_ROLES = new Set<Role>([
  'button',
  'input',
  'select',
  'textarea',
  'checkbox',
  'radio',
  'tab',
]);
const AUTOCOMPLETE: Record<string, string> = {
  email: 'email',
  password: 'current-password',
  tel: 'tel',
  url: 'url',
};

interface Hints {
  inForm: boolean;
  inRepeat: boolean;
  forceTag?: string;
  ariaRole?: string;
  rowIndex?: number;
  parentName?: string;
  /** Inside a table: table semantics take precedence over name-based roles such as status. */
  inTable?: boolean;
  /** The first cell of each body row names the row (its column is an id or a name). */
  rowHeader?: boolean;
}

/** Column headers whose cells identify their row, so the first cell becomes a row header. */
const ROW_HEADER_COLUMN = /\b(id|identifier|name|title|key|code|number|no)\b/i;
/** Roles that only describe how text looks in a cell; inside tables the cell role wins. */
const TABLE_TEXT_ROLES = new Set<Role>(['status', 'badge', 'label']);
/** A dropdown placeholder that means "no filter": "All statuses", "Any type". */
/** Containers whose items may move to a new line on a narrow screen (rows and controls never). */
const WRAPPING_ROLES: ReadonlySet<Role> = new Set<Role>([
  'container',
  'section',
  'header',
  'footer',
  'nav',
  'form',
  'card',
  'list',
]);
const ALL_CHOICE = /^(all|any|every)\b/i;

/** A colour that changes between otherwise identical rows, and what explains the change. */
interface PaintVariant {
  /** Path of the node inside a row. */
  rel: number[];
  kind: 'bg' | 'text';
  /** Paint key per row. */
  keys: string[];
  /** The node at `rel` in every row. */
  nodes: IRNode[];
  basis: { type: 'parity' } | { type: 'field'; rel: number[]; values: string[] };
}

interface RunAnalysis {
  count: number;
  variants: PaintVariant[];
  /** Set when the rows look alike but differ in a way that cannot be explained. */
  rejected?: string;
}

interface RepeatState {
  /** Binding-driven payload for row buttons; whole item when absent. */
  emit?: { type: string; expr: string };
  itemVar: string;
  itemType: string;
  listName: string;
  fields: { name: string; path: number[]; values: string[] }[];
  names: NameRegistry;
  path: number[];
}

function fixed(n: number): number {
  return Math.round(n * 10) / 10;
}

export function resolveMode(doc: IRDocument, config: GeneratorConfig): ResolvedMode {
  if (config.mode !== 'auto') return config.mode;
  if (doc.root.component?.isInstance || doc.root.component?.isMain) return 'component';
  if (doc.rootIsScreen) return 'screen';
  return 'element';
}

export class Builder {
  private readonly classes = new NameRegistry();
  private readonly members = new NameRegistry();
  private readonly types = new NameRegistry();
  private readonly ids = new NameRegistry();
  private readonly rules: StyleRule[] = [];
  private readonly findings: Finding[] = [];
  private readonly inputs: InputDef[] = [];
  private readonly outputs: OutputDef[] = [];
  private readonly mappedOutputs = new Map<string, string>();
  private readonly controls: ControlDef[] = [];
  private readonly repeats: RepeatDef[] = [];
  private readonly variantMaps: VariantMap[] = [];
  private readonly variantChecks: VariantCheck[] = [];
  /** Dropdowns outside rows, whose options may come from a list column of the same name. */
  private readonly selects: { node: IRNode; key: string }[] = [];
  private readonly imports = new Map<string, MappingImport>();
  private readonly tokenDefs = new Map<string, TokenDef>();
  private readonly colorUse = new Map<string, number>();
  private readonly clickTargets: ClickTarget[] = [];
  /** True while building inside a table, where fluid output keeps the design widths. */
  private fixedLayout = false;
  private readonly labelFor = new Map<string, { id: string; text: string }>();
  private repeat: RepeatState | null = null;
  private usesForms = false;
  private hasFormElement = false;
  private submit: SubmitDef | null = null;
  private usesNgFor = false;
  private hiddenSkipped = 0;
  private mode: ResolvedMode = 'element';
  private rootId = '';
  private readonly ctx: StyleCtx;

  constructor(
    private readonly doc: IRDocument,
    private readonly config: GeneratorConfig,
    private readonly block: string,
    typeName: string,
  ) {
    this.types.reserve(typeName);
    this.types.reserve(`${typeName.replace(/Component$/, '')}Module`);
    for (const s of GENERATED_SYMBOLS) this.types.reserve(s);
    const stem = typeName.replace(/Component$/, '');
    for (const suffix of ['Container', 'ContainerComponent', 'ApiService', 'MockApiService'])
      this.types.reserve(`${stem}${suffix}`);
    for (const m of config.mappings) if (m.import) this.types.reserve(m.import.symbol);
    for (const m of config.contract?.models ?? []) this.types.reserve(m.name);
    this.members.reserve('form');
    this.members.reserve('onSubmit');
    this.ctx = {
      color: (hex, opacity, tokenName) => this.color(hex, opacity, tokenName),
      len: (n) => this.len(n),
    };
  }

  // ---- public API -------------------------------------------------------------------------

  build(): BuildOutput {
    this.mode = resolveMode(this.doc, this.config);
    this.rootId = this.doc.root.id;
    this.countColors(this.doc.root);
    const rootPlan = planContainer(this.doc.root, this.config, this.ctx);
    this.classes.reserve(this.block);
    const root = this.buildNode(this.doc.root, null, rootPlan, true, {
      inForm: false,
      inRepeat: false,
    });
    const rootEl = root && root.type === 'element' ? root : this.emptyRoot();
    this.fillSelectsFromLists(rootEl);
    if (this.doc.truncatedNodes > 0) {
      this.finding(
        'LC-LIMIT-001',
        'warning',
        `${this.doc.truncatedNodes} node(s) were skipped because a processing limit was reached.`,
        this.doc.root,
        'Select a smaller part of the design or split the screen into components.',
      );
    }
    return {
      root: rootEl,
      rules: this.rules,
      tokens: [...this.tokenDefs.values()],
      inputs: this.inputs,
      outputs: this.outputs,
      controls: this.controls,
      repeats: this.repeats,
      variantMaps: this.variantMaps,
      variantChecks: this.variantChecks,
      imports: [...this.imports.values()],
      usesForms: this.usesForms,
      hasFormElement: this.hasFormElement,
      submit: this.submit,
      usesNgFor: this.usesNgFor,
      mode: this.mode,
      findings: this.findings,
      clickTargets: this.clickTargets,
      hiddenSkipped: this.hiddenSkipped,
      registry: { members: this.members, classes: this.classes, types: this.types, ids: this.ids },
    };
  }

  // ---- helpers ----------------------------------------------------------------------------

  private len(n: number): string {
    if (n === 0) return '0';
    const v = fixed(n);
    return this.config.units === 'rem' ? `${Math.round((v / 16) * 10000) / 10000}rem` : `${v}px`;
  }

  private colorKey(hex: string, opacity: number): string {
    return `${hex.toLowerCase()}|${Math.round(opacity * 100)}`;
  }

  private countColors(node: IRNode): void {
    const add = (hex: string | undefined, op: number) => {
      if (hex)
        this.colorUse.set(
          this.colorKey(hex, op),
          (this.colorUse.get(this.colorKey(hex, op)) ?? 0) + 1,
        );
    };
    const f = node.fills[0];
    if (f) {
      add(f.color, f.opacity);
      f.gradient?.stops.forEach((s) => add(s.color, s.opacity));
    }
    const s = node.strokes[0];
    if (s) add(s.color, s.opacity);
    node.shadows.forEach((sh) => add(sh.color, sh.opacity));
    node.children.forEach((c) => this.countColors(c));
  }

  private color(hex: string, opacity: number, tokenName?: string): string {
    const h =
      hex.length === 4
        ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
        : hex.toLowerCase();
    const r = parseInt(h.slice(1, 3), 16);
    const g = parseInt(h.slice(3, 5), 16);
    const b = parseInt(h.slice(5, 7), 16);
    const literal =
      opacity >= 0.995 ? h : `rgba(${r}, ${g}, ${b}, ${Math.round(opacity * 100) / 100})`;
    if (!this.config.designTokens) return literal;
    const named = tokenName ? kebabCase(tokenName) : '';
    const uses = this.colorUse.get(this.colorKey(h, opacity)) ?? 0;
    if (!named && uses < 2) return literal;
    // Named design tokens and automatic colour variables live in separate namespaces, and a name
    // is never rebound to a different value.
    let name = named
      ? `--token-${named}`
      : `--color-${h.slice(1)}${opacity < 0.995 ? `-a${Math.round(opacity * 100)}` : ''}`;
    for (let i = 2; this.tokenDefs.has(name) && this.tokenDefs.get(name)?.value !== literal; i += 1)
      name = `${name.replace(/-v\d+$/, '')}-v${i}`;
    if (!this.tokenDefs.has(name)) this.tokenDefs.set(name, { name, value: literal });
    return `var(${name})`;
  }

  private finding(
    rule: string,
    severity: Finding['severity'],
    message: string,
    node: IRNode | null,
    fix: string,
  ): void {
    this.findings.push({
      rule,
      severity,
      message,
      ...(node ? { nodeId: node.id, nodeName: node.name } : {}),
      fix,
      profile: 'all',
    });
  }

  private emptyRoot(): ViewElement {
    return {
      type: 'element',
      tag: 'div',
      irId: this.rootId,
      classes: [],
      attrs: [],
      children: [],
      void: false,
    };
  }

  private elementName(node: IRNode, sem: Semantic): string {
    if (isGenericName(node.name)) return sem.role;
    return kebabCase(node.name).slice(0, 40) || sem.role;
  }

  private register(
    node: IRNode,
    sem: Semantic,
    isRoot: boolean,
    decls: Decl[],
  ): { classes: string[]; className: string | null } {
    if (decls.length === 0 && !isRoot) return { classes: [], className: null };
    const className = isRoot
      ? this.block
      : this.classes.unique(`${this.block}__${this.elementName(node, sem)}`);
    this.rules.push({ className, suffix: '', decls });
    return { classes: [className], className };
  }

  private slotName(node: IRNode, fallback: string): string {
    return isGenericName(node.name) ? fallback : node.name;
  }

  private read(name: string): string {
    return this.config.signals ? `${name}()` : name;
  }

  // ---- text -------------------------------------------------------------------------------

  private textNodes(characters: string, node: IRNode, path: number[]): ViewNode[] {
    if (this.repeat) {
      const rs = this.repeat;
      const base = this.slotName(node, 'text');
      const field = rs.names.member(base, 'text');
      rs.fields.push({ name: field, path: [...path], values: [] });
      return [{ type: 'interp', expr: `${rs.itemVar}.${field}` }];
    }
    if (this.mode === 'component' && node.name.startsWith('@') && node.kind === 'text') {
      const name = this.members.member(node.name.slice(1), 'text');
      this.inputs.push({ name, type: 'string', value: characters });
      return [{ type: 'interp', expr: this.read(name) }];
    }
    const out: ViewNode[] = [];
    characters.split(/\r?\n/).forEach((line, i) => {
      if (i > 0) out.push({ type: 'br' });
      if (line.length > 0) out.push({ type: 'text', text: line });
    });
    return out;
  }

  private singleText(node: IRNode): IRNode | null {
    const kids = node.children.filter((c) => !c.hidden);
    const only = kids.length === 1 ? kids[0] : undefined;
    return only && only.kind === 'text' && only.text ? only : null;
  }

  private textStyle(textNode: IRNode): Decl[] {
    const t = textNode.text;
    if (!t) return [];
    if (t.typography.mixed) {
      this.finding(
        'LC-STYLE-005',
        'warning',
        'Text mixes several styles; only the first style is generated.',
        textNode,
        'Split the text into separate layers or accept the first style.',
      );
    }
    return typographyDecls(t.typography, textColor(textNode, this.ctx), this.ctx);
  }

  // ---- node dispatch ----------------------------------------------------------------------

  private buildNode(
    node: IRNode,
    parent: ContainerPlan | null,
    plan: ContainerPlan,
    isRoot: boolean,
    hints: Hints,
    path: number[] = [],
  ): ViewNode | null {
    if (node.hidden) {
      this.hiddenSkipped += 1;
      return null;
    }
    const sem = classify(node, this.config);
    if (sem.source === 'default' && looksInteractive(node, sem)) {
      this.finding(
        'LC-SEM-001',
        'suggestion',
        'This element looks interactive but its name does not say so, so it is generated as a plain container.',
        node,
        'Rename the layer to "Button/Primary" (or map it in the settings) to generate a native button.',
      );
    }
    if (sem.mapping) return this.buildMapped(node, sem.mapping, parent, plan, isRoot, hints, path);

    const role: Role = this.effectiveRole(node, sem, hints);
    const outerFixed = this.fixedLayout;
    // Table rows and cells keep the design widths: the table scrolls instead of squeezing them.
    this.fixedLayout = outerFixed || Boolean(hints.inTable);
    try {
      return this.dispatch(node, sem, role, parent, plan, isRoot, hints, path);
    } finally {
      this.fixedLayout = outerFixed;
    }
  }

  private get fluid(): boolean {
    return this.config.responsive === 'fluid' && !this.fixedLayout;
  }

  private dispatch(
    node: IRNode,
    sem: Semantic,
    role: Role,
    parent: ContainerPlan | null,
    plan: ContainerPlan,
    isRoot: boolean,
    hints: Hints,
    path: number[],
  ): ViewNode | null {
    switch (role) {
      case 'input':
      case 'select':
      case 'textarea':
        return this.buildControl(node, sem, role, parent, plan, isRoot, hints);
      case 'checkbox':
      case 'radio':
        return this.buildChoice(node, sem, role, parent, plan, isRoot, hints, path);
      case 'image':
        return this.buildImage(node, sem, parent, plan, isRoot);
      case 'divider':
        return this.buildDivider(node, sem, parent, plan, isRoot);
      case 'icon':
      case 'graphic':
        return this.buildGraphic(node, sem, role, parent, plan, isRoot);
      default:
        return this.buildGeneral(node, sem, role, parent, plan, isRoot, hints, path);
    }
  }

  private effectiveRole(node: IRNode, sem: Semantic, hints?: Hints): Role {
    if (node.kind === 'rectangle' && node.fills[0]?.image && sem.role === 'shape') return 'image';
    // A "Status" column is not a live region: in a table, the cell or header role applies.
    if (hints?.inTable && TABLE_TEXT_ROLES.has(sem.role))
      return node.kind === 'text' ? 'text' : 'container';
    // <p> and <h1>–<h6> hold phrasing content only: a "Body" board with blocks inside is a div.
    if (
      (sem.role === 'paragraph' || sem.role === 'heading') &&
      node.kind !== 'text' &&
      node.children.some((c) => !c.hidden) &&
      !this.singleText(node)
    )
      return 'container';
    return sem.role;
  }

  private baseDecls(
    node: IRNode,
    parent: ContainerPlan | null,
    plan: ContainerPlan,
    isRoot: boolean,
    widthAuto = false,
  ): Decl[] {
    const d: Decl[] = [];
    d.push(
      ...placementDecls(node, parent, plan, this.config, this.ctx, {
        isRoot,
        fixed: this.fixedLayout,
        ...(widthAuto ? { widthOverride: 'auto' as const } : {}),
      }),
    );
    const extra = parent?.childExtra.get(node.id);
    if (extra) d.push(...extra);
    return d;
  }

  private warnFills(node: IRNode): void {
    if (node.fills.length > 1) {
      this.finding(
        'LC-STYLE-002',
        'warning',
        'The element has several fills; only the first fill is generated.',
        node,
        'Flatten the fills in the design or adjust the generated background manually.',
      );
    }
    const s = node.strokes[0];
    if (s && !s.color) {
      this.finding(
        'LC-STYLE-001',
        'warning',
        'Gradient and image strokes are not supported; the stroke was omitted.',
        node,
        'Use a solid stroke colour.',
      );
    }
    if (node.strokes.length > 1) {
      this.finding(
        'LC-STYLE-006',
        'info',
        'Only the first stroke is generated.',
        node,
        'Combine strokes in the design if more are needed.',
      );
    }
    if (node.fills[0]?.image && node.kind !== 'rectangle' && node.kind !== 'image') {
      this.finding(
        'LC-ASSET-001',
        'info',
        'Image fills are not exported; the background image is omitted.',
        node,
        'Export the image from the design and add it as a background-image manually.',
      );
    }
  }

  private buildGeneral(
    node: IRNode,
    sem: Semantic,
    role: Role,
    parent: ContainerPlan | null,
    plan: ContainerPlan,
    isRoot: boolean,
    hints: Hints,
    path: number[],
  ): ViewNode {
    const isText = node.kind === 'text';
    const consumed = !isText && TEXT_WIDGETS.has(role) ? this.singleText(node) : null;
    const tag = this.tagFor(node, sem, role, parent, isRoot, hints, isText);
    const decls: Decl[] = [];
    if (['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'ul', 'hr'].includes(tag))
      decls.push(['margin', '0']);
    if (tag === 'ul') decls.push(['padding', '0'], ['list-style', 'none']);
    if (tag === 'button') decls.push(['cursor', 'pointer']);
    if (tag === 'button' && !node.strokes[0]) decls.push(['border', '0']);
    // Fluid text may wrap, also in table cells: long values then break instead of overflowing.
    if (isText && node.text?.grow === 'auto-width' && this.config.responsive !== 'fluid')
      decls.push(['white-space', 'nowrap']);
    decls.push(...this.baseDecls(node, parent, plan, isRoot));
    if (!isText) {
      this.warnFills(node);
      if (node.children.some((c) => !c.hidden) || isRoot || consumed) {
        decls.push(...plan.decls);
        if (
          this.fluid &&
          plan.flow === 'row' &&
          WRAPPING_ROLES.has(role) &&
          node.children.filter((c) => !c.hidden).length > 1
        )
          decls.push(['flex-wrap', 'wrap']);
      }
      decls.push(...appearanceDecls(node, this.ctx));
      if (this.config.responsive === 'fluid' && role === 'table')
        decls.push(['overflow-x', 'auto']);
      if (this.fluid && role === 'dialog') {
        // Never wider or taller than the screen; the content scrolls inside instead.
        const W = node.box.width;
        decls.push(
          [
            'max-width',
            W > 0 ? `min(${this.ctx.len(W)}, calc(100vw - 2rem))` : 'calc(100vw - 2rem)',
          ],
          ['max-height', 'calc(100vh - 2rem)'],
          ['overflow', 'auto'],
        );
      }
    } else {
      decls.push(
        ...this.textStyle(node),
        ...appearanceDecls(node, this.ctx).filter(([p]) => p !== 'overflow'),
      );
    }
    if (consumed) {
      decls.push(...this.textStyle(consumed));
      if (consumed.text?.grow === 'auto-width' && this.config.responsive !== 'fluid')
        decls.push(['white-space', 'nowrap']);
    }
    // Long values (identifiers, addresses) break instead of overflowing a narrow column.
    if ((isText || consumed) && this.config.responsive === 'fluid')
      decls.push(['overflow-wrap', 'anywhere']);
    const { classes } = this.register(node, sem, isRoot, dedupeDecls(decls));
    const attrs: ViewAttr[] = [];
    const children: ViewNode[] = [];

    if (isText) {
      children.push(...this.textNodes(node.text?.characters ?? '', node, path));
      if (tag === 'label') this.attachLabelFor(node, attrs);
    } else if (consumed) {
      const textPath = [...path, node.children.indexOf(consumed)];
      children.push(...this.textNodes(consumed.text?.characters ?? '', consumed, textPath));
      if (tag === 'label') this.attachLabelFor(node, attrs);
    } else {
      children.push(...this.buildChildren(node, plan, role, hints, path, tag));
    }

    this.roleAttrs(node, sem, role, tag, attrs, children);
    if (tag === 'form') {
      this.hasFormElement = true;
      const reactive = this.config.reactiveForms;
      if (reactive) {
        this.usesForms = true;
        attrs.push({ name: '[formGroup]', value: 'form', kind: 'binding' });
      }
      if (!hints.inRepeat) {
        // A form without a handler would navigate the page on submit; always handle it.
        this.submit ??= {
          output: this.members.member('submitted', 'submitted'),
          reactive,
          valueType: reactive ? this.types.type(`${this.block} value`, 'FormValue') : '',
        };
        attrs.push(
          reactive
            ? { name: '(ngSubmit)', value: 'onSubmit()', kind: 'binding' }
            : { name: '(submit)', value: 'onSubmit($event)', kind: 'binding' },
        );
      }
    }
    if (tag === 'button')
      this.wireButton(node, consumed ?? null, attrs, children, hints, classes[0]);
    if (hints.ariaRole && !attrs.some((a) => a.name === 'role'))
      attrs.push({ name: 'role', value: hints.ariaRole, kind: 'static' });
    return { type: 'element', tag, irId: node.id, classes, attrs, children, void: false };
  }

  private tagFor(
    node: IRNode,
    sem: Semantic,
    role: Role,
    parent: ContainerPlan | null,
    isRoot: boolean,
    hints: Hints,
    isText: boolean,
  ): string {
    if (hints.forceTag) return hints.forceTag;
    switch (role) {
      case 'button':
        return 'button';
      case 'tab':
        return 'button';
      case 'heading':
        return `h${sem.level ?? 2}`;
      case 'paragraph':
        return 'p';
      case 'link':
        return 'a';
      case 'label':
        return 'label';
      case 'badge':
      case 'status':
        return 'span';
      case 'nav':
        return 'nav';
      case 'header':
        return 'header';
      case 'footer':
        return 'footer';
      case 'section':
        return 'section';
      case 'form':
        return 'form';
      case 'list':
        return 'ul';
      case 'listitem':
        return 'li';
      default:
        break;
    }
    if (isText) return parent?.flow === 'row' ? 'span' : 'p';
    if (isRoot && this.mode === 'screen' && role === 'container' && node.kind === 'board')
      return 'main';
    return 'div';
  }

  private roleAttrs(
    node: IRNode,
    sem: Semantic,
    role: Role,
    tag: string,
    attrs: ViewAttr[],
    children: ViewNode[],
  ): void {
    if (role === 'link') {
      attrs.push({ name: 'href', value: '#', kind: 'static' });
      this.finding(
        'LC-SEM-005',
        'info',
        'Link destinations are not part of the design; href="#" is a placeholder.',
        node,
        'Replace href with the real destination or a routerLink.',
      );
    }
    if (role === 'nav')
      attrs.push({
        name: 'aria-label',
        value: humanize(sem.variant ?? node.name) || 'Navigation',
        kind: 'static',
      });
    if (role === 'dialog') {
      const heading = firstText(node);
      attrs.push(
        { name: 'role', value: 'dialog', kind: 'static' },
        { name: 'aria-modal', value: 'true', kind: 'static' },
      );
      attrs.push({ name: 'aria-label', value: heading ?? humanize(node.name), kind: 'static' });
    }
    if (role === 'status') attrs.push({ name: 'role', value: 'status', kind: 'static' });
    if (role === 'tab')
      attrs.push(
        { name: 'role', value: 'tab', kind: 'static' },
        { name: 'type', value: 'button', kind: 'static' },
      );
    if (role === 'tabs') attrs.push({ name: 'role', value: 'tablist', kind: 'static' });
    if (role === 'table') attrs.push({ name: 'role', value: 'table', kind: 'static' });
    if (
      tag === 'button' &&
      !hasTextContent(children) &&
      !attrs.some((a) => a.name === 'aria-label')
    ) {
      attrs.push({ name: 'aria-label', value: nameLabel(node.name) || 'Button', kind: 'static' });
      this.finding(
        'LC-A11Y-004',
        'warning',
        'The button has no text; an aria-label was derived from the layer name.',
        node,
        'Give the button a visible label or confirm the generated aria-label.',
      );
    }
  }

  private wireButton(
    node: IRNode,
    text: IRNode | null,
    attrs: ViewAttr[],
    children: ViewNode[],
    hints: Hints,
    className: string | undefined,
  ): void {
    if (attrs.some((a) => a.name === 'type')) return;
    const sem = classify(node, this.config);
    const submit = hints.inForm && (sem.variant === 'primary' || sem.variant === 'submit');
    attrs.unshift({ name: 'type', value: submit ? 'submit' : 'button', kind: 'static' });
    if (submit) return;
    const label =
      text?.text?.characters ??
      (children.find((c) => c.type === 'text') as { text: string } | undefined)?.text ??
      node.name;
    const base = `${label}`.trim().slice(0, 40);
    const row = hints.inRepeat ? this.repeat : null;
    if (hints.inRepeat && !row) return;
    const name = this.members.member(`${base} ${row ? 'requested' : 'clicked'}`, 'buttonClicked');
    const selector = className ? `.${className}` : 'button';
    if (row) {
      this.outputs.push({ name, payload: row.emit?.type ?? row.itemType });
      attrs.push({
        name: '(click)',
        value: `${name}.emit(${row.emit?.expr ?? row.itemVar})`,
        kind: 'binding',
      });
      this.clickTargets.push({ selector, output: name, rowOf: row.listName });
      return;
    }
    this.outputs.push({ name });
    attrs.push({ name: '(click)', value: `${name}.emit()`, kind: 'binding' });
    this.clickTargets.push({ selector, output: name });
  }

  // ---- children ---------------------------------------------------------------------------

  private buildChildren(
    node: IRNode,
    plan: ContainerPlan,
    role: Role,
    hints: Hints,
    path: number[],
    parentTag: string,
  ): ViewNode[] {
    const ordered = plan.ordered;
    const out: ViewNode[] = [];
    this.hiddenSkipped += node.children.filter((c) => c.hidden).length;
    const childHints = (child: IRNode, index: number): Hints => {
      const h: Hints = { ...hints, inForm: hints.inForm || role === 'form', parentName: node.name };
      if (role === 'list') h.forceTag = 'li';
      else delete h.forceTag;
      if (role === 'table') {
        h.inTable = true;
        h.ariaRole = 'row';
        h.rowIndex = index;
        if (/header|head/i.test(child.name)) h.rowIndex = 0;
        else if (index === 0) h.rowIndex = 1;
        h.rowHeader = rowHeader;
      } else if (hints.ariaRole === 'row')
        h.ariaRole =
          hints.rowIndex === 0
            ? 'columnheader'
            : index === 0 && hints.rowHeader
              ? 'rowheader'
              : 'cell';
      else delete h.ariaRole;
      if (h.ariaRole !== 'row') delete h.rowHeader;
      return h;
    };
    const header = role === 'table' ? ordered.find((c) => /header|head/i.test(c.name)) : undefined;
    // The visually first header cell: Penpot lists children in stacking order, not left to right.
    const firstHeaderCell = header?.children
      .filter((c) => !c.hidden)
      .reduce<IRNode | undefined>(
        (best, c) =>
          !best || c.box.x < best.box.x || (c.box.x === best.box.x && c.box.y < best.box.y)
            ? c
            : best,
        undefined,
      );
    const rowHeader =
      firstHeaderCell !== undefined && ROW_HEADER_COLUMN.test(firstText(firstHeaderCell) ?? '');
    this.pairLabels(ordered, hints);
    let i = 0;
    let keepUntil = 0;
    while (i < ordered.length) {
      const child = ordered[i] as IRNode;
      const run =
        i < keepUntil || hints.inRepeat
          ? { count: 1, variants: [] }
          : this.repeatRun(ordered, i, parentTag);
      if (run.rejected) {
        keepUntil = i + run.count;
        this.finding(
          'LC-REPEAT-003',
          'warning',
          `${run.count} elements look like rows of one list, but ${run.rejected}, so they are kept as separate elements.`,
          child,
          'Give the rows the same style, or make the difference follow the row order or a value in the row (for example a status text).',
        );
      } else if (run.count > 1) {
        const h = childHints(child, i);
        // Repeated cells share one template, so none of them can be the row header.
        if (h.ariaRole === 'rowheader') h.ariaRole = 'cell';
        out.push(
          this.buildRepeat(node, plan, ordered.slice(i, i + run.count), h, path, run.variants),
        );
        i += run.count;
        continue;
      }
      const childPlan = planContainer(child, this.config, this.ctx);
      const view = this.buildNode(child, plan, childPlan, false, childHints(child, i), [
        ...path,
        node.children.indexOf(child),
      ]);
      if (view) out.push(view);
      i += 1;
    }
    if (plan.inferred && ordered.length > 1) {
      this.finding(
        'LC-LAYOUT-002',
        'info',
        'The flex layout of this container was inferred from child positions (the design has no layout).',
        node,
        'Add an auto layout to the board in the design for an exact result.',
      );
    }
    if (plan.flow === 'absolute' && ordered.length > 1 && plan.inferenceNote) {
      this.finding(
        'LC-LAYOUT-001',
        'warning',
        plan.inferenceNote,
        node,
        'Apply an auto layout (flex or grid) to this board in the design.',
      );
    }
    return out;
  }

  // ---- repeated elements ------------------------------------------------------------------

  /**
   * The structure of an element, without the details that legitimately change between rows of
   * one list: solid colours (alternating backgrounds, status colours), the width of text that
   * grows with its content, the size of containers that hug their content, and positions that a
   * flex or grid layout derives from those sizes. Everything else must match exactly.
   */
  private signature(n: IRNode, top: boolean, insideControl: boolean, inFlow = false): string {
    const role = classify(n, this.config).role;
    const ctl = insideControl || CONTROL_ROLES.has(role);
    const t = n.text;
    const hugW =
      t?.grow === 'auto-width' ||
      n.childLayout?.horizontalSizing === 'auto' ||
      n.selfSizing?.horizontal === 'auto';
    const hugH =
      t?.grow === 'auto-width' ||
      t?.grow === 'auto-height' ||
      n.childLayout?.verticalSizing === 'auto' ||
      n.selfSizing?.vertical === 'auto';
    const flow = !!n.layout;
    return JSON.stringify([
      n.kind,
      top ? rowName(n) : n.name.replace(/\d+/g, '#'),
      top || inFlow ? 0 : [n.box.x, n.box.y],
      hugW ? 0 : n.box.width,
      hugH ? 0 : n.box.height,
      n.hidden ?? false,
      paintShape(n.fills),
      n.strokes,
      n.radius,
      n.opacity,
      n.shadows,
      n.layout,
      n.childLayout,
      top ? rowComponent(n) : n.component?.name,
      t ? [t.typography, t.grow, ctl ? t.characters : ''] : 0,
      n.children.map((c) => this.signature(c, false, ctl, flow && !c.childLayout?.absolute)),
    ]);
  }

  private repeatRun(ordered: IRNode[], start: number, parentTag: string): RunAnalysis {
    const single: RunAnalysis = { count: 1, variants: [] };
    const threshold = this.config.repeatThreshold;
    const first = ordered[start] as IRNode;
    if (ordered.length - start < threshold || first.kind === 'text' || parentTag === 'select')
      return single;
    const sig = this.signature(first, true, false);
    let n = 1;
    while (
      start + n < ordered.length &&
      this.signature(ordered[start + n] as IRNode, true, false) === sig
    )
      n += 1;
    // A run of sibling buttons is a toolbar of distinct actions, not rows; only rows that
    // contain buttons become lists.
    if (
      n < threshold ||
      first.children.length === 0 ||
      classify(first, this.config).role === 'button' ||
      this.hasBlockingInteractive(first)
    )
      return single;
    const items = ordered.slice(start, start + n);
    const variants = analyzeVariants(items);
    if (typeof variants === 'string') return { count: n, variants: [], rejected: variants };
    return { count: n, variants };
  }

  /** Interactive widgets keep individual outputs and controls, so they are never folded into a list. */
  private hasInteractive(n: IRNode): boolean {
    const sem = classify(n, this.config);
    return (
      sem.mapping !== undefined ||
      INTERACTIVE_ROLES.has(sem.role) ||
      n.children.some((c) => !c.hidden && this.hasInteractive(c))
    );
  }

  /**
   * Rows may contain buttons (they emit the row), but other widgets own per-row state or form
   * controls, so rows containing them are kept as individual elements.
   */
  private hasBlockingInteractive(n: IRNode): boolean {
    const sem = classify(n, this.config);
    return (
      sem.mapping !== undefined ||
      (INTERACTIVE_ROLES.has(sem.role) && sem.role !== 'button') ||
      n.children.some((c) => !c.hidden && this.hasBlockingInteractive(c))
    );
  }

  private buildRepeat(
    parentNode: IRNode,
    parentPlan: ContainerPlan,
    items: IRNode[],
    hints: Hints,
    path: number[],
    variants: PaintVariant[] = [],
  ): ViewNode {
    const first = items[0] as IRNode;
    const base = isGenericName(first.name) ? 'item' : first.name;
    const binding =
      this.config.contract && Object.hasOwn(this.config.bindings, first.name)
        ? this.config.bindings[first.name]
        : undefined;
    const itemType =
      binding?.model ??
      this.types.type(GENERATED_SYMBOLS.has(pascalCase(base)) ? `${base} item` : base, 'Item');
    const camel = camelCase(base) || 'item';
    const itemVar =
      /^[a-z][A-Za-z0-9]*$/.test(camel) && !isReservedIdentifier(camel) ? camel : 'item';
    const listName = this.members.member(plural(itemVar), 'items');
    const state: RepeatState = {
      itemVar,
      itemType,
      listName,
      fields: [],
      names: new NameRegistry(),
      path: [],
    };
    if (binding && binding.emit === 'property' && this.config.contract) {
      const r = resolvePropertyPath(this.config.contract, binding.model, binding.emitProperty);
      if (r) state.emit = { type: renderType(r.type), expr: `${itemVar}.${r.expr}` };
    }
    this.repeat = state;
    const childPlan = planContainer(first, this.config, this.ctx);
    const view = this.buildNode(first, parentPlan, childPlan, false, { ...hints, inRepeat: true }, [
      ...path,
      parentNode.children.indexOf(first),
    ]);
    this.repeat = null;
    let fields = state.fields.map((f) => ({
      name: f.name,
      values: items.map((it) => textAtPath(it, f.path.slice(path.length + 1)) ?? ''),
    }));
    if (view) fields = this.inlineConstantButtonLabels(view, state.itemVar, fields);
    let track: string;
    if (binding && this.config.contract) {
      if (view) this.bindFields(view, itemVar, binding, fields, first);
      fields = [];
      track = binding.trackBy ? `${itemVar}.${binding.trackBy}` : '$index';
      if (!binding.trackBy)
        this.finding(
          'LC-REPEAT-002',
          'info',
          `The list "${listName}" is bound to "${binding.model}" without a tracking property; rows are tracked by index.`,
          first,
          'Set "trackBy" in the binding to a stable identifier property.',
        );
    } else track = this.trackExpression(itemVar, fields, first);
    const trackFn =
      track !== '$index' && this.config.controlFlow === 'directives'
        ? this.members.member(`track ${listName}`, 'trackRow')
        : undefined;
    this.repeats.push({
      listName,
      itemType,
      itemVar,
      asInput: this.mode === 'component',
      fields,
      track,
      ...(trackFn ? { trackFn } : {}),
      ...(binding ? { model: binding.model } : {}),
      rowLayer: first.name,
    });
    this.finding(
      'LC-REPEAT-001',
      'info',
      `${items.length} similar elements were generated as a list ("${listName}") rendered with a loop.`,
      first,
      'Replace the sample data with your own source of items.',
    );
    if (this.config.controlFlow === 'directives') this.usesNgFor = true;
    const repeat: ViewRepeat = {
      type: 'repeat',
      itemVar,
      listExpr: this.repeatListExpr(listName),
      track,
      ...(trackFn ? { trackFn } : {}),
      children: view ? [view] : [],
    };
    if (view && variants.length > 0)
      this.applyVariants(repeat, view, variants, first, listName, !binding);
    return repeat;
  }

  /**
   * Keeps the look of every row: colours that alternate get an odd-row class, and colours that
   * follow a value get a `data-*` attribute set through a lookup of the design's values. All
   * names and selectors are generated slugs; design text only ever appears as TypeScript string
   * literals in the lookup.
   */
  private applyVariants(
    repeat: ViewRepeat,
    view: ViewNode,
    variants: PaintVariant[],
    first: IRNode,
    listName: string,
    sampleRows: boolean,
  ): void {
    const byBasis = new Map<
      string,
      { attr: string; method: string; tones: Map<string, string> } | null
    >();
    for (const v of variants) {
      const node = v.nodes[0] as IRNode;
      const target =
        findElement(view, node.id) ??
        (v.kind === 'text' ? findElement(view, parentAt(first, v.rel)?.id ?? '') : null);
      const cls = target?.classes[0];
      if (!target || !cls) continue;
      const decls = (k: number): Decl[] => paintDecls(v.nodes[k] as IRNode, v.kind, this.ctx);
      if (v.basis.type === 'parity') {
        repeat.oddVar ??= `${repeat.itemVar}Odd`;
        const odd = `${cls}--odd`;
        if (!target.attrs.some((a) => a.name === `[class.${odd}]`)) {
          target.attrs.push({ name: `[class.${odd}]`, value: repeat.oddVar, kind: 'binding' });
          if (sampleRows)
            this.variantChecks.push({
              listName,
              selector: cls,
              kind: 'odd',
              name: odd,
              expected: v.keys.map((_, k) => (k % 2 === 1 ? 'odd' : '')),
            });
        }
        this.rules.push({ className: cls, suffix: `.${odd}`, decls: decls(1) });
        continue;
      }
      const basisKey = v.basis.rel.join('.');
      let lookup = byBasis.get(basisKey);
      if (lookup === undefined) {
        lookup = this.variantLookup(view, first, v.basis.rel, v.basis.values);
        byBasis.set(basisKey, lookup);
        if (!lookup)
          this.finding(
            'LC-REPEAT-004',
            'info',
            'Rows differ in colour by a value that is not bound to the data, so every row uses the style of the first row.',
            node,
            'Map the value to a model property in the binding, or give the rows the same style.',
          );
      }
      if (!lookup) continue;
      const { attr, method, tones } = lookup;
      const expr = interpIn(
        findElement(view, nodeAt(first, v.basis.rel)?.id ?? '') ??
          findElement(view, parentAt(first, v.basis.rel)?.id ?? ''),
      );
      if (!expr) continue;
      if (!target.attrs.some((a) => a.name === `[attr.${attr}]`)) {
        target.attrs.push({ name: `[attr.${attr}]`, value: `${method}(${expr})`, kind: 'binding' });
        if (sampleRows)
          this.variantChecks.push({
            listName,
            selector: cls,
            kind: 'attr',
            name: attr,
            expected: v.basis.values.map((x) => tones.get(x) ?? ''),
          });
      }
      const done = new Set<string>();
      v.basis.values.forEach((value, k) => {
        const tone = tones.get(value);
        if (!tone || done.has(tone) || v.keys[k] === v.keys[0]) return;
        done.add(tone);
        this.rules.push({ className: cls, suffix: `[${attr}="${tone}"]`, decls: decls(k) });
      });
    }
  }

  /** One lookup per value column: "status" → `statusVariant(device.status)`, `data-status`. */
  private variantLookup(
    view: ViewNode,
    first: IRNode,
    rel: number[],
    values: string[],
  ): { attr: string; method: string; tones: Map<string, string> } | null {
    const textNode = nodeAt(first, rel);
    const expr = interpIn(
      findElement(view, textNode?.id ?? '') ?? findElement(view, parentAt(first, rel)?.id ?? ''),
    );
    if (!expr) return null;
    const field = expr.slice(expr.lastIndexOf('.') + 1);
    const slug = kebabCase(field).slice(0, 32).replace(/-+$/, '') || 'value';
    const method = this.members.member(`${field} variant`, 'rowVariant');
    const map = this.members.member(`${field} variants`, 'rowVariants');
    const tones = new Map<string, string>();
    const used = new Set<string>();
    for (const v of values) {
      if (tones.has(v)) continue;
      const base = kebabCase(v).slice(0, 32).replace(/-+$/, '') || 'value';
      let tone = base;
      for (let k = 2; used.has(tone); k += 1) tone = `${base}-${k}`;
      used.add(tone);
      tones.set(v, tone);
    }
    this.variantMaps.push({ method, map, entries: [...tones] });
    return { attr: `data-${slug}`, method, tones };
  }

  /**
   * Rewrites row interpolations to contract property paths. A field without a valid primitive
   * mapping keeps the design's sample text as static content so the output still compiles.
   */
  private bindFields(
    view: ViewNode,
    itemVar: string,
    binding: ListBinding,
    fields: { name: string; values: string[] }[],
    at: IRNode,
  ): void {
    const contract = this.config.contract as Contract;
    const map = new Map<string, string | null>();
    for (const f of fields) {
      const path = binding.fields[f.name] ?? f.name;
      const r = resolvePropertyPath(contract, binding.model, path);
      const ok = r && PRIMITIVE.has(r.type.kind) && r.type.kind !== 'unknown';
      map.set(`${itemVar}.${f.name}`, ok ? `${itemVar}.${r.expr}` : null);
      if (!ok)
        this.finding(
          'LC-BIND-002',
          'warning',
          `The row field "${f.name}" has no matching property in "${binding.model}"; the design text is kept as static content.`,
          at,
          `Map "${f.name}" to a model property in the binding's "fields".`,
        );
    }
    const sample = new Map(fields.map((f) => [`${itemVar}.${f.name}`, f.values[0] ?? '']));
    const visit = (n: ViewNode): void => {
      if (n.type !== 'element' && n.type !== 'repeat') return;
      n.children.forEach((c, i) => {
        if (c.type === 'interp' && map.has(c.expr)) {
          const to = map.get(c.expr);
          n.children[i] = to
            ? { type: 'interp', expr: to }
            : { type: 'text', text: sample.get(c.expr) ?? '' };
        } else visit(c);
      });
    };
    visit(view);
    this.finding(
      'LC-BIND-001',
      'info',
      `The list is bound to the model "${binding.model}"; no sample data was generated.`,
      at,
      'Provide the items from your data source through the input.',
    );
  }

  /**
   * An action label that is identical in every row ("Remove") is part of the template, not row
   * data, so it is written as static text and dropped from the item interface.
   */
  private inlineConstantButtonLabels(
    view: ViewNode,
    itemVar: string,
    fields: { name: string; values: string[] }[],
  ): { name: string; values: string[] }[] {
    const constant = new Map(
      fields
        .filter((f) => f.values.length > 1 && f.values.every((v) => v === f.values[0]))
        .map((f) => [`${itemVar}.${f.name}`, f.values[0] ?? '']),
    );
    const used = new Set<string>();
    const visit = (n: ViewNode, inButton: boolean): void => {
      if (n.type !== 'element' && n.type !== 'repeat') return;
      const button = n.type === 'element' && n.tag === 'button';
      n.children.forEach((c, i) => {
        if ((inButton || button) && c.type === 'interp' && constant.has(c.expr)) {
          n.children[i] = { type: 'text', text: constant.get(c.expr) ?? '' };
          used.add(c.expr);
        } else visit(c, inButton || button);
      });
    };
    visit(view, false);
    // Keep the field when the same text is still referenced outside a button.
    const stillUsed = new Set<string>();
    const scan = (n: ViewNode): void => {
      if (n.type === 'interp') stillUsed.add(n.expr);
      else if (n.type === 'element' || n.type === 'repeat') n.children.forEach(scan);
    };
    scan(view);
    return fields.filter((f) => {
      const ref = `${itemVar}.${f.name}`;
      return !used.has(ref) || stillUsed.has(ref);
    });
  }

  /** Tracks rows by the configured identifier field; falls back to the index with a finding. */
  private trackExpression(
    itemVar: string,
    fields: { name: string; values: string[] }[],
    at: IRNode,
  ): string {
    const key = this.config.trackBy;
    if (!key) {
      // An identifier column ("Device ID", "id") with a different value in every row is a
      // stable key; anything less certain is tracked by position.
      const id = fields.find(
        (f) =>
          (f.name === 'id' || /^[a-z][A-Za-z0-9]*Id$/.test(f.name)) &&
          f.values.every((v) => v.trim() !== '') &&
          new Set(f.values).size === f.values.length,
      );
      return id ? `${itemVar}.${id.name}` : '$index';
    }
    if (fields.some((f) => f.name === key)) return `${itemVar}.${key}`;
    this.finding(
      'LC-REPEAT-002',
      'warning',
      `The configured tracking field "${key}" does not exist in this list; rows are tracked by index.`,
      at,
      'Name a text layer in the row after the field, or change "trackBy" in the settings.',
    );
    return '$index';
  }

  private repeatListExpr(listName: string): string {
    return this.mode === 'component' ? this.read(listName) : listName;
  }

  /**
   * A dropdown named after a list column ("Select/Status" next to rows with a status) offers
   * the column's values from the design instead of a lone placeholder.
   */
  private fillSelectsFromLists(root: ViewNode): void {
    const flat = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '');
    for (const { node, key } of this.selects) {
      const hints = [key, node.name.split('/')[1] ?? ''].map(flat).filter(Boolean);
      const field = this.repeats
        .flatMap((r) => r.fields)
        .find((f) => hints.includes(flat(f.name)) && f.values.some((v) => v.trim() !== ''));
      const el = field ? findElement(root, node.id) : null;
      if (!field || !el || el.tag !== 'select') continue;
      const values = [...new Set(field.values.map((v) => v.trim()).filter(Boolean))].sort((a, b) =>
        a < b ? -1 : a > b ? 1 : 0,
      );
      for (const v of values)
        el.children.push({
          type: 'element',
          tag: 'option',
          irId: node.id,
          classes: [],
          attrs: [{ name: 'value', value: v, kind: 'static' }],
          children: [{ type: 'text', text: v }],
          void: false,
        });
      const i = this.findings.findIndex((f) => f.rule === 'LC-SEM-004' && f.nodeId === node.id);
      if (i >= 0) this.findings.splice(i, 1);
      this.finding(
        'LC-SEM-006',
        'info',
        `The dropdown offers the ${values.length} values of the list column "${field.name}" found in the design.`,
        node,
        'Bind the options to your data when the values come from a service.',
      );
    }
  }

  // ---- label pairing ----------------------------------------------------------------------

  private pairLabels(ordered: IRNode[], hints: Hints): void {
    if (hints.inRepeat) return;
    ordered.forEach((n, i) => {
      const next = ordered[i + 1];
      if (!next || n.hidden || next.hidden) return;
      const nr = classify(n, this.config).role;
      const cr = classify(next, this.config).role;
      if (nr !== 'label' || !LABELLABLE_ROLES.has(cr)) return;
      const text = n.kind === 'text' ? n.text?.characters : this.singleText(n)?.text?.characters;
      if (!text) return;
      const id = this.ids.unique(`${this.block}-${kebabCase(text).slice(0, 30) || 'field'}`);
      this.labelFor.set(n.id, { id, text });
      this.labelFor.set(next.id, { id, text });
    });
  }

  private attachLabelFor(node: IRNode, attrs: ViewAttr[]): void {
    const pair = this.labelFor.get(node.id);
    if (pair) attrs.push({ name: 'for', value: pair.id, kind: 'static' });
  }

  // ---- controls ---------------------------------------------------------------------------

  private controlName(
    node: IRNode,
    sem: Semantic,
    placeholder: string | null,
  ): { key: string; label: string | null } {
    const pair = this.labelFor.get(node.id);
    const raw =
      pair?.text ?? placeholder ?? sem.variant ?? (isGenericName(node.name) ? '' : node.name);
    return { key: this.members.member(raw || 'field', 'field'), label: pair?.text ?? null };
  }

  private buildControl(
    node: IRNode,
    sem: Semantic,
    role: Role,
    parent: ContainerPlan | null,
    plan: ContainerPlan,
    isRoot: boolean,
    hints: Hints,
  ): ViewNode {
    const textChild = node.children.find((c) => !c.hidden && c.kind === 'text' && c.text);
    const placeholder = textChild?.text?.characters.split(/\r?\n/)[0]?.trim() || null;
    const tag = role === 'input' ? 'input' : role;
    const decls: Decl[] = [];
    if (!node.strokes[0]) decls.push(['border', '0']);
    decls.push(
      ...this.baseDecls(node, parent, { ...plan, autoWidth: false, autoHeight: false }, isRoot),
    );
    this.warnFills(node);
    const lay = node.layout?.padding;
    const padLeft = lay ? lay.left : textChild ? Math.max(0, textChild.box.x) : 0;
    const padTop = lay
      ? lay.top
      : textChild && role === 'textarea'
        ? Math.max(0, textChild.box.y)
        : 0;
    if (padLeft > 0 || padTop > 0)
      decls.push([
        'padding',
        `${padTop > 0 ? this.len(padTop) : '0'} ${padLeft > 0 ? this.len(padLeft) : '0'}`,
      ]);
    decls.push(...appearanceDecls(node, this.ctx));
    if (textChild) decls.push(...this.textStyle(textChild));
    const { classes, className } = this.register(node, sem, isRoot, dedupeDecls(decls));
    if (textChild && className && role !== 'select') {
      const color = textColor(textChild, this.ctx);
      if (color)
        this.rules.push({
          className,
          suffix: '::placeholder',
          decls: [
            ['color', color],
            ['opacity', '1'],
          ],
        });
    }
    const attrs: ViewAttr[] = [];
    const { key, label } = this.controlName(node, sem, placeholder);
    const pair = this.labelFor.get(node.id);
    if (pair) attrs.push({ name: 'id', value: pair.id, kind: 'static' });
    const accessible = label ?? placeholder ?? nameLabel(node.name);
    if (!label) {
      attrs.push({ name: 'aria-label', value: accessible || 'Field', kind: 'static' });
      if (this.config.accessibilityChecks) {
        this.finding(
          'LC-A11Y-001',
          'warning',
          'The form control has no visible label; an aria-label was derived from its placeholder or name.',
          node,
          'Add a Label layer directly before the control so a real <label> is generated.',
        );
      }
    }
    if (role === 'input') {
      const type = sem.inputType ?? 'text';
      attrs.unshift({ name: 'type', value: type, kind: 'static' });
      const ac = AUTOCOMPLETE[type];
      if (ac) attrs.push({ name: 'autocomplete', value: ac, kind: 'static' });
    }
    if (role === 'select')
      this.finding(
        'LC-SEM-004',
        'suggestion',
        'Dropdown options are not part of the design; only a placeholder option was generated.',
        node,
        'Add the real <option> elements or bind them to your data.',
      );
    const file = role === 'input' && sem.inputType === 'file';
    if (placeholder && role !== 'select' && !file)
      attrs.push({ name: 'placeholder', value: placeholder, kind: 'static' });
    // A file input has no settable value, so it is never bound to a form control.
    if (file) {
      if (!hints.inRepeat) attrs.push({ name: 'name', value: key, kind: 'static' });
    } else this.wireControl(attrs, key, 'string', hints);
    const children: ViewNode[] = [];
    if (role === 'select') {
      const sel =
        this.config.reactiveForms && !hints.inRepeat
          ? []
          : [{ name: 'selected', value: null, kind: 'static' as const }];
      // "All statuses" is a real choice (no filter), not a prompt to pick something.
      const allChoice = !!placeholder && ALL_CHOICE.test(placeholder);
      children.push({
        type: 'element',
        tag: 'option',
        irId: node.id,
        classes: [],
        attrs: [
          { name: 'value', value: '', kind: 'static' },
          ...(allChoice ? [] : [{ name: 'disabled', value: null, kind: 'static' as const }]),
          ...sel,
        ],
        children: placeholder ? [{ type: 'text', text: placeholder }] : [],
        void: false,
      });
      if (!hints.inRepeat) this.selects.push({ node, key });
    }
    return {
      type: 'element',
      tag,
      irId: node.id,
      classes,
      attrs,
      children,
      void: role === 'input',
    };
  }

  private wireControl(
    attrs: ViewAttr[],
    key: string,
    type: 'string' | 'boolean',
    hints: Hints,
  ): void {
    if (hints.inRepeat) return;
    attrs.push({ name: 'name', value: key, kind: 'static' });
    if (!this.config.reactiveForms) return;
    this.usesForms = true;
    const existing = this.controls.find((c) => c.key === key);
    if (!existing) this.controls.push({ key, type });
    if (hints.inForm) attrs.push({ name: 'formControlName', value: key, kind: 'static' });
    else attrs.push({ name: '[formControl]', value: `form.controls.${key}`, kind: 'binding' });
  }

  private buildChoice(
    node: IRNode,
    sem: Semantic,
    role: Role,
    parent: ContainerPlan | null,
    plan: ContainerPlan,
    isRoot: boolean,
    hints: Hints,
    path: number[],
  ): ViewNode {
    const textChild = node.children.find((c) => !c.hidden && c.kind === 'text' && c.text);
    const decls: Decl[] = [];
    decls.push(
      ...this.baseDecls(node, parent, { ...plan, autoWidth: false, autoHeight: false }, isRoot),
      ...plan.decls,
      ...appearanceDecls(node, this.ctx),
    );
    const { classes, className } = this.register(node, sem, isRoot, dedupeDecls(decls));
    const labelText = textChild?.text?.characters.trim() ?? '';
    const groupName =
      role === 'radio'
        ? isGenericName(hints.parentName ?? '')
          ? 'choice'
          : (hints.parentName as string)
        : labelText || node.name;
    // A preceding label ("Notifications") names the setting better than the inline text ("On").
    const pair = role === 'radio' ? undefined : this.labelFor.get(node.id);
    const key =
      role === 'radio'
        ? this.radioKey(groupName)
        : this.members.member(pair?.text || labelText || sem.variant || node.name, 'option');
    const inputAttrs: ViewAttr[] = [{ name: 'type', value: role, kind: 'static' }];
    if (pair) inputAttrs.push({ name: 'id', value: pair.id, kind: 'static' });
    if (role === 'radio') {
      inputAttrs.push(
        { name: 'name', value: key, kind: 'static' },
        { name: 'value', value: labelText || key, kind: 'static' },
      );
      if (this.config.reactiveForms && !hints.inRepeat) {
        this.usesForms = true;
        if (!this.controls.some((c) => c.key === key)) this.controls.push({ key, type: 'string' });
        inputAttrs.push(
          hints.inForm
            ? { name: 'formControlName', value: key, kind: 'static' }
            : { name: '[formControl]', value: `form.controls.${key}`, kind: 'binding' },
        );
      }
    } else this.wireControl(inputAttrs, key, 'boolean', hints);
    const labelDecls = textChild ? dedupeDecls(this.textStyle(textChild)) : [];
    let labelClass: string[] = [];
    if (labelDecls.length > 0 && className) {
      const lc = this.classes.unique(`${className}-label`);
      this.rules.push({ className: lc, suffix: '', decls: labelDecls });
      labelClass = [lc];
    }
    this.finding(
      'LC-CTRL-001',
      'info',
      `The ${role} uses the browser's native control; custom box styling from the design is not generated.`,
      node,
      'Style the native control (accent-color, appearance) if the design needs a custom look.',
    );
    const textView = textChild
      ? this.textNodes(labelText, textChild, [...path, node.children.indexOf(textChild)])
      : [];
    const children: ViewNode[] = [
      {
        type: 'element',
        tag: 'input',
        irId: node.id,
        classes: [],
        attrs: inputAttrs,
        children: [],
        void: true,
      },
      {
        type: 'element',
        tag: 'span',
        irId: textChild?.id ?? node.id,
        classes: labelClass,
        attrs: [],
        children: textView,
        void: false,
      },
    ];
    return {
      type: 'element',
      tag: 'label',
      irId: node.id,
      classes,
      attrs: [],
      children,
      void: false,
    };
  }

  private radioGroups = new Map<string, string>();
  private radioKey(group: string): string {
    const existing = this.radioGroups.get(group);
    if (existing) return existing;
    const key = this.members.member(group, 'choice');
    this.radioGroups.set(group, key);
    return key;
  }

  // ---- graphics ---------------------------------------------------------------------------

  private buildImage(
    node: IRNode,
    sem: Semantic,
    parent: ContainerPlan | null,
    plan: ContainerPlan,
    isRoot: boolean,
  ): ViewNode {
    const decls: Decl[] = [...this.baseDecls(node, parent, plan, isRoot)];
    decls.push(
      ['display', 'block'],
      ['object-fit', 'cover'],
      ...appearanceDecls(node, this.ctx).filter(
        ([p]) => p !== 'background-color' && p !== 'background',
      ),
    );
    const { classes } = this.register(node, sem, isRoot, dedupeDecls(decls));
    const alt = isGenericName(node.name) ? '' : nameLabel(node.name);
    const file = kebabCase(node.name) || 'image';
    if (!alt && this.config.accessibilityChecks) {
      this.finding(
        'LC-A11Y-002',
        'warning',
        'The image has no description; alt="" marks it as decorative.',
        node,
        'Name the layer descriptively (for example "Image/Team photo") or set the alt text manually.',
      );
    }
    this.finding(
      'LC-ASSET-002',
      'info',
      `The image source assets/${file}.png is a placeholder; the image file is not exported.`,
      node,
      'Export the image from the design and place it at the referenced path.',
    );
    return {
      type: 'element',
      tag: 'img',
      irId: node.id,
      classes,
      attrs: [
        { name: 'src', value: `assets/${file}.png`, kind: 'static' },
        { name: 'alt', value: alt, kind: 'static' },
      ],
      children: [],
      void: true,
    };
  }

  private buildDivider(
    node: IRNode,
    sem: Semantic,
    parent: ContainerPlan | null,
    plan: ContainerPlan,
    isRoot: boolean,
  ): ViewNode {
    const decls: Decl[] = [
      ['border', '0'],
      ['margin', '0'],
      ...this.baseDecls(node, parent, plan, isRoot),
      ...appearanceDecls(node, this.ctx),
    ];
    const { classes } = this.register(node, sem, isRoot, dedupeDecls(decls));
    return {
      type: 'element',
      tag: 'hr',
      irId: node.id,
      classes,
      attrs: [],
      children: [],
      void: true,
    };
  }

  private buildGraphic(
    node: IRNode,
    sem: Semantic,
    role: Role,
    parent: ContainerPlan | null,
    plan: ContainerPlan,
    isRoot: boolean,
  ): ViewNode {
    const decls: Decl[] = [
      ...this.baseDecls(node, parent, plan, isRoot),
      ...appearanceDecls(node, this.ctx),
    ];
    const { classes } = this.register(node, sem, isRoot, dedupeDecls(decls));
    this.finding(
      'LC-STYLE-003',
      'info',
      role === 'icon'
        ? 'Icon artwork is not exported; an empty placeholder element was generated.'
        : 'Vector artwork is not exported; an empty placeholder element was generated.',
      node,
      'Export the vector as SVG and insert it, or use your icon system.',
    );
    return {
      type: 'element',
      tag: 'span',
      irId: node.id,
      classes,
      attrs: [{ name: 'aria-hidden', value: 'true', kind: 'static' }],
      children: [],
      void: false,
    };
  }

  // ---- mapped components ------------------------------------------------------------------

  private buildMapped(
    node: IRNode,
    mapping: ComponentMapping,
    parent: ContainerPlan | null,
    plan: ContainerPlan,
    isRoot: boolean,
    hints: Hints,
    path: number[],
  ): ViewNode {
    const placement = this.baseDecls(node, parent, plan, isRoot).filter(
      ([p]) => p !== 'width' && p !== 'height',
    );
    const sem: Semantic = { role: 'container', source: 'mapping', mapping };
    const { classes } = this.register(node, sem, isRoot, placement);
    const attrs: ViewAttr[] = [];
    for (const [k, v] of Object.entries(mapping.inputs)) {
      attrs.push(
        typeof v === 'string'
          ? { name: k, value: v, kind: 'static' }
          : { name: `[${k}]`, value: String(v), kind: 'binding' },
      );
    }
    for (const [childOut, requested] of Object.entries(mapping.outputs)) {
      // Several mapped instances may share one output; anything else must get a free member name.
      let parentOut = this.mappedOutputs.get(requested);
      if (!parentOut && !hints.inRepeat) {
        parentOut = this.members.member(requested, 'action');
        if (parentOut !== requested) {
          this.finding(
            'LC-NAME-003',
            'warning',
            `The mapped output "${requested}" collides with another member and was renamed to "${parentOut}".`,
            node,
            'Choose a unique output name in the component mapping.',
          );
        }
        this.mappedOutputs.set(requested, parentOut);
        this.outputs.push({ name: parentOut });
      }
      attrs.push({
        name: `(${childOut})`,
        value: `${parentOut ?? requested}.emit()`,
        kind: 'binding',
      });
    }
    if (mapping.import) this.imports.set(mapping.import.symbol, mapping.import);
    else {
      this.finding(
        'LC-MAP-001',
        'info',
        `Mapped component <${mapping.selector}> has no import definition.`,
        node,
        'Declare or import the component in the surrounding module, or add an "import" to the mapping.',
      );
    }
    const text = mapping.projectText ? this.singleText(node) : null;
    const children = text
      ? this.textNodes(text.text?.characters ?? '', text, [...path, node.children.indexOf(text)])
      : [];
    return {
      type: 'element',
      tag: mapping.selector,
      irId: node.id,
      classes,
      attrs,
      children,
      void: false,
    };
  }
}

function hasTextContent(nodes: ViewNode[]): boolean {
  return nodes.some(
    (n) =>
      n.type === 'text' ||
      n.type === 'interp' ||
      ((n.type === 'element' || n.type === 'repeat') && hasTextContent(n.children)),
  );
}

function plural(word: string): string {
  if (/[^aeiou]y$/.test(word)) return `${word.slice(0, -1)}ies`;
  if (/(s|x|ch|sh)$/.test(word)) return `${word}es`;
  return `${word}s`;
}

function dedupeDecls(decls: Decl[]): Decl[] {
  const map = new Map<string, string>();
  for (const [p, v] of decls) {
    map.delete(p);
    map.set(p, v);
  }
  return [...map.entries()].map(([p, v]) => [p, v] as Decl);
}

function firstText(node: IRNode): string | null {
  if (node.kind === 'text' && node.text) return node.text.characters.trim() || null;
  for (const c of node.children) {
    const t = c.hidden ? null : firstText(c);
    if (t) return t;
  }
  return null;
}

function textAtPath(root: IRNode, path: number[]): string | null {
  let cur: IRNode | undefined = root;
  for (const i of path) cur = cur?.children[i];
  return cur?.text?.characters ?? null;
}

// ---- row variants -----------------------------------------------------------------------------

/** Paint type, not colour: solid colours may differ between rows; images and gradients may not. */
function paintShape(fills: IRNode['fills']): string {
  return fills.some((p) => p.image || p.gradient) ? JSON.stringify(fills) : 'solid';
}

/** Row name without numbers; instances of one component's variants ("Row/Alt") share a name. */
function rowName(n: IRNode): string {
  const name = n.name.replace(/\d+/g, '#');
  return n.component?.isInstance && name.includes('/')
    ? name.slice(0, name.lastIndexOf('/'))
    : name;
}

function rowComponent(n: IRNode): string | undefined {
  const c = n.component?.name;
  return c && n.component?.isInstance && c.includes('/') ? c.slice(0, c.lastIndexOf('/')) : c;
}

function nodeAt(root: IRNode, rel: number[]): IRNode | undefined {
  let cur: IRNode | undefined = root;
  for (const i of rel) cur = cur?.children[i];
  return cur;
}

function parentAt(root: IRNode, rel: number[]): IRNode | undefined {
  return rel.length === 0 ? undefined : nodeAt(root, rel.slice(0, -1));
}

function findElement(view: ViewNode, irId: string): ViewElement | null {
  if (!irId) return null;
  if (view.type === 'element' && view.irId === irId) return view;
  if (view.type !== 'element' && view.type !== 'repeat') return null;
  for (const c of view.children) {
    const f = findElement(c, irId);
    if (f) return f;
  }
  return null;
}

/** The row expression shown in an element: `device.status`. */
function interpIn(e: ViewElement | null): string | null {
  const i = e?.children.find((c) => c.type === 'interp');
  return i && i.type === 'interp' ? i.expr : null;
}

function paintDecls(n: IRNode, kind: 'bg' | 'text', ctx: StyleCtx): Decl[] {
  if (kind === 'text') return [['color', textColor(n, ctx) ?? 'inherit']];
  const bg = appearanceDecls(n, ctx).filter(
    ([p]) => p === 'background-color' || p === 'background',
  );
  return bg.length > 0 ? bg : [['background-color', 'transparent']];
}

/**
 * Finds every colour that changes between rows and explains it by the row order (alternating
 * backgrounds) or by a value in the row (a status text and its colour). Returns the reason as
 * text when a change has no explanation; the rows are then kept as they are in the design.
 */
function analyzeVariants(items: IRNode[]): PaintVariant[] | string {
  const variants: PaintVariant[] = [];
  const texts: { rel: number[]; values: string[] }[] = [];
  const visit = (nodes: IRNode[], rel: number[]): void => {
    const head = nodes[0] as IRNode;
    if (head.hidden) return;
    if (head.kind === 'text' && head.text)
      texts.push({ rel, values: nodes.map((x) => x.text?.characters.trim() ?? '') });
    const keys = nodes.map((x) => JSON.stringify(x.fills));
    if (keys.some((k) => k !== keys[0]))
      variants.push({
        rel,
        kind: head.kind === 'text' ? 'text' : 'bg',
        keys,
        nodes,
        basis: { type: 'parity' },
      });
    head.children.forEach((_, i) =>
      visit(
        nodes.map((x) => x.children[i] as IRNode),
        [...rel, i],
      ),
    );
  };
  visit(items, []);
  const explains = (keys: string[], values: string[]): boolean => {
    const seen = new Map<string, string>();
    return values.every((v, k) => {
      const prev = seen.get(v);
      if (prev !== undefined) return prev === keys[k];
      seen.set(v, keys[k] as string);
      return true;
    });
  };
  const parity = (keys: string[]): boolean =>
    keys.length >= 3 && keys[0] !== keys[1] && keys.every((k, i) => k === keys[i % 2]);
  /** A column with repeated values ("Online" twice) that predicts the colour. */
  const column = (keys: string[]) =>
    texts
      .filter((t) => new Set(t.values).size < t.values.length && explains(keys, t.values))
      .sort((a, b) => new Set(a.values).size - new Set(b.values).size)[0];
  for (const v of variants) {
    const own = texts.find((t) => t.rel.join('.') === v.rel.join('.'));
    if (v.kind === 'text' && own && explains(v.keys, own.values)) {
      v.basis = { type: 'field', rel: own.rel, values: own.values };
      continue;
    }
    if (parity(v.keys)) continue;
    const col = column(v.keys);
    if (col) {
      v.basis = { type: 'field', rel: col.rel, values: col.values };
      continue;
    }
    const what = v.kind === 'text' ? 'the text colour' : 'the background';
    return `${what} of "${(v.nodes[0] as IRNode).name}" changes without following the row order or a value in the row`;
  }
  return variants;
}

export { escapeTemplateText, pascalCase };
