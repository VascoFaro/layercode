import type { IRNode } from '../ir';
import { humanize } from '../registry';
import { words } from '../security';
import type { ViewElement, ViewNode } from '../view';
import {
  attr,
  bind,
  Ctx,
  el,
  getAttr,
  I,
  own,
  removeAttr,
  setAttr,
  viewText,
  walk,
} from './context';
import { DESTRUCTIVE, dialogIntent, intentOf, matchScore, type Intent } from './intent';

/** Normalised first segment of a layer name: "Toast/Success" → "toast". */
export function nameKind(node: IRNode | undefined): string {
  const raw = node?.component?.name ?? node?.name ?? '';
  return (raw.split('/')[0] ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function nameVariant(node: IRNode | undefined): string {
  const raw = node?.name ?? '';
  return (raw.split('/')[1] ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

const CANCEL = /\b(cancel|close|dismiss|no|back|keep|not now)\b/i;
const CONFIRM =
  /\b(confirm|ok|yes|delete|remove|save|continue|apply|submit|done|accept|discard)\b/i;
const STOP = new Set([
  'the',
  'this',
  'that',
  'and',
  'for',
  'with',
  'you',
  'your',
  'are',
  'item',
  'dialog',
  'modal',
]);

/** Removes a builder output (and its generated click test) that an interaction replaces. */
export function dropOutput(ctx: Ctx, click: string | null | undefined): void {
  if (!click) return;
  const name = click.slice(0, click.indexOf('.'));
  const i = ctx.out.outputs.findIndex((o) => o.name === name);
  if (i >= 0) ctx.out.outputs.splice(i, 1);
  for (let k = ctx.out.clickTargets.length - 1; k >= 0; k -= 1)
    if (ctx.out.clickTargets[k]?.output === name) ctx.out.clickTargets.splice(k, 1);
}

/** Plain `name.emit()` click binding of a button outside rows. */
export function simpleClick(e: ViewElement): string | null {
  const click = getAttr(e, '(click)');
  return e.tag === 'button' && click && /^\w+\.emit\(\)$/.test(click) ? click : null;
}

export interface DialogApi {
  key: string;
  label: string;
  open: string;
  /** Method that confirms the dialog (closes it and runs pending work). */
  confirm: string;
  /** Method that cancels the dialog. */
  cancel: string;
  /** Outputs emitted on confirm and on cancel. */
  confirmed: string;
  cancelled: string;
  element: ViewElement;
  /** What the dialog is about, for matching the buttons that open it. */
  intent: Intent;
  /** Normalised variant of the dialog layer name ("Dialog/Remove device" → "removedevice"). */
  layerVariant: string;
  /**
   * Registers work that runs only when this dialog is confirmed after `name` opened it; returns
   * the statements that open the dialog for it.
   */
  confirmAction(name: string, onConfirm: string[]): string[];
  /** True once a row action uses this dialog for confirmation. */
  usedByRows(): boolean;
  /** Registers work to run on confirmation for a pending row; returns the request statement. */
  confirmRow(
    rowType: string,
    onConfirm: (rowExpr: string) => string[],
  ): (rowExpr: string) => string[];
}

export function significant(text: string): Set<string> {
  return new Set(words(text).filter((w) => w.length >= 3 && !STOP.has(w)));
}

export function setupDialogs(ctx: Ctx): DialogApi[] {
  const apis: DialogApi[] = [];
  walk(ctx.out.root, ({ el: e, inRepeat }) => {
    if (inRepeat || getAttr(e, 'role') !== 'dialog') return;
    const node = ctx.node(e.irId);
    const key = ctx.key('dialog', node?.name ?? 'dialog');
    const id = `dialog:${key}`;
    const heading = findHeading(e);
    const label = heading ? viewText(heading) : humanize(node?.name ?? 'Dialog');
    if (
      !ctx.offer({
        id,
        group: 'dialog',
        label: 'Native dialog',
        target: node?.name ?? 'Dialog',
        description:
          'A native <dialog> opened as a modal: focus moves into it and returns on close, Escape cancels, confirm and cancel buttons emit typed events.',
        defaultOn: true,
      })
    )
      return;
    apis.push(buildDialog(ctx, e, node, key, label, heading));
  });
  return apis;
}

function findHeading(root: ViewElement): ViewElement | null {
  let found: ViewElement | null = null;
  walk(root, ({ el: e }) => {
    if (!found && /^h[1-6]$/.test(e.tag)) found = e;
  });
  return found;
}

function buildDialog(
  ctx: Ctx,
  e: ViewElement,
  node: IRNode | undefined,
  key: string,
  label: string,
  heading: ViewElement | null,
): DialogApi {
  const base = ctx.member(`${node?.name ?? 'dialog'} dialog`);
  const open = ctx.member(`open ${base}`);
  const close = ctx.member(`close ${base}`);
  const confirm = ctx.member(`confirm ${base}`);
  const cancel = ctx.member(`cancel ${base}`);
  const onCancel = ctx.member(`on ${base} cancel`);
  const confirmed = ctx.member(`${base} confirmed`);
  const cancelled = ctx.member(`${base} cancelled`);
  e.tag = 'dialog';
  removeAttr(e, 'role', 'aria-modal');
  if (heading) {
    const hid = ctx.domId(`${key} title`);
    setAttr(heading, attr('id', hid));
    removeAttr(e, 'aria-label');
    setAttr(e, attr('aria-labelledby', hid));
  } else setAttr(e, attr('aria-label', label));
  setAttr(e, { name: `#${base}`, value: null, kind: 'static' });
  setAttr(e, bind('(cancel)', `${onCancel}($event)`));

  let confirmButton: ViewElement | null = null;
  let cancelButton: ViewElement | null = null;
  walk(e, ({ el: b, inRepeat }) => {
    const click = simpleClick(b);
    if (inRepeat || !click) return;
    const text = `${viewText(b)} ${getAttr(b, 'aria-label') ?? ''}`;
    const variant = nameVariant(ctx.node(b.irId));
    if (!cancelButton && (CANCEL.test(text) || variant === 'secondary' || variant === 'tertiary')) {
      cancelButton = b;
      dropOutput(ctx, click);
      setAttr(b, bind('(click)', `${cancel}()`));
      setAttr(b, attr('autofocus', null));
    } else if (
      !confirmButton &&
      (CONFIRM.test(text) || variant === 'primary' || variant === 'danger')
    ) {
      confirmButton = b;
      dropOutput(ctx, click);
      setAttr(b, bind('(click)', `${confirm}()`));
    }
  });

  ctx.code.core.add('ViewChild');
  ctx.code.core.add('ElementRef');
  ctx.add([`@ViewChild(${ctx.q(base)}) ${base}?: ElementRef<HTMLDialogElement>;`]);
  ctx.output(confirmed, 'void');
  ctx.output(cancelled, 'void');
  const pending: { type: string; name: string; run: (rowExpr: string) => string[] }[] = [];
  const actions: { name: string; run: string[] }[] = [];
  let pendingAction = '';

  ctx.finalizers.push(() => {
    if (pendingAction)
      ctx.state(pendingAction, `${actions.map((a) => ctx.q(a.name)).join(' | ')} | null`, 'null');
    ctx.method(`${open}(): void`, [
      `const dialog = this.${base}?.nativeElement;`,
      'if (dialog && !dialog.open) {',
      `${I}dialog.showModal();`,
      '}',
    ]);
    ctx.method(`${close}(): void`, [`this.${base}?.nativeElement.close();`]);
    const confirmBody = [`this.${close}();`];
    if (pendingAction) {
      confirmBody.push(
        `const action = this.${pendingAction}();`,
        `this.${pendingAction}.set(null);`,
      );
      for (const a of actions)
        confirmBody.push(`if (action === ${ctx.q(a.name)}) {`, ...a.run.map((l) => I + l), '}');
    }
    for (const p of pending)
      confirmBody.push(
        `const ${p.name}Row = this.${p.name}();`,
        `this.${p.name}.set(null);`,
        `if (${p.name}Row) {`,
        ...p.run(`${p.name}Row`).map((l) => I + l),
        '}',
      );
    confirmBody.push(`this.${confirmed}.emit();`);
    ctx.method(`${confirm}(): void`, confirmBody);
    const cancelBody = [
      `this.${close}();`,
      ...(pendingAction ? [`this.${pendingAction}.set(null);`] : []),
      ...pending.map((p) => `this.${p.name}.set(null);`),
      `this.${cancelled}.emit();`,
    ];
    ctx.method(`${cancel}(): void`, cancelBody);
    ctx.method(`${onCancel}(event: Event): void`, ['event.preventDefault();', `this.${cancel}();`]);
  });

  // A modal dialog is placed by the browser in the top layer, not by the design's coordinates.
  const cls = e.classes[0];
  for (const r of ctx.out.rules) {
    if (r.className !== cls || r.suffix !== '') continue;
    r.decls = r.decls.filter(
      ([p]) => !['position', 'left', 'top', 'right', 'bottom', 'z-index', 'margin'].includes(p),
    );
    r.decls.push(['margin', 'auto']);
    if (!r.decls.some(([p]) => p === 'border')) r.decls.push(['border', '0']);
    if (!r.decls.some(([p]) => p === 'padding')) r.decls.push(['padding', '0']);
  }
  if (cls) {
    ctx.rule(cls, [['background-color', 'rgba(0, 0, 0, 0.4)']], '::backdrop');
    // The design's own `display` would otherwise keep a closed dialog on the page.
    ctx.rule(cls, [['display', 'none']], ':not([open])');
  }

  const sel = cls ? `dialog.${cls}` : 'dialog';
  const q = (x: string) => ctx.q(x);
  const btnSel = (b: ViewElement | null) => (b && b.classes[0] ? `${sel} .${b.classes[0]}` : null);
  const confirmSel = btnSel(confirmButton);
  ctx.spec(`should open the ${humanize(base).toLowerCase()} and confirm it`, [
    'const host = fixture.nativeElement as HTMLElement;',
    `const dialog = host.querySelector<HTMLDialogElement>(${q(sel)});`,
    'expect(dialog?.open).toBe(false);',
    `expect(dialog ? getComputedStyle(dialog).display : ${q('')}).toBe(${q('none')});`,
    `component.${open}();`,
    'expect(dialog?.open).toBe(true);',
    `expect(dialog ? getComputedStyle(dialog).display : ${q('none')}).not.toBe(${q('none')});`,
    'let confirmed = 0;',
    `component.${confirmed}.subscribe(() => {`,
    `${I}confirmed += 1;`,
    '});',
    confirmSel
      ? `host.querySelector<HTMLButtonElement>(${q(confirmSel)})?.click();`
      : `component.${confirm}();`,
    'expect(dialog?.open).toBe(false);',
    'expect(confirmed).toBe(1);',
  ]);
  ctx.spec(`should cancel the ${humanize(base).toLowerCase()} with Escape`, [
    'const host = fixture.nativeElement as HTMLElement;',
    `const dialog = host.querySelector<HTMLDialogElement>(${q(sel)});`,
    `component.${open}();`,
    'let cancelled = 0;',
    `component.${cancelled}.subscribe(() => {`,
    `${I}cancelled += 1;`,
    '});',
    `dialog?.dispatchEvent(new Event(${q('cancel')}, { cancelable: true }));`,
    'expect(dialog?.open).toBe(false);',
    `expect(dialog ? getComputedStyle(dialog).display : ${q('')}).toBe(${q('none')});`,
    'expect(cancelled).toBe(1);',
  ]);

  const layerVariant = (node?.name ?? '').split('/').slice(1).join(' ');
  return {
    key,
    label,
    open,
    confirm,
    cancel,
    confirmed,
    cancelled,
    element: e,
    intent: dialogIntent(layerVariant, label, confirmButton ? viewText(confirmButton) : ''),
    layerVariant: flatName(layerVariant),
    confirmAction(name, onConfirm) {
      if (!pendingAction) pendingAction = ctx.member(`pending ${base} action`);
      actions.push({ name, run: onConfirm });
      return [`this.${pendingAction}.set(${ctx.q(name)});`, `this.${open}();`];
    },
    usedByRows: () => pending.length > 0,
    confirmRow(rowType, onConfirm) {
      let entry = pending.find((p) => p.type === rowType);
      if (!entry) {
        const name = ctx.member(`pending ${base} ${rowType}`);
        ctx.state(name, `${rowType} | null`, 'null');
        entry = { type: rowType, name, run: onConfirm };
        pending.push(entry);
      } else {
        const previous = entry.run;
        entry.run = (rowExpr) => [...previous(rowExpr), ...onConfirm(rowExpr)];
      }
      const n = entry.name;
      return (rowExpr: string) => [`this.${n}.set(${rowExpr});`, `this.${open}();`];
    },
  };
}

function flatName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** The dialog that confirms an action, or null when no dialog fits or several fit equally. */
export function bestDialog(
  dialogs: DialogApi[],
  action: Intent,
  layerVariant = '',
): { dialog: DialogApi | null; score: number; tied: DialogApi[] } {
  const scored = dialogs
    .map((d) => ({
      d,
      score: matchScore(action, d.intent, layerVariant !== '' && layerVariant === d.layerVariant),
    }))
    .filter((x) => x.score > 0);
  const best = Math.max(0, ...scored.map((x) => x.score));
  const tied = scored.filter((x) => x.score === best).map((x) => x.d);
  return { dialog: tied.length === 1 ? (tied[0] as DialogApi) : null, score: best, tied };
}

/**
 * Buttons outside dialogs can open a dialog (functional example). A button opens a dialog only
 * when their intents agree: "Remove device" opens "Remove device?", "Add device" never does.
 * Every pair is still offered, so a designer can switch any association on or off explicitly.
 * A destructive action that opens its confirmation emits its event only after confirmation.
 */
export function wireDialogTriggers(
  ctx: Ctx,
  dialogs: DialogApi[],
  bulk?: (action: Intent) => BulkAction | null,
): void {
  if (dialogs.length === 0) return;
  const inside = new Set<ViewElement>();
  for (const d of dialogs) walk(d.element, ({ el: b }) => inside.add(b));
  const opened = new Set<DialogApi>();
  walk(ctx.out.root, ({ el: b, inRepeat }) => {
    const click = simpleClick(b);
    if (inRepeat || !click || inside.has(b)) return;
    const node = ctx.node(b.irId);
    const label = viewText(b) || node?.name || 'Button';
    const variant = flatName((node?.name ?? '').split('/').slice(1).join(' '));
    const action = intentOf(`${label} ${getAttr(b, 'aria-label') ?? ''}`);
    const match = bestDialog(dialogs, action, variant);
    const output = click.slice(0, click.indexOf('.'));
    if (match.tied.length > 1)
      ctx.finding(
        'LC-INT-008',
        'warning',
        `"${label}" could open several dialogs (${match.tied.map((d) => `"${d.label}"`).join(', ')}), so none is opened automatically.`,
        node,
        'Name the button after its dialog ("Button/Remove device" for "Dialog/Remove device"), or switch the association on in the Interactions tab.',
      );
    const pairId = (d: DialogApi) =>
      `button:${ctx.key('button-dialog', `${output} ${d.key}`)}:open-dialog`;
    const ids = new Map(dialogs.map((d) => [d, pairId(d)]));
    // Generated tests: a button of another intent never opens a dialog about the same object.
    const cls = b.classes[0];
    for (const d of dialogs) {
      const dcls = d.element.classes[0];
      const forced = own(ctx.config.interactions.toggles, ids.get(d) as string) === true;
      if (
        ctx.functional &&
        cls &&
        dcls &&
        match.dialog !== d &&
        !forced &&
        sharesObject(action, d.intent)
      )
        ctx.spec(`should not open "${d.label}" from "${label}"`, [
          'const host = fixture.nativeElement as HTMLElement;',
          `host.querySelector<HTMLButtonElement>(${ctx.q(`.${cls}`)})?.click();`,
          `expect(host.querySelector<HTMLDialogElement>(${ctx.q(`dialog.${dcls}`)})?.open).toBe(false);`,
        ]);
    }
    for (const d of dialogs) {
      const auto = match.dialog === d;
      const on = ctx.offer({
        id: ids.get(d) as string,
        group: 'button',
        label: `Open "${d.label}"`,
        target: node?.name ?? label,
        description: `Clicking "${label}" opens the dialog; the "${output}" event is still emitted.`,
        defaultOn: auto,
        ...(ctx.functional
          ? {}
          : {
              unavailable:
                'Generated in the functional example; with typed events, call the open method from your code.',
            }),
      });
      if (!on) continue;
      opened.add(d);
      const handler = ctx.member(`on ${output}`);
      const destructive = action.verb !== null && DESTRUCTIVE.has(action.verb) && auto;
      if (destructive) {
        // Nothing is removed until the user confirms: the event moves to the confirmation.
        const work = bulk?.(action) ?? null;
        const onConfirm = work ? [...work.confirm] : [`this.${output}.emit();`];
        if (work) {
          dropOutput(ctx, click);
          if (work.disabled) setAttr(b, bind('[disabled]', work.disabled));
        } else dropClickTest(ctx, output);
        ctx.method(`${handler}(): void`, [
          ...(work?.open ?? []),
          ...d.confirmAction(output, onConfirm),
        ]);
        setAttr(b, bind('(click)', `${handler}()`));
        destructiveSpecs(ctx, b, d, work ? null : output, label);
        if (work) work.specs(b, d);
        break;
      }
      ctx.method(`${handler}(): void`, [`this.${output}.emit();`, `this.${d.open}();`]);
      setAttr(b, bind('(click)', `${handler}()`));
      const dcls = d.element.classes[0];
      if (cls && dcls)
        ctx.spec(`should open "${d.label}" from "${label}"`, [
          'const host = fixture.nativeElement as HTMLElement;',
          `host.querySelector<HTMLButtonElement>(${ctx.q(`.${cls}`)})?.click();`,
          `expect(host.querySelector<HTMLDialogElement>(${ctx.q(`dialog.${dcls}`)})?.open).toBe(true);`,
        ]);
      break;
    }
  });
  for (const d of dialogs)
    if (!opened.has(d) && !d.usedByRows())
      ctx.finding(
        'LC-INT-007',
        'info',
        `No button was associated with the dialog "${d.label}": no action has the same intent.`,
        ctx.node(d.element.irId),
        'Name the opening button after the dialog ("Button/Remove device" for "Dialog/Remove device"), switch the association on in the Interactions tab, or call the open method from your code.',
      );
}

/** Work for a destructive toolbar action that acts on the selected rows of a list. */
export interface BulkAction {
  /** Statements run when the dialog is opened (they snapshot what the confirmation acts on). */
  open?: string[];
  /** Statements run on confirmation. */
  confirm: string[];
  /** Template expression that disables the button while nothing is selected. */
  disabled?: string;
  specs(button: ViewElement, dialog: DialogApi): void;
}

function sharesObject(a: Intent, b: Intent): boolean {
  return [...a.objects].some((o) => b.objects.has(o));
}

function dropClickTest(ctx: Ctx, output: string): void {
  for (let k = ctx.out.clickTargets.length - 1; k >= 0; k -= 1)
    if (ctx.out.clickTargets[k]?.output === output) ctx.out.clickTargets.splice(k, 1);
}

function destructiveSpecs(
  ctx: Ctx,
  b: ViewElement,
  d: DialogApi,
  output: string | null,
  label: string,
): void {
  const cls = b.classes[0];
  const dcls = d.element.classes[0];
  if (!cls || !dcls) return;
  const q = (x: string) => ctx.q(x);
  const opens = [
    'const host = fixture.nativeElement as HTMLElement;',
    `const dialog = host.querySelector<HTMLDialogElement>(${q(`dialog.${dcls}`)});`,
  ];
  if (!output) return;
  ctx.spec(`should emit ${output} only after "${label}" is confirmed`, [
    ...opens,
    'let emitted = 0;',
    `component.${output}.subscribe(() => {`,
    `${I}emitted += 1;`,
    '});',
    `host.querySelector<HTMLButtonElement>(${q(`.${cls}`)})?.click();`,
    'expect(dialog?.open).toBe(true);',
    'expect(emitted).toBe(0);',
    `component.${d.confirm}();`,
    'expect(emitted).toBe(1);',
  ]);
  ctx.spec(`should not emit ${output} when "${label}" is cancelled`, [
    ...opens,
    'let emitted = 0;',
    'let cancelled = 0;',
    `component.${output}.subscribe(() => {`,
    `${I}emitted += 1;`,
    '});',
    `component.${d.cancelled}.subscribe(() => {`,
    `${I}cancelled += 1;`,
    '});',
    `host.querySelector<HTMLButtonElement>(${q(`.${cls}`)})?.click();`,
    `component.${d.cancel}();`,
    'expect(dialog?.open).toBe(false);',
    'expect(emitted).toBe(0);',
    'expect(cancelled).toBe(1);',
  ]);
}

// ---- toasts -----------------------------------------------------------------------------------

export interface ToastApi {
  show(message: string): string;
}

const TOAST = new Set(['toast', 'snackbar', 'notification']);

export function setupToast(ctx: Ctx): ToastApi | null {
  let api: ToastApi | null = null;
  walk(ctx.out.root, ({ el: e, parent, inRepeat }) => {
    if (api || inRepeat || !parent) return;
    const node = ctx.node(e.irId);
    if (!TOAST.has(nameKind(node))) return;
    const key = ctx.key('toast', node?.name ?? 'toast');
    if (
      !ctx.offer({
        id: `toast:${key}`,
        group: 'feedback',
        label: 'Toast notifications',
        target: node?.name ?? 'Toast',
        description:
          'The toast becomes a polite live region; showToast(message) adds one, its close button dismisses it' +
          (ctx.config.interactions.toastMs > 0
            ? `, and it closes after ${ctx.config.interactions.toastMs} ms.`
            : '.'),
        defaultOn: true,
      })
    )
      return;
    const toastType = ctx.type('toast message', 'ToastMessage');
    ctx.declare([
      `export interface ${toastType} {`,
      `${I}readonly id: number;`,
      `${I}readonly text: string;`,
      '}',
    ]);
    const list = ctx.member('toasts');
    ctx.state(list, `readonly ${toastType}[]`, '[]');
    const counter = ctx.member('toast count');
    ctx.add([`private ${counter} = 0;`]);
    const show = ctx.member('show toast');
    const dismiss = ctx.member('dismiss toast');
    const designText = viewText(e);
    // The first static text becomes the message; a close button dismisses the toast.
    let replaced = false;
    const replace = (n: ViewElement): void => {
      n.children = n.children.map((c): ViewNode => {
        if (!replaced && c.type === 'text' && c.text.trim() !== '') {
          replaced = true;
          return { type: 'interp', expr: 'toast.text' };
        }
        if (c.type === 'element') replace(c);
        return c;
      });
    };
    replace(e);
    walk(e, ({ el: b }) => {
      const click = simpleClick(b);
      if (!click) return;
      dropOutput(ctx, click);
      setAttr(b, bind('(click)', `${dismiss}(toast.id)`));
      if (!getAttr(b, 'aria-label') && viewText(b) === '')
        setAttr(b, attr('aria-label', 'Dismiss'));
    });
    const ms = ctx.config.interactions.toastMs;
    const showBody = [
      `this.${counter} += 1;`,
      `const id = this.${counter};`,
      `this.${list}.update((items) => [...items, { id, text }]);`,
    ];
    if (ms > 0) {
      const timers = ctx.member('toast timers');
      ctx.add([`private readonly ${timers} = new Set<ReturnType<typeof setTimeout>>();`]);
      showBody.push(
        'const timer = setTimeout(() => {',
        `${I}this.${timers}.delete(timer);`,
        `${I}this.${dismiss}(id);`,
        `}, ${ms});`,
        `this.${timers}.add(timer);`,
      );
      ctx.onDestroy(`this.${timers}.forEach((timer) => clearTimeout(timer));`);
    }
    ctx.method(`${show}(text: string): void`, showBody);
    ctx.method(`${dismiss}(id: number): void`, [
      `this.${list}.update((items) => items.filter((item) => item.id !== id));`,
    ]);
    const regionClass = ctx.cls('toasts');
    const index = parent.children.indexOf(e);
    const trackFn = ctx.config.controlFlow === 'directives' ? ctx.member('track toast') : undefined;
    if (trackFn) {
      ctx.method(`${trackFn}(_index: number, toast: ${toastType}): number`, ['return toast.id;']);
      ctx.out.usesNgFor = true;
    }
    parent.children[index] = el(
      'div',
      [regionClass],
      [attr('role', 'status'), attr('aria-live', 'polite')],
      [
        {
          type: 'repeat',
          itemVar: 'toast',
          listExpr: `${list}()`,
          track: 'toast.id',
          ...(trackFn ? { trackFn } : {}),
          children: [e],
        },
      ],
    );
    ctx.rule(regionClass, [['display', 'contents']]);
    ctx.spec('should show and dismiss a toast', [
      'const host = fixture.nativeElement as HTMLElement;',
      `component.${show}(${ctx.q('Saved')});`,
      'fixture.detectChanges();',
      `expect(component.${list}().length).toBe(1);`,
      `expect(host.querySelector(${ctx.q(`.${regionClass}`)})?.textContent).toContain(${ctx.q('Saved')});`,
      `component.${dismiss}(component.${list}()[0]?.id ?? 0);`,
      'fixture.detectChanges();',
      `expect(component.${list}().length).toBe(0);`,
    ]);
    api = { show: (message: string) => `this.${show}(${ctx.q(message || designText)});` };
  });
  return api;
}

// ---- alerts, loading, progress, tooltips --------------------------------------------------------

const ALERT = new Set(['alert', 'banner', 'callout', 'notice', 'inlinealert']);
const SPINNER = new Set(['spinner', 'loader', 'loading', 'loadingindicator']);
const PROGRESS = new Set(['progress', 'progressbar', 'meter']);
const TOOLTIP = new Set(['tooltip', 'hint']);

export interface AlertApi {
  tone: 'error' | 'success';
  show: string;
  hide: string;
  /** Starts hidden (shown in response to an action). */
  startHidden(): void;
}

export function setupFeedback(ctx: Ctx): AlertApi[] {
  const alerts: AlertApi[] = [];
  walk(ctx.out.root, ({ el: e, parent, inRepeat }) => {
    if (inRepeat) return;
    const node = ctx.node(e.irId);
    const kind = nameKind(node);
    if (ALERT.has(kind)) {
      const a = alert(ctx, e, node);
      if (a) alerts.push(a);
    } else if (SPINNER.has(kind)) spinner(ctx, e, node);
    else if (PROGRESS.has(kind)) progress(ctx, e, node);
    else if (TOOLTIP.has(kind) && parent) tooltip(ctx, e, parent, node);
  });
  return alerts;
}

function alert(ctx: Ctx, e: ViewElement, node: IRNode | undefined): AlertApi | null {
  const key = ctx.key('alert', node?.name ?? 'alert');
  const variant = nameVariant(node);
  const tone: AlertApi['tone'] = /error|danger|warning|fail/.test(variant) ? 'error' : 'success';
  if (
    !ctx.offer({
      id: `alert:${key}`,
      group: 'feedback',
      label: tone === 'error' ? 'Error message' : 'Success message',
      target: node?.name ?? 'Alert',
      description: `An inline ${tone === 'error' ? 'alert (role="alert")' : 'status message (role="status")'} that can be shown, hidden and dismissed.`,
      defaultOn: true,
    })
  )
    return null;
  ctx.hidden();
  removeAttr(e, 'role');
  setAttr(e, attr('role', tone === 'error' ? 'alert' : 'status'));
  const base = ctx.member(`${node?.name ?? 'alert'} visible`);
  const show = ctx.member(`show ${node?.name ?? 'alert'}`);
  const hide = ctx.member(`hide ${node?.name ?? 'alert'}`);
  const dismissed = ctx.member(`${node?.name ?? 'alert'} dismissed`);
  let initial = 'true';
  ctx.finalizers.unshift(() => ctx.state(base, 'boolean', initial));
  ctx.method(`${show}(): void`, [`this.${base}.set(true);`]);
  ctx.method(`${hide}(): void`, [`this.${base}.set(false);`]);
  setAttr(e, bind('[hidden]', `!${base}()`));
  let closer = false;
  walk(e, ({ el: b }) => {
    const click = simpleClick(b);
    if (!click || closer) return;
    const text = `${viewText(b)} ${getAttr(b, 'aria-label') ?? ''}`;
    if (!/close|dismiss|×|x$/i.test(text.trim())) return;
    closer = true;
    dropOutput(ctx, click);
    const onDismiss = ctx.member(`dismiss ${node?.name ?? 'alert'}`);
    ctx.output(dismissed, 'void');
    ctx.method(`${onDismiss}(): void`, [`this.${hide}();`, `this.${dismissed}.emit();`]);
    setAttr(b, bind('(click)', `${onDismiss}()`));
  });
  const cls = e.classes[0];
  if (cls)
    ctx.spec(`should hide and show the ${humanize(node?.name ?? 'alert').toLowerCase()}`, [
      'const host = fixture.nativeElement as HTMLElement;',
      `component.${hide}();`,
      'fixture.detectChanges();',
      `expect(host.querySelector<HTMLElement>(${ctx.q(`.${cls}`)})?.hidden).toBe(true);`,
      `component.${show}();`,
      'fixture.detectChanges();',
      `expect(host.querySelector<HTMLElement>(${ctx.q(`.${cls}`)})?.hidden).toBe(false);`,
    ]);
  return {
    tone,
    show,
    hide,
    startHidden: () => {
      initial = 'false';
    },
  };
}

function spinner(ctx: Ctx, e: ViewElement, node: IRNode | undefined): void {
  const key = ctx.key('loading', node?.name ?? 'loading');
  if (
    !ctx.offer({
      id: `loading:${key}`,
      group: 'feedback',
      label: 'Loading indicator',
      target: node?.name ?? 'Loading',
      description: 'Shown while the "loading" input is true, announced as a status.',
      defaultOn: true,
    })
  )
    return;
  ctx.hidden();
  const loading = ctx.loading();
  setAttr(e, attr('role', 'status'));
  if (!viewText(e)) setAttr(e, attr('aria-label', 'Loading'));
  setAttr(e, bind('[hidden]', `!${loading}`));
}

function progress(ctx: Ctx, e: ViewElement, node: IRNode | undefined): void {
  const key = ctx.key('progress', node?.name ?? 'progress');
  const fill = e.children.find((c): c is ViewElement => c.type === 'element');
  if (
    !ctx.offer({
      id: `progress:${key}`,
      group: 'feedback',
      label: 'Progress indicator',
      target: node?.name ?? 'Progress',
      description:
        'role="progressbar" with aria-valuenow bound to the "progress" input (0-100); the inner bar follows the value.',
      defaultOn: true,
    })
  )
    return;
  const api = ctx.member(`${node?.name ?? 'progress'} value`);
  const read = ctx.input(api, 'number', '0');
  const value = ctx.member(`${node?.name ?? 'progress'} percent`);
  ctx.computed(value, 'number', [`Math.round(Math.min(100, Math.max(0, this.${read})))`]);
  setAttr(e, attr('role', 'progressbar'));
  setAttr(e, attr('aria-valuemin', '0'));
  setAttr(e, attr('aria-valuemax', '100'));
  setAttr(e, bind('[attr.aria-valuenow]', `${value}()`));
  if (!getAttr(e, 'aria-label')) setAttr(e, attr('aria-label', humanize(node?.name ?? 'Progress')));
  if (fill) setAttr(fill, bind('[style.width.%]', `${value}()`));
  const cls = e.classes[0];
  if (cls)
    ctx.spec(`should report the ${humanize(api).toLowerCase()} to assistive technology`, [
      'const host = fixture.nativeElement as HTMLElement;',
      `expect(host.querySelector(${ctx.q(`.${cls}`)})?.getAttribute(${ctx.q('aria-valuenow')})).toBe(${ctx.q('0')});`,
    ]);
}

function tooltip(ctx: Ctx, e: ViewElement, parent: ViewElement, node: IRNode | undefined): void {
  const siblings = parent.children.filter((c): c is ViewElement => c.type === 'element');
  const trigger = siblings[siblings.indexOf(e) - 1];
  if (!trigger) return;
  const key = ctx.key('tooltip', node?.name ?? 'tooltip');
  if (
    !ctx.offer({
      id: `tooltip:${key}`,
      group: 'feedback',
      label: 'Tooltip',
      target: node?.name ?? 'Tooltip',
      description:
        'Shown on hover and keyboard focus of the element before it, hidden with Escape; linked with aria-describedby.',
      defaultOn: true,
    })
  )
    return;
  ctx.hidden();
  const visible = ctx.member(`${node?.name ?? 'tooltip'} visible`);
  ctx.state(visible, 'boolean', 'false');
  const show = ctx.member(`show ${node?.name ?? 'tooltip'}`);
  const hide = ctx.member(`hide ${node?.name ?? 'tooltip'}`);
  ctx.method(`${show}(): void`, [`this.${visible}.set(true);`]);
  ctx.method(`${hide}(): void`, [`this.${visible}.set(false);`]);
  const tid = ctx.domId(`${key} tooltip`);
  setAttr(e, attr('id', tid));
  setAttr(e, attr('role', 'tooltip'));
  setAttr(e, bind('[hidden]', `!${visible}()`));
  setAttr(trigger, attr('aria-describedby', tid));
  if (!['button', 'a', 'input', 'select', 'textarea'].includes(trigger.tag))
    setAttr(trigger, attr('tabindex', '0'));
  setAttr(trigger, bind('(mouseenter)', `${show}()`));
  setAttr(trigger, bind('(mouseleave)', `${hide}()`));
  setAttr(trigger, bind('(focusin)', `${show}()`));
  setAttr(trigger, bind('(focusout)', `${hide}()`));
  setAttr(trigger, bind('(keydown.escape)', `${hide}()`));
  ctx.spec(`should show the ${humanize(node?.name ?? 'tooltip').toLowerCase()} on focus`, [
    'const host = fixture.nativeElement as HTMLElement;',
    `const tip = host.querySelector<HTMLElement>(${ctx.q(`#${tid}`)});`,
    'expect(tip?.hidden).toBe(true);',
    `host.querySelector(${ctx.q(`[aria-describedby="${tid}"]`)})?.dispatchEvent(new FocusEvent(${ctx.q('focusin')}));`,
    'fixture.detectChanges();',
    'expect(tip?.hidden).toBe(false);',
  ]);
}

// ---- action menus -------------------------------------------------------------------------------

const MENU = new Set([
  'actionmenu',
  'dropdownmenu',
  'menubutton',
  'overflowmenu',
  'moreactions',
  'contextmenu',
]);

export function setupMenus(ctx: Ctx): void {
  walk(ctx.out.root, ({ el: e, inRepeat }) => {
    if (inRepeat) return;
    const node = ctx.node(e.irId);
    if (!MENU.has(nameKind(node))) return;
    const kids = e.children.filter((c): c is ViewElement => c.type === 'element');
    const trigger = kids[0];
    let items = kids.slice(1);
    // A single container after the trigger ("Menu" holding the items) is the menu itself.
    let container: ViewElement | null = null;
    const only = items[0];
    if (items.length === 1 && only && only.tag !== 'button') {
      const inner = only.children.filter((c): c is ViewElement => c.type === 'element');
      if (inner.length >= 2) {
        container = only;
        items = inner;
      }
    }
    if (!trigger || trigger.tag !== 'button' || items.length === 0) return;
    const key = ctx.key('menu', node?.name ?? 'menu');
    if (
      !ctx.offer({
        id: `menu:${key}`,
        group: 'navigation',
        label: 'Dropdown action menu',
        target: node?.name ?? 'Menu',
        description:
          'The first button opens a menu of the other items; arrow keys move, Escape closes, choosing an item emits its typed id.',
        defaultOn: true,
      })
    )
      return;
    ctx.hidden();
    const base = node?.name ?? 'menu';
    const open = ctx.member(`${base} open`);
    ctx.state(open, 'boolean', 'false');
    const actionType = ctx.type(`${base} action`, 'MenuAction');
    const ids: string[] = [];
    const taken = new Set<string>();
    for (const it of items) {
      let id =
        words(viewText(it) || ctx.node(it.irId)?.name || 'action')
          .join('-')
          .slice(0, 40) || 'action';
      for (let i = 2; taken.has(id); i += 1) id = `${id.replace(/-\d+$/, '')}-${i}`;
      taken.add(id);
      ids.push(id);
    }
    ctx.declare([`export type ${actionType} = ${ids.map((x) => ctx.q(x)).join(' | ')};`]);
    const selected = ctx.member(`${base} action selected`);
    ctx.output(selected, actionType);
    const toggle = ctx.member(`toggle ${base}`);
    const choose = ctx.member(`choose ${base} action`);
    const onKey = ctx.member(`on ${base} keydown`);
    const menuId = ctx.domId(`${key} menu`);
    dropOutput(ctx, getAttr(trigger, '(click)'));
    setAttr(trigger, attr('aria-haspopup', 'menu'));
    setAttr(trigger, attr('aria-controls', menuId));
    setAttr(trigger, bind('[attr.aria-expanded]', `${open}()`));
    setAttr(trigger, bind('(click)', `${toggle}($event)`));
    setAttr(trigger, bind('(keydown.escape)', `${open}.set(false)`));
    items.forEach((it, i) => {
      dropOutput(ctx, getAttr(it, '(click)'));
      if (it.tag !== 'button') {
        it.tag = 'button';
        it.void = false;
      }
      removeAttr(it, 'type', 'role');
      it.attrs.unshift(attr('type', 'button'), attr('role', 'menuitem'), attr('tabindex', '-1'));
      setAttr(it, bind('(click)', `${choose}('${ids[i]}', $event)`));
    });
    const menuAttrs = [
      attr('id', menuId),
      attr('role', 'menu'),
      bind('[hidden]', `!${open}()`),
      bind('(keydown)', `${onKey}($event)`),
    ];
    if (container) {
      if (container.tag === 'nav' || container.tag === 'ul' || container.tag === 'ol')
        container.tag = 'div';
      removeAttr(container, 'role', 'aria-label', 'id');
      container.attrs.push(...menuAttrs);
    } else {
      const menuClass = ctx.cls(`${base} menu`);
      const wrapper = el('div', [menuClass], menuAttrs, items);
      e.children = e.children.filter((c) => !items.includes(c as ViewElement));
      e.children.push(wrapper);
      ctx.rule(menuClass, [['display', 'contents']]);
    }
    // Opening moves focus into the menu; choosing returns it to the trigger.
    ctx.method(`${toggle}(event: Event): void`, [
      `const next = !this.${open}();`,
      `this.${open}.set(next);`,
      'const trigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;',
      `const menu = trigger?.parentElement?.querySelector<HTMLElement>(${ctx.q('[role="menu"]')}) ?? null;`,
      'if (next && menu) {',
      `${I}menu.hidden = false;`,
      `${I}menu.querySelector<HTMLElement>(${ctx.q('[role="menuitem"]')})?.focus();`,
      '}',
    ]);
    ctx.method(`${choose}(action: ${actionType}, event: Event): void`, [
      `this.${open}.set(false);`,
      `this.${selected}.emit(action);`,
      'const item = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;',
      `const menu = item?.closest(${ctx.q('[role="menu"]')});`,
      `menu?.parentElement?.querySelector<HTMLElement>(${ctx.q('[aria-haspopup="menu"]')})?.focus();`,
    ]);
    ctx.method(`${onKey}(event: KeyboardEvent): void`, [
      'const menu = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;',
      `const items = menu ? Array.from(menu.querySelectorAll<HTMLElement>(${ctx.q('[role="menuitem"]')})) : [];`,
      'const index = items.findIndex((item) => item === document.activeElement);',
      `if (event.key === ${ctx.q('Escape')}) {`,
      `${I}this.${open}.set(false);`,
      `${I}menu?.parentElement?.querySelector<HTMLElement>(${ctx.q('[aria-haspopup="menu"]')})?.focus();`,
      `} else if (event.key === ${ctx.q('ArrowDown')} || event.key === ${ctx.q('ArrowUp')}) {`,
      `${I}event.preventDefault();`,
      `${I}const step = event.key === ${ctx.q('ArrowDown')} ? 1 : -1;`,
      `${I}items[(index + step + items.length) % items.length]?.focus();`,
      '}',
    ]);
    const tcls = trigger.classes[0];
    ctx.spec(`should open the ${humanize(base).toLowerCase()} and emit the chosen action`, [
      'const host = fixture.nativeElement as HTMLElement;',
      `const menu = host.querySelector<HTMLElement>(${ctx.q(`#${menuId}`)});`,
      'expect(menu?.hidden).toBe(true);',
      tcls
        ? `host.querySelector<HTMLButtonElement>(${ctx.q(`.${tcls}`)})?.click();`
        : `component.${toggle}(new Event(${ctx.q('click')}));`,
      'fixture.detectChanges();',
      'expect(menu?.hidden).toBe(false);',
      `expect(document.activeElement).toBe(menu?.querySelector(${ctx.q('[role="menuitem"]')}) ?? null);`,
      `const chosen: ${actionType}[] = [];`,
      `component.${selected}.subscribe((action) => chosen.push(action));`,
      `menu?.querySelector<HTMLButtonElement>(${ctx.q('[role="menuitem"]')})?.click();`,
      'fixture.detectChanges();',
      `expect(chosen).toEqual([${ctx.q(ids[0] as string)}]);`,
      'expect(menu?.hidden).toBe(true);',
      `expect(document.activeElement?.getAttribute(${ctx.q('aria-haspopup')})).toBe(${ctx.q('menu')});`,
    ]);
  });
}
