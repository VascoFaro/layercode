import {
  DEFAULT_INTEGRATION,
  parseConfig,
  type GeneratorConfig,
  type IntegrationStrategy,
} from '../core/config';
import { inferFromSample } from '../core/contract';
import type { Finding } from '../core/findings';
import { importOpenApi } from '../core/openapi';
import { clear, h } from './dom';

export interface DataPanelDeps {
  getConfig(): GeneratorConfig;
  setConfig(c: GeneratorConfig): void;
  findings(): readonly Finding[];
  /** Replaces the panel synchronously, so a success message never shows beside stale content. */
  rerender(): void;
}

/** Survives the re-render that follows every applied change. */
let lastStatus = '';

const PRIMITIVE = new Set(['string', 'number', 'boolean']);

/** The Data tab: contract import, list bindings and integration strategy. Plain DOM, textContent only. */
export function dataPanel(deps: DataPanelDeps): HTMLElement {
  const root = h('div', { class: 'data' });
  const status = h('p', { class: 'hint', role: 'status', 'aria-live': 'polite' }, lastStatus);

  const apply = (patch: Record<string, unknown>, ok: string): boolean => {
    const base = deps.getConfig();
    const r = parseConfig({ ...base, ...patch }, base);
    if (r.errors.length > 0) {
      lastStatus = `Not applied: ${r.errors.slice(0, 3).join(' ')}`;
      status.textContent = lastStatus;
      return false;
    }
    deps.setConfig(r.config);
    // The rebuilt panel shows this message together with the applied configuration; writing it
    // into this (now stale) panel first would announce success beside the old contract.
    lastStatus = ok;
    deps.rerender();
    return true;
  };

  const cfg = deps.getConfig();
  const contract = cfg.contract;

  // ---- contract ----
  const paste = h('textarea', {
    id: 'data-paste',
    rows: 8,
    spellcheck: false,
    placeholder: 'Paste a local OpenAPI / Swagger document (JSON or YAML) or a sample JSON value',
  });
  const rootName = h('input', { id: 'data-root', type: 'text', maxlength: 40, value: 'Item' });
  const importBtn = h(
    'button',
    {
      type: 'button',
      onclick: () => {
        try {
          const r = importOpenApi((paste as HTMLTextAreaElement).value);
          apply(
            { contract: r.contract, bindings: {}, integration: DEFAULT_INTEGRATION },
            `Imported ${r.contract.models.length} models and ${r.contract.operations.length} operations (${r.flavour}).`,
          );
        } catch (e) {
          status.textContent = (e as Error).message;
        }
      },
    },
    'Import OpenAPI',
  );
  const inferBtn = h(
    'button',
    {
      type: 'button',
      onclick: () => {
        try {
          const text = (paste as HTMLTextAreaElement).value;
          if (text.length > 512 * 1024) throw new Error('The sample is too large.');
          const c = inferFromSample(
            JSON.parse(text) as unknown,
            (rootName as HTMLInputElement).value,
          );
          apply(
            { contract: c, bindings: {} },
            `Inferred ${c.models.length} models from the sample.`,
          );
        } catch (e) {
          status.textContent =
            e instanceof SyntaxError ? 'The sample is not valid JSON.' : (e as Error).message;
        }
      },
    },
    'Infer from sample JSON',
  );
  const clearBtn = h(
    'button',
    {
      type: 'button',
      onclick: () =>
        apply(
          { contract: null, bindings: {}, integration: DEFAULT_INTEGRATION },
          'Contract removed.',
        ),
    },
    'Remove contract',
  );
  const contractSection = h(
    'section',
    { class: 'settings__group', 'aria-labelledby': 'data-contract-title' },
    h('h3', { id: 'data-contract-title' }, 'Data contract'),
    h(
      'p',
      { class: 'hint' },
      'Local only: nothing is fetched. Only local references are followed; external references are ignored.',
    ),
    h('label', { for: 'data-paste' }, 'Document or sample'),
    paste,
    h('label', { for: 'data-root' }, 'Root model name (sample only)'),
    rootName,
    h('div', { class: 'settings__actions' }, importBtn, inferBtn, clearBtn),
    contract
      ? h(
          'p',
          { class: 'hint' },
          `Current contract: ${contract.models.length} models, ${contract.operations.length} operations.`,
        )
      : h('p', { class: 'hint' }, 'No contract yet.'),
    contract && contract.warnings.length > 0
      ? h(
          'details',
          {},
          h('summary', {}, `${contract.warnings.length} warnings`),
          h('ul', {}, ...contract.warnings.slice(0, 50).map((w) => h('li', {}, w))),
        )
      : null,
  );
  root.append(contractSection);

  // ---- bindings ----
  const bindSection = h(
    'section',
    { class: 'settings__group', 'aria-labelledby': 'data-bind-title' },
    h('h3', { id: 'data-bind-title' }, 'List bindings'),
  );
  if (!contract) bindSection.append(h('p', { class: 'hint' }, 'Import a contract to bind lists.'));
  else {
    const rows = [
      ...new Set(
        deps
          .findings()
          .filter((f) => f.rule === 'LC-REPEAT-001' && f.nodeName)
          .map((f) => f.nodeName as string),
      ),
    ];
    for (const name of Object.keys(cfg.bindings)) if (!rows.includes(name)) rows.push(name);
    if (rows.length === 0)
      bindSection.append(h('p', { class: 'hint' }, 'No repeated rows detected in the selection.'));
    rows.forEach((name, i) => {
      const b = cfg.bindings[name];
      const idModel = `bind-model-${i}`;
      const idTrack = `bind-track-${i}`;
      const idEmit = `bind-emit-${i}`;
      const model = h('select', { id: idModel });
      model.append(h('option', { value: '' }, '— not bound —'));
      for (const m of contract.models)
        model.append(h('option', { value: m.name, selected: b?.model === m.name }, m.name));
      const track = h('select', { id: idTrack });
      const emit = h('select', { id: idEmit });
      const fill = (): void => {
        clear(track);
        clear(emit);
        track.append(h('option', { value: '' }, 'index'));
        emit.append(h('option', { value: 'item' }, 'whole item'));
        const m = contract.models.find((x) => x.name === (model as HTMLSelectElement).value);
        if (m && m.type.kind === 'object') {
          for (const p of m.type.properties) {
            if (p.required && !p.type.nullable && PRIMITIVE.has(p.type.kind)) {
              if (p.type.kind !== 'boolean')
                track.append(
                  h('option', { value: p.name, selected: b?.trackBy === p.name }, p.name),
                );
              emit.append(
                h(
                  'option',
                  {
                    value: `property:${p.name}`,
                    selected: b?.emit === 'property' && b.emitProperty === p.name,
                  },
                  `property ${p.name}`,
                ),
              );
            }
          }
        }
      };
      fill();
      model.addEventListener('change', fill);
      const save = h(
        'button',
        {
          type: 'button',
          onclick: () => {
            const next = { ...deps.getConfig().bindings };
            const chosen = (model as HTMLSelectElement).value;
            if (!chosen) delete next[name];
            else {
              const ev = (emit as HTMLSelectElement).value;
              next[name] = {
                model: chosen,
                fields: b?.model === chosen ? b.fields : {},
                trackBy: (track as HTMLSelectElement).value,
                emit: ev.startsWith('property:') ? 'property' : 'item',
                emitProperty: ev.startsWith('property:') ? ev.slice('property:'.length) : '',
              };
            }
            apply(
              { bindings: next },
              chosen ? `Bound "${name}" to ${chosen}.` : `Unbound "${name}".`,
            );
          },
        },
        'Apply',
      );
      bindSection.append(
        h(
          'fieldset',
          { class: 'settings__row' },
          h('legend', {}, `Row “${name}”`),
          h('label', { for: idModel }, 'Model'),
          model,
          h('label', { for: idTrack }, 'Track rows by'),
          track,
          h('label', { for: idEmit }, 'Row buttons emit'),
          emit,
          save,
        ),
      );
    });
  }
  root.append(bindSection);

  // ---- integration ----
  const integ = cfg.integration;
  const strategy = h('select', { id: 'integ-strategy' });
  for (const [v, l] of [
    ['presentation', 'Presentation only (default)'],
    ['existing-service', 'Use an existing service'],
    ['generated-service', 'Generate an HttpClient service'],
  ] as const)
    strategy.append(h('option', { value: v, selected: integ.strategy === v }, l));
  const operation = h('select', { id: 'integ-op' });
  operation.append(h('option', { value: '' }, '— choose —'));
  for (const o of contract?.operations.filter((x) => x.method === 'get') ?? [])
    operation.append(
      h('option', { value: o.id, selected: integ.operation === o.id }, `${o.id} (GET ${o.path})`),
    );
  const text = (id: string, value: string, label: string): HTMLElement[] => {
    const input = h('input', { id, type: 'text', maxlength: 120, value });
    return [h('label', { for: id }, label), input];
  };
  const svcClass = text('integ-class', integ.serviceClass, 'Service class');
  const svcImport = text('integ-import', integ.serviceImport, 'Import path');
  const svcMethod = text('integ-method', integ.serviceMethod, 'Method (no arguments)');
  const mocks = h('input', { id: 'integ-mocks', type: 'checkbox', checked: integ.mocks });
  const val = (el: HTMLElement[]): string => (el[1] as HTMLInputElement).value.trim();
  const saveInteg = h(
    'button',
    {
      type: 'button',
      onclick: () =>
        apply(
          {
            integration: {
              ...integ,
              strategy: (strategy as HTMLSelectElement).value as IntegrationStrategy,
              operation: (operation as HTMLSelectElement).value,
              serviceClass: val(svcClass),
              serviceImport: val(svcImport),
              serviceMethod: val(svcMethod),
              mocks: (mocks as HTMLInputElement).checked,
            },
          },
          'Integration settings applied.',
        ),
    },
    'Apply',
  );
  root.append(
    h(
      'section',
      { class: 'settings__group', 'aria-labelledby': 'data-integ-title' },
      h('h3', { id: 'data-integ-title' }, 'Backend integration'),
      h(
        'p',
        { class: 'hint' },
        'The plugin only writes source code; it never sends requests and stores no credentials. A container needs a bound list in component mode.',
      ),
      h('label', { for: 'integ-strategy' }, 'Strategy'),
      strategy,
      h('label', { for: 'integ-op' }, 'List operation (generated service)'),
      operation,
      ...svcClass,
      ...svcImport,
      ...svcMethod,
      h('label', { for: 'integ-mocks' }, 'Generate deterministic mock data'),
      mocks,
      saveInteg,
    ),
  );
  root.append(status);
  return root;
}
