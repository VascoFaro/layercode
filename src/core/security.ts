/**
 * Defensive helpers. All design data is untrusted: it only ever reaches generated
 * output through the functions in this module (or through validated identifiers).
 */

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  // Angular template syntax: interpolation, control-flow blocks and ICU expressions.
  '{': '&#123;',
  '}': '&#125;',
  '@': '&#64;',
};

/** Escapes text for use as Angular template text or a quoted attribute value. */
export function escapeTemplateText(value: string): string {
  return stripControlChars(value).replace(/[&<>"'{}@]/g, (c) => HTML_ESCAPES[c] ?? c);
}

/** Removes control characters (except tab and newline) and bidi/format overrides. */
export function stripControlChars(value: string): string {
  /* eslint-disable no-control-regex */
  return value.replace(
    /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,
    '',
  );
  /* eslint-enable no-control-regex */
}

/** Produces a quoted TypeScript string literal. */
export function tsString(value: string, quote: "'" | '"' = "'"): string {
  const clean = stripControlChars(value);
  let out = '';
  for (const ch of clean) {
    switch (ch) {
      case '\\':
        out += '\\\\';
        break;
      case '\n':
        out += '\\n';
        break;
      case '\t':
        out += '\\t';
        break;
      case '\u2028':
        out += '\\u2028';
        break;
      case '\u2029':
        out += '\\u2029';
        break;
      default:
        out += ch === quote ? `\\${ch}` : ch;
    }
  }
  return `${quote}${out}${quote}`;
}

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR.test(value);
}

/** Returns a safe CSS length in px for a finite number, rounded to 2 decimals. */
export function px(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 100) / 100;
  return rounded === 0 ? '0' : `${rounded}px`;
}

export function num(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '0';
  const f = 10 ** digits;
  return String(Math.round(value * f) / f);
}

/** Quotes a font family only if it consists of conservative characters. */
export function cssFontFamily(family: string): string | null {
  const clean = stripControlChars(family).trim();
  if (!/^[A-Za-z0-9 _.-]{1,80}$/.test(clean)) return null;
  return /^[A-Za-z][A-Za-z0-9-]*$/.test(clean) ? clean : `'${clean}'`;
}

const RESERVED = new Set([
  'abstract',
  'any',
  'as',
  'async',
  'await',
  'boolean',
  'break',
  'case',
  'catch',
  'class',
  'const',
  'constructor',
  'continue',
  'debugger',
  'declare',
  'default',
  'delete',
  'do',
  'else',
  'enum',
  'export',
  'extends',
  'false',
  'finally',
  'for',
  'from',
  'function',
  'get',
  'if',
  'implements',
  'import',
  'in',
  'infer',
  'instanceof',
  'interface',
  'is',
  'keyof',
  'let',
  'module',
  'namespace',
  'never',
  'new',
  'null',
  'number',
  'object',
  'of',
  'package',
  'private',
  'protected',
  'public',
  'readonly',
  'require',
  'return',
  'set',
  'static',
  'string',
  'super',
  'switch',
  'symbol',
  'this',
  'throw',
  'true',
  'try',
  'type',
  'typeof',
  'undefined',
  'unique',
  'unknown',
  'var',
  'void',
  'while',
  'with',
  'yield',
  // Members that would shadow or collide with Angular / component internals.
  'ngOnInit',
  'ngOnChanges',
  'ngOnDestroy',
  'form',
  '$event',
]);

export function isReservedIdentifier(name: string): boolean {
  return RESERVED.has(name);
}

const TS_IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function isSafeIdentifier(name: string): boolean {
  return TS_IDENT.test(name) && !RESERVED.has(name);
}

/** Splits arbitrary text into lowercase alphanumeric words. */
export function words(value: string): string[] {
  const ascii = stripControlChars(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  return ascii
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase());
}

export function kebabCase(value: string): string {
  return words(value).join('-');
}

export function pascalCase(value: string): string {
  return words(value)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
}

export function camelCase(value: string): string {
  const p = pascalCase(value);
  return p.charAt(0).toLowerCase() + p.slice(1);
}

/** Allows only safe relative file names: no separators, no traversal, no hidden files. */
export function isSafeFileName(name: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(name) && !name.includes('..');
}

/** Validates ZIP entry paths: relative, forward slashes, no traversal, no empty segments. */
export function isSafeEntryPath(path: string): boolean {
  if (path.length === 0 || path.length > 240) return false;
  if (
    path.startsWith('/') ||
    path.includes('\\') ||
    // eslint-disable-next-line no-control-regex
    /[\u0000-\u001f]/.test(path)
  )
    return false;
  return path.split('/').every((s) => s !== '' && s !== '.' && s !== '..' && isSafeFileName(s));
}
