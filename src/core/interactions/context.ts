import type { BuildOutput } from '../build';
import type { GeneratorConfig } from '../config';
import type { Finding } from '../findings';
import type { IRDocument, IRNode } from '../ir';
import { classify, type Semantic } from '../semantic';
import { kebabCase, tsString } from '../security';
import type { Names } from '../emit-ts';
import type { Decl, StyleRule, ViewAttr, ViewElement, ViewNode } from '../view';

export type CandidateGroup =
  'collection' | 'button' | 'input' | 'select' | 'dialog' | 'navigation' | 'feedback' | 'form';

/** An interaction LayerCode can generate for the selection; the inspector lists these. */
export interface InteractionCandidate {
  /** Stable id, used as the key in `interactions.toggles`. */
  id: string;
  group: CandidateGroup;
  /** Short action label, e.g. "Sorting". */
  label: string;
  /** The design element it applies to (layer name). */
  target: string;
  description: string;
  defaultOn: boolean;
  /** Present when the interaction cannot be generated with the current settings. */
  unavailable?: string;
}

/** Reads a setting keyed by a layer name without reaching inherited properties ("toString"). */
export function own<T>(record: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;
}

export interface SpecBlock {
  title: string;
  body: string[];
  /** Runs inside fakeAsync (for timers). */
  fakeAsync?: boolean;
}

/** Code produced by the interaction layer, merged into the component, spec and stylesheet. */
export interface InteractionCode {
  core: Set<string>;
  forms: Set<string>;
  /** Top-level declarations (types, interfaces, helper functions), each a block of lines. */
  declarations: string[][];
  /** Class members, each a block of lines (relative indentation in indent units). */
  members: string[][];
  specs: SpecBlock[];
  rules: StyleRule[];
  findings: Finding[];
  /** Ids of the interactions that were generated. */
  applied: string[];
  /** True when the component needs the `[hidden]` rule. */
  usesHidden: boolean;
  /** Extra symbols the spec imports from @angular/core/testing. */
  specImports: Set<string>;
  /** Lines of the generated `ngOnDestroy`, empty when none is needed. */
  destroy: string[];
}

export function emptyCode(): InteractionCode {
  return {
    core: new Set(),
    forms: new Set(),
    declarations: [],
    members: [],
    specs: [],
    rules: [],
    findings: [],
    applied: [],
    usesHidden: false,
    specImports: new Set(),
    destroy: [],
  };
}

/** Indentation marker for generated lines: each leading `\t` becomes one indent unit later. */
export const I = '\t';

export class Ctx {
  readonly code = emptyCode();
  readonly candidates: InteractionCandidate[] = [];
  private readonly nodes = new Map<string, IRNode>();
  private readonly parents = new Map<string, IRNode>();
  private readonly ids = new Map<string, number>();
  private readonly helpers = new Set<string>();

  constructor(
    readonly doc: IRDocument,
    readonly out: BuildOutput,
    readonly config: GeneratorConfig,
    readonly names: Names,
  ) {
    const index = (n: IRNode): void => {
      this.nodes.set(n.id, n);
      for (const c of n.children) {
        this.parents.set(c.id, n);
        index(c);
      }
    };
    index(doc.root);
  }

  get mode(): GeneratorConfig['interactions']['mode'] {
    return this.config.interactions.mode;
  }

  get functional(): boolean {
    return this.config.interactions.mode === 'functional';
  }

  get signals(): boolean {
    return this.config.signals;
  }

  get block(): string {
    return this.names.block;
  }

  node(id: string): IRNode | undefined {
    return this.nodes.get(id);
  }

  parentOf(id: string): IRNode | undefined {
    return this.parents.get(id);
  }

  semantic(id: string): Semantic | undefined {
    const n = this.nodes.get(id);
    return n ? classify(n, this.config) : undefined;
  }

  /** Stable interaction key for an element: its kebab-case layer name, numbered when repeated. */
  key(kind: string, raw: string): string {
    const base = kebabCase(raw).slice(0, 40) || kind;
    // Numbered until unused, so "Foo", "Foo" and "Foo 2" never share a key.
    let key = base;
    for (let n = 2; this.ids.has(`${kind}:${key}`); n += 1) key = `${base}-${n}`;
    this.ids.set(`${kind}:${key}`, 1);
    return key;
  }

  /** Registers a candidate and reports whether it is enabled. */
  offer(c: InteractionCandidate): boolean {
    this.candidates.push(c);
    if (this.mode === 'presentation' || c.unavailable) return false;
    const on = own(this.config.interactions.toggles, c.id) ?? c.defaultOn;
    if (on) this.code.applied.push(c.id);
    return on;
  }

  q(value: string): string {
    return tsString(value, this.config.quote === 'single' ? "'" : '"');
  }

  /** Template string literal for a generator-made identifier ([a-z0-9-] only). */
  lit(id: string): string {
    if (!/^[A-Za-z0-9-]+$/.test(id)) throw new Error(`Unsafe template literal: ${id}`);
    return `'${id}'`;
  }

  member(raw: string, fallback = 'value'): string {
    return this.out.registry.members.member(raw, fallback);
  }

  type(raw: string, fallback: string): string {
    return this.out.registry.types.type(raw, fallback);
  }

  private readonly sharedClasses = new Map<string, string>();
  /** One class for every use of a part (e.g. all toolbars); `first` says whether to emit its rules. */
  sharedCls(suffix: string): { name: string; first: boolean } {
    const known = this.sharedClasses.get(suffix);
    if (known) return { name: known, first: false };
    const name = this.cls(suffix);
    this.sharedClasses.set(suffix, name);
    return { name, first: true };
  }

  cls(suffix: string): string {
    return this.out.registry.classes.unique(`${this.block}__${kebabCase(suffix) || 'part'}`);
  }

  domId(base: string): string {
    const slug = kebabCase(base).slice(0, 48).replace(/-+$/, '');
    return this.out.registry.ids.unique(`${this.block}-${slug || 'part'}`);
  }

  rule(className: string, decls: Decl[], suffix = ''): void {
    this.code.rules.push({ className, suffix, decls });
  }

  finding(
    rule: string,
    severity: Finding['severity'],
    message: string,
    at: IRNode | undefined,
    fix: string,
  ): void {
    this.code.findings.push({
      rule,
      severity,
      message,
      ...(at ? { nodeId: at.id, nodeName: at.name } : {}),
      fix,
      profile: 'all',
    });
  }

  // ---- TypeScript members -----------------------------------------------------------------

  add(lines: string[]): void {
    this.code.members.push(lines);
  }

  declare(lines: string[]): void {
    this.code.declarations.push(lines);
  }

  /** A shared top-level helper, emitted once whatever the number of users. */
  helper(name: string, lines: string[]): void {
    if (this.helpers.has(name)) return;
    this.helpers.add(name);
    this.code.declarations.push(lines);
  }

  /** Writable local state: `readonly name = signal<T>(init);`. Returns the read expression. */
  state(name: string, type: string, init: string): string {
    this.code.core.add('signal');
    this.add([`readonly ${name} = signal<${type}>(${init});`]);
    return `${name}()`;
  }

  computed(name: string, type: string, body: string[]): string {
    this.code.core.add('computed');
    if (body.length === 1) this.add([`readonly ${name} = computed<${type}>(() => ${body[0]});`]);
    else
      this.add([`readonly ${name} = computed<${type}>(() => {`, ...body.map((l) => I + l), '});']);
    return `${name}()`;
  }

  /**
   * An input whose value feeds computed state. With signal inputs it is read directly; with
   * decorator inputs a setter copies it into a signal. Returns the read expression.
   */
  input(api: string, type: string, init: string): string {
    if (this.signals) {
      this.code.core.add('input');
      this.add([`readonly ${api} = input<${type}>(${init});`]);
      return `${api}()`;
    }
    const state = this.member(`${api} state`);
    this.code.core.add('Input');
    this.code.core.add('signal');
    this.add([
      `@Input() set ${api}(value: ${type}) {`,
      `${I}this.${state}.set(value);`,
      '}',
      `readonly ${state} = signal<${type}>(${init});`,
    ]);
    return `${state}()`;
  }

  output(name: string, payload: string): void {
    if (this.signals) {
      this.code.core.add('output');
      this.add([`readonly ${name} = output<${payload}>();`]);
    } else {
      this.code.core.add('Output');
      this.code.core.add('EventEmitter');
      this.add([`@Output() readonly ${name} = new EventEmitter<${payload}>();`]);
    }
  }

  method(signature: string, body: string[]): void {
    this.add([`${signature} {`, ...body.map((l) => I + l), '}']);
  }

  spec(title: string, body: string[], fakeAsync = false): void {
    this.code.specs.push({ title, body, ...(fakeAsync ? { fakeAsync } : {}) });
  }

  specImport(name: string): void {
    this.code.specImports.add(name);
  }

  private readonly shared = new Map<string, string>();
  /** A type name shared by every user within the component (e.g. one option interface). */
  sharedType(raw: string, fallback: string): string {
    let name = this.shared.get(raw);
    if (!name) {
      name = this.type(raw, fallback);
      this.shared.set(raw, name);
    }
    return name;
  }

  parentElement(target: ViewElement): ViewElement | null {
    let found: ViewElement | null = null;
    walk(this.out.root, ({ el: e, parent }) => {
      if (e === target) found = parent;
    });
    return found;
  }

  /** `function selectedValues(event)`: the selected values of a multiple-choice dropdown. */
  selectedValuesHelper(): string {
    this.helper('selectedValues', [
      'function selectedValues(event: Event): readonly string[] {',
      `${I}const target = event.target;`,
      `${I}return target instanceof HTMLSelectElement`,
      `${I}${I}? Array.from(target.selectedOptions, (option) => option.value)`,
      `${I}${I}: [];`,
      '}',
    ]);
    return 'selectedValues';
  }

  /** `function controlValue(event)`: the value of the input or select that raised an event. */
  controlValueHelper(): string {
    this.helper('controlValue', [
      'function controlValue(event: Event): string {',
      `${I}const target = event.target;`,
      `${I}return target instanceof HTMLInputElement ||`,
      `${I}${I}target instanceof HTMLSelectElement ||`,
      `${I}${I}target instanceof HTMLTextAreaElement`,
      `${I}${I}? target.value`,
      `${I}${I}: ${this.q('')};`,
      '}',
    ]);
    return 'controlValue';
  }

  hidden(): void {
    this.code.usesHidden = true;
  }

  /** Work that must run after every interaction has registered (e.g. dialog methods). */
  readonly finalizers: (() => void)[] = [];

  private loadingRead = '';
  /** Read expression of the shared `loading` input, created on first use. */
  loading(): string {
    if (!this.loadingRead)
      this.loadingRead = this.input(this.member('loading'), 'boolean', 'false');
    return this.loadingRead;
  }

  /** Lines run when the component is destroyed (timers), emitted as one `ngOnDestroy`. */
  onDestroy(line: string): void {
    this.code.destroy.push(line);
  }

  /** Removes a reactive form control whose element is now driven by an interaction. */
  dropControl(key: string | null | undefined): void {
    if (!key) return;
    const i = this.out.controls.findIndex((c) => c.key === key);
    if (i >= 0) this.out.controls.splice(i, 1);
    if (this.out.controls.length === 0 && !this.out.hasFormElement) this.out.usesForms = false;
  }

  private trackFn = '';
  /** `*ngFor` tracking method for lists of primitive values. */
  trackByValue(): string {
    if (!this.trackFn) {
      this.trackFn = this.member('track by value');
      this.method(`${this.trackFn}(_index: number, value: string): string`, ['return value;']);
    }
    return this.trackFn;
  }

  private srClass = '';
  /** Class that hides text visually but keeps it for assistive technology. */
  srOnly(): string {
    if (!this.srClass) {
      this.srClass = this.cls('visually hidden');
      this.rule(this.srClass, [
        ['position', 'absolute'],
        ['width', '1px'],
        ['height', '1px'],
        ['overflow', 'hidden'],
        ['clip-path', 'inset(50%)'],
        ['white-space', 'nowrap'],
      ]);
    }
    return this.srClass;
  }
}

// ---- view helpers ---------------------------------------------------------------------------

export function attr(
  name: string,
  value: string | null,
  kind: ViewAttr['kind'] = 'static',
): ViewAttr {
  return { name, value, kind };
}

export function bind(name: string, value: string): ViewAttr {
  return { name, value, kind: 'binding' };
}

export function el(
  tag: string,
  classes: string[],
  attrs: ViewAttr[],
  children: ViewNode[] = [],
  irId = '',
): ViewElement {
  const isVoid = tag === 'input' || tag === 'img' || tag === 'hr';
  return { type: 'element', tag, irId, classes, attrs, children, void: isVoid };
}

export function txt(text: string): ViewNode {
  return { type: 'text', text };
}

export function setAttr(e: ViewElement, a: ViewAttr): void {
  const i = e.attrs.findIndex((x) => x.name === a.name);
  if (i >= 0) e.attrs[i] = a;
  else e.attrs.push(a);
}

export function removeAttr(e: ViewElement, ...names: string[]): void {
  e.attrs = e.attrs.filter((a) => !names.includes(a.name));
}

export function getAttr(e: ViewElement, name: string): string | null | undefined {
  return e.attrs.find((a) => a.name === name)?.value;
}

export interface Located {
  el: ViewElement;
  parent: ViewElement | null;
  /** Inside a repeated row. */
  inRepeat: boolean;
}

/** Visits every element in document order with its parent element. */
export function walk(root: ViewElement, visit: (l: Located) => void): void {
  const go = (n: ViewNode, parent: ViewElement | null, inRepeat: boolean): void => {
    if (n.type === 'element') {
      visit({ el: n, parent, inRepeat });
      for (const c of [...n.children]) go(c, n, inRepeat);
    } else if (n.type === 'repeat') for (const c of [...n.children]) go(c, parent, true);
  };
  go(root, null, false);
}

/** Text content of a view subtree (static text only). */
export function viewText(n: ViewNode): string {
  if (n.type === 'text') return n.text;
  if (n.type === 'element' || n.type === 'repeat') return n.children.map(viewText).join(' ').trim();
  return '';
}

export function hasClass(e: ViewElement): string | undefined {
  return e.classes[0];
}
