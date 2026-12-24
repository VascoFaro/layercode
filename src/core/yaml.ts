/**
 * A strict, safe YAML subset parser used only for local OpenAPI documents.
 *
 * Supported: block mappings and sequences, plain/quoted scalars, simple flow
 * collections, literal (|) and folded (>) block scalars, comments.
 * Rejected: anchors, aliases, tags, merge keys, tabs, multiple documents,
 * directives, complex keys, and anything exceeding the limits.
 * No code is executed and no prototype keys are ever assigned.
 */
export const YAML_LIMITS = { maxBytes: 2 * 1024 * 1024, maxDepth: 64, maxLines: 100_000 } as const;

export class YamlError extends Error {
  constructor(message: string, line?: number) {
    super(line ? `YAML line ${line}: ${message}` : `YAML: ${message}`);
    this.name = 'YamlError';
  }
}

interface Line {
  indent: number;
  text: string;
  raw: string;
  no: number;
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function stripComment(s: string): string {
  let q: string | null = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '\\' && q === '"') i++;
      else if (c === q) {
        if (q === "'" && s[i + 1] === "'") i++;
        else q = null;
      }
    } else if (c === '"' || c === "'") {
      if (i === 0 || /[\s[{,:-]/.test(s[i - 1] ?? '')) q = c;
    } else if (c === '#' && (i === 0 || /\s/.test(s[i - 1] ?? ''))) {
      return s.slice(0, i);
    }
  }
  return s;
}

function findKeyColon(s: string): number {
  let q: string | null = null;
  let flow = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '\\' && q === '"') i++;
      else if (c === q) q = null;
    } else if (c === '"' || c === "'") {
      if (i === 0) q = c;
    } else if (c === '[' || c === '{') {
      if (i === 0) flow++;
    } else if (c === ':' && flow === 0 && (i === s.length - 1 || s[i + 1] === ' ')) {
      return i;
    }
  }
  return -1;
}

function parseQuoted(s: string, no: number): string {
  const q = s[0];
  if (s.length < 2 || s[s.length - 1] !== q) throw new YamlError('unterminated quoted string', no);
  const body = s.slice(1, -1);
  if (q === "'") return body.replace(/''/g, "'");
  let out = '';
  for (let i = 0; i < body.length; i++) {
    const c = body[i] as string;
    if (c === '"') throw new YamlError('unexpected quote in string', no);
    if (c !== '\\') {
      out += c;
      continue;
    }
    const n = body[++i];
    const map: Record<string, string> = {
      n: '\n',
      t: '\t',
      r: '\r',
      '"': '"',
      '\\': '\\',
      '/': '/',
      '0': '\0',
    };
    if (n === 'u') {
      const hex = body.slice(i + 1, i + 5);
      if (!/^[0-9A-Fa-f]{4}$/.test(hex)) throw new YamlError('invalid unicode escape', no);
      out += String.fromCharCode(parseInt(hex, 16));
      i += 4;
    } else if (n !== undefined && n in map) out += map[n];
    else throw new YamlError('unsupported escape sequence', no);
  }
  return out;
}

function scalar(s: string, no: number): unknown {
  const t = s.trim();
  if (t === '' || t === '~' || t === 'null' || t === 'Null' || t === 'NULL') return null;
  if (t === 'true' || t === 'True' || t === 'TRUE') return true;
  if (t === 'false' || t === 'False' || t === 'FALSE') return false;
  if (t[0] === '"' || t[0] === "'") return parseQuoted(t, no);
  if (/^[-+]?(0|[1-9]\d*)(\.\d+)?([eE][-+]?\d+)?$/.test(t)) return Number(t);
  const c = t[0] as string;
  if (c === '&' || c === '*') throw new YamlError('anchors and aliases are not supported', no);
  if (c === '!') throw new YamlError('tags are not supported', no);
  if (c === '@' || c === '`' || c === '%') throw new YamlError('reserved indicator', no);
  if (c === '?' && t[1] === ' ') throw new YamlError('complex keys are not supported', no);
  return t;
}

/** Keys keep their literal text (so `1.10` stays `1.10`); quoted keys are unquoted. */
function plainKey(raw: string, no: number): string {
  const t = raw.trim();
  if (t[0] === '"' || t[0] === "'") return parseQuoted(t, no);
  const v = scalar(t, no);
  return typeof v === 'string' ? v : t;
}

function splitFlow(inner: string, no: number): string[] {
  const parts: string[] = [];
  let depth = 0;
  let q: string | null = null;
  let cur = '';
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i] as string;
    if (q) {
      cur += c;
      if (c === '\\' && q === '"') cur += inner[++i] ?? '';
      else if (c === q) q = null;
      continue;
    }
    if (c === '"' || c === "'") q = c;
    if (c === '[' || c === '{') depth++;
    if (c === ']' || c === '}') depth--;
    if (c === ',' && depth === 0) {
      parts.push(cur);
      cur = '';
    } else cur += c;
  }
  if (q || depth !== 0) throw new YamlError('unbalanced flow collection', no);
  if (cur.trim() !== '' || parts.length > 0) parts.push(cur);
  return parts.filter((p, i) => !(p.trim() === '' && i === parts.length - 1));
}

function flow(s: string, no: number, depth: number): unknown {
  if (depth > YAML_LIMITS.maxDepth) throw new YamlError('nesting too deep', no);
  const t = s.trim();
  if (t[0] === '[') {
    if (t[t.length - 1] !== ']') throw new YamlError('unterminated flow sequence', no);
    return splitFlow(t.slice(1, -1), no).map((p) => flow(p, no, depth + 1));
  }
  if (t[0] === '{') {
    if (t[t.length - 1] !== '}') throw new YamlError('unterminated flow mapping', no);
    const out = Object.create(null) as Record<string, unknown>;
    for (const p of splitFlow(t.slice(1, -1), no)) {
      const i = findKeyColon(`${p.trim()}`);
      const pt = p.trim();
      if (i < 0) throw new YamlError('flow mapping entries need "key: value"', no);
      const key = plainKey(pt.slice(0, i), no);
      if (FORBIDDEN_KEYS.has(key) || key === '<<')
        throw new YamlError(`key "${key}" is not allowed`, no);
      out[key] = flow(pt.slice(i + 1), no, depth + 1);
    }
    return out;
  }
  return scalar(t, no);
}

/** Parses a YAML document into plain JSON-like data. Throws YamlError. */
export function parseYaml(source: string): unknown {
  if (source.length > YAML_LIMITS.maxBytes) throw new YamlError('document is too large');
  const rawLines = source.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  if (rawLines.length > YAML_LIMITS.maxLines) throw new YamlError('document has too many lines');
  const lines: Line[] = [];
  let sawContent = false;
  rawLines.forEach((raw, idx) => {
    const no = idx + 1;
    if (/^---\s*$/.test(raw)) {
      if (sawContent) throw new YamlError('multiple documents are not supported', no);
      return;
    }
    if (/^\.\.\.\s*$/.test(raw)) return;
    if (raw.startsWith('%')) throw new YamlError('directives are not supported', no);
    const leading = /^[ \t]*/.exec(raw)?.[0] ?? '';
    const stripped = stripComment(raw).trimEnd();
    if (stripped.trim() === '') {
      lines.push({ indent: -1, text: '', raw, no });
      return;
    }
    if (leading.includes('\t')) throw new YamlError('tabs are not allowed for indentation', no);
    sawContent = true;
    lines.push({ indent: leading.length, text: stripped.trim(), raw, no });
  });
  // Drop blank markers except where block scalars need them: keep a parallel view.
  const content = lines.filter((l) => l.indent >= 0);
  let pos = 0;
  const rawIndex = new Map<Line, number>();
  lines.forEach((l, i) => rawIndex.set(l, i));

  const peek = (): Line | undefined => content[pos];

  function blockScalar(header: string, parentIndent: number, no: number): string {
    const style = header[0] as string;
    const chomp = /[-+]/.exec(header)?.[0] ?? '';
    const start = rawIndex.get(content[pos - 1] as Line) as number;
    const collected: string[] = [];
    let i = start + 1;
    let blockIndent = -1;
    for (; i < lines.length; i++) {
      const l = lines[i] as Line;
      if (l.indent === -1) {
        // A blank line, or a comment-looking line that is content inside a block scalar.
        const lead0 = /^ */.exec(l.raw)?.[0].length ?? 0;
        if (blockIndent === -1 && l.raw.trim() !== '' && lead0 > parentIndent) blockIndent = lead0;
        collected.push(
          l.raw.trim() !== '' && blockIndent !== -1 && lead0 >= blockIndent
            ? l.raw.slice(blockIndent)
            : '',
        );
        continue;
      }
      const lead = /^ */.exec(l.raw)?.[0].length ?? 0;
      if (blockIndent === -1) {
        if (lead <= parentIndent) break;
        blockIndent = lead;
      }
      if (lead < blockIndent) break;
      collected.push(l.raw.slice(blockIndent));
    }
    // Advance the content cursor past consumed lines.
    while (pos < content.length && (rawIndex.get(content[pos] as Line) as number) < i) pos++;
    while (collected.length > 0 && collected[collected.length - 1] === '') collected.pop();
    if (collected.length === 0 && header.length > 1 && !/^[|>][-+0-9]*$/.test(header))
      throw new YamlError('invalid block scalar header', no);
    let text =
      style === '|'
        ? collected.join('\n')
        : collected
            .reduce<string[]>((acc, l) => {
              if (l === '') acc.push('\n');
              else if (acc.length === 0 || acc[acc.length - 1] === '\n') acc.push(l);
              else acc[acc.length - 1] += ` ${l}`;
              return acc;
            }, [])
            .join('')
            .replace(/\n(?=.)/g, '\n');
    if (chomp !== '-' && collected.length > 0) text += '\n';
    return text;
  }

  function node(minIndent: number, depth: number): unknown {
    if (depth > YAML_LIMITS.maxDepth) throw new YamlError('nesting too deep', peek()?.no);
    const l = peek();
    if (!l || l.indent < minIndent) return null;
    return l.text === '-' || l.text.startsWith('- ') ? list(l.indent, depth) : map(l.indent, depth);
  }

  function value(rest: string, parentIndent: number, no: number, depth: number): unknown {
    const r = rest.trim();
    if (r === '') {
      const n = peek();
      if (n && n.indent > parentIndent) return node(n.indent, depth + 1);
      if (n && n.indent === parentIndent && (n.text === '-' || n.text.startsWith('- ')))
        return list(parentIndent, depth + 1);
      return null;
    }
    if (/^[|>][-+0-9]*$/.test(r)) {
      if (r.includes('+')) throw new YamlError('keep chomping ("+") is not supported', no);
      return blockScalar(r, parentIndent, no);
    }
    if (r[0] === '[' || r[0] === '{') return flow(r, no, depth);
    if (r[0] === '"' || r[0] === "'") return scalar(r, no);
    // Plain scalars may continue on more-indented lines (folded with single spaces).
    let text = r;
    for (let n = peek(); n && n.indent > parentIndent; n = peek()) {
      text += ` ${n.text}`;
      pos++;
    }
    return scalar(text, no);
  }

  function map(indent: number, depth: number): Record<string, unknown> {
    const out = Object.create(null) as Record<string, unknown>;
    for (;;) {
      const l = peek();
      if (!l || l.indent < indent) break;
      if (l.indent > indent) throw new YamlError('unexpected indentation', l.no);
      if (l.text === '-' || l.text.startsWith('- ')) break;
      const i = findKeyColon(l.text);
      if (i < 0) throw new YamlError('expected "key: value"', l.no);
      const key = plainKey(l.text.slice(0, i), l.no);
      if (FORBIDDEN_KEYS.has(key) || key === '<<')
        throw new YamlError(`key "${key}" is not allowed`, l.no);
      if (key in out) throw new YamlError(`duplicate key "${key}"`, l.no);
      pos++;
      out[key] = value(l.text.slice(i + 1), indent, l.no, depth);
    }
    return out;
  }

  function list(indent: number, depth: number): unknown[] {
    const out: unknown[] = [];
    for (;;) {
      const l = peek();
      if (!l || l.indent !== indent || !(l.text === '-' || l.text.startsWith('- '))) break;
      const rest = l.text.slice(1).trimStart();
      if (rest === '') {
        pos++;
        const n = peek();
        out.push(n && n.indent > indent ? node(n.indent, depth + 1) : null);
      } else if (
        findKeyColon(rest) >= 0 &&
        rest[0] !== '[' &&
        rest[0] !== '{' &&
        rest[0] !== '"' &&
        rest[0] !== "'"
      ) {
        // Inline mapping start: re-anchor this line as a mapping line.
        const offset = l.text.length - rest.length;
        l.indent = indent + offset;
        l.text = rest;
        out.push(map(l.indent, depth + 1));
      } else if (findKeyColon(rest) >= 0 && (rest[0] === '"' || rest[0] === "'")) {
        const offset = l.text.length - rest.length;
        l.indent = indent + offset;
        l.text = rest;
        out.push(map(l.indent, depth + 1));
      } else {
        pos++;
        out.push(value(rest, indent, l.no, depth));
      }
    }
    return out;
  }

  if (content.length === 0) return null;
  const first = content[0] as Line;
  const result =
    first.indent === 0 && findKeyColon(first.text) < 0 && !first.text.startsWith('-')
      ? (pos++, flow(first.text, first.no, 0))
      : node(first.indent, 0);
  if (pos < content.length) throw new YamlError('unexpected content', content[pos]?.no);
  return result;
}
