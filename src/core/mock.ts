/** Deterministic mock values from a contract: no randomness, no clock, no external library. */
import { objectProperties, type Contract, type TypeRef } from './contract';
import { tsString } from './security';

const MAX_DEPTH = 3;
/** Upper bound on generated value nodes per expression; beyond it values degrade to typed stubs. */
const MAX_NODES = 400;

/** Returns a TypeScript expression for the `index`-th (1-based) mock value of a type. */
export function mockExpr(
  contract: Contract,
  type: TypeRef,
  index: number,
  hint = 'value',
  depth = 0,
): string {
  return mockInner(contract, type, index, hint, depth, { n: 0 });
}

function mockInner(
  contract: Contract,
  type: TypeRef,
  index: number,
  hint: string,
  depth: number,
  budget: { n: number },
): string {
  budget.n += 1;
  if (budget.n > MAX_NODES) return 'undefined as never';
  const day = String(((index - 1) % 28) + 1).padStart(2, '0');
  switch (type.kind) {
    case 'string': {
      if (type.enum && type.enum.length > 0)
        return tsString(type.enum[(index - 1) % type.enum.length] as string);
      switch (type.format) {
        case 'date':
          return tsString(`2024-01-${day}`);
        case 'date-time':
          return tsString(`2024-01-${day}T00:00:00.000Z`);
        case 'email':
          return tsString(`user${index}@example.com`);
        case 'uuid':
          return tsString(`00000000-0000-4000-8000-${String(index).padStart(12, '0')}`);
        case 'uri':
          return tsString(`/resource/${index}`);
        default:
          return tsString(`${hint} ${index}`);
      }
    }
    case 'number':
      return type.integer ? String(index) : `${index}.5`;
    case 'boolean':
      return index % 2 === 1 ? 'true' : 'false';
    case 'unknown':
      return 'null';
    case 'array':
      return depth >= MAX_DEPTH
        ? '[]'
        : `[${mockInner(contract, type.items, index, hint, depth + 1, budget)}]`;
    case 'record':
      return depth >= MAX_DEPTH
        ? '{}'
        : `{ sample: ${mockInner(contract, type.value, index, hint, depth + 1, budget)} }`;
    case 'union':
      return mockInner(contract, type.options[0] as TypeRef, index, hint, depth, budget);
    case 'ref': {
      const m = contract.models.find((x) => x.name === type.name);
      if (!m || depth >= MAX_DEPTH) return `{} as ${type.name}`;
      return mockInner(contract, m.type, index, hint, depth + 1, budget);
    }
    case 'object': {
      const props = objectProperties(contract, type) ?? [];
      const parts: string[] = [];
      for (const p of props) {
        if ((depth >= MAX_DEPTH - 1 && !p.required) || parts.length >= 25) continue;
        const key = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(p.name) ? p.name : tsString(p.name);
        const stringHint = p.name;
        const v =
          p.type.kind === 'string' && !p.type.enum && !p.type.format && /^(id|.*Id)$/.test(p.name)
            ? tsString(`${p.name}-${index}`)
            : mockInner(contract, p.type, index, stringHint, depth + 1, budget);
        parts.push(`${key}: ${v}`);
      }
      return parts.length === 0 ? '{}' : `{ ${parts.join(', ')} }`;
    }
  }
}
