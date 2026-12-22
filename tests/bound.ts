import { DEFAULT_CONFIG, parseConfig, type GeneratorConfig } from '../src/core/config';
import { importOpenApi } from '../src/core/openapi';

/** A small local OpenAPI document used to exercise contract-driven generation. */
export const BOUND_SPEC = JSON.stringify({
  openapi: '3.0.0',
  paths: {},
  components: {
    schemas: {
      Stock: {
        type: 'object',
        required: ['id', 'name'],
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          quantity: { type: 'integer' },
          status: { type: 'string', enum: ['active', 'archived'] },
          supplier: { type: 'object', properties: { city: { type: 'string' } } },
        },
      },
    },
  },
});

/** Bound configuration for the `inventory-list` fixture. */
export function boundConfig(base: GeneratorConfig, patch: Record<string, unknown> = {}) {
  const { contract } = importOpenApi(BOUND_SPEC);
  const r = parseConfig(
    {
      ...base,
      contract,
      bindings: {
        'Inventory row': {
          model: 'Stock',
          trackBy: 'id',
          emit: 'property',
          emitProperty: 'id',
          fields: { quantity: 'quantity' },
        },
      },
      ...patch,
    },
    base,
  );
  if (r.errors.length > 0) throw new Error(r.errors.join('; '));
  return r.config;
}

export { DEFAULT_CONFIG };
