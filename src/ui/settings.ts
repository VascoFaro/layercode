import {
  DEFAULT_CONFIG,
  parseConfig,
  parseConfigJson,
  profileConfig,
  serializeConfig,
  type GeneratorConfig,
  type ProfileName,
} from '../core/config';
import { clear, h } from './dom';

interface EnumField {
  key: keyof GeneratorConfig;
  label: string;
  hint: string;
  options: { value: string | number; label: string }[];
}
interface BoolField {
  key: keyof GeneratorConfig;
  label: string;
  hint: string;
}

const ENUMS: EnumField[] = [
  {
    key: 'styleFormat',
    label: 'Styles',
    hint: 'Stylesheet language.',
    options: [
      { value: 'scss', label: 'SCSS' },
      { value: 'css', label: 'CSS' },
    ],
  },
  {
    key: 'indent',
    label: 'Indentation',
    hint: 'Indent used in all generated files.',
    options: [
      { value: 2, label: '2 spaces' },
      { value: 4, label: '4 spaces' },
      { value: 'tab', label: 'Tab' },
    ],
  },
  {
    key: 'quote',
    label: 'Quotes',
    hint: 'Quote style in TypeScript.',
    options: [
      { value: 'single', label: 'Single' },
      { value: 'double', label: 'Double' },
    ],
  },
  {
    key: 'changeDetection',
    label: 'Change detection',
    hint: 'ChangeDetectionStrategy used by the component.',
    options: [
      { value: 'onpush', label: 'OnPush' },
      { value: 'default', label: 'Default' },
    ],
  },
  {
    key: 'controlFlow',
    label: 'Loops',
    hint: 'Built-in control flow blocks or *ngFor directives.',
    options: [
      { value: 'blocks', label: '@for blocks' },
      { value: 'directives', label: '*ngFor' },
    ],
  },
  {
    key: 'angularMajor',
    label: 'Angular target',
    hint: 'Decides whether the standalone flag is written explicitly.',
    options: [
      { value: 18, label: '18' },
      { value: 19, label: '19' },
      { value: 20, label: '20' },
      { value: 21, label: '21' },
      { value: 22, label: '22' },
    ],
  },
  {
    key: 'fileNaming',
    label: 'File naming',
    hint: 'task-list.component.ts or task-list.ts.',
    options: [
      { value: 'suffixed', label: 'Suffixed (.component)' },
      { value: 'plain', label: 'Plain' },
    ],
  },
  {
    key: 'responsive',
    label: 'Root sizing',
    hint: 'Fixed pixel width or fluid width with a maximum.',
    options: [
      { value: 'fixed', label: 'Fixed' },
      { value: 'fluid', label: 'Fluid' },
    ],
  },
  {
    key: 'units',
    label: 'Length units',
    hint: 'px or rem (16px base).',
    options: [
      { value: 'px', label: 'px' },
      { value: 'rem', label: 'rem' },
    ],
  },
];

const BOOLS: BoolField[] = [
  {
    key: 'signals',
    label: 'Signal inputs and outputs',
    hint: 'Use input() and output() instead of decorators.',
  },
  { key: 'reactiveForms', label: 'Reactive Forms', hint: 'Bind native controls to a FormGroup.' },
  {
    key: 'generateTests',
    label: 'Generate spec file',
    hint: 'Basic TestBed spec for the component.',
  },
  {
    key: 'inferLayout',
    label: 'Infer layouts',
    hint: 'Infer flex layouts from child positions when the design has no auto layout.',
  },
  {
    key: 'designTokens',
    label: 'CSS custom properties',
    hint: 'Extract repeated and named colours into variables.',
  },
  {
    key: 'accessibilityChecks',
    label: 'Accessibility checks',
    hint: 'Report accessibility findings.',
  },
];

const PROFILES: { value: ProfileName; label: string }[] = [
  { value: 'ngmodule', label: 'Standard NgModule' },
  { value: 'standalone', label: 'Standard Standalone' },
  { value: 'minimal', label: 'Minimal native HTML' },
  { value: 'custom', label: 'Custom' },
];

export interface SettingsHandle {
  open(): void;
}

export function createSettings(
  host: HTMLElement,
  getConfig: () => GeneratorConfig,
  setConfig: (c: GeneratorConfig) => void,
  download: (name: string, text: string) => 'started' | 'unconfirmed' | 'blocked',
  copy: (text: string) => Promise<boolean> = async () => false,
): SettingsHandle {
  const dialog = h('dialog', { class: 'settings', 'aria-labelledby': 'settings-title' });
  host.append(dialog);

  const apply = (patch: Record<string, unknown>): void => {
    const next = parseConfig(
      { ...getConfig(), ...patch, profile: patch['profile'] ?? 'custom' },
      getConfig(),
    );
    setConfig(next.config);
    render();
  };

  const render = (): void => {
    clear(dialog);
    const cfg = getConfig();
    const status = h('p', { class: 'settings__status', role: 'status' });
    const body = h('div', { class: 'settings__body' });

    const profile = h('select', {
      id: 'set-profile',
      onchange: (e) => {
        setConfig(profileConfig((e.target as HTMLSelectElement).value as ProfileName, getConfig()));
        render();
      },
    });
    for (const p of PROFILES)
      profile.append(h('option', { value: p.value, selected: cfg.profile === p.value }, p.label));
    body.append(row('set-profile', 'Profile', 'Preset of generation options.', profile));

    const arch = h('select', {
      id: 'set-arch',
      onchange: (e) => apply({ architecture: (e.target as HTMLSelectElement).value }),
    });
    for (const [v, l] of [
      ['ngmodule', 'NgModule'],
      ['standalone', 'Standalone'],
    ] as const)
      arch.append(h('option', { value: v, selected: cfg.architecture === v }, l));
    body.append(row('set-arch', 'Architecture', 'Component architecture.', arch));

    const prefix = h('input', {
      id: 'set-prefix',
      type: 'text',
      maxlength: 32,
      onchange: (e) => apply({ prefix: (e.target as HTMLInputElement).value.trim() }),
    });
    prefix.value = cfg.prefix;
    body.append(row('set-prefix', 'Selector prefix', 'Prefix of the component selector.', prefix));

    const trackBy = h('input', {
      id: 'set-trackBy',
      type: 'text',
      maxlength: 40,
      placeholder: 'index',
      onchange: (e) => apply({ trackBy: (e.target as HTMLInputElement).value.trim() }),
    });
    trackBy.value = cfg.trackBy;
    body.append(
      row(
        'set-trackBy',
        'Track list rows by',
        'Name of a text layer in repeated rows that identifies a row (e.g. id); empty tracks by index.',
        trackBy,
      ),
    );

    for (const f of ENUMS) {
      const sel = h('select', {
        id: `set-${f.key}`,
        onchange: (e) => {
          const raw = (e.target as HTMLSelectElement).value;
          const opt = f.options.find((o) => String(o.value) === raw);
          apply({ [f.key]: opt ? opt.value : raw });
        },
      });
      for (const o of f.options)
        sel.append(
          h(
            'option',
            { value: String(o.value), selected: String(cfg[f.key]) === String(o.value) },
            o.label,
          ),
        );
      body.append(row(`set-${f.key}`, f.label, f.hint, sel));
    }
    for (const f of BOOLS) {
      const box = h('input', {
        id: `set-${f.key}`,
        type: 'checkbox',
        onchange: (e) => apply({ [f.key]: (e.target as HTMLInputElement).checked }),
      });
      (box as HTMLInputElement).checked = cfg[f.key] === true;
      body.append(row(`set-${f.key}`, f.label, f.hint, box, true));
    }

    const mappingsArea = h('textarea', {
      id: 'set-mappings',
      rows: 8,
      spellcheck: false,
      'aria-describedby': 'set-mappings-hint',
    });
    (mappingsArea as HTMLTextAreaElement).value = JSON.stringify(
      { mappings: cfg.mappings, aliases: cfg.aliases },
      null,
      2,
    );
    const applyMappings = h(
      'button',
      {
        type: 'button',
        onclick: () => {
          try {
            const parsed = JSON.parse((mappingsArea as HTMLTextAreaElement).value) as Record<
              string,
              unknown
            >;
            const r = parseConfig(
              {
                ...getConfig(),
                mappings: parsed['mappings'] ?? [],
                aliases: parsed['aliases'] ?? {},
              },
              getConfig(),
            );
            if (r.errors.length) status.textContent = r.errors.join(' ');
            else {
              setConfig(r.config);
              status.textContent = 'Mappings applied.';
            }
          } catch {
            status.textContent = 'Mappings are not valid JSON.';
          }
        },
      },
      'Apply mappings',
    );
    body.append(
      h(
        'div',
        { class: 'settings__group' },
        h('label', { for: 'set-mappings' }, 'Component mappings and aliases (JSON)'),
        h(
          'p',
          { id: 'set-mappings-hint', class: 'hint' },
          'Declarative only. Never executed. Imports are checked against the import policy.',
        ),
        mappingsArea,
        applyMappings,
      ),
    );

    const fileInput = h('input', {
      type: 'file',
      accept: 'application/json,.json',
      class: 'visually-hidden',
      id: 'set-import',
      onchange: (e: Event) => {
        const file = (e.target as HTMLInputElement).files?.[0];
        if (!file) return;
        if (file.size > 1024 * 1024) {
          status.textContent = 'Configuration file is too large.';
          return;
        }
        void file.text().then((text) => {
          // The import policy is a local trust decision: an imported file may not widen it.
          let safeText = text;
          try {
            const parsed: unknown = JSON.parse(text);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              delete (parsed as Record<string, unknown>)['importPolicy'];
              safeText = JSON.stringify(parsed);
            }
          } catch {
            /* parseConfigJson reports the syntax error */
          }
          const r = parseConfigJson(safeText, {
            ...DEFAULT_CONFIG,
            importPolicy: getConfig().importPolicy,
          });
          if (r.errors.length) status.textContent = `Not imported: ${r.errors.join(' ')}`;
          else {
            setConfig(r.config);
            render();
            const s = dialog.querySelector('.settings__status');
            if (s)
              s.textContent = r.warnings.length
                ? `Imported with notes: ${r.warnings.join(' ')}`
                : 'Configuration imported.';
          }
        });
      },
    });
    const actions = h(
      'div',
      { class: 'settings__actions' },
      h('button', { type: 'button', onclick: () => fileInput.click() }, 'Import settings'),
      h(
        'button',
        {
          type: 'button',
          onclick: () => {
            const outcome = download('layercode.config.json', serializeConfig(getConfig()));
            const s = dialog.querySelector('.settings__status');
            if (s)
              s.textContent =
                outcome === 'blocked'
                  ? 'The browser blocked the download window. Use "Copy settings" and save the text as a .json file.'
                  : outcome === 'unconfirmed'
                    ? 'A download window was opened. If no file was saved, use "Copy settings" and save the text as a .json file.'
                    : 'Settings file download started.';
          },
        },
        'Export settings',
      ),
      h(
        'button',
        {
          type: 'button',
          onclick: async () => {
            const ok = await copy(serializeConfig(getConfig()));
            const s = dialog.querySelector('.settings__status');
            if (s)
              s.textContent = ok
                ? 'Settings copied as JSON.'
                : 'Copying was refused by the browser.';
          },
        },
        'Copy settings',
      ),
      h(
        'button',
        {
          type: 'button',
          onclick: () => {
            setConfig(DEFAULT_CONFIG);
            render();
          },
        },
        'Reset',
      ),
      h('button', { type: 'button', class: 'primary', onclick: () => dialog.close() }, 'Close'),
    );
    dialog.append(h('h2', { id: 'settings-title' }, 'Settings'), body, status, fileInput, actions);
  };

  const row = (
    id: string,
    label: string,
    hint: string,
    control: HTMLElement,
    inline = false,
  ): HTMLElement =>
    h(
      'div',
      { class: inline ? 'settings__row settings__row--inline' : 'settings__row' },
      h('label', { for: id, title: hint }, label),
      control,
      h('span', { class: 'hint' }, hint),
    );

  return {
    open() {
      render();
      if (!dialog.open) dialog.showModal();
    },
  };
}
