import type { ComponentMapping, GeneratorConfig } from './config';
import type { IRNode } from './ir';

export type Role =
  | 'button'
  | 'input'
  | 'checkbox'
  | 'radio'
  | 'select'
  | 'textarea'
  | 'label'
  | 'heading'
  | 'paragraph'
  | 'link'
  | 'text'
  | 'card'
  | 'container'
  | 'nav'
  | 'header'
  | 'footer'
  | 'section'
  | 'form'
  | 'list'
  | 'listitem'
  | 'table'
  | 'dialog'
  | 'tabs'
  | 'tab'
  | 'badge'
  | 'status'
  | 'image'
  | 'icon'
  | 'divider'
  | 'graphic'
  | 'shape';

export type InputVariant =
  'text' | 'search' | 'password' | 'number' | 'email' | 'tel' | 'url' | 'date' | 'file';

export interface Semantic {
  role: Role;
  /** Second naming segment or derived variant, lowercase (e.g. "primary", "email"). */
  variant?: string;
  /** Heading level 1-6. */
  level?: number;
  inputType?: InputVariant;
  source: 'mapping' | 'component' | 'name' | 'structure' | 'default';
  mapping?: ComponentMapping;
}

const ROLE_TABLE: Record<string, Role> = {
  button: 'button',
  btn: 'button',
  input: 'input',
  textfield: 'input',
  textinput: 'input',
  field: 'input',
  searchinput: 'input',
  checkbox: 'checkbox',
  radio: 'radio',
  radiobutton: 'radio',
  select: 'select',
  dropdown: 'select',
  combobox: 'select',
  textarea: 'textarea',
  label: 'label',
  heading: 'heading',
  title: 'heading',
  h1: 'heading',
  h2: 'heading',
  h3: 'heading',
  h4: 'heading',
  h5: 'heading',
  h6: 'heading',
  paragraph: 'paragraph',
  body: 'paragraph',
  text: 'text',
  link: 'link',
  anchor: 'link',
  card: 'card',
  container: 'container',
  row: 'container',
  column: 'container',
  grid: 'container',
  stack: 'container',
  wrapper: 'container',
  nav: 'nav',
  navigation: 'nav',
  menu: 'nav',
  navbar: 'nav',
  sidebar: 'nav',
  header: 'header',
  footer: 'footer',
  section: 'section',
  form: 'form',
  list: 'list',
  listitem: 'listitem',
  item: 'listitem',
  table: 'table',
  dialog: 'dialog',
  modal: 'dialog',
  tabs: 'tabs',
  tablist: 'tabs',
  tab: 'tab',
  badge: 'badge',
  tag: 'badge',
  chip: 'badge',
  status: 'status',
  image: 'image',
  img: 'image',
  photo: 'image',
  avatar: 'image',
  picture: 'image',
  icon: 'icon',
  divider: 'divider',
  separator: 'divider',
};

const INPUT_VARIANTS: Record<string, InputVariant> = {
  search: 'search',
  password: 'password',
  number: 'number',
  email: 'email',
  tel: 'tel',
  phone: 'tel',
  url: 'url',
  text: 'text',
  date: 'date',
  file: 'file',
  upload: 'file',
};

const GENERIC_NAME =
  /^(rectangle|ellipse|frame|board|group|path|text|image|vector|layer|boolean|svg|shape|line|component|union|subtract|intersect|exclude)[\s_-]*\d*$/i;

export function isGenericName(name: string): boolean {
  return name.trim() === '' || GENERIC_NAME.test(name.trim());
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

function matchMapping(name: string, mappings: ComponentMapping[]): ComponentMapping | undefined {
  const n = name.trim().toLowerCase();
  let wildcard: ComponentMapping | undefined;
  for (const m of mappings) {
    const d = m.designComponent.trim().toLowerCase();
    if (d === n) return m;
    if (d.endsWith('/*') && n.startsWith(d.slice(0, -1)) && !wildcard) wildcard = m;
  }
  return wildcard;
}

function fromName(raw: string, config: GeneratorConfig): Omit<Semantic, 'source'> | null {
  const segments = raw
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);
  const first = segments[0];
  if (!first) return null;
  const aliased = Object.entries(config.aliases).find(([k]) => norm(k) === norm(first));
  const key = norm(aliased ? aliased[1] : first);
  const role = ROLE_TABLE[key];
  if (!role) return null;
  const variant = segments[1] ? norm(segments[1]) : undefined;
  const out: Omit<Semantic, 'source'> = { role };
  if (variant) out.variant = variant;
  if (role === 'heading') {
    const m = /^h([1-6])$/.exec(key) ?? (variant ? /^h([1-6])$/.exec(variant) : null);
    if (m?.[1]) out.level = Number(m[1]);
  }
  if (role === 'input') {
    const v = INPUT_VARIANTS[variant ?? ''] ?? (key === 'searchinput' ? 'search' : undefined);
    out.inputType = v ?? 'text';
  }
  return out;
}

/**
 * Deterministic role recognition. Priority: explicit mappings, component metadata,
 * layer naming conventions, then the node's own kind. Visual appearance alone never
 * produces an interactive role.
 */
export function classify(node: IRNode, config: GeneratorConfig): Semantic {
  const candidates: { name: string; source: Semantic['source'] }[] = [];
  if (node.component?.name) candidates.push({ name: node.component.name, source: 'component' });
  candidates.push({ name: node.name, source: 'name' });

  for (const c of candidates) {
    const mapping = matchMapping(c.name, config.mappings);
    if (mapping) return { role: 'container', source: 'mapping', mapping };
  }
  for (const c of candidates) {
    const hit = fromName(c.name, config);
    if (hit) return { ...hit, source: c.source };
  }
  switch (node.kind) {
    case 'text':
      return { role: 'text', source: 'default' };
    case 'image':
      return { role: 'image', source: 'default' };
    case 'path':
    case 'svg':
    case 'boolean':
      return { role: 'graphic', source: 'default' };
    case 'ellipse':
    case 'rectangle':
      return { role: 'shape', source: 'default' };
    default:
      return { role: 'container', source: 'default' };
  }
}

/** True when a board looks interactive but is not named as such (used for suggestions). */
export function looksInteractive(node: IRNode, semantic: Semantic): boolean {
  if (semantic.source !== 'default' || semantic.role !== 'container') return false;
  const visible = node.children.filter((c) => !c.hidden);
  return (
    node.kind === 'board' &&
    visible.length === 1 &&
    visible[0]?.kind === 'text' &&
    node.fills.length > 0 &&
    node.radius.some((r) => r > 0) &&
    node.box.height <= 64
  );
}
