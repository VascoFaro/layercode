import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, profileConfig } from '../src/core/config';
import { generate } from '../src/core/generate';
import { IR_LIMITS } from '../src/core/ir';
import { extractSelection, type ShapeLike } from '../src/penpot/extract';
import { doc, flex, node, resetIds, text } from './builders';

function syntheticDocument(layers: number) {
  resetIds();
  const perRow = 5;
  const rows = Math.ceil(layers / (perRow + 1));
  let count = 1;
  const children = [];
  for (let r = 0; r < rows && count < layers; r += 1) {
    const cells = [];
    for (let c = 0; c < perRow && count + 1 < layers; c += 1) {
      cells.push(text(`Label ${r}-${c}`, `Item ${r}-${c}`, { w: 60 }));
      count += 1;
    }
    children.push(
      node(`Row ${r}`, 'board', { w: 400, h: 24, layout: flex({ columnGap: 4 }) }, cells),
    );
    count += 1;
  }
  return doc(
    node(
      'Synthetic',
      'board',
      { w: 400, h: rows * 24, layout: flex({ direction: 'column' }) },
      children,
    ),
  );
}

const countNodes = (n: { children: unknown[] }): number =>
  1 + (n.children as { children: unknown[] }[]).reduce((a, c) => a + countNodes(c), 0);

describe('generation scales to large selections', () => {
  for (const layers of [10, 50, 100, 250, 500, 1000]) {
    it(`generates ~${layers} layers within a generous time budget, deterministically`, () => {
      const d = syntheticDocument(layers);
      expect(countNodes(d.root)).toBeGreaterThan(layers * 0.8);
      const t0 = performance.now();
      const a = generate({ document: d, config: DEFAULT_CONFIG });
      const elapsed = performance.now() - t0;
      expect(elapsed).toBeLessThan(5000);
      const b = generate({ document: d, config: DEFAULT_CONFIG });
      expect(a.files.map((f) => f.content)).toEqual(b.files.map((f) => f.content));
    });
  }
  it('keeps output size linear-ish in the number of layers', () => {
    const size = (n: number) =>
      generate({ document: syntheticDocument(n), config: DEFAULT_CONFIG }).files.reduce(
        (a, f) => a + f.content.length,
        0,
      );
    expect(size(500) / size(100)).toBeLessThan(10);
  });
});

describe('extraction respects limits on huge designs', () => {
  it('stops at the node limit', () => {
    const shapes: ShapeLike[] = Array.from({ length: IR_LIMITS.maxNodes + 500 }, (_, i) => ({
      id: `s${i}`,
      name: 'r',
      type: 'rectangle',
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    }));
    const doc = extractSelection([
      {
        id: 'root',
        name: 'root',
        type: 'board',
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        children: shapes,
      },
    ])!;
    expect(countNodes(doc.root)).toBe(IR_LIMITS.maxNodes);
    expect(doc.truncatedNodes).toBe(501);
    const result = generate({ document: doc, config: profileConfig('standalone') });
    expect(result.findings.some((f) => f.rule === 'LC-LIMIT-001')).toBe(true);
  });
});
