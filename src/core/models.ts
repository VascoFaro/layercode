/** Emits TypeScript model files (readonly interfaces and unions) from a contract. */
import { tsString } from './security';
import { walkRefs, type Contract, type Model, type TypeRef } from './contract';

export interface ModelOptions {
  /** Models that already exist in the project: name → module specifier. */
  imports?: Record<string, string>;
  /** Emit a generic `PageResult<T>` pagination type. */
  pageResult?: boolean;
}

export const MODULE_SPECIFIER = /^(?:@[a-z0-9][\w.-]*\/)?(?:\.{1,2}\/)?[A-Za-z0-9_][\w./-]*$/;

export function isSafeModuleSpecifier(s: string): boolean {
  return (
    s.length <= 120 &&
    MODULE_SPECIFIER.test(s) &&
    !s.includes('..') &&
    !/^[a-z]+:/i.test(s) &&
    !s.includes('//')
  );
}

const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export function propKey(name: string): string {
  return IDENT.test(name) ? name : tsString(name);
}

/** Renders a type expression. Named references render as their model name. */
export function renderType(t: TypeRef): string {
  let s: string;
  switch (t.kind) {
    case 'string':
      s = t.enum && t.enum.length > 0 ? t.enum.map((v) => tsString(v)).join(' | ') : 'string';
      break;
    case 'number':
      s = 'number';
      break;
    case 'boolean':
      s = 'boolean';
      break;
    case 'unknown':
      s = 'unknown';
      break;
    case 'ref':
      s = t.name;
      break;
    case 'array': {
      const inner = renderType(t.items);
      s = /[ |&]/.test(inner) ? `readonly (${inner})[]` : `readonly ${inner}[]`;
      break;
    }
    case 'record':
      s = `Readonly<Record<string, ${renderType(t.value)}>>`;
      break;
    case 'union':
      s = t.options.map((o) => renderType(o)).join(' | ');
      break;
    case 'object':
      s =
        t.properties.length === 0
          ? 'Readonly<Record<string, never>>'
          : `{ ${t.properties
              .map(
                (p) => `readonly ${propKey(p.name)}${p.required ? '' : '?'}: ${renderType(p.type)}`,
              )
              .join('; ')} }`;
      break;
  }
  if (t.nullable && t.kind !== 'unknown') s = /[|]/.test(s) ? `(${s}) | null` : `${s} | null`;
  else if (t.nullable) s = 'unknown';
  return s;
}

function renderModel(m: Model): string[] {
  const out: string[] = [];
  if (m.description)
    out.push(`/** ${m.description.replace(/\*\//g, '* /').replace(/[\r\n]+/g, ' ')} */`);
  if (m.type.kind === 'object' && !m.type.nullable && m.type.properties.length > 0) {
    out.push(`export interface ${m.name} {`);
    for (const p of m.type.properties) {
      if (p.description)
        out.push(`  /** ${p.description.replace(/\*\//g, '* /').replace(/[\r\n]+/g, ' ')} */`);
      out.push(`  readonly ${propKey(p.name)}${p.required ? '' : '?'}: ${renderType(p.type)};`);
    }
    out.push('}');
  } else {
    out.push(`export type ${m.name} = ${renderType(m.type)};`);
  }
  return out;
}

/** Returns the full text of `models.ts`, or null when the contract defines no models. */
export function emitModels(contract: Contract, options: ModelOptions = {}): string | null {
  const imports = options.imports ?? {};
  const mapped = contract.models.filter((m) => imports[m.name] !== undefined);
  const local = contract.models.filter((m) => imports[m.name] === undefined);
  if (local.length === 0 && mapped.length === 0 && !options.pageResult) return null;
  const lines: string[] = [];
  const byModule = new Map<string, string[]>();
  for (const m of mapped) {
    const spec = imports[m.name] as string;
    byModule.set(spec, [...(byModule.get(spec) ?? []), m.name]);
  }
  for (const spec of [...byModule.keys()].sort()) {
    lines.push(
      `import type { ${(byModule.get(spec) as string[]).sort().join(', ')} } from ${tsString(spec)};`,
    );
  }
  if (mapped.length > 0) {
    lines.push(
      '',
      `export type { ${mapped
        .map((m) => m.name)
        .sort()
        .join(', ')} };`,
    );
  }
  if (lines.length > 0) lines.push('');
  const body: string[] = [];
  if (options.pageResult) {
    body.push(
      'export interface PageResult<T> {',
      '  readonly items: readonly T[];',
      '  readonly total: number;',
      '  readonly page: number;',
      '  readonly pageSize: number;',
      '}',
    );
  }
  for (const m of [...local].sort((a, b) => a.name.localeCompare(b.name))) {
    if (body.length > 0) body.push('');
    body.push(...renderModel(m));
  }
  return `${[...lines, ...body].join('\n')}\n`;
}

/** Names of models referenced by a type (used to decide which imports a file needs). */
export function referencedModels(t: TypeRef): string[] {
  const names = new Set<string>();
  walkRefs(t, (n) => names.add(n));
  return [...names].sort();
}
