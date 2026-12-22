import { DEFAULT_CONFIG, parseConfig, type GeneratorConfig } from '../src/core/config';
import { importOpenApi } from '../src/core/openapi';

/** A small local OpenAPI document used to exercise contract-driven generation. */
export const BOUND_SPEC = JSON.stringify({
  openapi: '3.0.0',
  paths: {
    '/stock': {
      get: {
        operationId: 'listStock',
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer' } },
          { name: 'status', in: 'query', schema: { type: 'array', items: { type: 'string' } } },
        ],
        responses: {
          '200': {
            content: { 'application/json': { schema: { $ref: '#/components/schemas/StockPage' } } },
          },
        },
      },
      post: {
        operationId: 'createStock',
        requestBody: {
          content: { 'application/json': { schema: { $ref: '#/components/schemas/NewStock' } } },
        },
        responses: {
          '201': {
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Stock' } } },
          },
        },
      },
    },
    '/stock/{stockId}': {
      get: {
        operationId: 'getStock',
        parameters: [{ name: 'stockId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': {
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Stock' } } },
          },
        },
      },
      delete: {
        operationId: 'removeStock',
        parameters: [{ name: 'stockId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '204': { description: 'removed' } },
      },
    },
  },
  components: {
    schemas: {
      NewStock: {
        type: 'object',
        required: ['name'],
        properties: { name: { type: 'string' }, quantity: { type: 'integer' } },
      },
      StockPage: {
        type: 'object',
        required: ['items', 'total'],
        properties: {
          items: { type: 'array', items: { $ref: '#/components/schemas/Stock' } },
          total: { type: 'integer' },
        },
      },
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
