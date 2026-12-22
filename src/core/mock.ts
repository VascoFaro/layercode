/** Deterministic mock values from a contract: no randomness, no clock, no external library. */
import { objectProperties, type Contract, type TypeRef } from './contract';
import { tsString } from './security';

const MAX_DEPTH = 4;

/** Returns a TypeScript expression for the `index`-th (1-based) mock value of a type. */
export function mockExpr(
  contract: Contract,
  type: TypeRef,
  index: number,
  hint = 'value',
  depth = 0,
): string {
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
        : `[${mockExpr(contract, type.items, index, hint, depth + 1)}]`;
    case 'record':
      return depth >= MAX_DEPTH
        ? '{}'
        : `{ sample: ${mockExpr(contract, type.value, index, hint, depth + 1)} }`;
    case 'union':
      return mockExpr(contract, type.options[0] as TypeRef, index, hint, depth);
    case 'ref': {
      const m = contract.models.find((x) => x.name === type.name);
      if (!m || depth >= MAX_DEPTH) return `{} as ${type.name}`;
      return mockExpr(contract, m.type, index, hint, depth + 1);
    }
    case 'object': {
      const props = objectProperties(contract, type) ?? [];
      const parts: string[] = [];
      for (const p of props) {
        if (depth >= MAX_DEPTH && !p.required) continue;
        const key = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(p.name) ? p.name : tsString(p.name);
        const stringHint = p.name;
        const v =
          p.type.kind === 'string' && !p.type.enum && !p.type.format && /^(id|.*Id)$/.test(p.name)
            ? tsString(`${p.name}-${index}`)
            : mockExpr(contract, p.type, index, stringHint, depth + 1);
        parts.push(`${key}: ${v}`);
      }
      return parts.length === 0 ? '{}' : `{ ${parts.join(', ')} }`;
    }
  }
}
