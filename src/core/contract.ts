/**
 * Framework-independent data contract model.
 *
 * A contract describes models (named types) and optionally operations. It can be
 * built by hand, from a local JSON Schema / OpenAPI document, or inferred from a
 * sample JSON value. Everything here is pure and deterministic.
 */
import { isReservedIdentifier, pascalCase, camelCase } from './security';
import { GENERATED_SYMBOLS } from './config';

export type StringFormat = 'date' | 'date-time' | 'id' | 'email' | 'uri' | 'uuid';

const STRING_FORMATS: ReadonlySet<string> = new Set([
  'date',
  'date-time',
  'id',
  'email',
  'uri',
  'uuid',
]);

export type TypeRef = (
  | {
      kind: 'string';
      format?: StringFormat;
      enum?: string[];
      minLength?: number;
      maxLength?: number;
      pattern?: string;
    }
  | { kind: 'number'; integer?: boolean; min?: number; max?: number }
  | { kind: 'boolean' }
  | { kind: 'array'; items: TypeRef; minItems?: number; maxItems?: number }
  | { kind: 'object'; properties: Property[] }
  | { kind: 'record'; value: TypeRef }
  | { kind: 'union'; options: TypeRef[] }
  | { kind: 'ref'; name: string }
  | { kind: 'unknown' }
) & { nullable?: boolean };

export interface Property {
  name: string;
  type: TypeRef;
  required: boolean;
  readonly: boolean;
  description?: string;
}

export interface Model {
  name: string;
  type: TypeRef;
  description?: string;
}

export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

export interface Parameter {
  name: string;
  type: TypeRef;
  required: boolean;
}

export interface Operation {
  id: string;
  method: HttpMethod;
  path: string;
  pathParams: Parameter[];
  queryParams: Parameter[];
  body?: TypeRef;
  response?: TypeRef;
}

export interface Contract {
  version: 1;
  models: Model[];
  operations: Operation[];
  /** Assumptions and unsupported constructs found while building the contract. */
  warnings: string[];
}

export const CONTRACT_LIMITS = {
  maxModels: 500,
  maxProperties: 200,
  maxOperations: 500,
  maxDepth: 32,
  maxEnumValues: 200,
} as const;

export function emptyContract(): Contract {
  return { version: 1, models: [], operations: [], warnings: [] };
}

/** Makes a safe, unique PascalCase type name that cannot shadow generated symbols. */
export function safeTypeName(raw: string, taken: ReadonlySet<string>): string {
  let name = pascalCase(raw) || 'Model';
  if (/^[0-9]/.test(name)) name = `Model${name}`;
  if (isReservedIdentifier(name) || GENERATED_SYMBOLS.has(name) || RESERVED_TYPES.has(name)) {
    name = `${name}Model`;
  }
  let candidate = name;
  let i = 2;
  while (taken.has(candidate)) candidate = `${name}${i++}`;
  return candidate;
}

const RESERVED_TYPES = new Set([
  'Array',
  'Date',
  'Map',
  'Object',
  'Promise',
  'Readonly',
  'Record',
  'Set',
  'String',
  'Number',
  'Boolean',
  'Observable',
  'PageResult',
  'Partial',
  'Required',
  'Function',
  'Error',
]);

/** Deterministic string comparison (no locale dependence). */
export const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Members a generated service defines itself; operations may not reuse them. */
export const SERVICE_MEMBERS: ReadonlySet<string> = new Set([
  'http',
  'baseUrl',
  'constructor',
  'params',
  'query',
  'body',
]);

/** Safe camelCase member name for an operation or parameter. */
export function safeMemberName(raw: string): string {
  let n = camelCase(raw) || 'value';
  if (/^[0-9]/.test(n)) n = `v${n}`;
  if (isReservedIdentifier(n) || SERVICE_MEMBERS.has(n)) n = `${n}Value`;
  return n;
}

function validateType(t: unknown, depth: number, path: string, errors: string[]): void {
  if (depth > CONTRACT_LIMITS.maxDepth) {
    errors.push(`${path}: nesting is too deep`);
    return;
  }
  if (typeof t !== 'object' || t === null) {
    errors.push(`${path}: type must be an object`);
    return;
  }
  const o = t as Record<string, unknown>;
  if (o.nullable !== undefined && typeof o.nullable !== 'boolean')
    errors.push(`${path}: nullable must be a boolean`);
  switch (o.kind) {
    case 'string':
      if (o.enum !== undefined) {
        if (
          !Array.isArray(o.enum) ||
          o.enum.length > CONTRACT_LIMITS.maxEnumValues ||
          o.enum.some((v) => typeof v !== 'string' || v.length > 120)
        )
          errors.push(`${path}: enum must be a list of short strings`);
      }
      if (o.format !== undefined && !STRING_FORMATS.has(o.format as string))
        errors.push(`${path}: unknown string format`);
      return;
    case 'number':
    case 'boolean':
    case 'unknown':
      return;
    case 'array':
      validateType(o.items, depth + 1, `${path}.items`, errors);
      return;
    case 'record':
      validateType(o.value, depth + 1, `${path}.value`, errors);
      return;
    case 'ref':
      if (typeof o.name !== 'string' || o.name.length === 0)
        errors.push(`${path}: ref needs a name`);
      return;
    case 'union':
      if (!Array.isArray(o.options) || o.options.length === 0)
        errors.push(`${path}: union needs options`);
      else o.options.forEach((x, i) => validateType(x, depth + 1, `${path}.options[${i}]`, errors));
      return;
    case 'object': {
      if (!Array.isArray(o.properties)) {
        errors.push(`${path}: object needs properties`);
        return;
      }
      if (o.properties.length > CONTRACT_LIMITS.maxProperties)
        errors.push(`${path}: too many properties`);
      o.properties.forEach((p, i) => {
        const q = p as Record<string, unknown> | null;
        if (!q || typeof q.name !== 'string' || q.name.length === 0 || q.name.length > 120)
          errors.push(`${path}.properties[${i}]: invalid name`);
        else {
          if (q.description !== undefined && typeof q.description !== 'string')
            errors.push(`${path}.${q.name}: description must be a string`);
          if (typeof q.required !== 'boolean' || typeof q.readonly !== 'boolean')
            errors.push(`${path}.${q.name}: required and readonly must be booleans`);
          validateType(q.type, depth + 1, `${path}.${q.name}`, errors);
        }
      });
      return;
    }
    default:
      errors.push(`${path}: unknown type kind`);
  }
}

/** Validates a contract produced by any source. Returns human-readable errors. */
export function validateContract(c: Contract): string[] {
  const errors: string[] = [];
  if (c.version !== 1) errors.push('Unsupported contract version.');
  if (c.models.length > CONTRACT_LIMITS.maxModels) errors.push('Too many models.');
  if (c.operations.length > CONTRACT_LIMITS.maxOperations) errors.push('Too many operations.');
  const names = new Set<string>();
  for (const m of c.models) {
    if (
      !/^[A-Z][A-Za-z0-9]*$/.test(m.name) ||
      RESERVED_TYPES.has(m.name) ||
      GENERATED_SYMBOLS.has(m.name)
    )
      errors.push(`Model "${m.name}" has an invalid type name.`);
    if (names.has(m.name)) errors.push(`Model "${m.name}" is defined twice.`);
    names.add(m.name);
    validateType(m.type, 0, m.name, errors);
  }
  const check = (t: TypeRef | undefined, where: string): void => {
    if (!t) return;
    walkRefs(t, (n) => {
      if (!names.has(n)) errors.push(`${where} references unknown model "${n}".`);
    });
  };
  for (const m of c.models) check(m.type, m.name);
  const ops = new Set<string>();
  for (const op of c.operations) {
    if (ops.has(op.id)) errors.push(`Operation "${op.id}" is defined twice.`);
    ops.add(op.id);
    if (
      !/^[a-z][A-Za-z0-9]*$/.test(op.id) ||
      SERVICE_MEMBERS.has(op.id) ||
      isReservedIdentifier(op.id)
    )
      errors.push(`Operation "${op.id}" has an invalid id.`);
    validateOpTypes(op, errors);
    if (!op.path.startsWith('/')) errors.push(`Operation "${op.id}" path must start with "/".`);
    check(op.body, op.id);
    check(op.response, op.id);
    for (const p of [...op.pathParams, ...op.queryParams]) check(p.type, op.id);
  }
  return errors;
}

function validateOpTypes(op: Operation, errors: string[]): void {
  for (const [label, t] of [
    ['body', op.body],
    ['response', op.response],
  ] as const)
    if (t) validateType(t, 0, `${op.id}.${label}`, errors);
  for (const p of [...op.pathParams, ...op.queryParams]) {
    if (typeof p.name !== 'string' || p.name.length === 0 || p.name.length > 120)
      errors.push(`${op.id}: invalid parameter name`);
    validateType(p.type, 0, `${op.id}.${String(p.name)}`, errors);
  }
}

export function walkRefs(t: TypeRef, visit: (name: string) => void): void {
  switch (t.kind) {
    case 'ref':
      visit(t.name);
      return;
    case 'array':
      walkRefs(t.items, visit);
      return;
    case 'record':
      walkRefs(t.value, visit);
      return;
    case 'union':
      t.options.forEach((o) => walkRefs(o, visit));
      return;
    case 'object':
      t.properties.forEach((p) => walkRefs(p.type, visit));
      return;
    default:
      return;
  }
}

const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Infers a contract from a sample JSON value. The sample is never trusted to be
 * representative, so every inferred model carries an assumption warning.
 */
export function inferFromSample(sample: unknown, rootName: string): Contract {
  const contract = emptyContract();
  const taken = new Set<string>();
  const root = safeTypeName(rootName, taken);
  taken.add(root);
  contract.warnings.push(
    `Model "${root}" was inferred from one sample: optional fields, nullability and enums are assumptions.`,
  );
  const infer = (v: unknown, hint: string, depth: number): TypeRef => {
    if (depth > CONTRACT_LIMITS.maxDepth) return { kind: 'unknown' };
    if (v === null) return { kind: 'unknown', nullable: true };
    if (typeof v === 'string') {
      if (DATE_TIME.test(v)) return { kind: 'string', format: 'date-time' };
      if (DATE.test(v)) return { kind: 'string', format: 'date' };
      return { kind: 'string' };
    }
    if (typeof v === 'number') return { kind: 'number', integer: Number.isInteger(v) };
    if (typeof v === 'boolean') return { kind: 'boolean' };
    if (Array.isArray(v)) {
      if (v.length === 0) {
        contract.warnings.push(`"${hint}" is an empty array: the item type is unknown.`);
        return { kind: 'array', items: { kind: 'unknown' } };
      }
      return { kind: 'array', items: infer(v[0], singular(hint), depth + 1) };
    }
    if (typeof v === 'object') {
      const props: Property[] = Object.keys(v as object)
        .sort()
        .slice(0, CONTRACT_LIMITS.maxProperties)
        .filter((k) => k !== '__proto__')
        .map((k) => ({
          name: k,
          type: infer((v as Record<string, unknown>)[k], k, depth + 1),
          required: true,
          readonly: true,
        }));
      if (depth === 0) return { kind: 'object', properties: props };
      if (contract.models.length >= CONTRACT_LIMITS.maxModels) return { kind: 'unknown' };
      const name = safeTypeName(hint, taken);
      taken.add(name);
      contract.models.push({ name, type: { kind: 'object', properties: props } });
      return { kind: 'ref', name };
    }
    return { kind: 'unknown' };
  };
  const top = Array.isArray(sample) ? sample[0] : sample;
  const type = infer(top, root, 0);
  contract.models.unshift({ name: root, type });
  contract.models.sort((a, b) => cmp(a.name, b.name));
  return contract;
}

function singular(name: string): string {
  return name.length > 3 && name.endsWith('s') ? name.slice(0, -1) : `${name}Item`;
}

const isRec = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Validates an untrusted contract value (e.g. from imported settings). */
export function parseContract(raw: unknown): { contract: Contract; errors: string[] } {
  const bad = (m: string): { contract: Contract; errors: string[] } => ({
    contract: emptyContract(),
    errors: [m],
  });
  if (!isRec(raw)) return bad('"contract" must be an object.');
  if (raw.version !== 1) return bad('"contract.version" must be 1.');
  if (!Array.isArray(raw.models) || !Array.isArray(raw.operations) || !Array.isArray(raw.warnings))
    return bad('"contract" needs models, operations and warnings arrays.');
  if (raw.models.length > CONTRACT_LIMITS.maxModels) return bad('Too many models.');
  if (raw.operations.length > CONTRACT_LIMITS.maxOperations) return bad('Too many operations.');
  const models: Model[] = [];
  for (const m of raw.models) {
    if (!isRec(m) || typeof m.name !== 'string' || !isRec(m.type))
      return bad('Invalid model entry.');
    models.push({
      name: m.name,
      type: m.type as unknown as TypeRef,
      ...(typeof m.description === 'string' ? { description: m.description.slice(0, 200) } : {}),
    });
  }
  const operations: Operation[] = [];
  const param = (p: unknown): Parameter | null =>
    isRec(p) && typeof p.name === 'string' && p.name.length <= 120 && isRec(p.type)
      ? { name: p.name, type: p.type as unknown as TypeRef, required: p.required === true }
      : null;
  for (const o of raw.operations) {
    if (
      !isRec(o) ||
      typeof o.id !== 'string' ||
      typeof o.path !== 'string' ||
      !['get', 'post', 'put', 'patch', 'delete'].includes(o.method as string) ||
      !Array.isArray(o.pathParams) ||
      !Array.isArray(o.queryParams)
    )
      return bad('Invalid operation entry.');
    const pp = o.pathParams.map(param);
    const qp = o.queryParams.map(param);
    if (pp.includes(null) || qp.includes(null)) return bad('Invalid operation parameter.');
    if (
      (o.body !== undefined && !isRec(o.body)) ||
      (o.response !== undefined && !isRec(o.response))
    )
      return bad('Invalid operation body or response.');
    operations.push({
      id: o.id,
      method: o.method as HttpMethod,
      path: o.path,
      pathParams: pp as Parameter[],
      queryParams: qp as Parameter[],
      ...(o.body ? { body: o.body as unknown as TypeRef } : {}),
      ...(o.response ? { response: o.response as unknown as TypeRef } : {}),
    });
  }
  const contract: Contract = {
    version: 1,
    models,
    operations,
    warnings: raw.warnings.filter((w): w is string => typeof w === 'string').slice(0, 200),
  };
  const errors = validateContract(contract);
  return errors.length > 0 ? { contract: emptyContract(), errors } : { contract, errors: [] };
}

/** Resolves a model's object properties (following one level of alias refs). */
export function objectProperties(contract: Contract, type: TypeRef): Property[] | null {
  let t = type;
  for (let i = 0; i < 8; i++) {
    if (t.kind === 'object') return t.properties;
    if (t.kind !== 'ref') return null;
    const name = t.name;
    const m = contract.models.find((x) => x.name === name);
    if (!m) return null;
    t = m.type;
  }
  return null;
}

export interface ResolvedPath {
  /** Template-safe expression suffix such as `address?.city`. */
  expr: string;
  type: TypeRef;
  /** True when any segment is optional or nullable. */
  maybeMissing: boolean;
}

/**
 * Resolves a controlled property path ("address.city") against a model. Only identifier
 * segments are accepted; no indexing, calls or arbitrary expressions exist.
 */
export function resolvePropertyPath(
  contract: Contract,
  model: string,
  path: string,
): ResolvedPath | null {
  if (!/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*){0,5}$/.test(path)) return null;
  let current: TypeRef = { kind: 'ref', name: model };
  let expr = '';
  let maybe = false;
  for (const seg of path.split('.')) {
    const props = objectProperties(contract, current);
    const p = props?.find((x) => x.name === seg);
    if (!p) return null;
    expr += `${expr === '' ? '' : maybe ? '?.' : '.'}${seg}`;
    if (!p.required || p.type.nullable) maybe = true;
    current = p.type;
  }
  return { expr, type: current, maybeMissing: maybe };
}
