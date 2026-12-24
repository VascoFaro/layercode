import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, parseConfigJson, serializeConfig } from '../src/core/config';
import { generate } from '../src/core/generate';
import type { InteractionCandidate } from '../src/core/interactions/context';
import {
  describeDeltas,
  fileDeltas,
  groupCandidates,
  interactionSummary,
  isWanted,
  withMode,
  withToggle,
} from '../src/ui/interactions';
import { interactionFixtures } from './interaction-fixtures';

const candidate = (id: string, group: InteractionCandidate['group'], defaultOn = true) =>
  ({
    id,
    group,
    label: id,
    target: 'Layer',
    description: 'Neutral description.',
    defaultOn,
  }) satisfies InteractionCandidate;

const run = (config = DEFAULT_CONFIG) =>
  generate({ document: interactionFixtures['interaction-table']!(), config });

describe('inspector interaction helpers', () => {
  it('groups candidates in a fixed group order and keeps document order inside a group', () => {
    const groups = groupCandidates([
      candidate('toast:a', 'feedback'),
      candidate('collection:r:search', 'collection'),
      candidate('toast:b', 'feedback'),
    ]);
    expect(groups.map((g) => g.group)).toEqual(['collection', 'feedback']);
    expect(groups[1]?.items.map((c) => c.id)).toEqual(['toast:a', 'toast:b']);
    expect(groupCandidates([])).toEqual([]);
  });

  it('switches the mode through parseConfig and rejects unknown modes', () => {
    const ok = withMode(DEFAULT_CONFIG, 'functional');
    expect(ok.errors).toEqual([]);
    expect(ok.config.interactions.mode).toBe('functional');
    const bad = withMode(DEFAULT_CONFIG, 'scripted');
    expect(bad.errors.join(' ')).toMatch(/interactions\.mode/);
    expect(bad.config.interactions.mode).toBe('presentation');
  });

  it('stores a toggle only when it differs from the default', () => {
    const c = candidate('collection:record:sort', 'collection', true);
    const off = withToggle(DEFAULT_CONFIG, c, false).config;
    expect(off.interactions.toggles).toEqual({ 'collection:record:sort': false });
    expect(isWanted(off, c)).toBe(false);
    const back = withToggle(off, c, true).config;
    expect(back.interactions.toggles).toEqual({});
    expect(isWanted(back, c)).toBe(true);
    const optIn = candidate('collection:record:selection', 'collection', false);
    expect(withToggle(DEFAULT_CONFIG, optIn, true).config.interactions.toggles).toEqual({
      'collection:record:selection': true,
    });
    expect(isWanted(DEFAULT_CONFIG, { ...c, unavailable: 'Not possible here.' })).toBe(false);
  });

  it('summarises presentation and applied interactions', () => {
    const presentation = run();
    expect(presentation.interactions.applied).toEqual([]);
    expect(interactionSummary(presentation.interactions)).toMatch(
      /^Interactions are off \(presentation only\)\. \d+ of \d+ could be generated\.$/,
    );
    const functional = run(withMode(DEFAULT_CONFIG, 'functional').config);
    const n = functional.interactions.applied.length;
    expect(n).toBeGreaterThan(0);
    expect(interactionSummary(functional.interactions)).toBe(
      `${n} of ${functional.interactions.candidates.length} interactions applied.`,
    );
    expect(interactionSummary({ mode: 'functional', candidates: [], applied: [] })).toMatch(
      /No interactions/,
    );
  });

  it('describes the per-file effect of switching one interaction off', () => {
    const functional = withMode(DEFAULT_CONFIG, 'functional').config;
    const before = run(functional);
    const sort = before.interactions.candidates.find((c) => c.id === 'collection:record:sort')!;
    const after = run(withToggle(functional, sort, false).config);
    const deltas = fileDeltas(before.files, after.files);
    expect(deltas.length).toBeGreaterThan(0);
    const ts = deltas.find((d) => d.path.endsWith('.component.ts'))!;
    expect(ts.after).toBeLessThan(ts.before);
    expect(describeDeltas(deltas)).toContain(`${ts.path} −${ts.before - ts.after} lines`);
    expect(describeDeltas(fileDeltas(before.files, before.files))).toBe(
      'No generated file changes.',
    );
    expect(
      fileDeltas(
        [{ path: 'a.ts', content: 'x\ny', language: 'typescript', role: 'component' }],
        [],
      ),
    ).toEqual([{ path: 'a.ts', before: 2, after: 0 }]);
  });

  it('round-trips interaction settings through the settings file and rejects invalid ones', () => {
    const c = candidate('collection:record:sort', 'collection', true);
    const cfg = withToggle(withMode(DEFAULT_CONFIG, 'events').config, c, false).config;
    const back = parseConfigJson(serializeConfig(cfg));
    expect(back.errors).toEqual([]);
    expect(back.config.interactions).toEqual(cfg.interactions);
    const bad = parseConfigJson(
      JSON.stringify({ schemaVersion: 1, interactions: { mode: 'events', toggles: { x: 1 } } }),
    );
    expect(bad.errors.join(' ')).toMatch(/interactions\.toggles/);
  });
});
