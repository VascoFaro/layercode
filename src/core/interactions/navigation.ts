import { humanize } from '../registry';
import { words } from '../security';
import type { ViewElement } from '../view';
import { attr, bind, Ctx, el, getAttr, I, removeAttr, setAttr, viewText, walk } from './context';
import { dropOutput, nameKind, simpleClick } from './overlays';

function slug(text: string, fallback: string, taken: Set<string>): string {
  let id = words(text).join('-').slice(0, 40) || fallback;
  for (let i = 2; taken.has(id); i += 1) id = `${id.replace(/-\d+$/, '')}-${i}`;
  taken.add(id);
  return id;
}

const elements = (e: ViewElement): ViewElement[] =>
  e.children.filter((c): c is ViewElement => c.type === 'element');

// ---- tabs -------------------------------------------------------------------------------------

const PANEL = new Set(['panel', 'tabpanel', 'tabcontent']);

export function setupTabs(ctx: Ctx): void {
  walk(ctx.out.root, ({ el: list, parent, inRepeat }) => {
    if (inRepeat || getAttr(list, 'role') !== 'tablist') return;
    const tabs = elements(list).filter((t) => getAttr(t, 'role') === 'tab');
    if (tabs.length < 2) return;
    const node = ctx.node(list.irId);
    const key = ctx.key('tabs', node?.name ?? 'tabs');
    const siblings = parent ? elements(parent) : [];
    const panels = siblings
      .slice(siblings.indexOf(list) + 1)
      .filter((s) => PANEL.has(nameKind(ctx.node(s.irId))))
      .slice(0, tabs.length);
    if (
      !ctx.offer({
        id: `tabs:${key}`,
        group: 'navigation',
        label: 'Tabs',
        target: node?.name ?? 'Tabs',
        description: `Selecting a tab ${panels.length ? 'shows its panel, ' : ''}sets aria-selected and a roving tabindex; arrow keys, Home and End move between tabs; the typed tab id is emitted.`,
        defaultOn: true,
      })
    )
      return;
    ctx.hidden();
    const base = node?.name ?? 'tabs';
    const taken = new Set<string>();
    const ids = tabs.map((t, i) => slug(viewText(t), `tab-${i + 1}`, taken));
    const tabType = ctx.type(`${base} tab`, 'TabId');
    ctx.declare([`export type ${tabType} = ${ids.map((x) => ctx.q(x)).join(' | ')};`]);
    const active = ctx.member(`active ${base} tab`);
    ctx.state(active, tabType, ctx.q(ids[0] as string));
    const change = ctx.member(`${base} tab change`);
    ctx.output(change, tabType);
    const select = ctx.member(`select ${base} tab`);
    const order = ctx.member(`${base} tab order`);
    const onKey = ctx.member(`on ${base} keydown`);
    ctx.add([
      `readonly ${order}: readonly ${tabType}[] = [${ids.map((x) => ctx.q(x)).join(', ')}];`,
    ]);
    ctx.method(`${select}(tab: ${tabType}): void`, [
      `if (this.${active}() === tab) {`,
      `${I}return;`,
      '}',
      `this.${active}.set(tab);`,
      `this.${change}.emit(tab);`,
    ]);
    ctx.method(`${onKey}(event: KeyboardEvent): void`, [
      `const count = this.${order}.length;`,
      `const current = this.${order}.indexOf(this.${active}());`,
      'const target =',
      `${I}event.key === ${ctx.q('ArrowRight')}`,
      `${I}${I}? (current + 1) % count`,
      `${I}${I}: event.key === ${ctx.q('ArrowLeft')}`,
      `${I}${I}${I}? (current + count - 1) % count`,
      `${I}${I}${I}: event.key === ${ctx.q('Home')}`,
      `${I}${I}${I}${I}? 0`,
      `${I}${I}${I}${I}: event.key === ${ctx.q('End')}`,
      `${I}${I}${I}${I}${I}? count - 1`,
      `${I}${I}${I}${I}${I}: -1;`,
      `const next = this.${order}[target];`,
      'if (next === undefined) {',
      `${I}return;`,
      '}',
      'event.preventDefault();',
      `this.${select}(next);`,
      'const list = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;',
      `list?.querySelectorAll<HTMLElement>(${ctx.q('[role="tab"]')}).item(target).focus();`,
    ]);
    setAttr(list, bind('(keydown)', `${onKey}($event)`));
    tabs.forEach((t, i) => {
      const id = ids[i] as string;
      const tabDom = ctx.domId(`${key} ${id} tab`);
      setAttr(t, attr('id', tabDom));
      setAttr(t, bind('[attr.aria-selected]', `${active}() === '${id}'`));
      setAttr(t, bind('[attr.tabindex]', `${active}() === '${id}' ? 0 : -1`));
      setAttr(t, bind('(click)', `${select}('${id}')`));
      const panel = panels[i];
      if (panel) {
        const pid = ctx.domId(`${key} ${id} panel`);
        setAttr(t, attr('aria-controls', pid));
        removeAttr(panel, 'role');
        setAttr(panel, attr('id', pid));
        setAttr(panel, attr('role', 'tabpanel'));
        setAttr(panel, attr('aria-labelledby', tabDom));
        setAttr(panel, attr('tabindex', '0'));
        setAttr(panel, bind('[hidden]', `${active}() !== '${id}'`));
      }
    });
    const lcls = list.classes[0];
    const second = ids[1] as string;
    ctx.spec(`should switch ${humanize(base).toLowerCase()} with the keyboard`, [
      'const host = fixture.nativeElement as HTMLElement;',
      `const tabs = Array.from(host.querySelectorAll<HTMLElement>(${ctx.q(lcls ? `.${lcls} [role="tab"]` : '[role="tab"]')}));`,
      `expect(tabs[0]?.getAttribute(${ctx.q('aria-selected')})).toBe(${ctx.q('true')});`,
      `const changes: ${tabType}[] = [];`,
      `component.${change}.subscribe((tab) => changes.push(tab));`,
      `tabs[0]?.dispatchEvent(new KeyboardEvent(${ctx.q('keydown')}, { key: ${ctx.q('ArrowRight')}, bubbles: true }));`,
      'fixture.detectChanges();',
      `expect(changes).toEqual([${ctx.q(second)}]);`,
      `expect(tabs[1]?.getAttribute(${ctx.q('aria-selected')})).toBe(${ctx.q('true')});`,
      `expect(tabs[1]?.getAttribute(${ctx.q('tabindex')})).toBe(${ctx.q('0')});`,
      ...(panels.length > 1
        ? [
            `const panels = Array.from(host.querySelectorAll<HTMLElement>(${ctx.q('[role="tabpanel"]')}));`,
            'expect(panels[0]?.hidden).toBe(true);',
            'expect(panels[1]?.hidden).toBe(false);',
          ]
        : []),
    ]);
  });
}

// ---- accordion and collapsible sections -------------------------------------------------------

const ACCORDION = new Set(['accordion']);
const COLLAPSIBLE = new Set(['collapsible', 'disclosure', 'expander', 'expandable', 'details']);

export function setupDisclosures(ctx: Ctx): void {
  walk(ctx.out.root, ({ el: e, inRepeat }) => {
    if (inRepeat) return;
    const node = ctx.node(e.irId);
    const kind = nameKind(node);
    const accordion = ACCORDION.has(kind);
    if (!accordion && !COLLAPSIBLE.has(kind)) return;
    const sections = accordion ? elements(e) : [e];
    const usable = sections.filter((s) => elements(s).length >= 2);
    if (usable.length === 0) return;
    const key = ctx.key(accordion ? 'accordion' : 'collapsible', node?.name ?? kind);
    if (
      !ctx.offer({
        id: `${accordion ? 'accordion' : 'collapsible'}:${key}`,
        group: 'navigation',
        label: accordion ? 'Accordion' : 'Collapsible section',
        target: node?.name ?? kind,
        description: accordion
          ? 'Each section header becomes a button with aria-expanded; opening one section closes the others; the typed section id is emitted.'
          : 'The first child becomes a disclosure button with aria-expanded that shows and hides the rest.',
        defaultOn: true,
      })
    )
      return;
    ctx.hidden();
    const base = node?.name ?? kind;
    const taken = new Set<string>();
    const ids = usable.map((s, i) =>
      slug(viewText(elements(s)[0] as ViewElement), `section-${i + 1}`, taken),
    );
    const sectionType = ctx.type(`${base} section`, 'SectionId');
    ctx.declare([`export type ${sectionType} = ${ids.map((x) => ctx.q(x)).join(' | ')};`]);
    const expanded = ctx.member(`expanded ${base} sections`);
    ctx.state(expanded, `readonly ${sectionType}[]`, `[${ctx.q(ids[0] as string)}]`);
    const toggled = ctx.member(`${base} toggled`);
    const eventType = ctx.type(`${base} toggle`, 'SectionToggle');
    ctx.declare([
      `export interface ${eventType} {`,
      `${I}readonly section: ${sectionType};`,
      `${I}readonly expanded: boolean;`,
      '}',
    ]);
    ctx.output(toggled, eventType);
    const isOpen = ctx.member(`is ${base} section expanded`);
    const toggle = ctx.member(`toggle ${base} section`);
    ctx.method(`${isOpen}(section: ${sectionType}): boolean`, [
      `return this.${expanded}().includes(section);`,
    ]);
    ctx.method(`${toggle}(section: ${sectionType}): void`, [
      `const expanded = !this.${isOpen}(section);`,
      accordion
        ? `this.${expanded}.set(expanded ? [section] : []);`
        : `this.${expanded}.update((open) => (expanded ? [...open, section] : open.filter((item) => item !== section)));`,
      `this.${toggled}.emit({ section, expanded });`,
    ]);
    const regionClass = ctx.cls(`${base} region`);
    const buttonClass = ctx.cls(`${base} trigger`);
    ctx.rule(regionClass, [['display', 'contents']]);
    ctx.rule(buttonClass, [
      ['all', 'unset'],
      ['cursor', 'pointer'],
      ['display', 'block'],
      ['width', '100%'],
    ]);
    usable.forEach((s, i) => {
      const id = ids[i] as string;
      const [head, ...body] = elements(s) as [ViewElement, ...ViewElement[]];
      const regionId = ctx.domId(`${key} ${id}`);
      const headId = ctx.domId(`${key} ${id} header`);
      if (head.tag === 'button') {
        dropOutput(ctx, simpleClick(head));
        setAttr(head, attr('id', headId));
        setAttr(head, attr('aria-controls', regionId));
        setAttr(head, bind('[attr.aria-expanded]', `${isOpen}('${id}')`));
        setAttr(head, bind('(click)', `${toggle}('${id}')`));
      } else {
        head.children = [
          el(
            'button',
            [buttonClass],
            [
              attr('type', 'button'),
              attr('id', headId),
              attr('aria-controls', regionId),
              bind('[attr.aria-expanded]', `${isOpen}('${id}')`),
              bind('(click)', `${toggle}('${id}')`),
            ],
            head.children,
          ),
        ];
      }
      const region = el(
        'div',
        [regionClass],
        [
          attr('id', regionId),
          attr('role', 'region'),
          attr('aria-labelledby', headId),
          bind('[hidden]', `!${isOpen}('${id}')`),
        ],
        body,
      );
      s.children = s.children.filter((c) => !body.includes(c as ViewElement));
      s.children.splice(s.children.indexOf(head) + 1, 0, region);
    });
    const last = ids[ids.length - 1] as string;
    ctx.spec(`should expand and collapse ${humanize(base).toLowerCase()}`, [
      'const host = fixture.nativeElement as HTMLElement;',
      `const triggers = Array.from(host.querySelectorAll<HTMLElement>(${ctx.q(`[aria-controls^="${ctx.block}-${key}"]`)}));`,
      `const events: ${eventType}[] = [];`,
      `component.${toggled}.subscribe((event) => events.push(event));`,
      `expect(triggers[0]?.getAttribute(${ctx.q('aria-expanded')})).toBe(${ctx.q('true')});`,
      `triggers[${ids.length - 1}]?.click();`,
      'fixture.detectChanges();',
      ids.length > 1
        ? `expect(events).toEqual([{ section: ${ctx.q(last)}, expanded: true }]);`
        : `expect(events).toEqual([{ section: ${ctx.q(last)}, expanded: false }]);`,
      ...(accordion && ids.length > 1
        ? [`expect(triggers[0]?.getAttribute(${ctx.q('aria-expanded')})).toBe(${ctx.q('false')});`]
        : []),
    ]);
  });
}

// ---- visibility toggles (sidebars, drawers, panels) --------------------------------------------

const TOGGLE_TARGET = new Set(['sidebar', 'drawer', 'sidepanel', 'filters', 'filterpanel']);
const TOGGLE_LABEL = /toggle|menu|sidebar|drawer|filters|show|hide|collapse|expand|panel/i;

export function setupToggles(ctx: Ctx): void {
  const targets: ViewElement[] = [];
  walk(ctx.out.root, ({ el: e, inRepeat }) => {
    if (inRepeat || e === ctx.out.root) return;
    const node = ctx.node(e.irId);
    const kind = nameKind(node);
    const sidebarNav =
      getAttr(e, 'role') === undefined &&
      e.tag === 'nav' &&
      /sidebar|drawer/i.test(node?.name ?? '');
    if (TOGGLE_TARGET.has(kind) || sidebarNav) targets.push(e);
  });
  const target = targets[0];
  if (!target) return;
  const tnode = ctx.node(target.irId);
  const inside = new Set<ViewElement>();
  walk(target, ({ el: b }) => inside.add(b));
  let wired = false;
  walk(ctx.out.root, ({ el: b, inRepeat }) => {
    const click = simpleClick(b);
    if (inRepeat || !click || inside.has(b) || wired) return;
    const label = viewText(b) || getAttr(b, 'aria-label') || ctx.node(b.irId)?.name || 'Button';
    const output = click.slice(0, click.indexOf('.'));
    const on = ctx.offer({
      id: `button:${ctx.key('button-toggle', `${output} ${tnode?.name ?? 'panel'}`)}:toggle`,
      group: 'button',
      label: `Toggle "${humanize(tnode?.name ?? 'panel')}"`,
      target: ctx.node(b.irId)?.name ?? label,
      description: `Clicking "${label}" shows and hides the element, with aria-expanded and aria-controls; the visibility is emitted.`,
      defaultOn: TOGGLE_LABEL.test(label),
    });
    if (!on) return;
    wired = true;
    ctx.hidden();
    const base = tnode?.name ?? 'panel';
    const visible = ctx.member(`${base} visible`);
    ctx.state(visible, 'boolean', 'true');
    const change = ctx.member(`${base} visibility change`);
    ctx.output(change, 'boolean');
    const toggle = ctx.member(`toggle ${base}`);
    dropOutput(ctx, click);
    ctx.method(`${toggle}(): void`, [
      `const next = !this.${visible}();`,
      `this.${visible}.set(next);`,
      `this.${change}.emit(next);`,
    ]);
    const tid = ctx.domId(`${base}`);
    setAttr(target, attr('id', tid));
    setAttr(target, bind('[hidden]', `!${visible}()`));
    setAttr(b, attr('aria-controls', tid));
    setAttr(b, bind('[attr.aria-expanded]', `${visible}()`));
    setAttr(b, bind('(click)', `${toggle}()`));
    const cls = b.classes[0];
    ctx.spec(`should toggle ${humanize(base).toLowerCase()}`, [
      'const host = fixture.nativeElement as HTMLElement;',
      `const target = host.querySelector<HTMLElement>(${ctx.q(`#${tid}`)});`,
      'const changes: boolean[] = [];',
      `component.${change}.subscribe((value) => changes.push(value));`,
      cls
        ? `host.querySelector<HTMLButtonElement>(${ctx.q(`.${cls}`)})?.click();`
        : `component.${toggle}();`,
      'fixture.detectChanges();',
      'expect(target?.hidden).toBe(true);',
      'expect(changes).toEqual([false]);',
    ]);
  });
}

// ---- navigation menus -------------------------------------------------------------------------

export function setupNavigation(ctx: Ctx): void {
  walk(ctx.out.root, ({ el: nav, inRepeat }) => {
    if (inRepeat || nav.tag !== 'nav') return;
    const items: ViewElement[] = [];
    walk(nav, ({ el: i, inRepeat: r }) => {
      if (!r && (i.tag === 'a' || (i.tag === 'button' && simpleClick(i))) && i !== nav)
        items.push(i);
    });
    if (items.length < 2) return;
    const node = ctx.node(nav.irId);
    const key = ctx.key('nav', node?.name ?? 'navigation');
    if (
      !ctx.offer({
        id: `nav:${key}`,
        group: 'navigation',
        label: 'Navigation menu',
        target: node?.name ?? 'Navigation',
        description:
          'The chosen item gets aria-current="page" and its typed id is emitted; connect it to your router.',
        defaultOn: true,
      })
    )
      return;
    const base = node?.name ?? 'navigation';
    const taken = new Set<string>();
    const ids = items.map((it, i) => slug(viewText(it), `item-${i + 1}`, taken));
    const itemType = ctx.type(`${base} item`, 'NavItem');
    ctx.declare([`export type ${itemType} = ${ids.map((x) => ctx.q(x)).join(' | ')};`]);
    const current = ctx.member(`current ${base} item`);
    ctx.state(current, itemType, ctx.q(ids[0] as string));
    const navigate = ctx.member(`${base} navigate`);
    ctx.output(navigate, itemType);
    const go = ctx.member(`go to ${base} item`);
    ctx.method(`${go}(event: Event, item: ${itemType}): void`, [
      'event.preventDefault();',
      `this.${current}.set(item);`,
      `this.${navigate}.emit(item);`,
    ]);
    items.forEach((it, i) => {
      const id = ids[i] as string;
      dropOutput(ctx, simpleClick(it));
      setAttr(it, bind('[attr.aria-current]', `${current}() === '${id}' ? 'page' : null`));
      setAttr(it, bind('(click)', `${go}($event, '${id}')`));
    });
    const ncls = nav.classes[0];
    ctx.spec(`should mark the current ${humanize(base).toLowerCase()} item`, [
      'const host = fixture.nativeElement as HTMLElement;',
      `const items = Array.from(host.querySelectorAll<HTMLElement>(${ctx.q(ncls ? `.${ncls} a, .${ncls} button` : 'nav a, nav button')}));`,
      `const visited: ${itemType}[] = [];`,
      `component.${navigate}.subscribe((item) => visited.push(item));`,
      'items[1]?.click();',
      'fixture.detectChanges();',
      `expect(visited).toEqual([${ctx.q(ids[1] as string)}]);`,
      `expect(items[1]?.getAttribute(${ctx.q('aria-current')})).toBe(${ctx.q('page')});`,
      `expect(items[0]?.hasAttribute(${ctx.q('aria-current')})).toBe(false);`,
    ]);
  });
}
