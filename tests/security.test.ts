import { describe, expect, it } from 'vitest';
import {
  camelCase,
  cssFontFamily,
  escapeTemplateAttr,
  escapeTemplateText,
  needsLiteralBinding,
  templateStringLiteral,
  isHexColor,
  isSafeEntryPath,
  isSafeFileName,
  isSafeIdentifier,
  kebabCase,
  num,
  pascalCase,
  px,
  stripControlChars,
  tsString,
  words,
} from '../src/core/security';

describe('escapeTemplateText', () => {
  it('neutralises HTML and Angular template syntax', () => {
    const out = escapeTemplateText('<b>{{ x }}</b> @if (a) { b } "q" \'s\' & more');
    expect(out.replace(/\{\{ '[{}]' \}\}/g, '')).not.toMatch(/[<>{}@"]/);
    expect(out).toContain('&lt;b&gt;');
    expect(out).toContain("{{ '{' }}{{ '{' }} x {{ '}' }}{{ '}' }}");
    expect(out).toContain('&#64;if');
    // Entity-escaped braces would be decoded by Angular into a live interpolation.
    expect(out).not.toContain('&#123;');
  });
  it('writes attribute values with braces as literal bindings', () => {
    expect(needsLiteralBinding('a {{ b }}')).toBe(true);
    expect(() => escapeTemplateAttr('{x}')).toThrow();
    expect(escapeTemplateAttr('a "b" @c')).toBe('a &quot;b&quot; &#64;c');
    expect(templateStringLiteral('{{ it\'s \\ "x" }}\n')).toBe(
      "'{{ it\\'s \\\\ &quot;x&quot; }}\\n'",
    );
  });
  it('removes control and bidi characters', () => {
    expect(escapeTemplateText('a\u0000b\u202ec\u200bd')).toBe('abcd');
  });
});

describe('tsString', () => {
  it('escapes quotes, backslashes and line separators', () => {
    expect(tsString("it's \\ ok")).toBe("'it\\'s \\\\ ok'");
    expect(tsString('say "hi"', '"')).toBe('"say \\"hi\\""');
    expect(tsString('a\nb\tc\u2028d')).toBe("'a\\nb\\tc\\u2028d'");
  });
  it('keeps template-literal syntax inert inside quotes', () => {
    expect(tsString('${process.env.X} `')).toBe("'${process.env.X} `'");
  });
});

describe('identifiers and naming', () => {
  it('splits words and cases', () => {
    expect(words('TaskList-Item_2')).toEqual(['task', 'list', 'item', '2']);
    expect(kebabCase('Hello World / Ünïcode')).toBe('hello-world-unicode');
    expect(pascalCase('task-list')).toBe('TaskList');
    expect(camelCase('Task List')).toBe('taskList');
  });
  it('detects safe identifiers', () => {
    expect(isSafeIdentifier('value')).toBe(true);
    expect(isSafeIdentifier('class')).toBe(false);
    expect(isSafeIdentifier('1abc')).toBe(false);
    expect(isSafeIdentifier('a-b')).toBe(false);
  });
});

describe('css helpers', () => {
  it('validates colours, lengths and font families', () => {
    expect(isHexColor('#fff')).toBe(true);
    expect(isHexColor('#12345')).toBe(false);
    expect(isHexColor('red; background: url(x)')).toBe(false);
    expect(px(0)).toBe('0');
    expect(px(1.006)).toBe('1.01px');
    expect(px(Number.NaN)).toBe('0');
    expect(num(Infinity)).toBe('0');
    expect(cssFontFamily('Inter')).toBe('Inter');
    expect(cssFontFamily('Playfair Display')).toBe("'Playfair Display'");
    expect(cssFontFamily("x'; } body { display:none")).toBeNull();
  });
  it('strips controls', () => {
    expect(stripControlChars('a\u0007b\nc')).toBe('ab\nc');
  });
});

describe('file and archive paths', () => {
  it('accepts plain names only', () => {
    expect(isSafeFileName('task-list.component.ts')).toBe(true);
    for (const bad of ['../x', '.hidden', 'a/b', 'a\\b', '', 'a..b', ' x'])
      expect(isSafeFileName(bad)).toBe(false);
  });
  it('rejects traversal in entry paths', () => {
    expect(isSafeEntryPath('comp/file.ts')).toBe(true);
    for (const bad of ['/abs', '../x', 'a/../b', 'a//b', 'a\\b', 'a/./b', '', 'a/\u0001'])
      expect(isSafeEntryPath(bad)).toBe(false);
  });
});
