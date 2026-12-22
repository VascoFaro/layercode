/**
 * Local OpenAPI 3.0/3.1 and Swagger 2.0 import.
 *
 * Only the pasted document is read. Only local "#/" references into the schema
 * collections are followed; external references are never fetched. Circular
 * schemas stay as named references, so no recursion over cycles can occur.
 */
import {
  CONTRACT_LIMITS,
  cmp,
  emptyContract,
  safeMemberName,
  safeTypeName,
  type Contract,
  type HttpMethod,
  type Operation,
  type Parameter,
  type Property,
  type StringFormat,
  type TypeRef,
} from './contract';
import { parseYaml, YAML_LIMITS } from './yaml';

export const OPENAPI_MAX_BYTES = YAML_LIMITS.maxBytes;

export interface OpenApiResult {
  contract: Contract;
  /** Source flavour that was detected. */
  flavour: 'openapi-3.0' | 'openapi-3.1' | 'swagger-2.0';
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

const METHODS: HttpMethod[] = ['get', 'post', 'put', 'patch', 'delete'];
const FORMATS: Record<string, StringFormat> = {
  date: 'date',
  'date-time': 'date-time',
  email: 'email',
  uri: 'uri',
  uuid: 'uuid',
};

export function importOpenApi(source: string): OpenApiResult {
  if (source.length > OPENAPI_MAX_BYTES) throw new Error('OpenAPI document is too large.');
  source = source.replace(/^\uFEFF/, '');
  const trimmed = source.trimStart();
  let doc: unknown;
  try {
    doc = trimmed.startsWith('{') ? JSON.parse(source) : parseYaml(source);
  } catch (e) {
    throw new Error(`Could not parse the document: ${(e as Error).message}`, { cause: e });
  }
  if (!isObj(doc)) throw new Error('The document root must be an object.');
  let flavour: OpenApiResult['flavour'];
  if (typeof doc.openapi === 'string' && /^3\.0\./.test(doc.openapi)) flavour = 'openapi-3.0';
  else if (typeof doc.openapi === 'string' && /^3\.1\./.test(doc.openapi)) flavour = 'openapi-3.1';
  else if (doc.swagger === '2.0') flavour = 'swagger-2.0';
  else throw new Error('Unsupported document: expected OpenAPI 3.0/3.1 or Swagger 2.0.');

  const contract = emptyContract();
  const warn = (m: string): void => {
    if (!contract.warnings.includes(m) && contract.warnings.length < 200) contract.warnings.push(m);
  };
  const schemas: Obj = isObj(doc.components)
    ? isObj(doc.components.schemas)
      ? doc.components.schemas
      : {}
    : isObj(doc.definitions)
      ? doc.definitions
      : {};
  const prefix = flavour === 'swagger-2.0' ? '#/definitions/' : '#/components/schemas/';
  const keys = Object.keys(schemas).sort();
  if (keys.length > CONTRACT_LIMITS.maxModels) {
    warn(`Only the first ${CONTRACT_LIMITS.maxModels} schemas were imported.`);
  }
  const used = keys.slice(0, CONTRACT_LIMITS.maxModels);
  const nameOf = new Map<string, string>();
  const taken = new Set<string>();
  for (const k of used) {
    const n = safeTypeName(k, taken);
    taken.add(n);
    nameOf.set(k, n);
  }

  const resolveRef = (ref: string): string | undefined => {
    if (!ref.startsWith(prefix)) {
      warn(`Reference "${ref.slice(0, 80)}" is not a local schema reference and was ignored.`);
      return undefined;
    }
    const key = ref.slice(prefix.length);
    const n = nameOf.get(key);
    if (!n) warn(`Reference "${key.slice(0, 80)}" points to a missing or skipped schema.`);
    return n;
  };

  // Work budget: shared allOf/$ref fan-out could otherwise multiply into an unbounded walk.
  let budget = 200_000;
  const spend = (): void => {
    if (--budget < 0)
      throw new Error('The document is too complex to import (schema fan-out limit).');
  };

  const convert = (s: unknown, depth: number, seen: Set<string>): TypeRef => {
    spend();
    if (depth > CONTRACT_LIMITS.maxDepth) {
      warn('A schema was nested too deeply and was replaced by "unknown".');
      return { kind: 'unknown' };
    }
    if (!isObj(s)) return { kind: 'unknown' };
    if (typeof s.$ref === 'string') {
      const n = resolveRef(s.$ref);
      return n ? { kind: 'ref', name: n } : { kind: 'unknown' };
    }
    let nullable = s.nullable === true;
    let type = s.type;
    if (Array.isArray(type)) {
      const nonNull = type.filter((t) => t !== 'null');
      if (nonNull.length !== type.length) nullable = true;
      if (nonNull.length > 1) {
        warn('A multi-type schema was reduced to "unknown".');
        return { kind: 'unknown', nullable };
      }
      type = nonNull[0];
    }
    const withNull = (t: TypeRef): TypeRef => (nullable ? { ...t, nullable: true } : t);
    for (const k of ['not', 'discriminator', 'patternProperties'] as const) {
      if (k in s) warn(`Unsupported schema keyword "${k}" was ignored.`);
    }
    if (Array.isArray(s.enum) && (type === 'string' || type === undefined)) {
      const values = s.enum.filter((v): v is string => typeof v === 'string');
      if (values.length === s.enum.length && values.length <= CONTRACT_LIMITS.maxEnumValues) {
        return withNull({ kind: 'string', enum: [...new Set(values)].sort() });
      }
    }
    if (Array.isArray(s.allOf)) {
      const merged = new Map<string, Property>();
      let ok = true;
      for (const part of s.allOf) {
        const flat = flatten(part, depth + 1, seen);
        if (!flat) ok = false;
        else for (const p of flat) merged.set(p.name, p);
      }
      if (ok && isObj(s.properties)) for (const p of props(s, depth, seen)) merged.set(p.name, p);
      if (ok) return withNull({ kind: 'object', properties: [...merged.values()].sort(byName) });
      warn('An allOf composition could not be merged and was reduced to "unknown".');
      return { kind: 'unknown', nullable };
    }
    for (const k of ['oneOf', 'anyOf'] as const) {
      const v = s[k];
      if (Array.isArray(v) && v.length > 0) {
        const options = v.slice(0, 20).map((o) => convert(o, depth + 1, seen));
        const nonNull = options.filter((o) => !(o.kind === 'unknown' && o.nullable));
        if (nonNull.length === 1 && nonNull.length !== options.length)
          return { ...(nonNull[0] as TypeRef), nullable: true };
        return withNull({ kind: 'union', options });
      }
    }
    switch (type) {
      case 'string': {
        const t: TypeRef = { kind: 'string' };
        if (typeof s.format === 'string' && FORMATS[s.format]) t.format = FORMATS[s.format];
        if (typeof s.minLength === 'number') t.minLength = s.minLength;
        if (typeof s.maxLength === 'number') t.maxLength = s.maxLength;
        if (typeof s.pattern === 'string' && s.pattern.length <= 200) t.pattern = s.pattern;
        return withNull(t);
      }
      case 'integer':
      case 'number': {
        const t: TypeRef = { kind: 'number', integer: type === 'integer' };
        if (typeof s.minimum === 'number') t.min = s.minimum;
        if (typeof s.maximum === 'number') t.max = s.maximum;
        return withNull(t);
      }
      case 'boolean':
        return withNull({ kind: 'boolean' });
      case 'array': {
        const t: TypeRef = { kind: 'array', items: convert(s.items, depth + 1, seen) };
        if (typeof s.minItems === 'number') t.minItems = s.minItems;
        if (typeof s.maxItems === 'number') t.maxItems = s.maxItems;
        return withNull(t);
      }
      case 'object':
      case undefined: {
        if (isObj(s.properties))
          return withNull({ kind: 'object', properties: props(s, depth, seen) });
        if (isObj(s.additionalProperties))
          return withNull({
            kind: 'record',
            value: convert(s.additionalProperties, depth + 1, seen),
          });
        if (s.additionalProperties === true || type === 'object')
          return withNull({ kind: 'record', value: { kind: 'unknown' } });
        return { kind: 'unknown', nullable };
      }
      default:
        warn(`Unsupported schema type "${String(type).slice(0, 40)}" was reduced to "unknown".`);
        return { kind: 'unknown', nullable };
    }
  };

  const byName = (a: Property, b: Property): number => cmp(a.name, b.name);

  const props = (s: Obj, depth: number, seen: Set<string>): Property[] => {
    const required = new Set(
      Array.isArray(s.required) ? s.required.filter((r) => typeof r === 'string') : [],
    );
    const all = Object.keys(s.properties as Obj).filter(
      (k) => k !== '__proto__' && k.length <= 120,
    );
    if (all.length > CONTRACT_LIMITS.maxProperties)
      warn(
        `An object had more than ${CONTRACT_LIMITS.maxProperties} properties; the rest were dropped.`,
      );
    return all
      .sort()
      .slice(0, CONTRACT_LIMITS.maxProperties)
      .map((k) => {
        const ps = (s.properties as Obj)[k];
        const p: Property = {
          name: k,
          type: convert(ps, depth + 1, seen),
          required: required.has(k),
          readonly: true,
        };
        if (isObj(ps) && typeof ps.description === 'string')
          p.description = ps.description.slice(0, 200);
        return p;
      });
  };

  /** Resolves an allOf member to a property list; refs are followed once, cycles refused. */
  const flatten = (part: unknown, depth: number, seen: Set<string>): Property[] | undefined => {
    spend();
    if (!isObj(part) || depth > CONTRACT_LIMITS.maxDepth) return undefined;
    if (typeof part.$ref === 'string') {
      if (!part.$ref.startsWith(prefix)) return undefined;
      const key = part.$ref.slice(prefix.length);
      if (seen.has(key) || !isObj(schemas[key])) return undefined;
      const next = new Set(seen).add(key);
      return flatten(schemas[key], depth + 1, next);
    }
    if (Array.isArray(part.allOf)) {
      const merged = new Map<string, Property>();
      for (const p of part.allOf) {
        const f = flatten(p, depth + 1, seen);
        if (!f) return undefined;
        for (const x of f) merged.set(x.name, x);
      }
      return [...merged.values()];
    }
    if (isObj(part.properties)) return props(part, depth, seen);
    return undefined;
  };

  for (const k of used) {
    const t = convert(schemas[k], 0, new Set([k]));
    const model = { name: nameOf.get(k) as string, type: t } as Contract['models'][number];
    const sch = schemas[k];
    if (isObj(sch) && typeof sch.description === 'string')
      model.description = sch.description.slice(0, 200);
    contract.models.push(model);
  }

  // Operations.
  const paths = isObj(doc.paths) ? doc.paths : {};
  const opIds = new Set<string>();
  const sharedParams =
    isObj(doc.components) && isObj(doc.components.parameters) ? doc.components.parameters : {};
  const readParam = (p: unknown): { in: string; param: Parameter; raw: Obj } | undefined => {
    let x = p;
    if (isObj(x) && typeof x.$ref === 'string') {
      const m = /^#\/(?:components\/parameters|parameters)\/(.+)$/.exec(x.$ref);
      const root = m ? (flavour === 'swagger-2.0' ? doc.parameters : sharedParams) : undefined;
      x = isObj(root) && m ? root[m[1] as string] : undefined;
      if (!x) {
        warn('A parameter reference could not be resolved and was ignored.');
        return undefined;
      }
    }
    if (!isObj(x) || typeof x.name !== 'string' || typeof x.in !== 'string') return undefined;
    const schema = flavour === 'swagger-2.0' ? { ...x, in: undefined } : x.schema;
    return {
      in: x.in,
      raw: x,
      param: {
        name: x.name.slice(0, 120),
        type: convert(schema, 0, new Set()),
        required: x.required === true || x.in === 'path',
      },
    };
  };
  const jsonSchemaOf = (content: unknown): unknown => {
    if (!isObj(content)) return undefined;
    const key = Object.keys(content).find((c) => /^application\/(.+\+)?json(;.*)?$/.test(c));
    if (!key) {
      if (Object.keys(content).length > 0)
        warn('A request or response used a non-JSON media type and was ignored.');
      return undefined;
    }
    const m = content[key];
    return isObj(m) ? m.schema : undefined;
  };
  const pathKeys = Object.keys(paths).sort();
  if (pathKeys.length > CONTRACT_LIMITS.maxOperations) warn('Some paths were skipped (too many).');
  for (const path of pathKeys.slice(0, CONTRACT_LIMITS.maxOperations)) {
    const item = paths[path];
    if (!isObj(item) || !path.startsWith('/')) continue;
    if (/[^A-Za-z0-9/_{}.~:@!$&'()*+,;=%-]/.test(path)) {
      warn(`Path "${path.slice(0, 80)}" contains unsupported characters and was skipped.`);
      continue;
    }
    for (const method of METHODS) {
      const op = item[method];
      if (!isObj(op)) continue;
      if (contract.operations.length >= CONTRACT_LIMITS.maxOperations) break;
      const idBase =
        typeof op.operationId === 'string' && op.operationId
          ? op.operationId
          : `${method}${path.replace(/[{}]/g, '')}`;
      let id = safeMemberName(idBase);
      for (let i = 2; opIds.has(id); i++) id = `${safeMemberName(idBase)}${i}`;
      opIds.add(id);
      const pathParams: Parameter[] = [];
      const queryParams: Parameter[] = [];
      let body: TypeRef | undefined;
      const rawParams = [
        ...(Array.isArray(item.parameters) ? item.parameters : []),
        ...(Array.isArray(op.parameters) ? op.parameters : []),
      ];
      // Operation-level parameters override path-level ones with the same name and location.
      const byKey = new Map<string, NonNullable<ReturnType<typeof readParam>>>();
      for (const rp of rawParams) {
        const r = readParam(rp);
        if (r) byKey.set(`${r.in}:${r.param.name}`, r);
      }
      for (const r of byKey.values()) {
        if (flavour === 'swagger-2.0' && r.in === 'body') {
          body = convert(r.raw.schema, 0, new Set());
          continue;
        }
        if (r.in === 'path') pathParams.push(r.param);
        else if (r.in === 'query') queryParams.push(r.param);
        else if (r.in === 'header' || r.in === 'cookie')
          warn(`Parameter "${r.param.name}" (${r.in}) is not part of the generated contract.`);
      }
      if (flavour !== 'swagger-2.0' && isObj(op.requestBody)) {
        const s = jsonSchemaOf(op.requestBody.content);
        if (s) body = convert(s, 0, new Set());
      }
      let response: TypeRef | undefined;
      if (isObj(op.responses)) {
        const code = Object.keys(op.responses)
          .filter((c) => /^2\d\d$/.test(c))
          .sort()[0];
        const r = code ? op.responses[code] : undefined;
        if (isObj(r)) {
          const s = flavour === 'swagger-2.0' ? r.schema : jsonSchemaOf(r.content);
          if (s) response = convert(s, 0, new Set());
        }
      }
      // Path parameters must match the "{name}" segments exactly.
      const segs = [...path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
      if (segs.some((s) => !pathParams.some((p) => p.name === s)))
        warn(`Operation "${id}" has path placeholders without declared parameters.`);
      const operation: Operation = {
        id,
        method,
        path,
        pathParams,
        queryParams: queryParams.sort((a, b) => cmp(a.name, b.name)),
      };
      if (body) operation.body = body;
      if (response) operation.response = response;
      contract.operations.push(operation);
    }
  }
  if (isObj(doc.webhooks) || isObj(doc.callbacks)) warn('Webhooks and callbacks are not imported.');
  return { contract, flavour };
}
