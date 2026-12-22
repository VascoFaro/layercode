import { describe, expect, it } from 'vitest';
import { IR_LIMITS, IR_VERSION } from '../src/core/ir';
import { serializeDocument, validateDocument } from '../src/core/validate';
import { doc, node, text } from './builders';

describe('validateDocument', () => {
  it('accepts a well-formed document and preserves content', () => {
    const d = doc(node('Root', 'board', { fill: '#ABCDEF' }, [text('T', 'Hello')]));
    const r = validateDocument(JSON.parse(JSON.stringify(d)));
    expect(r.errors).toEqual([]);
    expect(r.document?.root.children[0]?.text?.characters).toBe('Hello');
    expect(r.document?.root.fills[0]?.color).toBe('#abcdef');
  });
  it('rejects wrong versions and non-objects', () => {
    expect(validateDocument(null).document).toBeNull();
    expect(validateDocument({ version: 99, root: {} }).errors[0]).toMatch(/version/);
    expect(validateDocument({ version: IR_VERSION }).document).toBeNull();
  });
  it('drops unsafe values and clamps numbers', () => {
    const r = validateDocument({
      version: IR_VERSION,
      root: {
        id: 'a\u0000b',
        name: 'x'.repeat(500),
        kind: 'weird',
        box: { x: 1e12, y: -1e12, width: -5, height: Infinity },
        opacity: 7,
        fills: [{ color: 'red; background:url(//x)' }, { color: '#fff', opacity: 3 }, 'x', null],
        strokes: [{ color: '#000', width: 1e9, style: 'bogus' }],
        shadows: [{ color: 'javascript:1' }],
        radius: [1, 'x'],
        layout: { kind: 'flex', direction: 'sideways', padding: { top: 1e9 } },
        tokens: { fill: 'brand', 'bad key!': 'x' },
        __proto__: { polluted: true },
        children: [],
      },
    });
    const n = r.document?.root;
    expect(n?.kind).toBe('unknown');
    expect(n?.name).toHaveLength(IR_LIMITS.maxNameLength);
    expect(n?.id).toBe('ab');
    expect(n?.box).toEqual({ x: 1_000_000, y: -1_000_000, width: 0, height: 0 });
    expect(n?.opacity).toBe(1);
    expect(n?.fills).toEqual([{ color: '#fff', opacity: 1 }]);
    expect(n?.strokes[0]?.width).toBe(1000);
    expect(n?.strokes[0]?.style).toBe('solid');
    expect(n?.shadows).toEqual([]);
    expect(n?.radius).toEqual([1, 0, 0, 0]);
    expect(n?.layout?.direction).toBe('row');
    expect(n?.layout?.padding.top).toBe(10000);
    expect(n?.tokens).toEqual({ fill: 'brand' });
    expect((n as unknown as Record<string, unknown>)['polluted']).toBeUndefined();
  });
  it('enforces node count and depth limits', () => {
    const wide = {
      version: IR_VERSION,
      root: {
        kind: 'board',
        children: Array.from({ length: IR_LIMITS.maxNodes + 50 }, () => ({ kind: 'board' })),
      },
    };
    const r = validateDocument(wide);
    expect(r.document?.truncatedNodes).toBeGreaterThan(0);
    let deep: Record<string, unknown> = { kind: 'board' };
    for (let i = 0; i < IR_LIMITS.maxDepth + 10; i += 1) deep = { kind: 'board', children: [deep] };
    expect(
      validateDocument({ version: IR_VERSION, root: deep }).document?.truncatedNodes,
    ).toBeGreaterThan(0);
  });
  it('validates gradients, text, child layout and components', () => {
    const r = validateDocument({
      version: IR_VERSION,
      rootIsScreen: true,
      root: {
        kind: 'text',
        fills: [
          {
            gradient: {
              type: 'radial',
              start: { x: 0, y: 0 },
              end: { x: 1, y: 1 },
              stops: [{ color: '#000', offset: 0 }, { color: '#fff', offset: 1 }, { color: 'bad' }],
            },
          },
        ],
        text: {
          characters: 'a\u202eb',
          grow: 'fixed',
          typography: {
            family: 'X',
            size: 12,
            weight: 700,
            italic: true,
            align: 'center',
            lineHeight: 1.4,
            letterSpacing: 1,
            transform: 'uppercase',
            decoration: 'underline',
            mixed: true,
          },
        },
        childLayout: {
          absolute: true,
          horizontalSizing: 'fill',
          margin: { top: 2 },
          minWidth: 5,
          cell: { row: 2 },
        },
        component: { name: 'Button/Primary', isInstance: true },
        selfSizing: { horizontal: 'auto', vertical: 'auto' },
        layout: {
          kind: 'grid',
          rows: [{ type: 'fixed', value: 10 }, { type: 'x' }],
          columns: [{ type: 'flex', value: 1 }],
        },
      },
    });
    const n = r.document?.root;
    expect(r.document?.rootIsScreen).toBe(true);
    expect(n?.fills[0]?.gradient?.stops).toHaveLength(2);
    expect(n?.text?.characters).toBe('ab');
    expect(n?.text?.typography).toMatchObject({
      transform: 'uppercase',
      decoration: 'underline',
      mixed: true,
    });
    expect(n?.childLayout).toMatchObject({
      absolute: true,
      horizontalSizing: 'fill',
      cell: { row: 2, column: 1 },
    });
    expect(n?.component).toEqual({ name: 'Button/Primary', isInstance: true, isMain: false });
    expect(n?.layout?.rows?.[1]).toEqual({ type: 'auto', value: null });
  });
  it('serialises deterministically regardless of key order', () => {
    const a = doc(node('A', 'board', { fill: '#fff' }));
    const b = JSON.parse(JSON.stringify(a)) as typeof a;
    const reordered = {
      root: b.root,
      truncatedNodes: 0,
      rootIsScreen: false,
      version: 1,
    } as unknown as typeof a;
    expect(serializeDocument(a)).toBe(serializeDocument(reordered));
  });
});
