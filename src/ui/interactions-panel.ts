import type { ConfigResult, GeneratorConfig } from '../core/config';
import type { GenerationResult } from '../core/generate';
import type { InteractionCandidate } from '../core/interactions/context';
import { h } from './dom';
import {
  INTERACTION_MODES,
  describeDeltas,
  fileDeltas,
  groupCandidates,
  interactionSummary,
  isWanted,
  withMode,
  withToggle,
} from './interactions';

export interface InteractionsPanelDeps {
  getConfig(): GeneratorConfig;
  /** Stores the configuration, regenerates and rebuilds this panel synchronously. */
  setConfig(c: GeneratorConfig): void;
  result(): GenerationResult | null;
  /** Generates with another configuration without storing it; null when nothing is selected. */
  trial(c: GeneratorConfig): GenerationResult | null;
  /** Switches to the Code view on the component class file. */
  showCode(): void;
}

/** Survives the re-render that follows every applied change. */
let lastStatus = '';
/** Preview text of one candidate; cleared whenever the configuration changes. */
let preview: { id: string; text: string } | null = null;

/** Element id of a candidate checkbox; candidate ids are `[a-z0-9:-]` only. */
export const candidateInputId = (c: InteractionCandidate): string => `ix-${c.id}`;

/** The Interactions tab. Plain DOM, textContent only; candidate names come from the design. */
export function interactionsPanel(deps: InteractionsPanelDeps): HTMLElement {
  const root = h('div', { class: 'panel interactions' });
  const status = h('p', { class: 'hint', role: 'status', 'aria-live': 'polite' }, lastStatus);
  const cfg = deps.getConfig();
  const result = deps.result();

  const commit = (r: ConfigResult, ok: string): void => {
    if (r.errors.length > 0) {
      lastStatus = `Not applied: ${r.errors.slice(0, 3).join(' ')}`;
      status.textContent = lastStatus;
      return;
    }
    lastStatus = ok;
    preview = null;
    deps.setConfig(r.config);
  };

  // ---- mode ----
  const modes = h(
    'fieldset',
    { class: 'interactions__modes' },
    h('legend', {}, 'Interaction mode'),
  );
  for (const m of INTERACTION_MODES) {
    const id = `ix-mode-${m.value}`;
    const radio = h('input', {
      type: 'radio',
      name: 'ix-mode',
      id,
      value: m.value,
      'aria-describedby': `${id}-hint`,
      onchange: () => commit(withMode(deps.getConfig(), m.value), `Mode: ${m.label}.`),
    });
    radio.checked = cfg.interactions.mode === m.value;
    modes.append(
      h(
        'div',
        { class: 'interactions__mode' },
        radio,
        h('label', { for: id }, m.label),
        h('span', { id: `${id}-hint`, class: 'hint' }, m.hint),
      ),
    );
  }
  root.append(h('h3', {}, 'Interactions'), modes);

  if (!result) {
    root.append(
      h('p', { class: 'hint' }, 'Select an element to see the interactions it supports.'),
      status,
    );
    return root;
  }

  // ---- summary ----
  const info = result.interactions;
  const off = info.mode === 'presentation';
  root.append(
    h(
      'div',
      { class: 'toolbar interactions__summary' },
      h('p', { id: 'ix-summary' }, interactionSummary(info)),
      h(
        'button',
        { type: 'button', id: 'ix-show-code', onclick: () => deps.showCode() },
        'Show component code',
      ),
    ),
  );
  if (off && info.candidates.length > 0)
    root.append(
      h(
        'p',
        { class: 'hint', id: 'ix-off-note' },
        'Interactions are off in presentation mode. Choose another mode to switch them on or off.',
      ),
    );

  // ---- candidates ----
  const list = h('fieldset', {
    class: 'interactions__list',
    disabled: off,
    'aria-describedby': off ? 'ix-off-note' : undefined,
  });
  list.append(h('legend', {}, 'Generated interactions'));
  for (const g of groupCandidates(info.candidates)) {
    const items = h('ul', { class: 'interactions__items' });
    for (const c of g.items) items.append(candidateItem(c, cfg, result, off, deps, commit));
    list.append(
      h(
        'section',
        { class: 'interactions__group', 'aria-label': g.label },
        h('h4', {}, g.label),
        items,
      ),
    );
  }
  if (info.candidates.length > 0) root.append(list);
  root.append(status);
  return root;
}

function candidateItem(
  c: InteractionCandidate,
  cfg: GeneratorConfig,
  result: GenerationResult,
  off: boolean,
  deps: InteractionsPanelDeps,
  commit: (r: ConfigResult, ok: string) => void,
): HTMLElement {
  const id = candidateInputId(c);
  const descId = `${id}-desc`;
  const box = h('input', {
    type: 'checkbox',
    id,
    'data-candidate': c.id,
    'aria-describedby': descId,
    disabled: c.unavailable !== undefined,
    onchange: (e) => {
      const checked = (e.target as HTMLInputElement).checked;
      commit(
        withToggle(deps.getConfig(), c, checked),
        `${c.label} (${c.target}) ${checked ? 'switched on' : 'switched off'}.`,
      );
    },
  });
  box.checked = off ? isWanted(cfg, c) : result.interactions.applied.includes(c.id);

  const item = h(
    'li',
    { class: c.unavailable ? 'interactions__item is-unavailable' : 'interactions__item' },
    box,
    h(
      'label',
      { for: id },
      c.label,
      ' ',
      h('span', { class: 'chip interactions__target' }, c.target),
    ),
    h(
      'span',
      { id: descId, class: 'hint interactions__desc' },
      c.unavailable ? `${c.description} Unavailable: ${c.unavailable}` : c.description,
    ),
  );

  if (!off && !c.unavailable) {
    const shown = preview?.id === c.id ? preview.text : '';
    const out = h('span', { class: 'hint interactions__preview', 'aria-live': 'polite' }, shown);
    const btn = h(
      'button',
      {
        type: 'button',
        class: 'link',
        'aria-label': `Preview the effect of switching ${c.label} (${c.target}) ${box.checked ? 'off' : 'on'}`,
        onclick: () => {
          const now = box.checked;
          const flipped = withToggle(deps.getConfig(), c, !now);
          const trial = flipped.errors.length ? null : deps.trial(flipped.config);
          const text = trial
            ? `Switching ${now ? 'off' : 'on'}: ${describeDeltas(fileDeltas(result.files, trial.files))}`
            : 'No preview available.';
          preview = { id: c.id, text };
          out.textContent = text;
        },
      },
      'Preview',
    );
    item.append(h('div', { class: 'interactions__actions' }, btn, out));
  }
  return item;
}
