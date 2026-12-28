import type { BuildOutput } from '../build';
import type { GeneratorConfig } from '../config';
import type { Names } from '../emit-ts';
import type { IRDocument } from '../ir';
import { applyInstanceIds } from './instance-ids';
import { applyCollection } from './collection';
import {
  Ctx,
  getAttr,
  viewText,
  walk,
  type InteractionCandidate,
  type InteractionCode,
} from './context';
import type { ViewElement } from '../view';
import { setupForms, setupInputs, setupPasswordToggles, setupSelects } from './controls';
import { setupDisclosures, setupNavigation, setupTabs, setupToggles } from './navigation';
import { DESTRUCTIVE, intentOf, type Intent } from './intent';
import {
  bestDialog,
  setupDialogs,
  type BulkAction,
  type DialogApi,
  setupFeedback,
  setupMenus,
  setupToast,
  simpleClick,
  wireDialogTriggers,
} from './overlays';

export type { InteractionCandidate, InteractionCode } from './context';

export interface InteractionResult {
  code: InteractionCode;
  /** Every interaction LayerCode can generate for this selection, in document order. */
  candidates: InteractionCandidate[];
}

/**
 * Adds optional behaviour to the built view. In presentation mode no behaviour is added, but the
 * candidates are still listed so the inspector can offer them. The order matters: elements an
 * earlier step takes over (dialog buttons, menu items, form buttons) are not offered again.
 * In every mode, element ids are made unique per component instance last.
 */
export function applyInteractions(
  document: IRDocument,
  out: BuildOutput,
  config: GeneratorConfig,
  names: Names,
): InteractionResult {
  const ctx = new Ctx(document, out, config, names);
  const toast = setupToast(ctx);
  const alerts = setupFeedback(ctx);
  const dialogs = setupDialogs(ctx);
  setupMenus(ctx);
  setupTabs(ctx);
  setupDisclosures(ctx);
  // A row action is confirmed only by a dialog with the same intent ("Remove" → "Remove this
  // item?"); when the action names no object, the list's own name ("Device row") supplies it.
  const confirmFor = (action: string, list: string): DialogApi | undefined => {
    const want = intentOf(action);
    if (want.objects.size === 0) for (const o of intentOf(list).objects) want.objects.add(o);
    return bestDialog(dialogs, want).dialog ?? undefined;
  };
  // A destructive toolbar action ("Remove device") with its confirmation dialog works on the
  // selected rows of the list it names.
  const bulkVerbs = toolbarIntents(ctx, dialogs).filter(
    (a) => a.verb !== null && DESTRUCTIVE.has(a.verb) && bestDialog(dialogs, a).dialog,
  );
  const bulks: { list: Intent; make: (action: Intent) => BulkAction | null }[] = [];
  for (const r of [...out.repeats]) {
    const list = intentOf(r.rowLayer);
    const wantsBulk = bulkVerbs.some(
      (a) => a.objects.size === 0 || [...a.objects].some((o) => list.objects.has(o)),
    );
    const result = applyCollection(ctx, r, {
      ...(ctx.functional ? { confirmFor } : {}),
      ...(toast ? { toast: (m: string) => toast.show(m) } : {}),
      ...(ctx.functional && wantsBulk ? { bulkRemove: true } : {}),
    });
    if (result?.bulk) bulks.push({ list, make: result.bulk });
  }
  const bulkFor = (action: Intent): BulkAction | null => {
    const fit = bulks.filter(
      (b) => action.objects.size === 0 || [...action.objects].some((o) => b.list.objects.has(o)),
    );
    return fit.length === 1 ? (fit[0] as (typeof fit)[number]).make(action) : null;
  };
  setupSelects(ctx);
  setupInputs(ctx);
  setupPasswordToggles(ctx);
  setupForms(ctx, alerts, toast);
  setupNavigation(ctx);
  wireDialogTriggers(ctx, dialogs, bulkFor);
  setupToggles(ctx);
  for (const f of ctx.finalizers) f();
  applyInstanceIds(ctx);
  return { code: ctx.code, candidates: ctx.candidates };
}

/** Intents of the plain buttons outside dialogs and rows. */
function toolbarIntents(ctx: Ctx, dialogs: DialogApi[]): Intent[] {
  const inside = new Set<ViewElement>();
  for (const d of dialogs) walk(d.element, ({ el: b }) => inside.add(b));
  const found: Intent[] = [];
  walk(ctx.out.root, ({ el: b, inRepeat }) => {
    if (inRepeat || inside.has(b) || !simpleClick(b)) return;
    found.push(intentOf(`${viewText(b)} ${getAttr(b, 'aria-label') ?? ''}`));
  });
  return found;
}
