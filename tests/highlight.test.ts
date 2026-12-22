import { describe, expect, it } from 'vitest';
import { highlight } from '../src/ui/highlight';

const flat = (src: string, lang: Parameters<typeof highlight>[1]) =>
  highlight(src, lang).map((l) => l.map((t) => t.text).join(''));

describe('highlight', () => {
  it('preserves the source text exactly, line by line', () => {
    const samples: [string, Parameters<typeof highlight>[1]][] = [
      [
        '<div class="a" [x]="y">{{ z }}</div>\n@for (a of b; track $index) {\n  <br />\n}\n',
        'html',
      ],
      [
        "import { A } from '@angular/core';\n@Component({ x: 1 })\nexport class A { readonly b: string = `t`; } // c\n",
        'typescript',
      ],
      ['.a {\n  &__b { color: var(--x); margin: 0 4px; }\n}\n/* c */\n', 'scss'],
      ['.a { display: block; }', 'css'],
    ];
    for (const [src, lang] of samples)
      expect(flat(src, lang).join('\n') + (src.endsWith('\n') ? '\n' : '')).toBe(src);
  });
  it('classifies tokens', () => {
    const classes = (src: string, lang: Parameters<typeof highlight>[1]) =>
      highlight(src, lang)
        .flat()
        .map((t) => t.cls);
    expect(classes('<a href="x">', 'html')).toEqual(expect.arrayContaining(['tag', 'attr', 'str']));
    expect(classes("const a = 'x'; // c", 'typescript')).toEqual(
      expect.arrayContaining(['kw', 'str', 'com']),
    );
    expect(classes('.a { color: #fff; width: 4px; }', 'scss')).toEqual(
      expect.arrayContaining(['tag', 'prop', 'num']),
    );
  });
  it('treats markup in input as plain data', () => {
    const lines = highlight('<script>alert(1)</script>', 'html');
    expect(lines[0]?.map((t) => t.text).join('')).toBe('<script>alert(1)</script>');
  });
  it('handles empty input and large input', () => {
    expect(highlight('', 'html')).toEqual([[]]);
    expect(highlight('x\n'.repeat(5000), 'typescript')).toHaveLength(5000);
  });
});
