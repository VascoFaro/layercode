import type { RepeatDef } from '../build';
import type { ViewElement, ViewNode } from '../view';
import { getAttr, removeAttr, setAttr, bind, viewText, walk, type Ctx } from './context';

/**
 * Adopts content the design already has around a list instead of generating a second copy:
 * the pagination text ("Showing 1–4 of 4 devices", "Page 1 of 1"), the previous and next
 * buttons, and summary cards whose number is a count of the list ("Total devices 4").
 * Nothing is invented: an element is adopted only when its text has an unmistakable form
 * and, for counts, the design's own number agrees with the sample rows.
 */

const RANGE = /^(showing\s+)\d+(\s*(?:[–—-]|to)\s*)\d+(\s+of\s+)\d+(?:\s+(.+))?$/i;
const PAGE_LABEL = /^page\s+\d+\s+of\s+\d+$/i;
const PREVIOUS = /^(?:previous|prev)$/i;
const NEXT = /^next$/i;

export interface PagerNames {
  /** Computed names (call with `()`), the query expression and methods of the list. */
  matches: string;
  query: string;
  current: string;
  pagerLabel: string;
  prev: string;
  next: string;
  hasPrev: string;
  hasNext: string;
}

export interface AdoptedPager {
  prev: boolean;
  next: boolean;
  label: boolean;
  range: boolean;
}

/** The element holding exactly this text and nothing else, outside repeated rows. */
function textElements(scope: ViewElement, skip: ReadonlySet<ViewElement>): ViewElement[] {
  const found: ViewElement[] = [];
  walk(scope, ({ el, inRepeat }) => {
    if (inRepeat || skip.has(el)) return;
    if (el.children.length === 1 && el.children[0]?.type === 'text') found.push(el);
  });
  return found;
}

function dropClickTarget(ctx: Ctx, output: string): void {
  for (let k = ctx.out.clickTargets.length - 1; k >= 0; k -= 1)
    if (ctx.out.clickTargets[k]?.output === output) ctx.out.clickTargets.splice(k, 1);
}

export function adoptDesignPager(
  ctx: Ctx,
  names: PagerNames,
  scope: ViewElement,
  skip: ReadonlySet<ViewElement>,
): AdoptedPager {
  const adopted: AdoptedPager = { prev: false, next: false, label: false, range: false };
  for (const e of textElements(scope, skip)) {
    const text = viewText(e).trim();
    if (!adopted.range && RANGE.test(text)) {
      const m = RANGE.exec(text) as RegExpExecArray;
      const noun = m[4] ? ` ${m[4]}` : '';
      const label = ctx.member('range label');
      ctx.computed(label, 'string', [
        `const total = this.${names.matches}().length;`,
        `const size = this.${names.query}.pageSize;`,
        `const first = total === 0 ? 0 : (this.${names.current}() - 1) * size + 1;`,
        `const last = Math.min(total, this.${names.current}() * size);`,
        `return ${ctx.q(m[1] as string)} + String(first) + ${ctx.q(m[2] as string)} + String(last) + ${ctx.q(m[3] as string)} + String(total) + ${ctx.q(noun)};`,
      ]);
      e.children = [{ type: 'interp', expr: `${label}()` }];
      adopted.range = true;
    } else if (!adopted.label && PAGE_LABEL.test(text)) {
      e.children = [{ type: 'interp', expr: `${names.pagerLabel}()` }];
      adopted.label = true;
    } else if (e.tag === 'button' && (PREVIOUS.test(text) || NEXT.test(text))) {
      const isPrev = PREVIOUS.test(text);
      if (isPrev ? adopted.prev : adopted.next) continue;
      const click = getAttr(e, '(click)');
      if (click) dropClickTarget(ctx, click.slice(0, click.indexOf('.')));
      removeAttr(e, '(click)', '[disabled]', 'disabled');
      setAttr(e, bind('(click)', `${isPrev ? names.prev : names.next}()`));
      setAttr(e, bind('[disabled]', `!${isPrev ? names.hasPrev : names.hasNext}()`));
      if (isPrev) adopted.prev = true;
      else adopted.next = true;
    }
  }
  return adopted;
}

interface CardPair {
  parent: ViewElement;
  number: ViewElement;
  label: ViewElement;
}

/**
 * Cards of text elements outside repeated rows: an integer and a caption, optionally with a
 * description. With a description the order must be unambiguous: caption, number, description or
 * number, caption, description. Anything else is left alone.
 */
function cards(ctx: Ctx, skip: ReadonlySet<ViewElement>): CardPair[] {
  const out: CardPair[] = [];
  walk(ctx.out.root, ({ el, inRepeat }) => {
    if (inRepeat || skip.has(el)) return;
    const kids = el.children.filter((c: ViewNode) => c.type === 'element') as ViewElement[];
    if ((kids.length !== 2 && kids.length !== 3) || el.children.length !== kids.length) return;
    const single = kids.every((k) => k.children.length === 1 && k.children[0]?.type === 'text');
    if (!single) return;
    const numeric = (k: ViewElement) => /^\d+$/.test(viewText(k).trim());
    const numbers = kids.filter(numeric);
    if (numbers.length !== 1) return;
    const number = numbers[0] as ViewElement;
    const at = kids.indexOf(number);
    if (kids.length === 2) {
      out.push({ parent: el, number, label: kids[1 - at] as ViewElement });
    } else if (at === 1) out.push({ parent: el, number, label: kids[0] as ViewElement });
    else if (at === 0) out.push({ parent: el, number, label: kids[1] as ViewElement });
  });
  return out;
}

const reported = new WeakMap<Ctx, Set<string>>();
const TOTAL = /^(?:total|all)\b/i;

/**
 * Summary cards become derived counts: "Total …" counts the available rows and a caption equal to
 * one value of one list field counts the rows with that value. The design's number must equal
 * the count of the sample rows; otherwise the card is kept as designed and reported.
 */
export function bindDesignCounts(
  ctx: Ctx,
  r: RepeatDef,
  read: string,
  isRemoved: ((row: string) => string) | null,
  skip: ReadonlySet<ViewElement>,
): void {
  const v = r.itemVar;
  const rows = r.fields[0]?.values.length ?? 0;
  const list = ctx.member(`available ${r.listName}`);
  let declared = false;
  const available = (): string => {
    if (!declared) {
      declared = true;
      ctx.computed(list, `readonly ${r.itemType}[]`, [
        isRemoved ? `this.${read}.filter((${v}) => !${isRemoved(v)})` : `this.${read}`,
      ]);
    }
    return list;
  };
  for (const card of cards(ctx, skip)) {
    const shown = Number(viewText(card.number).trim());
    const caption = viewText(card.label).trim();
    let filter: string | null = null;
    let sample = -1;
    if (!r.model && rows > 0) {
      if (TOTAL.test(caption)) {
        // "Total" is ambiguous when the component holds several lists.
        if (ctx.out.repeats.length === 1) {
          sample = rows;
          filter = '';
        }
      } else {
        const hits = r.fields.filter((f) =>
          f.values.some((x) => x.trim().toLowerCase() === caption.toLowerCase()),
        );
        const field = hits.length === 1 ? hits[0] : undefined;
        if (field) {
          const value = field.values.find((x) => x.trim().toLowerCase() === caption.toLowerCase());
          sample = field.values.filter((x) => x === value).length;
          filter = `.filter((${v}) => ${v}.${field.name} === ${ctx.q(value as string)})`;
        }
      }
    }
    if (filter === null || sample !== shown) {
      // Several lists look at the same card: it is reported once.
      const seen = reported.get(ctx) ?? new Set<string>();
      reported.set(ctx, seen);
      if (seen.has(card.number.irId)) continue;
      seen.add(card.number.irId);
      ctx.finding(
        'LC-INT-010',
        'info',
        `The number ${shown} next to "${caption}" is static text: it could not be tied to the list "${r.listName}" reliably${filter !== null ? ` (the sample rows give ${sample})` : ''}.`,
        ctx.node(card.number.irId),
        `Name the caption after a list value (for example "${r.fields.find((f) => f.values.length)?.values[0] ?? 'Active'}") or "Total", or bind the number by hand.`,
      );
      continue;
    }
    const count = ctx.member(`${caption} count`);
    ctx.computed(count, 'number', [`this.${available()}()${filter}.length`]);
    card.number.children = [{ type: 'interp', expr: `${count}()` }];
    const cls = card.number.classes[0];
    if (cls)
      ctx.spec(`should derive the "${caption.replace(/["\\]/g, '')}" count from the data`, [
        `const cell = (fixture.nativeElement as HTMLElement).querySelector(${ctx.q(`.${cls}`)});`,
        `expect(cell?.textContent?.trim()).toBe(${ctx.q(String(shown))});`,
      ]);
  }
}
