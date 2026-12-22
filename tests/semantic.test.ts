import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, parseConfig } from '../src/core/config';
import { classify, isGenericName, looksInteractive } from '../src/core/semantic';
import { flex, node, text } from './builders';

const c = (name: string, kind: Parameters<typeof node>[1] = 'board', cfg = DEFAULT_CONFIG) =>
  classify(node(name, kind), cfg);

describe('classify', () => {
  it.each([
    ['Button/Primary', 'button', 'primary'],
    ['Btn', 'button', undefined],
    ['Input/Search', 'input', 'search'],
    ['Checkbox', 'checkbox', undefined],
    ['Radio/Option', 'radio', 'option'],
    ['Dropdown/Country', 'select', 'country'],
    ['Textarea', 'textarea', undefined],
    ['Label/Email', 'label', 'email'],
    ['Heading/H2', 'heading', 'h2'],
    ['H3', 'heading', undefined],
    ['Link/Inline', 'link', 'inline'],
    ['Card/Default', 'card', 'default'],
    ['Container/Row', 'container', 'row'],
    ['Navigation/Sidebar', 'nav', 'sidebar'],
    ['Header', 'header', undefined],
    ['Footer', 'footer', undefined],
    ['Section/Hero', 'section', 'hero'],
    ['Form/Login', 'form', 'login'],
    ['List/Default', 'list', 'default'],
    ['Table/Default', 'table', 'default'],
    ['Dialog/Confirm', 'dialog', 'confirm'],
    ['Tabs/Main', 'tabs', 'main'],
    ['Badge/Status', 'badge', 'status'],
    ['Image/Avatar', 'image', 'avatar'],
    ['Icon/Close', 'icon', 'close'],
    ['Divider', 'divider', undefined],
  ])('%s -> %s', (name, role, variant) => {
    const s = c(name);
    expect(s.role).toBe(role);
    expect(s.variant).toBe(variant);
    expect(s.source).toBe('name');
  });

  it('derives input types and heading levels', () => {
    expect(c('Input/Email').inputType).toBe('email');
    expect(c('Input/Password').inputType).toBe('password');
    expect(c('Input/Phone').inputType).toBe('tel');
    expect(c('Input/Unknown').inputType).toBe('text');
    expect(c('Input').inputType).toBe('text');
    expect(c('Heading/H4').level).toBe(4);
    expect(c('H1').level).toBe(1);
  });

  it('falls back to the node kind and never guesses interactivity', () => {
    expect(c('Rectangle 12', 'rectangle')).toMatchObject({ role: 'shape', source: 'default' });
    expect(c('Whatever', 'text').role).toBe('text');
    expect(c('Vector', 'path').role).toBe('graphic');
    expect(c('Pic', 'image').role).toBe('image');
    expect(c('Frame 1').role).toBe('container');
  });

  it('prefers explicit mappings, then component metadata, then names', () => {
    const cfg = parseConfig({
      schemaVersion: 1,
      mappings: [{ designComponent: 'Button/*', selector: 'app-button' }],
      aliases: { Cta: 'Link' },
    }).config;
    expect(classify(node('Button/Primary', 'board'), cfg).mapping?.selector).toBe('app-button');
    expect(
      classify(
        node('Whatever', 'board', {
          component: { name: 'Button/Secondary', isInstance: true, isMain: false },
        }),
        cfg,
      ),
    ).toMatchObject({ source: 'mapping' });
    expect(
      classify(
        node('Layer', 'board', {
          component: { name: 'Card/Default', isInstance: true, isMain: false },
        }),
        DEFAULT_CONFIG,
      ),
    ).toMatchObject({ role: 'card', source: 'component' });
    expect(classify(node('Cta/Main', 'board'), cfg).role).toBe('link');
    const exact = parseConfig({
      schemaVersion: 1,
      mappings: [{ designComponent: 'Special', selector: 'app-special' }],
    }).config;
    expect(classify(node('special', 'board'), exact).mapping?.selector).toBe('app-special');
  });

  it('detects generic names', () => {
    for (const n of ['Rectangle 4', 'Frame', 'Group 12', 'Vector', 'Text 3', ''])
      expect(isGenericName(n)).toBe(true);
    for (const n of ['Title', 'Card/Default', 'Rectangle Button'])
      expect(isGenericName(n)).toBe(false);
  });

  it('flags look-alike buttons only as suggestions', () => {
    const lookalike = node('Frame 4', 'board', { h: 40, fill: '#123456', radius: [6, 6, 6, 6] }, [
      text('t', 'Go'),
    ]);
    expect(looksInteractive(lookalike, classify(lookalike, DEFAULT_CONFIG))).toBe(true);
    expect(classify(lookalike, DEFAULT_CONFIG).role).toBe('container');
    const named = node(
      'Button/Primary',
      'board',
      { h: 40, fill: '#123456', radius: [6, 6, 6, 6], layout: flex() },
      [text('t', 'Go')],
    );
    expect(looksInteractive(named, classify(named, DEFAULT_CONFIG))).toBe(false);
  });
});
