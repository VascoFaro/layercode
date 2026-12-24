import type { BuildOutput } from '../build';
import type { GeneratorConfig } from '../config';
import type { Names } from '../emit-ts';
import type { IRDocument } from '../ir';
import { applyCollection } from './collection';
import { Ctx, type InteractionCandidate, type InteractionCode } from './context';
import { setupForms, setupInputs, setupPasswordToggles, setupSelects } from './controls';
import { setupDisclosures, setupNavigation, setupTabs, setupToggles } from './navigation';
import {
  significant,
  setupDialogs,
  type DialogApi,
  setupFeedback,
  setupMenus,
  setupToast,
  wireDialogTriggers,
} from './overlays';

export type { InteractionCandidate, InteractionCode } from './context';

export interface InteractionResult {
  code: InteractionCode;
  /** Every interaction LayerCode can generate for this selection, in document order. */
  candidates: InteractionCandidate[];
}

/**
 * Adds optional behaviour to the built view. In presentation mode nothing changes, but the
 * candidates are still listed so the inspector can offer them. The order matters: elements an
 * earlier step takes over (dialog buttons, menu items, form buttons) are not offered again.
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
  // A row action is confirmed only by a dialog that talks about the same action ("Remove" →
  // "Remove this item?"); otherwise the row is removed at once.
  const confirmFor = (action: string): DialogApi | undefined => {
    const want = significant(action);
    return dialogs.find((d) => [...significant(d.label)].some((w) => want.has(w)));
  };
  for (const r of [...out.repeats])
    applyCollection(ctx, r, {
      ...(ctx.functional ? { confirmFor } : {}),
      ...(toast ? { toast: (m: string) => toast.show(m) } : {}),
    });
  setupSelects(ctx);
  setupInputs(ctx);
  setupPasswordToggles(ctx);
  setupForms(ctx, alerts, toast);
  setupNavigation(ctx);
  wireDialogTriggers(ctx, dialogs);
  setupToggles(ctx);
  for (const f of ctx.finalizers) f();
  return { code: ctx.code, candidates: ctx.candidates };
}
