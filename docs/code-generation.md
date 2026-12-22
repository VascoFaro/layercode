# Code generation

Output per selection (names follow `fileNaming`):

- `<name>.component.ts`, `.html`, `.scss`/`.css`
- `<name>.module.ts` (NgModule architecture only)
- `<name>.component.spec.ts` (when `generateTests` is on)
- optionally `quality-report.md`, `quality-report.json` and `layercode.config.json` (export mode "component with reports").

Guarantees:

- Deterministic: identical input and configuration produce identical bytes.
- All text, attributes, class names and CSS values are escaped or validated; see [security-model.md](security-model.md).
- Templates use semantic elements; `@` and braces in design text are escaped so they cannot start control flow or interpolation.
- Classes follow BEM (`block__element--modifier`); identical rules are consolidated; SCSS uses nesting.

Known gaps: images and icons are placeholders (no asset export), only the first fill is used, and generated code is a starting point that needs review. See [known-limitations.md](known-limitations.md).

Example (excerpt, from a synthetic login form):

```html
<form class="login-form">
  <h1 class="login-form__heading-h1">Sign in</h1>
  <label class="login-form__label-email" for="login-form-email">Email</label>
  <input
    class="login-form__input-email"
    type="email"
    id="login-form-email"
    autocomplete="email"
    name="email"
  />
  <button class="login-form__button-primary" type="submit">Sign in</button>
</form>
```
