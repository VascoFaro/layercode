/**
 * Interaction settings: which generated behaviour is wanted, validated like every other part of
 * the configuration. Nothing here is executable; every value is data checked against a fixed
 * shape, and names are later matched against what the design and the data contract define.
 */

export type InteractionMode = 'presentation' | 'events' | 'functional';
export type FilterKind = 'select' | 'boolean' | 'range' | 'date-range';

export interface FilterSetting {
  /** Row field (unbound lists) or top-level model property (bound lists). */
  property: string;
  kind: FilterKind;
  /** Visible label; derived from the property when empty. */
  label: string;
}

export interface CollectionSettings {
  /** Searchable fields; empty means every text field. */
  search: string[];
  /** Sortable fields; empty means every primitive field. */
  sort: string[];
  filters: FilterSetting[];
  selection: 'single' | 'multiple';
  /** Page sizes offered; the first is the initial size. */
  pageSizes: number[];
}

export interface FieldRules {
  required?: boolean;
  email?: boolean;
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
}

export interface InteractionSettings {
  mode: InteractionMode;
  /** Interaction id → on/off. Interactions not listed use their default. */
  toggles: Record<string, boolean>;
  /** Row layer name → collection settings. */
  collections: Record<string, Partial<CollectionSettings>>;
  /** Dropdown layer name → option labels used by the functional example. */
  options: Record<string, string[]>;
  /** Form control key → validation rules. */
  validation: Record<string, FieldRules>;
  /** Delay applied by debounced search inputs, in milliseconds. */
  debounceMs: number;
  /** Toasts close by themselves after this many milliseconds; 0 keeps them until dismissed. */
  toastMs: number;
}

export const DEFAULT_PAGE_SIZES: readonly number[] = [5, 10, 25];

export const DEFAULT_INTERACTIONS: InteractionSettings = {
  mode: 'presentation',
  toggles: {},
  collections: {},
  options: {},
  validation: {},
  debounceMs: 300,
  toastMs: 0,
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Keys that would reach the prototype of the settings objects. */
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ID_RE = /^[a-z][a-z0-9-]*(?::[a-z0-9][a-z0-9-]*){1,4}$/;
const FIELD_RE = /^[a-z][A-Za-z0-9]{0,39}$/;
const KNOWN = new Set([
  'mode',
  'toggles',
  'collections',
  'options',
  'validation',
  'debounceMs',
  'toastMs',
]);

function plainText(v: unknown, max: number): v is string {
  if (typeof v !== 'string' || v.trim() === '' || v.length > max) return false;
  for (let i = 0; i < v.length; i += 1) if (v.charCodeAt(i) < 32) return false;
  return true;
}

function intIn(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
}

function fieldList(v: unknown, at: string, errors: string[]): string[] {
  if (v === undefined) return [];
  if (
    !Array.isArray(v) ||
    v.length > 40 ||
    !v.every((x) => typeof x === 'string' && FIELD_RE.test(x))
  ) {
    errors.push(`${at} must be a list of up to 40 camelCase field names.`);
    return [];
  }
  return [...new Set(v as string[])];
}

function parseCollection(
  key: string,
  raw: unknown,
  errors: string[],
): Partial<CollectionSettings> | null {
  const at = `interactions.collections["${key.slice(0, 40)}"]`;
  if (!isObj(raw)) {
    errors.push(`${at} must be an object.`);
    return null;
  }
  const out: Partial<CollectionSettings> = {};
  for (const k of Object.keys(raw))
    if (!['search', 'sort', 'filters', 'selection', 'pageSizes'].includes(k))
      errors.push(`${at}.${k.slice(0, 40)} is not a known setting.`);
  if (raw['search'] !== undefined) out.search = fieldList(raw['search'], `${at}.search`, errors);
  if (raw['sort'] !== undefined) out.sort = fieldList(raw['sort'], `${at}.sort`, errors);
  if (raw['selection'] !== undefined) {
    if (raw['selection'] === 'single' || raw['selection'] === 'multiple')
      out.selection = raw['selection'];
    else errors.push(`${at}.selection must be "single" or "multiple".`);
  }
  if (raw['pageSizes'] !== undefined) {
    const v = raw['pageSizes'];
    if (Array.isArray(v) && v.length > 0 && v.length <= 6 && v.every((n) => intIn(n, 1, 500)))
      out.pageSizes = [...new Set(v as number[])];
    else errors.push(`${at}.pageSizes must be 1-6 whole numbers between 1 and 500.`);
  }
  if (raw['filters'] !== undefined) {
    const v = raw['filters'];
    if (!Array.isArray(v) || v.length > 12) {
      errors.push(`${at}.filters must be a list of up to 12 filters.`);
    } else {
      const filters: FilterSetting[] = [];
      v.forEach((f: unknown, i) => {
        const fat = `${at}.filters[${i}]`;
        if (!isObj(f) || typeof f['property'] !== 'string' || !FIELD_RE.test(f['property'])) {
          errors.push(`${fat}.property must be a camelCase field name.`);
          return;
        }
        const kind = f['kind'];
        if (kind !== 'select' && kind !== 'boolean' && kind !== 'range' && kind !== 'date-range') {
          errors.push(`${fat}.kind must be "select", "boolean", "range" or "date-range".`);
          return;
        }
        const label = f['label'];
        if (label !== undefined && !plainText(label, 60)) {
          errors.push(`${fat}.label must be 1-60 characters of plain text.`);
          return;
        }
        if (filters.some((x) => x.property === f['property'])) {
          errors.push(`${fat} repeats the property "${f['property']}".`);
          return;
        }
        filters.push({
          property: f['property'],
          kind,
          label: typeof label === 'string' ? label : '',
        });
      });
      out.filters = filters;
    }
  }
  return out;
}

function parseRules(key: string, raw: unknown, errors: string[]): FieldRules | null {
  const at = `interactions.validation.${key.slice(0, 40)}`;
  if (!FIELD_RE.test(key)) {
    errors.push(`${at}: the key must be a camelCase form control name.`);
    return null;
  }
  if (!isObj(raw)) {
    errors.push(`${at} must be an object.`);
    return null;
  }
  const out: FieldRules = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k === 'required' || k === 'email') {
      if (typeof v === 'boolean') out[k] = v;
      else errors.push(`${at}.${k} must be a boolean.`);
    } else if (k === 'minLength' || k === 'maxLength') {
      if (intIn(v, 0, 10000)) out[k] = v;
      else errors.push(`${at}.${k} must be a whole number between 0 and 10000.`);
    } else if (k === 'min' || k === 'max') {
      if (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e12) out[k] = v;
      else errors.push(`${at}.${k} must be a finite number.`);
    } else errors.push(`${at}.${k.slice(0, 40)} is not a known rule.`);
  }
  if (out.minLength !== undefined && out.maxLength !== undefined && out.minLength > out.maxLength)
    errors.push(`${at}: minLength is greater than maxLength.`);
  if (out.min !== undefined && out.max !== undefined && out.min > out.max)
    errors.push(`${at}: min is greater than max.`);
  return out;
}

/** Validates untrusted interaction settings; invalid parts produce errors and are dropped. */
export function parseInteractions(
  raw: unknown,
  base: InteractionSettings,
  errors: string[],
): InteractionSettings {
  if (raw === undefined) return base;
  if (!isObj(raw)) {
    errors.push('"interactions" must be an object.');
    return base;
  }
  for (const k of Object.keys(raw))
    if (!KNOWN.has(k)) errors.push(`interactions.${k.slice(0, 40)} is not a known setting.`);
  const out: InteractionSettings = {
    ...base,
    toggles: { ...base.toggles },
    collections: { ...base.collections },
    options: { ...base.options },
    validation: { ...base.validation },
  };
  const mode = raw['mode'];
  if (mode !== undefined) {
    if (mode === 'presentation' || mode === 'events' || mode === 'functional') out.mode = mode;
    else errors.push('interactions.mode must be "presentation", "events" or "functional".');
  }
  if (raw['toggles'] !== undefined) {
    const t = raw['toggles'];
    if (!isObj(t) || Object.keys(t).length > 500)
      errors.push('interactions.toggles must be an object with up to 500 entries.');
    else {
      out.toggles = {};
      for (const [k, v] of Object.entries(t)) {
        if (!ID_RE.test(k) || k.length > 160 || typeof v !== 'boolean')
          errors.push(
            `interactions.toggles.${k.slice(0, 60)} must map an interaction id to true or false.`,
          );
        else out.toggles[k] = v;
      }
    }
  }
  if (raw['collections'] !== undefined) {
    const c = raw['collections'];
    if (!isObj(c) || Object.keys(c).length > 50)
      errors.push('interactions.collections must be an object with up to 50 entries.');
    else {
      out.collections = {};
      for (const [k, v] of Object.entries(c)) {
        if (k.length === 0 || k.length > 120 || UNSAFE_KEYS.has(k)) {
          errors.push('interactions.collections keys must be 1-120 character layer names.');
          continue;
        }
        const parsed = parseCollection(k, v, errors);
        if (parsed) out.collections[k] = parsed;
      }
    }
  }
  if (raw['options'] !== undefined) {
    const o = raw['options'];
    if (!isObj(o) || Object.keys(o).length > 50)
      errors.push('interactions.options must be an object with up to 50 entries.');
    else {
      out.options = {};
      for (const [k, v] of Object.entries(o)) {
        if (
          k.length === 0 ||
          k.length > 120 ||
          UNSAFE_KEYS.has(k) ||
          !Array.isArray(v) ||
          v.length === 0 ||
          v.length > 100 ||
          !v.every((x) => plainText(x, 80))
        )
          errors.push(
            `interactions.options["${k.slice(0, 40)}"] must be a list of 1-100 plain-text labels.`,
          );
        else out.options[k] = [...new Set(v as string[])];
      }
    }
  }
  if (raw['validation'] !== undefined) {
    const v = raw['validation'];
    if (!isObj(v) || Object.keys(v).length > 100)
      errors.push('interactions.validation must be an object with up to 100 entries.');
    else {
      out.validation = {};
      for (const [k, rules] of Object.entries(v)) {
        if (UNSAFE_KEYS.has(k)) {
          errors.push(`interactions.validation["${k}"] is not a usable form control name.`);
          continue;
        }
        const parsed = parseRules(k, rules, errors);
        if (parsed) out.validation[k] = parsed;
      }
    }
  }
  if (raw['debounceMs'] !== undefined) {
    if (intIn(raw['debounceMs'], 0, 5000)) out.debounceMs = raw['debounceMs'];
    else errors.push('interactions.debounceMs must be a whole number between 0 and 5000.');
  }
  if (raw['toastMs'] !== undefined) {
    if (intIn(raw['toastMs'], 0, 60000)) out.toastMs = raw['toastMs'];
    else errors.push('interactions.toastMs must be a whole number between 0 and 60000.');
  }
  return out;
}
