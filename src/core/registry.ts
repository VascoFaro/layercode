import { camelCase, isReservedIdentifier, kebabCase, pascalCase } from './security';

/** Hands out unique names within one namespace, deterministically. */
export class NameRegistry {
  private readonly used = new Set<string>();

  reserve(name: string): void {
    this.used.add(name);
  }

  has(name: string): boolean {
    return this.used.has(name);
  }

  /** Returns `base`, or `base-2`, `base-3`... when taken. */
  unique(base: string, separator = '-'): string {
    let candidate = base;
    for (let i = 2; this.used.has(candidate); i += 1) candidate = `${base}${separator}${i}`;
    this.used.add(candidate);
    return candidate;
  }

  /** Unique camelCase member name that is a valid, non-reserved identifier. */
  member(raw: string, fallback: string): string {
    let base = camelCase(raw);
    if (!/^[a-z]/.test(base)) base = camelCase(`${fallback} ${raw}`);
    if (!/^[a-z][A-Za-z0-9]*$/.test(base)) base = fallback;
    if (isReservedIdentifier(base)) base = `${base}Value`;
    return this.unique(base, '');
  }

  type(raw: string, fallback: string): string {
    let base = pascalCase(raw);
    if (!/^[A-Z]/.test(base)) base = fallback;
    return this.unique(base, '');
  }
}

export function safeBlockName(raw: string): string {
  let n = kebabCase(raw).slice(0, 48).replace(/-+$/, '');
  if (!/^[a-z]/.test(n)) n = n ? `c-${n}` : 'component';
  // Windows device names cannot be file names (`con.component.ts` fails to extract there).
  if (/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/.test(n)) n = `${n}-block`;
  return n;
}

export function humanize(raw: string): string {
  const text = raw
    .split('/')
    .map((s) => kebabCase(s).replace(/-/g, ' '))
    .filter(Boolean)
    .join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Human label from a layer name: "Image/Team photo" becomes "Team photo". */
export function nameLabel(raw: string): string {
  const parts = raw.split('/').filter((p) => p.trim() !== '');
  return humanize(parts.length > 1 ? parts.slice(1).join('/') : raw);
}
