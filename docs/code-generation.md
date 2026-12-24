# Code generation

Output per selection (names follow `fileNaming`):

- `<name>.component.ts`, `.html`, `.scss`/`.css`
- `<name>.module.ts` (NgModule architecture only)
- `<name>.component.spec.ts` (when `generateTests` is on)
- optionally `quality-report.md`, `quality-report.json` and `layercode.config.json` (export mode "component with reports").

## Guarantees

- Deterministic: identical input and configuration produce identical bytes.
- Design text can never become template syntax. Angular decodes HTML entities before parsing templates, so escaping alone is not enough:
  - `& < > " '` are entity-escaped and `@` is written as `&#64;` (rendered as text);
  - literal braces are written as interpolations of string literals (`{{ '{' }}`), so no `{{ }}`, block or ICU expression can form;
  - attribute values containing braces become literal bindings, e.g. `[attr.placeholder]="'…'"` (inputs of mapped components use `[input]`).
- TypeScript strings go through `tsString`; identifiers, class names, selectors and CSS values are validated.
- Generated code passes `ngc` with strict templates and extended diagnostics, its specs pass, and it renders under a strict CSP. See [angular-compatibility.md](angular-compatibility.md).

## Shape of the output

- OnPush change detection; `styleUrl`; BEM class names (`block__element--modifier`); identical rules consolidated; SCSS nesting.
- Semantic elements: headings, labels bound to inputs with `for`/`id`, `type` and `autocomplete` on inputs, `type="button"`/`type="submit"` on buttons.
- Buttons outside forms emit a named output (`saveClicked`) and get a spec that clicks them.
- Forms always handle submission so the page never navigates: plain forms emit `submitted` and cancel the native submit; with Reactive Forms the component exposes a typed `FormGroup`, `(ngSubmit)` and a typed value interface:

```ts
export interface LoginFormValue {
  readonly email: string;
  readonly password: string;
  readonly rememberMe: boolean;
}

export class LoginFormComponent {
  readonly submitted = output<LoginFormValue>();

  readonly form = new FormGroup({
    email: new FormControl<string>('', { nonNullable: true }),
    password: new FormControl<string>('', { nonNullable: true }),
    rememberMe: new FormControl<boolean>(false, { nonNullable: true }),
  });

  onSubmit(): void {
    this.submitted.emit(this.form.getRawValue());
  }
}
```

- Repeated siblings become a typed, readonly list rendered with `@for` (or `*ngFor`).
- NgModule output: the module declares and exports the component and imports what the template needs; the spec imports the module.

## Interactions

`interactions.mode` adds behaviour on top of this output (typed events, or a functional local example); presentation output is unchanged. See [interactions.md](interactions.md). Generated bindings are written only if they match a small expression grammar and an allow-list of binding targets; event-handler attributes and bindings to `innerHTML`, `href`, `src`, `srcdoc` or `style` are refused.

Inputs named `Input/Date` produce `type="date"`, and `Input/File` or `Input/Upload` produce `type="file"` without a placeholder or form control (file inputs cannot hold a form value). This is the one change to presentation output in this release.

## Known gaps

Images and icons are placeholders (no asset export), only the first fill is used, layout inference is heuristic, and dimensions are fixed unless `responsive` is `fluid`. Generated code is a reviewed starting point, not a finished feature. See [known-limitations.md](known-limitations.md).
