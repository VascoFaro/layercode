import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '..');
const dist = join(root, 'dist');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

describe('source has no network behaviour', () => {
  const sources = files(join(root, 'src')).filter((f) => /\.(ts|html|css)$/.test(f));
  it.each([
    'fetch(',
    'XMLHttpRequest',
    'WebSocket',
    'EventSource',
    'sendBeacon',
    'importScripts',
    'eval(',
    'new Function',
    'localStorage',
    'sessionStorage',
    'indexedDB',
    'document.write',
    'innerHTML',
    'outerHTML',
    'insertAdjacentHTML',
  ])('does not use %s', (needle) => {
    const hits = sources.filter((f) => readFileSync(f, 'utf8').includes(needle));
    expect(hits).toEqual([]);
  });
  it('contains no remote URLs outside comments and documentation strings', () => {
    const offenders = sources.filter((f) =>
      /(?:src|href)=["']https?:|url\(\s*["']?https?:|import\s.*from\s+["']https?:/.test(
        readFileSync(f, 'utf8'),
      ),
    );
    expect(offenders).toEqual([]);
  });
});

describe('production build', () => {
  beforeAll(() => {
    execFileSync('node', [join(root, 'scripts/build.mjs')], { stdio: 'pipe' });
  });
  it('contains only the expected runtime files', () => {
    expect(readdirSync(dist).sort()).toEqual([
      'VERSION',
      'icon.png',
      'icon.svg',
      'manifest.json',
      'plugin.js',
      'ui.css',
      'ui.html',
      'ui.js',
    ]);
  });
  it('requests the minimum permission', () => {
    const m = JSON.parse(readFileSync(join(dist, 'manifest.json'), 'utf8')) as {
      permissions: string[];
      version: number;
      code: string;
      icon: string;
    };
    expect(m.permissions).toEqual(['content:read']);
    expect(m.version).toBe(2);
    expect(existsSync(join(dist, m.code))).toBe(true);
    expect(existsSync(join(dist, m.icon))).toBe(true);
  });
  it('ships a restrictive content security policy', () => {
    const html = readFileSync(join(dist, 'ui.html'), 'utf8');
    const csp = /Content-Security-Policy"\s+content="([^"]+)"/.exec(html)?.[1] ?? '';
    for (const d of [
      "default-src 'none'",
      "script-src 'self'",
      "style-src 'self'",
      "connect-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
    ])
      expect(csp).toContain(d);
    expect(csp).not.toMatch(/unsafe|https?:|\*/);
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
    expect(html).not.toMatch(/\son\w+=/);
  });
  it('has no network APIs or remote URLs in the bundles', () => {
    for (const f of ['plugin.js', 'ui.js']) {
      const code = readFileSync(join(dist, f), 'utf8');
      for (const needle of [
        'fetch(',
        'XMLHttpRequest',
        'WebSocket',
        'EventSource',
        'sendBeacon',
        'importScripts',
        'eval(',
        'new Function(',
      ])
        expect(code, `${f} uses ${needle}`).not.toContain(needle);
      expect(code, `${f} has a remote URL`).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
    }
  });
  it('does not bundle development tooling or Angular', () => {
    for (const f of ['plugin.js', 'ui.js']) {
      const code = readFileSync(join(dist, f), 'utf8');
      expect(code).not.toMatch(/@angular\/compiler|esbuild|vitest|typescript\/lib/);
    }
  });
  it('contains no source maps or unreadable minified output', () => {
    expect(files(dist).some((f) => f.endsWith('.map'))).toBe(false);
    expect(readFileSync(join(dist, 'ui.js'), 'utf8').split('\n').length).toBeGreaterThan(500);
  });
});
