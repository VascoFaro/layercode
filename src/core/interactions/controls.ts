import { humanize } from '../registry';
import { kebabCase } from '../security';
import type { ViewElement } from '../view';
import {
  attr,
  bind,
  own,
  Ctx,
  el,
  getAttr,
  I,
  removeAttr,
  setAttr,
  viewText,
  walk,
} from './context';
import { dropOutput, nameVariant, simpleClick, type AlertApi, type ToastApi } from './overlays';
import type { FieldRules } from './settings';

function optionType(ctx: Ctx): string {
  const name = ctx.sharedType('select option', 'SelectOption');
  ctx.helper(name, [
    `export interface ${name} {`,
    `${I}readonly value: string;`,
    `${I}readonly label: string;`,
    `${I}readonly disabled?: boolean;`,
    '}',
  ]);
  return name;
}

// ---- dropdowns --------------------------------------------------------------------------------

export function setupSelects(ctx: Ctx): void {
  walk(ctx.out.root, ({ el: s, inRepeat }) => {
    if (inRepeat || s.tag !== 'select' || getAttr(s, '(change)') !== undefined) return;
    const node = ctx.node(s.irId);
    const variant = nameVariant(node);
    const base =
      variant && !/^(multiple|multi|multiselect|default)$/.test(variant)
        ? variant
        : (getAttr(s, 'name') ?? 'choice');
    const key = ctx.key('select', base);
    const target = node?.name ?? 'Dropdown';
    const bound =
      getAttr(s, 'formControlName') !== undefined || getAttr(s, '[formControl]') !== undefined;
    const multiple = /^(multiple|multi|multiselect)$/.test(nameVariant(node));
    const id = (f: string) => `select:${key}:${f}`;
    const wantOptions = ctx.offer({
      id: id('options'),
      group: 'select',
      label: 'Dynamic options',
      target,
      description: ctx.functional
        ? 'Typed options (value, label, optional disabled) from an input, with sample options for the example.'
        : 'Typed options (value, label, optional disabled) from an input.',
      defaultOn: true,
    });
    const wantChange = ctx.offer({
      id: id('change'),
      group: 'select',
      label: 'Selection event',
      target,
      description: `Emits the selected value${multiple ? 's' : ''} when the choice changes.`,
      defaultOn: true,
    });
    const reactive = bound && !multiple;
    const wantModel = ctx.offer({
      id: id('model'),
      group: 'select',
      label: 'Model binding',
      target,
      description:
        'Keeps the selection in a signal, marks it as selected, and adds a "disabled" input.',
      defaultOn: true,
      ...(reactive ? { unavailable: 'Already bound to its Reactive Forms control.' } : {}),
    });
    if (!wantOptions && !wantChange && !wantModel) return;
    if (multiple) {
      setAttr(s, attr('multiple', null));
      s.children = [];
      if (bound) {
        // A single-value form control cannot hold several values; the dropdown keeps its own state.
        removeAttr(s, '[formControl]', 'formControlName');
        ctx.dropControl(getAttr(s, 'name'));
        ctx.finding(
          'LC-INT-004',
          'info',
          'A multiple-choice dropdown keeps its own selection instead of a single-value form control.',
          node,
          'Bind it to a FormControl<string[]> by hand if the form must include it.',
        );
      }
    }
    const valueType = multiple ? 'readonly string[]' : 'string';
    const selected = wantModel ? ctx.member(`selected ${base}`) : '';
    const isSelected = wantModel && wantOptions ? ctx.member(`is ${base} selected`) : '';
    const change = wantChange ? ctx.member(`${base} change`) : '';
    if (wantModel) {
      ctx.state(selected, valueType, multiple ? '[]' : ctx.q(''));
      const disabled = ctx.input(ctx.member(`${base} disabled`), 'boolean', 'false');
      setAttr(s, bind('[disabled]', disabled));
      if (isSelected)
        ctx.method(`${isSelected}(value: string): boolean`, [
          multiple
            ? `return this.${selected}().includes(value);`
            : `return this.${selected}() === value;`,
        ]);
    }
    if (wantChange) ctx.output(change, valueType);
    let sample: string[] = [];
    if (wantOptions) {
      const T = optionType(ctx);
      let init = '[]';
      if (ctx.functional) {
        // Configured labels first, then the values the design already offers, then samples.
        const designed = s.children.flatMap((c) =>
          c.type === 'element' && c.tag === 'option' && getAttr(c, 'value') ? [viewText(c)] : [],
        );
        const labels =
          own(ctx.config.interactions.options, target) ?? (designed.length > 0 ? designed : null);
        const list = labels ?? ['Option 1', 'Option 2', 'Option 3'];
        const taken = new Set<string>();
        sample = list.map((label) => {
          const stem = kebabCase(label) || 'option';
          let value = stem;
          for (let i = 2; taken.has(value); i += 1) value = `${stem}-${i}`;
          taken.add(value);
          return value;
        });
        init = `[${list.map((label, i) => `{ value: ${ctx.q(sample[i] as string)}, label: ${ctx.q(label)} }`).join(', ')}]`;
        if (!labels)
          ctx.finding(
            'LC-INT-005',
            'info',
            `The dropdown "${target}" uses generic sample options in the functional example.`,
            node,
            'Bind the options input to your data, or list labels in "interactions.options".',
          );
      }
      const optionsRead = ctx.input(ctx.member(`${base} options`), `readonly ${T}[]`, init);
      const trackFn =
        ctx.config.controlFlow === 'directives' ? ctx.member(`track ${base} option`) : undefined;
      if (trackFn) {
        ctx.method(`${trackFn}(_index: number, option: ${T}): string`, ['return option.value;']);
        ctx.out.usesNgFor = true;
      }
      const optionAttrs = [
        bind('[value]', 'option.value'),
        bind('[disabled]', 'option.disabled ?? false'),
      ];
      if (isSelected) optionAttrs.push(bind('[selected]', `${isSelected}(option.value)`));
      const placeholder = multiple ? [] : s.children.filter((c) => c.type === 'element');
      if (!multiple && isSelected)
        for (const p of placeholder)
          if (p.type === 'element') {
            removeAttr(p, 'selected');
            setAttr(p, bind('[selected]', `${selected}() === ''`));
          }
      s.children = [
        ...placeholder,
        {
          type: 'repeat',
          itemVar: 'option',
          listExpr: optionsRead,
          track: 'option.value',
          ...(trackFn ? { trackFn } : {}),
          children: [el('option', [], optionAttrs, [{ type: 'interp', expr: 'option.label' }])],
        },
      ];
    }
    if (wantModel || wantChange) {
      const handler = ctx.member(`on ${base} change`);
      const read = multiple ? ctx.selectedValuesHelper() : ctx.controlValueHelper();
      const body = [`const value = ${read}(event);`];
      if (wantModel) body.push(`this.${selected}.set(value);`);
      if (wantChange) body.push(`this.${change}.emit(value);`);
      ctx.method(`${handler}(event: Event): void`, body);
      setAttr(s, bind('(change)', `${handler}($event)`));
    }
    const cls = s.classes[0];
    if (cls && wantChange && ctx.functional && sample.length > 1) {
      const pick = sample[1] as string;
      ctx.spec(`should emit the ${humanize(base).toLowerCase()} selection`, [
        'const host = fixture.nativeElement as HTMLElement;',
        `const select = host.querySelector<HTMLSelectElement>(${ctx.q(`select.${cls}`)});`,
        'expect(select).not.toBeNull();',
        `const values: Array<${valueType}> = [];`,
        `component.${change}.subscribe((value) => values.push(value));`,
        'if (select) {',
        multiple
          ? `${I}Array.from(select.options).forEach((option, index) => (option.selected = index < 2));`
          : `${I}select.value = ${ctx.q(pick)};`,
        `${I}select.dispatchEvent(new Event(${ctx.q('change')}));`,
        '}',
        'fixture.detectChanges();',
        multiple
          ? `expect(values).toEqual([[${sample
              .slice(0, 2)
              .map((x) => ctx.q(x))
              .join(', ')}]]);`
          : `expect(values).toEqual([${ctx.q(pick)}]);`,
        ...(wantModel && !multiple
          ? [`expect(component.${selected}()).toBe(${ctx.q(pick)});`]
          : []),
      ]);
    }
  });
}

// ---- inputs -----------------------------------------------------------------------------------

export function setupInputs(ctx: Ctx): void {
  walk(ctx.out.root, ({ el: input, parent, inRepeat }) => {
    if (inRepeat || input.tag !== 'input' || getAttr(input, '(input)') !== undefined) return;
    const type = getAttr(input, 'type') ?? 'text';
    const name = getAttr(input, 'name') ?? 'field';
    const node = ctx.node(input.irId);
    const target = node?.name ?? 'Input';
    const key = ctx.key('input', name);
    const inForm = getAttr(input, 'formControlName') !== undefined;
    const id = (f: string) => `input:${key}:${f}`;
    if (type === 'file') {
      if (
        !ctx.offer({
          id: id('files'),
          group: 'input',
          label: 'Local file selection',
          target,
          description:
            'Emits the chosen files as a typed File[]; files stay on the user’s computer.',
          defaultOn: true,
        })
      )
        return;
      const out = ctx.member(`${name} selected`);
      ctx.output(out, 'readonly File[]');
      const handler = ctx.member(`on ${name} files`);
      const body = [
        'const target = event.target;',
        'const files = target instanceof HTMLInputElement && target.files ? Array.from(target.files) : [];',
      ];
      if (ctx.functional) {
        const names = ctx.member(`${name} file names`);
        ctx.state(names, 'string', ctx.q(''));
        body.push(`this.${names}.set(files.map((file) => file.name).join(${ctx.q(', ')}));`);
        if (parent) {
          const i = parent.children.indexOf(input);
          parent.children.splice(
            i + 1,
            0,
            el(
              'p',
              [ctx.cls('files')],
              [attr('aria-live', 'polite')],
              [{ type: 'interp', expr: `${names}()` }],
            ),
          );
        }
      }
      body.push(`this.${out}.emit(files);`);
      ctx.method(`${handler}(event: Event): void`, body);
      setAttr(input, bind('(change)', `${handler}($event)`));
      return;
    }
    if (type === 'search' && !inForm) {
      const wantSearch = ctx.offer({
        id: id('search'),
        group: 'input',
        label: 'Search event',
        target,
        description: 'Emits the search text as it is typed.',
        defaultOn: true,
      });
      if (!wantSearch) return;
      const debounce = ctx.offer({
        id: id('debounce'),
        group: 'input',
        label: 'Debounce',
        target,
        description: `Waits ${ctx.config.interactions.debounceMs} ms after the last keystroke before emitting.`,
        defaultOn: false,
      });
      const out = ctx.member(`${name} change`);
      ctx.output(out, 'string');
      const handler = ctx.member(`on ${name} input`);
      const valueOf = ctx.controlValueHelper();
      if (debounce && ctx.config.interactions.debounceMs > 0) {
        const timer = ctx.member(`${name} timer`);
        ctx.add([`private ${timer}: ReturnType<typeof setTimeout> | undefined;`]);
        ctx.method(`${handler}(event: Event): void`, [
          `const value = ${valueOf}(event);`,
          `clearTimeout(this.${timer});`,
          `this.${timer} = setTimeout(() => this.${out}.emit(value), ${ctx.config.interactions.debounceMs});`,
        ]);
        ctx.onDestroy(`clearTimeout(this.${timer});`);
        ctx.specImport('fakeAsync');
        ctx.specImport('tick');
        ctx.spec(
          `should emit ${out} after the debounce delay`,
          [
            'const host = fixture.nativeElement as HTMLElement;',
            'const values: string[] = [];',
            `component.${out}.subscribe((value) => values.push(value));`,
            `const input = host.querySelector<HTMLInputElement>(${ctx.q(`input[name="${name}"]`)});`,
            'if (input) {',
            `${I}input.value = ${ctx.q('ab')};`,
            `${I}input.dispatchEvent(new Event(${ctx.q('input')}));`,
            '}',
            'expect(values).toEqual([]);',
            `tick(${ctx.config.interactions.debounceMs});`,
            `expect(values).toEqual([${ctx.q('ab')}]);`,
          ],
          true,
        );
      } else {
        ctx.method(`${handler}(event: Event): void`, [`this.${out}.emit(${valueOf}(event));`]);
        ctx.spec(`should emit ${out} while typing`, [
          'const host = fixture.nativeElement as HTMLElement;',
          'const values: string[] = [];',
          `component.${out}.subscribe((value) => values.push(value));`,
          `const input = host.querySelector<HTMLInputElement>(${ctx.q(`input[name="${name}"]`)});`,
          'if (input) {',
          `${I}input.value = ${ctx.q('ab')};`,
          `${I}input.dispatchEvent(new Event(${ctx.q('input')}));`,
          '}',
          `expect(values).toEqual([${ctx.q('ab')}]);`,
        ]);
      }
      setAttr(input, bind('(input)', `${handler}($event)`));
      return;
    }
    // Plain text-like inputs outside forms: optional value binding.
    const bindable =
      getAttr(input, '[formControl]') === undefined && !inForm && type !== 'password';
    if (!bindable) return;
    if (
      !ctx.offer({
        id: id('binding'),
        group: 'input',
        label: 'Value binding',
        target,
        description: 'Keeps the value in a signal shown through [value] and emits every change.',
        defaultOn: false,
      })
    )
      return;
    const value = ctx.member(`${name} value`);
    ctx.state(value, 'string', ctx.q(''));
    const out = ctx.member(`${name} change`);
    ctx.output(out, 'string');
    const handler = ctx.member(`on ${name} input`);
    const valueOf = ctx.controlValueHelper();
    ctx.method(`${handler}(event: Event): void`, [
      `const value = ${valueOf}(event);`,
      `this.${value}.set(value);`,
      `this.${out}.emit(value);`,
    ]);
    setAttr(input, bind('[value]', `${value}()`));
    setAttr(input, bind('(input)', `${handler}($event)`));
  });
}

// ---- password visibility ----------------------------------------------------------------------

export function setupPasswordToggles(ctx: Ctx): void {
  walk(ctx.out.root, ({ el: input, parent, inRepeat }) => {
    if (inRepeat || input.tag !== 'input' || getAttr(input, 'type') !== 'password' || !parent)
      return;
    const scope = [
      parent,
      ...(ctx.parentElement(parent) ? [ctx.parentElement(parent) as ViewElement] : []),
    ];
    let button: ViewElement | null = null;
    for (const p of scope)
      walk(p, ({ el: b }) => {
        if (
          !button &&
          simpleClick(b) &&
          /show|hide|reveal|view|visib/i.test(
            `${viewText(b)} ${getAttr(b, 'aria-label') ?? ''} ${ctx.node(b.irId)?.name ?? ''}`,
          )
        )
          button = b;
      });
    if (!button) return;
    const b: ViewElement = button;
    const name = getAttr(input, 'name') ?? 'password';
    const key = ctx.key('password', name);
    if (
      !ctx.offer({
        id: `input:${key}:visibility`,
        group: 'input',
        label: 'Password visibility toggle',
        target: ctx.node(input.irId)?.name ?? 'Password',
        description:
          'The button switches the field between hidden and visible text, with aria-pressed.',
        defaultOn: true,
      })
    )
      return;
    const visible = ctx.member(`${name} visible`);
    ctx.state(visible, 'boolean', 'false');
    const toggle = ctx.member(`toggle ${name} visibility`);
    ctx.method(`${toggle}(): void`, [`this.${visible}.update((value) => !value);`]);
    dropOutput(ctx, simpleClick(b));
    removeAttr(input, 'type');
    input.attrs.unshift(bind('[type]', `${visible}() ? 'text' : 'password'`));
    if (!getAttr(input, 'id')) setAttr(input, attr('id', ctx.domId(name)));
    setAttr(b, attr('aria-controls', getAttr(input, 'id') as string));
    setAttr(b, bind('[attr.aria-pressed]', `${visible}()`));
    setAttr(b, bind('(click)', `${toggle}()`));
    const cls = b.classes[0];
    ctx.spec(`should reveal and hide the ${humanize(name).toLowerCase()}`, [
      'const host = fixture.nativeElement as HTMLElement;',
      `const field = host.querySelector<HTMLInputElement>(${ctx.q(`#${getAttr(input, 'id') as string}`)});`,
      `expect(field?.type).toBe(${ctx.q('password')});`,
      cls
        ? `host.querySelector<HTMLButtonElement>(${ctx.q(`.${cls}`)})?.click();`
        : `component.${toggle}();`,
      'fixture.detectChanges();',
      `expect(field?.type).toBe(${ctx.q('text')});`,
    ]);
  });
}

// ---- forms ------------------------------------------------------------------------------------

const MESSAGES = {
  required: 'This field is required.',
  email: 'Enter a valid email address.',
};

export function setupForms(ctx: Ctx, alerts: AlertApi[], toast: ToastApi | null): void {
  walk(ctx.out.root, ({ el: form, inRepeat }) => {
    if (inRepeat || form.tag !== 'form' || !ctx.out.submit) return;
    const node = ctx.node(form.irId);
    const key = ctx.key('form', node?.name ?? 'form');
    const target = node?.name ?? 'Form';
    const reactive = ctx.out.submit.reactive;
    const wantValidation = ctx.offer({
      id: `form:${key}:validation`,
      group: 'form',
      label: 'Validation',
      target,
      description:
        'Validators (required, email, length, min and max) with messages shown once a field is touched or changed; submitting an invalid form marks every field and emits nothing.',
      defaultOn: true,
      ...(reactive
        ? {}
        : { unavailable: 'Turn on Reactive Forms in the settings to generate validation.' }),
    });
    const wantSubmitState = ctx.offer({
      id: `form:${key}:submit-state`,
      group: 'form',
      label: 'Submit state',
      target,
      description:
        'A "submitting" input disables the submit button and marks the form busy while your code saves.',
      defaultOn: true,
    });
    const submit = ctx.out.submit;
    if (wantValidation) applyValidation(ctx, form, submit);
    if (wantSubmitState) {
      const submitting = ctx.input(ctx.member('submitting'), 'boolean', 'false');
      setAttr(form, bind('[attr.aria-busy]', submitting));
      walk(form, ({ el: b }) => {
        if (b.tag === 'button' && getAttr(b, 'type') === 'submit')
          setAttr(b, bind('[disabled]', submitting));
      });
    }
    // Reset buttons
    walk(form, ({ el: b }) => {
      const click = simpleClick(b);
      if (!click) return;
      const label = viewText(b) || getAttr(b, 'aria-label') || '';
      const output = click.slice(0, click.indexOf('.'));
      if (
        !ctx.offer({
          id: `button:${ctx.key('button-reset', output)}:reset`,
          group: 'button',
          label: 'Reset form',
          target: ctx.node(b.irId)?.name ?? label,
          description: `"${label}" becomes a native reset button that clears the form.`,
          defaultOn: /reset|clear/i.test(label),
        })
      )
        return;
      dropOutput(ctx, click);
      removeAttr(b, '(click)', 'type');
      b.attrs.unshift(attr('type', 'reset'));
      const cls = b.classes[0];
      const firstText = findTextControl(form);
      if (cls && firstText) {
        const fname = getAttr(firstText, 'name') ?? '';
        ctx.spec(`should clear the form with "${label}"`, [
          'const host = fixture.nativeElement as HTMLElement;',
          `const field = host.querySelector<HTMLInputElement>(${ctx.q(`input[name="${fname}"]`)});`,
          'if (field) {',
          `${I}field.value = ${ctx.q('abc')};`,
          `${I}field.dispatchEvent(new Event(${ctx.q('input')}));`,
          '}',
          `host.querySelector<HTMLButtonElement>(${ctx.q(`.${cls}`)})?.click();`,
          'fixture.detectChanges();',
          `expect(field?.value).toBe(${ctx.q('')});`,
          ...(reactive
            ? [`expect(component.form.controls.${fname}.value).toBe(${ctx.q('')});`]
            : []),
        ]);
      }
    });
    // Functional example: feedback after submitting.
    if (ctx.functional) {
      const ok = alerts.filter((a) => a.tone === 'success');
      const bad = alerts.filter((a) => a.tone === 'error');
      for (const a of [...ok, ...bad]) a.startHidden();
      submit.after = [
        ...(submit.after ?? []),
        ...bad.map((a) => `this.${a.hide}();`),
        ...ok.map((a) => `this.${a.show}();`),
      ];
      const t = toast?.show('Saved.');
      if (t) submit.after.push(t);
      // The emitted value is the caller's now; the form starts over for the next entry.
      if (submit.reactive) submit.after.push('this.form.reset();');
      if (wantValidation)
        submit.invalid = [
          ...(submit.invalid ?? []),
          ...ok.map((a) => `this.${a.hide}();`),
          ...bad.map((a) => `this.${a.show}();`),
        ];
    }
  });
}

function findTextControl(form: ViewElement): ViewElement | null {
  let found: ViewElement | null = null;
  walk(form, ({ el: e }) => {
    const t = getAttr(e, 'type');
    if (
      !found &&
      e.tag === 'input' &&
      getAttr(e, 'name') &&
      (t === 'text' || t === 'email' || t === 'search' || t === 'tel' || t === 'url')
    )
      found = e;
  });
  return found;
}

function labelText(ctx: Ctx, input: ViewElement): string {
  const id = getAttr(input, 'id');
  let text = '';
  if (id)
    walk(ctx.out.root, ({ el: e }) => {
      if (e.tag === 'label' && getAttr(e, 'for') === id) text = viewText(e);
    });
  return text;
}

function applyValidation(
  ctx: Ctx,
  form: ViewElement,
  submit: NonNullable<Ctx['out']['submit']>,
): void {
  const rulesFor = new Map<string, FieldRules>();
  const elementFor = new Map<string, { input: ViewElement; parent: ViewElement }>();
  walk(form, ({ el: e, parent }) => {
    const key = getAttr(e, 'formControlName');
    if (!key || !parent || (e.tag !== 'input' && e.tag !== 'select' && e.tag !== 'textarea'))
      return;
    const type = getAttr(e, 'type');
    if (type === 'checkbox' || type === 'radio') return;
    const inferred: FieldRules = {};
    if (type === 'email') inferred.email = true;
    if (/\*\s*$/.test(labelText(ctx, e))) inferred.required = true;
    const rules = { ...inferred, ...(own(ctx.config.interactions.validation, key) ?? {}) };
    if (Object.values(rules).some((v) => v !== undefined && v !== false)) {
      rulesFor.set(key, rules);
      elementFor.set(key, { input: e, parent });
    }
  });
  for (const k of Object.keys(ctx.config.interactions.validation))
    if (!ctx.out.controls.some((c) => c.key === k))
      ctx.finding(
        'LC-INT-006',
        'warning',
        `Validation rules for "${k}" were ignored: the form has no control with that name.`,
        ctx.node(form.irId),
        'Use the control names shown in the generated FormGroup.',
      );
  if (rulesFor.size === 0) return;
  ctx.code.forms.add('Validators');
  const fieldType = ctx.type(`${submit.valueType.replace(/Value$/, '')} field`, 'FormField');
  const keys = [...rulesFor.keys()];
  ctx.declare([`export type ${fieldType} = ${keys.map((k) => ctx.q(k)).join(' | ')};`]);
  const messages: string[] = [];
  const errorClass = ctx.cls('error');
  ctx.rule(errorClass, [
    ['margin', '4px 0 0'],
    ['font-size', '12px'],
    ['color', '#b3261e'],
  ]);
  ctx.hidden();
  const show = ctx.member('show field error');
  const message = ctx.member('field error');
  for (const k of keys) {
    const rules = rulesFor.get(k) as FieldRules;
    const control = ctx.out.controls.find((c) => c.key === k);
    const validators: string[] = [];
    const m: string[] = [];
    if (rules.required) {
      validators.push('Validators.required');
      m.push(`required: ${ctx.q(MESSAGES.required)}`);
    }
    if (rules.email) {
      validators.push('Validators.email');
      m.push(`email: ${ctx.q(MESSAGES.email)}`);
    }
    if (rules.minLength !== undefined) {
      validators.push(`Validators.minLength(${rules.minLength})`);
      m.push(`minlength: ${ctx.q(`Enter at least ${rules.minLength} characters.`)}`);
    }
    if (rules.maxLength !== undefined) {
      validators.push(`Validators.maxLength(${rules.maxLength})`);
      m.push(`maxlength: ${ctx.q(`Enter at most ${rules.maxLength} characters.`)}`);
    }
    if (rules.min !== undefined) {
      validators.push(`Validators.min(${rules.min})`);
      m.push(`min: ${ctx.q(`Enter ${rules.min} or more.`)}`);
    }
    if (rules.max !== undefined) {
      validators.push(`Validators.max(${rules.max})`);
      m.push(`max: ${ctx.q(`Enter ${rules.max} or less.`)}`);
    }
    if (control) control.validators = validators;
    messages.push(`${k}: { ${m.join(', ')} },`);
    const { input, parent } = elementFor.get(k) as { input: ViewElement; parent: ViewElement };
    const errId = ctx.domId(`${k} error`);
    setAttr(input, attr('aria-describedby', errId));
    setAttr(input, bind('[attr.aria-invalid]', `${show}('${k}')`));
    if (rules.required) setAttr(input, attr('aria-required', 'true'));
    const at = parent.children.indexOf(input);
    parent.children.splice(
      at + 1,
      0,
      el(
        'p',
        [errorClass],
        [attr('id', errId), attr('aria-live', 'polite'), bind('[hidden]', `!${show}('${k}')`)],
        [{ type: 'interp', expr: `${message}('${k}')` }],
      ),
    );
  }
  const table = ctx.member('field messages');
  ctx.add([
    `private readonly ${table}: Readonly<Record<${fieldType}, Readonly<Record<string, string>>>> = {`,
    ...messages.map((l) => I + l),
    '};',
  ]);
  ctx.method(`${show}(field: ${fieldType}): boolean`, [
    'const control = this.form.controls[field];',
    'return control.invalid && (control.touched || control.dirty);',
  ]);
  ctx.method(`${message}(field: ${fieldType}): string`, [
    'const errors = this.form.controls[field].errors;',
    'if (!errors) {',
    `${I}return ${ctx.q('')};`,
    '}',
    'const first = Object.keys(errors)[0] ?? ' + ctx.q('') + ';',
    `return this.${table}[field][first] ?? ${ctx.q('Check this field.')};`,
  ]);
  submit.invalid = ['this.form.markAllAsTouched();', ...(submit.invalid ?? [])];
  const firstKey = keys[0] as string;
  const firstRules = rulesFor.get(firstKey) as FieldRules;
  const errId = getAttr(
    (elementFor.get(firstKey) as { input: ViewElement }).input,
    'aria-describedby',
  ) as string;
  ctx.spec('should block an invalid submission and show the validation message', [
    'const host = fixture.nativeElement as HTMLElement;',
    'let count = 0;',
    `component.${submit.output}.subscribe(() => {`,
    `${I}count += 1;`,
    '});',
    ...(firstRules.required
      ? []
      : [
          `component.form.controls.${firstKey}.setValue(${ctx.q(firstRules.email ? 'not-an-email' : 'x')});`,
        ]),
    `host.querySelector(${ctx.q('form')})?.dispatchEvent(new Event(${ctx.q('submit')}, { cancelable: true }));`,
    'fixture.detectChanges();',
    'expect(count).toBe(0);',
    `const message = host.querySelector<HTMLElement>(${ctx.q(`#${errId}`)});`,
    'expect(message?.hidden).toBe(false);',
    `expect(message?.textContent?.trim().length).toBeGreaterThan(0);`,
    `expect(host.querySelector(${ctx.q(`[aria-describedby="${errId}"]`)})?.getAttribute(${ctx.q('aria-invalid')})).toBe(${ctx.q('true')});`,
  ]);
  const valid = keys.map((k) => {
    const r = rulesFor.get(k) as FieldRules;
    let v = r.email ? 'person@example.com' : 'x'.repeat(Math.max(1, r.minLength ?? 1));
    if (r.min !== undefined || r.max !== undefined) v = String(r.min ?? r.max ?? 1);
    return `component.form.controls.${k}.setValue(${ctx.q(v)});`;
  });
  ctx.spec('should emit the value once the form is valid', [
    'const host = fixture.nativeElement as HTMLElement;',
    'let count = 0;',
    `component.${submit.output}.subscribe(() => {`,
    `${I}count += 1;`,
    '});',
    ...valid,
    `host.querySelector(${ctx.q('form')})?.dispatchEvent(new Event(${ctx.q('submit')}, { cancelable: true }));`,
    'expect(count).toBe(1);',
  ]);
}
