import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  isImportAllowed,
  parseConfig,
  parseConfigJson,
  profileConfig,
  serializeConfig,
} from '../src/core/config';

describe('parseConfig', () => {
  it('round-trips the defaults', () => {
    const r = parseConfigJson(serializeConfig(DEFAULT_CONFIG));
    expect(r.errors).toEqual([]);
    expect(r.config).toEqual(DEFAULT_CONFIG);
  });
  it('rejects non-objects, bad JSON and oversized input', () => {
    expect(parseConfig(42).errors).toHaveLength(1);
    expect(parseConfigJson('{nope').errors).toContain('Configuration is not valid JSON.');
    expect(parseConfigJson(' '.repeat(1_100_000)).errors).toContain(
      'Configuration file is too large.',
    );
  });
  it('rejects prototype pollution keys', () => {
    const r = parseConfigJson('{"schemaVersion":1,"mappings":[],"aliases":{"__proto__":"Button"}}');
    expect(r.errors[0]).toMatch(/forbidden/);
    expect(({} as Record<string, unknown>)['Button']).toBeUndefined();
  });
  it('validates versions', () => {
    expect(parseConfig({ schemaVersion: 99 }).errors[0]).toMatch(/newer/);
    expect(parseConfig({ schemaVersion: 'x' }).errors[0]).toMatch(/positive integer/);
    expect(parseConfig({}).warnings[0]).toMatch(/schemaVersion/);
  });
  it('falls back per invalid value and reports unknown keys', () => {
    const r = parseConfig({
      schemaVersion: 1,
      styleFormat: 'less',
      indent: 3,
      signals: 'yes',
      prefix: 'Bad Prefix',
      repeatThreshold: 1,
      extra: true,
    });
    expect(r.errors).toHaveLength(5);
    expect(r.warnings).toContain('Unknown setting "extra" was ignored.');
    expect(r.config.styleFormat).toBe('scss');
    expect(r.config.prefix).toBe('app');
  });
  it('accepts valid settings', () => {
    const r = parseConfig({
      schemaVersion: 1,
      architecture: 'standalone',
      indent: 'tab',
      quote: 'double',
      prefix: 'ui-kit',
      angularMajor: 19,
      units: 'rem',
    });
    expect(r.errors).toEqual([]);
    expect(r.config).toMatchObject({
      architecture: 'standalone',
      indent: 'tab',
      prefix: 'ui-kit',
      angularMajor: 19,
      units: 'rem',
    });
  });
});

describe('trackBy', () => {
  it('accepts a field name and rejects anything else', () => {
    expect(parseConfig({ schemaVersion: 1, trackBy: 'id' }).config.trackBy).toBe('id');
    for (const bad of ['Id', 'a-b', 'class', 3]) {
      expect(parseConfig({ schemaVersion: 1, trackBy: bad }).errors.length).toBeGreaterThan(0);
    }
  });
});

describe('component mappings', () => {
  const good = {
    designComponent: 'Button/*',
    selector: 'app-button',
    inputs: { variant: 'primary', size: 2, on: true },
    outputs: { clicked: 'action' },
    import: { symbol: 'ButtonComponent', from: '@app/ui/button' },
  };
  it('accepts a valid mapping', () => {
    const r = parseConfig({ schemaVersion: 1, mappings: [good] });
    expect(r.errors).toEqual([]);
    expect(r.config.mappings[0]).toMatchObject({ selector: 'app-button', projectText: true });
  });
  it.each([
    ['bad selector', { ...good, selector: 'Button' }],
    ['script selector', { ...good, selector: 'app-x"><script' }],
    ['bad input name', { ...good, inputs: { 'a-b': 'x' } }],
    ['object input value', { ...good, inputs: { a: {} } }],
    ['event handler input', { ...good, inputs: { onclick: 'x' } }],
    ['output clashing with a generated member', { ...good, outputs: { clicked: 'onSubmit' } }],
    [
      'import symbol clashing with an Angular symbol',
      { ...good, import: { symbol: 'EventEmitter', from: './x' } },
    ],
    ['raw markup input', { ...good, inputs: { innerHTML: 'x' } }],
    ['exponent number input', { ...good, inputs: { size: 1e-7 } }],
    ['unsafe output handler', { ...good, outputs: { clicked: 'alert(1)' } }],
    ['url import', { ...good, import: { symbol: 'X', from: 'https://evil.example/x.js' } }],
    ['data import', { ...good, import: { symbol: 'X', from: 'data:text/javascript,alert(1)' } }],
    ['traversal import', { ...good, import: { symbol: 'X', from: '../../a/../../etc' } }],
    ['bad symbol', { ...good, import: { symbol: 'x y', from: '@a/b' } }],
    ['missing name', { selector: 'app-a-b' }],
    ['not an object', 'x'],
  ])('rejects %s', (_n, mapping) => {
    expect(parseConfig({ schemaVersion: 1, mappings: [mapping] }).errors.length).toBeGreaterThan(0);
  });
  it('enforces the import policy', () => {
    const policy = { allowedPrefixes: ['@app/'] };
    expect(isImportAllowed('@app/ui', policy)).toBe(true);
    expect(isImportAllowed('./local', policy)).toBe(false);
    expect(isImportAllowed('../a/b', DEFAULT_CONFIG.importPolicy)).toBe(true);
    expect(isImportAllowed('@a//b', DEFAULT_CONFIG.importPolicy)).toBe(false);
    expect(isImportAllowed('@a/../b', DEFAULT_CONFIG.importPolicy)).toBe(false);
  });
  it('validates policy and alias shapes', () => {
    expect(
      parseConfig({ schemaVersion: 1, importPolicy: { allowedPrefixes: ['https:'] } }).errors,
    ).toHaveLength(1);
    expect(parseConfig({ schemaVersion: 1, aliases: { Btn: 'Button' } }).config.aliases).toEqual({
      Btn: 'Button',
    });
    expect(parseConfig({ schemaVersion: 1, aliases: { Btn: 5 } }).errors).toHaveLength(1);
    expect(parseConfig({ schemaVersion: 1, mappings: 'x' }).errors).toHaveLength(1);
  });
});

describe('profiles', () => {
  it('derives profiles', () => {
    expect(profileConfig('standalone').architecture).toBe('standalone');
    expect(profileConfig('ngmodule').architecture).toBe('ngmodule');
    expect(profileConfig('minimal')).toMatchObject({
      styleFormat: 'css',
      generateTests: false,
      architecture: 'standalone',
    });
    expect(profileConfig('custom').profile).toBe('custom');
  });
});
