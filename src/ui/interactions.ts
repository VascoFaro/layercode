import { parseConfig, type ConfigResult, type GeneratorConfig } from '../core/config';
import type { GeneratedFile, GenerationResult } from '../core/generate';
import type { CandidateGroup, InteractionCandidate } from '../core/interactions/context';
import type { InteractionMode } from '../core/interactions/settings';

/**
 * Pure helpers behind the Interactions tab: no DOM, so they are unit-tested in Node. Every
 * configuration change goes through `parseConfig`, like the rest of the inspector.
 */

export const INTERACTION_MODES: { value: InteractionMode; label: string; hint: string }[] = [
  {
    value: 'presentation',
    label: 'Presentation only',
    hint: 'Markup and styles only; no behaviour is generated.',
  },
  {
    value: 'events',
    label: 'Typed events and bindings',
    hint: 'Typed outputs, inputs and bindings; the host application supplies the behaviour.',
  },
  {
    value: 'functional',
    label: 'Functional local example',
    hint: 'Working local behaviour with sample state, for demos and prototypes.',
  },
];

export const GROUP_LABEL: Record<CandidateGroup, string> = {
  collection: 'Lists and tables',
  form: 'Forms',
  input: 'Inputs',
  select: 'Dropdowns',
  button: 'Buttons',
  dialog: 'Dialogs',
  navigation: 'Navigation and disclosure',
  feedback: 'Feedback',
};

const GROUP_ORDER: CandidateGroup[] = [
  'collection',
  'form',
  'input',
  'select',
  'button',
  'dialog',
  'navigation',
  'feedback',
];

export interface CandidateGroupView {
  group: CandidateGroup;
  label: string;
  items: InteractionCandidate[];
}

/** Candidates grouped in a fixed group order; inside a group the document order is kept. */
export function groupCandidates(candidates: readonly InteractionCandidate[]): CandidateGroupView[] {
  return GROUP_ORDER.map((group) => ({
    group,
    label: GROUP_LABEL[group],
    items: candidates.filter((c) => c.group === group),
  })).filter((g) => g.items.length > 0);
}

/** Whether the candidate is (or, in presentation mode, would be) generated. */
export function isWanted(config: GeneratorConfig, c: InteractionCandidate): boolean {
  if (c.unavailable) return false;
  return config.interactions.toggles[c.id] ?? c.defaultOn;
}

/** A configuration with another interaction mode, validated by `parseConfig`. */
export function withMode(config: GeneratorConfig, mode: string): ConfigResult {
  return parseConfig({ ...config, interactions: { ...config.interactions, mode } }, config);
}

/**
 * A configuration with one candidate switched on or off. The toggle is stored only when it
 * differs from the candidate's default, so exported settings list deliberate choices only.
 */
export function withToggle(
  config: GeneratorConfig,
  c: InteractionCandidate,
  checked: boolean,
): ConfigResult {
  const toggles: Record<string, boolean> = { ...config.interactions.toggles };
  if (checked === c.defaultOn) delete toggles[c.id];
  else toggles[c.id] = checked;
  return parseConfig({ ...config, interactions: { ...config.interactions, toggles } }, config);
}

/** One summary line for the tab and the footer. */
export function interactionSummary(r: GenerationResult['interactions']): string {
  const total = r.candidates.length;
  if (total === 0) return 'No interactions were recognised in this selection.';
  const available = r.candidates.filter((c) => !c.unavailable).length;
  if (r.mode === 'presentation')
    return `Interactions are off (presentation only). ${available} of ${total} could be generated.`;
  const n = r.applied.length;
  return `${n} of ${total} interaction${total === 1 ? '' : 's'} applied.`;
}

export interface FileDelta {
  path: string;
  before: number;
  after: number;
}

const lineCount = (text: string): number => (text === '' ? 0 : text.split('\n').length);

/** Line counts of the files that differ between two generations, in the order of `after`. */
export function fileDeltas(
  before: readonly GeneratedFile[],
  after: readonly GeneratedFile[],
): FileDelta[] {
  const old = new Map(before.map((f) => [f.path, f.content]));
  const out: FileDelta[] = [];
  for (const f of after) {
    const prev = old.get(f.path);
    if (prev === f.content) continue;
    out.push({ path: f.path, before: lineCount(prev ?? ''), after: lineCount(f.content) });
  }
  const now = new Set(after.map((f) => f.path));
  for (const f of before)
    if (!now.has(f.path)) out.push({ path: f.path, before: lineCount(f.content), after: 0 });
  return out;
}

/** "a.ts +12 lines, b.html -3 lines" or a note that nothing changes. */
export function describeDeltas(deltas: readonly FileDelta[]): string {
  if (deltas.length === 0) return 'No generated file changes.';
  return deltas
    .map((d) => {
      const diff = d.after - d.before;
      const sign = diff > 0 ? '+' : diff < 0 ? '−' : '±';
      return `${d.path} ${sign}${Math.abs(diff)} line${Math.abs(diff) === 1 ? '' : 's'}`;
    })
    .join(', ');
}
