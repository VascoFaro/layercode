import { NameRegistry } from '../registry';
import type { ViewAttr, ViewElement } from '../view';
import { walk, type Ctx } from './context';

/** Attributes whose value is a space-separated list of element ids. */
const ID_REFERENCES = new Set([
  'for',
  'aria-labelledby',
  'aria-describedby',
  'aria-controls',
  'aria-owns',
  'aria-activedescendant',
  'aria-details',
  'aria-errormessage',
  'aria-flowto',
  'headers',
  'list',
]);
/** Generator-made ids only: the registry builds them from kebab-case slugs. */
const SAFE_ID = /^[a-z][a-z0-9-]*$/;

/**
 * Makes element ids unique per component instance. A component rendered twice on a page would
 * otherwise repeat every id, which breaks labels, aria references and `getElementById`.
 * Each static id becomes `<id>--<n>`, where `n` counts the instances; references follow it.
 * Ids inside repeated rows are left alone: they are not generated there.
 */
export function applyInstanceIds(ctx: Ctx): void {
  const owners: { el: ViewElement; attr: ViewAttr }[] = [];
  const ids = new Set<string>();
  walk(ctx.out.root, ({ el, inRepeat }) => {
    if (inRepeat) return;
    const attr = el.attrs.find((a) => a.name === 'id' && a.kind === 'static');
    if (!attr?.value || !SAFE_ID.test(attr.value) || ids.has(attr.value)) return;
    ids.add(attr.value);
    owners.push({ el, attr });
  });
  if (!ids.size) return;

  const names = new NameRegistry();
  const keys = new Map<string, string>();
  const entries: [string, string[]][] = [];
  const keyFor = (tokens: string[]): string => {
    const joined = tokens.join(' ');
    const known = keys.get(joined);
    if (known) return known;
    const raw = joined.startsWith(`${ctx.block}-`) ? joined.slice(ctx.block.length + 1) : joined;
    const key = names.member(raw.replace(/-/g, ' '), 'element');
    keys.set(joined, key);
    entries.push([key, tokens]);
    return key;
  };
  const holder = ctx.member('domIds', 'domIds');
  for (const { attr } of owners) {
    const key = keyFor([attr.value as string]);
    Object.assign(attr, { name: '[id]', kind: 'binding', value: `${holder}.${key}` });
  }
  walk(ctx.out.root, ({ el, inRepeat }) => {
    if (inRepeat) return;
    for (const a of el.attrs) {
      if (a.kind !== 'static' || !a.value || !ID_REFERENCES.has(a.name)) continue;
      const tokens = a.value.split(/\s+/).filter(Boolean);
      if (!tokens.length || !tokens.every((t) => ids.has(t))) continue;
      const key = keyFor(tokens);
      Object.assign(a, { name: `[attr.${a.name}]`, kind: 'binding', value: `${holder}.${key}` });
    }
  });

  ctx.helper('nextInstanceId', ['let nextInstanceId = 0;']);
  const instance = ctx.member('instanceId', 'instanceId');
  const value = (tokens: string[]): string =>
    tokens.map((t) => `${ctx.q(`${t}--`)} + this.${instance}`).join(` + ${ctx.q(' ')} + `);
  ctx.add([
    '/** Element ids, unique for every instance of the component on a page. */',
    `private readonly ${instance} = String((nextInstanceId += 1));`,
    `readonly ${holder} = {`,
    ...entries.map(([key, tokens]) => `\t${key}: ${value(tokens)},`),
    '} as const;',
  ]);

  // Generated specs look elements up by id: match the instance suffix with a prefix selector.
  const sorted = [...ids].sort((a, b) => b.length - a.length || (a < b ? -1 : 1));
  for (const spec of ctx.code.specs) {
    spec.body = spec.body.map((line) => {
      let next = line;
      for (const id of sorted) {
        const esc = id.replace(/-/g, '\\-');
        next = next
          .replace(new RegExp(`#${esc}(?![\\w-])`, 'g'), `[id^=${id}--]`)
          .replace(
            new RegExp(`\\[([a-z-]+)=(\\\\?["'])${esc}\\2\\]`, 'g'),
            (_m, name: string) => `[${name}^=${id}--]`,
          );
      }
      return next;
    });
  }

  const q = (v: string): string => ctx.q(v);
  ctx.code.specs.push({
    title: 'should give every instance its own element ids',
    body: [
      `const second = TestBed.createComponent(${ctx.names.className});`,
      'second.detectChanges();',
      'const idsOf = (root: unknown): string[] =>',
      `\tArray.from((root as HTMLElement).querySelectorAll(${q('[id]')})).map((e) => e.id);`,
      'const first = idsOf(fixture.nativeElement);',
      'const other = idsOf(second.nativeElement);',
      'expect(first.length).toBeGreaterThan(0);',
      'expect(new Set(first).size).toBe(first.length);',
      'expect(other.filter((id) => first.includes(id))).toEqual([]);',
    ],
  });
}
