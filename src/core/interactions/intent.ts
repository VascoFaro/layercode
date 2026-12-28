import { words } from '../security';

/**
 * What an action does, read from its words: "Add device" creates, "Remove device" removes.
 * Dialogs are matched to the buttons that open them by intent first; a shared noun such as
 * "device" alone never associates an action with a dialog.
 */
export type Verb =
  | 'create'
  | 'edit'
  | 'remove'
  | 'archive'
  | 'view'
  | 'export'
  | 'import'
  | 'reset'
  | 'save'
  | 'confirm'
  | 'cancel';

const VERBS: Record<string, Verb> = {
  add: 'create',
  create: 'create',
  new: 'create',
  insert: 'create',
  register: 'create',
  invite: 'create',
  edit: 'edit',
  update: 'edit',
  modify: 'edit',
  change: 'edit',
  rename: 'edit',
  configure: 'edit',
  remove: 'remove',
  delete: 'remove',
  discard: 'remove',
  erase: 'remove',
  destroy: 'remove',
  deactivate: 'remove',
  archive: 'archive',
  view: 'view',
  open: 'view',
  show: 'view',
  details: 'view',
  preview: 'view',
  inspect: 'view',
  export: 'export',
  download: 'export',
  import: 'import',
  upload: 'import',
  reset: 'reset',
  clear: 'reset',
  save: 'save',
  apply: 'save',
  submit: 'save',
  send: 'save',
  confirm: 'confirm',
  ok: 'confirm',
  yes: 'confirm',
  accept: 'confirm',
  continue: 'confirm',
  done: 'confirm',
  cancel: 'cancel',
  close: 'cancel',
  dismiss: 'cancel',
  no: 'cancel',
  back: 'cancel',
  keep: 'cancel',
};

/** Words that carry no object meaning in action labels and dialog titles. */
const NOISE = new Set([
  'the',
  'this',
  'that',
  'these',
  'those',
  'and',
  'for',
  'with',
  'you',
  'your',
  'are',
  'all',
  'selected',
  'item',
  'items',
  'dialog',
  'modal',
  'button',
  'primary',
  'secondary',
  'tertiary',
  'danger',
  'sure',
  'want',
  'really',
]);

/** Actions that destroy data: they run only after the user confirms, when a dialog exists. */
export const DESTRUCTIVE: ReadonlySet<Verb> = new Set(['remove', 'archive']);

export interface Intent {
  verb: Verb | null;
  /** Nouns the action is about ("device"), singular. */
  objects: Set<string>;
}

function singular(w: string): string {
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

/** The first verb and the nouns of a label: "Remove device" → remove {device}. */
export function intentOf(text: string): Intent {
  const ws = words(text);
  let verb: Verb | null = null;
  const objects = new Set<string>();
  for (const w of ws) {
    const v = Object.hasOwn(VERBS, w) ? VERBS[w] : undefined;
    if (v) {
      verb ??= v;
      continue;
    }
    if (w.length >= 3 && !NOISE.has(w) && !/^\d+$/.test(w)) objects.add(singular(w));
  }
  return { verb, objects };
}

/** Intents of a dialog, from its most explicit source on: layer name, title, confirm button. */
export function dialogIntent(layerVariant: string, title: string, confirmLabel: string): Intent {
  const sources = [layerVariant, title, confirmLabel].map(intentOf);
  const verb =
    sources.map((s) => s.verb).find((v) => v !== null && v !== 'confirm' && v !== 'cancel') ?? null;
  const objects = new Set<string>();
  for (const s of sources.slice(0, 2)) for (const o of s.objects) objects.add(o);
  return { verb, objects };
}

/**
 * How well an action fits a dialog: 3 when the designer named both alike ("Button/Remove
 * device" and "Dialog/Remove device"), 2 when verb and object agree, 1 when the verb agrees and
 * one side names no object, 0 when they do not belong together (different or missing verbs, or
 * different objects).
 */
export function matchScore(action: Intent, dialog: Intent, sameLayerName = false): 0 | 1 | 2 | 3 {
  if (sameLayerName) return 3;
  if (!action.verb || !dialog.verb || action.verb !== dialog.verb) return 0;
  if (action.verb === 'confirm' || action.verb === 'cancel') return 0;
  if (action.objects.size === 0 || dialog.objects.size === 0) return 1;
  return [...action.objects].some((o) => dialog.objects.has(o)) ? 2 : 0;
}
