import { DEFAULT_CONFIG } from '../src/core/config';
import { generate } from '../src/core/generate';
import { exportZip } from '../src/core/export';
import { doc, flex, node, resetIds, text } from '../tests/builders';

function synthetic(layers: number, distinct = false) {
  resetIds();
  const perRow = 5;
  const rows = Math.ceil(layers / (perRow + 1));
  let count = 1;
  const children = [];
  for (let r = 0; r < rows && count < layers; r += 1) {
    const cells = [];
    const cellsInRow = distinct ? (r % 7) + 1 : perRow;
    for (let c = 0; c < cellsInRow && count + 1 < layers; c += 1) {
      cells.push(
        text(`Label ${r}-${c}`, `Item ${r}-${c}`, { w: distinct ? 40 + ((r * 7 + c) % 50) : 60 }),
      );
      count += 1;
    }
    children.push(
      node(
        `Row ${r}`,
        'board',
        { w: 400, h: distinct ? 20 + (r % 9) : 24, layout: flex({ columnGap: 4 }) },
        cells,
      ),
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

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

export function run(sizes: number[], repeats: number, distinct = false) {
  return sizes.map((layers) => {
    const d = synthetic(layers, distinct);
    const gen: number[] = [];
    const zip: number[] = [];
    let bytes = 0;
    let zipBytes = 0;
    let files = 0;
    for (let i = 0; i < repeats + 1; i += 1) {
      const t0 = performance.now();
      const out = generate({ document: d, config: DEFAULT_CONFIG });
      const t1 = performance.now();
      const z = exportZip(out, DEFAULT_CONFIG, 'component');
      const t2 = performance.now();
      if (i > 0) {
        gen.push(t1 - t0);
        zip.push(t2 - t1);
      }
      bytes = out.files.reduce((a, f) => a + f.content.length, 0);
      zipBytes = z.length;
      files = out.files.length;
    }
    return {
      layers,
      generateMs: Math.round(median(gen) * 100) / 100,
      exportMs: Math.round(median(zip) * 100) / 100,
      outputChars: bytes,
      zipBytes,
      files,
    };
  });
}
