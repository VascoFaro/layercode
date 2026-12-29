import type { RepeatDef } from '../build';
import { objectProperties } from '../contract';
import { humanize } from '../registry';
import type { ViewElement, ViewNode, ViewRepeat } from '../view';
import { DEFAULT_PAGE_SIZES, type FilterKind } from './settings';
import { adoptDesignPager, bindDesignCounts } from './collection-design';
import { intentOf, type Intent } from './intent';
import { dropOutput, nameVariant, simpleClick, type BulkAction, type DialogApi } from './overlays';
import {
  attr,
  bind,
  Ctx,
  el,
  getAttr,
  I,
  own,
  removeAttr,
  setAttr,
  txt,
  viewText,
  walk,
} from './context';

type FieldKind = 'string' | 'number' | 'boolean' | 'date';

interface Field {
  name: string;
  label: string;
  kind: FieldKind;
  /** Sample values (unbound lists only), one per design row. */
  values: string[];
  /** The model property may be absent or null. */
  optional?: boolean;
}

interface Filter {
  field: Field;
  kind: FilterKind;
  label: string;
  /** A dropdown from the design that drives this filter, if any. */
  control?: ViewElement;
}

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

function fieldsOf(ctx: Ctx, r: RepeatDef): Field[] {
  if (!r.model) {
    return r.fields
      .filter((f) => IDENT.test(f.name))
      .map((f) => ({ name: f.name, label: humanize(f.name), kind: 'string', values: f.values }));
  }
  const contract = ctx.config.contract;
  const props = contract ? objectProperties(contract, { kind: 'ref', name: r.model }) : null;
  const out: Field[] = [];
  for (const p of props ?? []) {
    if (!IDENT.test(p.name)) continue;
    const optional = !p.required || p.type.nullable === true;
    const t = p.type;
    let kind: FieldKind | null = null;
    if (t.kind === 'string')
      kind = t.format === 'date' || t.format === 'date-time' ? 'date' : 'string';
    else if (t.kind === 'number') kind = 'number';
    else if (t.kind === 'boolean') kind = 'boolean';
    if (kind)
      out.push({
        name: p.name,
        label: humanize(p.name),
        kind,
        values: [],
        ...(optional ? { optional } : {}),
      });
  }
  return out;
}

/** Finds the repeat node of a list and the element that contains it. */
function locate(
  root: ViewElement,
  r: RepeatDef,
): { repeat: ViewRepeat; parent: ViewElement } | null {
  let found: { repeat: ViewRepeat; parent: ViewElement } | null = null;
  const go = (n: ViewNode, parent: ViewElement | null): void => {
    if (found) return;
    if (n.type === 'repeat') {
      if (parent && (n.listExpr === r.listName || n.listExpr === `${r.listName}()`))
        found = { repeat: n, parent };
      return;
    }
    if (n.type === 'element') n.children.forEach((c) => go(c, n));
  };
  go(root, null);
  return found;
}

function parentOfElement(root: ViewElement, target: ViewElement): ViewElement | null {
  let found: ViewElement | null = null;
  walk(root, ({ el: e, parent }) => {
    if (e === target) found = parent;
  });
  return found;
}

/** Row field shown by each cell of the row, by the first interpolation found in the cell. */
function cellFields(row: ViewElement, itemVar: string): (string | null)[] {
  const firstInterp = (n: ViewNode): string | null => {
    if (n.type === 'interp') {
      const m = new RegExp(`^${itemVar}\\.([A-Za-z_][A-Za-z0-9_]*)$`).exec(n.expr);
      return m?.[1] ?? null;
    }
    if (n.type === 'element') {
      for (const c of n.children) {
        const f = firstInterp(c);
        if (f) return f;
      }
    }
    return null;
  };
  return row.children.filter((c): c is ViewElement => c.type === 'element').map(firstInterp);
}

function headerRow(parent: ViewElement, repeat: ViewRepeat): ViewElement | null {
  const i = parent.children.indexOf(repeat);
  for (let k = i - 1; k >= 0; k -= 1) {
    const c = parent.children[k];
    if (c?.type === 'element' && getAttr(c, 'role') === 'row') return c;
  }
  return null;
}

function hasFixedPosition(ctx: Ctx, e: ViewElement): boolean {
  const cls = e.classes[0];
  return ctx.out.rules.some(
    (r) => r.className === cls && r.decls.some(([p, v]) => p === 'position' && v === 'absolute'),
  );
}

/** A fixed design height would clip the added controls, so it becomes a minimum height. */
function relaxHeight(ctx: Ctx, e: ViewElement): void {
  const cls = e.classes[0];
  for (const r of ctx.out.rules) {
    if (r.className !== cls || r.suffix !== '') continue;
    r.decls = r.decls.map(([p, v]) => (p === 'height' ? ['min-height', v] : [p, v]));
  }
}

export interface CollectionHooks {
  /**
   * The dialog that confirms a row action with this label in the list with this row layer, if
   * the design has one (functional).
   */
  confirmFor?: (action: string, list: string) => DialogApi | undefined;
  /** Statement that shows a toast message, when the design has a toast. */
  toast?: (message: string) => string | null;
  /** A destructive toolbar action with a confirmation dialog acts on this list's selection. */
  bulkRemove?: boolean;
}

export interface CollectionResult {
  /** Removal of the selected rows, run by a confirmed toolbar action. */
  bulk?: (action: Intent) => BulkAction | null;
}

/** Reads a text field of a row; absent values read as an empty string. */
function textOf(ctx: Ctx, v: string, f: Field): string {
  return f.optional ? `(${v}.${f.name} ?? ${ctx.q('')})` : `${v}.${f.name}`;
}

export function applyCollection(
  ctx: Ctx,
  r: RepeatDef,
  hooks: CollectionHooks,
): CollectionResult | null {
  const where = locate(ctx.out.root, r);
  if (!where) return null;
  const { repeat, parent } = where;
  const row = repeat.children[0];
  if (!row || row.type !== 'element') return null;
  // Cells repeated inside one row are columns of a table, not a collection of records.
  const cellRole = /^(?:cell|gridcell|columnheader|rowheader)$/;
  if (cellRole.test(getAttr(row, 'role') ?? '') || getAttr(parent, 'role') === 'row') return null;
  const settings = own(ctx.config.interactions.collections, r.rowLayer) ?? {};
  const fields = fieldsOf(ctx, r);
  const byName = new Map(fields.map((f) => [f.name, f]));
  const key = ctx.key('collection', r.rowLayer);
  const id = (feature: string) => `collection:${key}:${feature}`;
  const target = r.rowLayer;
  const local = ctx.functional;
  const T = r.itemType;
  const v = r.itemVar;
  const rowNode = ctx.node(row.irId);

  const stringFields = fields.filter((f) => f.kind === 'string');
  const unknownSettings = [...(settings.search ?? []), ...(settings.sort ?? [])].filter(
    (f) => !byName.has(f),
  );
  for (const f of settings.filters ?? [])
    if (!byName.has(f.property)) unknownSettings.push(f.property);
  if (unknownSettings.length > 0)
    ctx.finding(
      'LC-INT-001',
      'warning',
      `The list "${r.listName}" has no field named ${[...new Set(unknownSettings)].map((n) => `"${n}"`).join(', ')}; that setting was ignored.`,
      rowNode,
      'Use field names of the row (text layer names) or of the bound model.',
    );

  // ---- candidates ---------------------------------------------------------------------------
  const searchFields = (settings.search?.length ? settings.search : stringFields.map((f) => f.name))
    .map((n) => byName.get(n))
    .filter((f): f is Field => !!f && (f.kind === 'string' || f.kind === 'date'));
  const wantSearch = ctx.offer({
    id: id('search'),
    group: 'collection',
    label: 'Search',
    target,
    description: local
      ? `Case-insensitive text search over ${searchFields.map((f) => f.name).join(', ') || 'the rows'}.`
      : 'A search box that emits the typed query; your data source filters the rows.',
    defaultOn: true,
    ...(searchFields.length === 0 && local ? { unavailable: 'The rows have no text fields.' } : {}),
  });

  // Dropdowns from the design that name a row field drive filters on that field.
  const designSelects = new Map<string, ViewElement>();
  walk(ctx.out.root, ({ el: e, inRepeat }) => {
    if (inRepeat || e.tag !== 'select' || getAttr(e, 'formControlName') !== undefined) return;
    // The layer name ("Select/Status") or the control name ("status") names the field.
    const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const hints = [getAttr(e, 'name') ?? '', nameVariant(ctx.node(e.irId))]
      .map(flat)
      .filter(Boolean);
    const match = fields.find((f) => f.kind === 'string' && hints.includes(flat(f.name)));
    if (match && !designSelects.has(match.name)) designSelects.set(match.name, e);
  });
  const filterSettings = settings.filters ?? [
    ...[...designSelects.keys()].map((n) => ({ property: n, kind: 'select' as const, label: '' })),
    ...fields
      .filter((f) => f.kind === 'boolean')
      .map((f) => ({ property: f.name, kind: 'boolean' as const, label: '' })),
  ];
  const filters: Filter[] = [];
  for (const s of filterSettings) {
    const f = byName.get(s.property);
    if (!f) continue;
    const fits =
      (s.kind === 'select' && f.kind === 'string') ||
      (s.kind === 'boolean' && f.kind === 'boolean') ||
      (s.kind === 'range' && f.kind === 'number') ||
      (s.kind === 'date-range' && f.kind === 'date');
    if (!fits) {
      ctx.finding(
        'LC-INT-002',
        'warning',
        `A "${s.kind}" filter cannot use the ${f.kind} field "${f.name}"; it was ignored.`,
        rowNode,
        'Use "select" for text, "boolean" for true/false, "range" for numbers and "date-range" for dates.',
      );
      continue;
    }
    const control = s.kind === 'select' ? designSelects.get(f.name) : undefined;
    filters.push({
      field: f,
      kind: s.kind,
      label: s.label || f.label,
      ...(control ? { control } : {}),
    });
  }
  const wantFilters = ctx.offer({
    id: id('filters'),
    group: 'collection',
    label: 'Filters',
    target,
    description: filters.length
      ? `Filters on ${filters.map((f) => `${f.field.name} (${f.kind})`).join(', ')}, combined with the search, with a reset button.`
      : 'No field suits a filter; configure "interactions.collections" to add one.',
    defaultOn: filters.length > 0,
    ...(filters.length === 0 ? { unavailable: 'No filterable field.' } : {}),
  });

  const header = headerRow(parent, repeat);
  const cells = cellFields(row, v);
  const sortable = (settings.sort?.length ? settings.sort : fields.map((f) => f.name))
    .map((n) => byName.get(n))
    .filter((f): f is Field => !!f && f.kind !== 'boolean');
  const headerCells = header
    ? header.children.filter((c): c is ViewElement => c.type === 'element')
    : [];
  const headerSort =
    header &&
    headerCells.length === cells.length &&
    cells.some((c) => c && sortable.some((f) => f.name === c));
  const wantSort = ctx.offer({
    id: id('sort'),
    group: 'collection',
    label: 'Sorting',
    target,
    description: headerSort
      ? 'Column headers sort ascending, then descending, with aria-sort.'
      : 'A "Sort by" control and a direction button.',
    defaultOn: true,
    ...(sortable.length === 0 ? { unavailable: 'The rows have no sortable field.' } : {}),
  });
  const pageSizes = settings.pageSizes ?? [...DEFAULT_PAGE_SIZES];
  const wantPaging = ctx.offer({
    id: id('pagination'),
    group: 'collection',
    label: 'Pagination',
    target,
    description: `Previous and next buttons, the page position and page sizes ${pageSizes.join(', ')}.`,
    defaultOn: true,
  });
  const selection = settings.selection ?? 'multiple';
  const wantSelect = ctx.offer({
    id: id('selection'),
    group: 'collection',
    label: 'Row selection',
    target,
    description:
      selection === 'multiple'
        ? 'A checkbox per row and a "select all on this page" checkbox; emits the selected rows.'
        : 'A radio button per row; emits the selected row.',
    // A confirmed "Remove device" in the toolbar needs rows to act on.
    defaultOn: !!hooks.bulkRemove && selection === 'multiple',
  });
  const wantExpand = ctx.offer({
    id: id('expand'),
    group: 'collection',
    label: 'Expandable rows',
    target,
    description: 'A disclosure button per row that shows every field of the row.',
    defaultOn: false,
    ...(fields.length === 0 ? { unavailable: 'The rows have no fields.' } : {}),
  });
  const removeButtons: ViewElement[] = [];
  walk(row, ({ el: e }) => {
    const click = getAttr(e, '(click)');
    if (
      e.tag === 'button' &&
      click &&
      /^\w+\.emit\(/.test(click) &&
      /remove|delete/i.test(viewText(e))
    )
      removeButtons.push(e);
  });
  const wantRemove =
    removeButtons.length > 0 &&
    ctx.offer({
      id: id('row-actions'),
      group: 'collection',
      label: 'Row actions',
      target,
      description:
        'Remove and delete buttons ask for confirmation when the design has a dialog, then remove the row from the list and still emit the typed row.',
      defaultOn: true,
      ...(local
        ? {}
        : {
            unavailable:
              'Generated in the functional example only; with typed events your code removes rows.',
          }),
    });
  const wantStates = ctx.offer({
    id: id('states'),
    group: 'collection',
    label: 'Loading and empty states',
    target,
    description:
      'A loading message bound to the "loading" input and an empty state for no rows or no matches.',
    defaultOn: true,
  });

  const anything =
    wantSearch ||
    wantFilters ||
    wantSort ||
    wantPaging ||
    wantSelect ||
    wantExpand ||
    wantRemove ||
    wantStates;
  if (!anything) return null;

  // ---- state ----------------------------------------------------------------------------------
  const p = r.listName;
  const asSignalInput = r.asInput && ctx.signals;
  let read: string;
  if (r.asInput && !ctx.signals) {
    const source = ctx.member(`${p} source`);
    read = `${source}()`;
    r.stateful = { read, source };
  } else {
    read = `${p}()`;
    r.stateful = { read };
  }
  if (!asSignalInput) ctx.code.core.add('signal');
  ctx.code.core.add('computed');
  ctx.hidden();

  const sortKeyType = ctx.type(`${T} sort key`, 'SortKey');
  const filtersType = ctx.type(`${T} filters`, 'Filters');
  const queryType = ctx.type(`${T} query`, 'Query');
  const activeFilters = wantFilters ? filters : [];
  const sortFields = wantSort ? sortable : [];
  const filterProps: { name: string; type: string; init: string }[] = [];
  const prop = (f: Field, suffix: string) => `${f.name}${suffix}`;
  for (const f of activeFilters) {
    if (f.kind === 'select')
      filterProps.push({ name: f.field.name, type: 'string', init: ctx.q('') });
    else if (f.kind === 'boolean')
      filterProps.push({ name: f.field.name, type: 'boolean | null', init: 'null' });
    else if (f.kind === 'range') {
      filterProps.push({ name: prop(f.field, 'Min'), type: 'number | null', init: 'null' });
      filterProps.push({ name: prop(f.field, 'Max'), type: 'number | null', init: 'null' });
    } else {
      filterProps.push({ name: prop(f.field, 'From'), type: 'string', init: ctx.q('') });
      filterProps.push({ name: prop(f.field, 'To'), type: 'string', init: ctx.q('') });
    }
  }
  if (sortFields.length)
    ctx.declare([
      `export type ${sortKeyType} = ${sortFields.map((f) => ctx.q(f.name)).join(' | ')};`,
    ]);
  if (filterProps.length)
    ctx.declare([
      `export interface ${filtersType} {`,
      ...filterProps.map((fp) => `${I}readonly ${fp.name}: ${fp.type};`),
      '}',
    ]);
  const queryProps: string[] = [`readonly search: string;`];
  if (sortFields.length)
    queryProps.push(
      `readonly sortBy: ${sortKeyType} | null;`,
      `readonly sortDirection: ${ctx.q('asc')} | ${ctx.q('desc')};`,
    );
  queryProps.push('readonly page: number;', 'readonly pageSize: number;');
  if (filterProps.length) queryProps.push(`readonly filters: ${filtersType};`);
  ctx.declare([`export interface ${queryType} {`, ...queryProps.map((l) => `${I}${l}`), '}']);

  let toggleRowName = '';
  let searchClass = '';
  // Several lists on one board each get a pager the user can tell apart.
  const pagerLabelText =
    ctx.out.repeats.length > 1 ? `Pagination of ${humanize(p).toLowerCase()}` : 'Pagination';
  let designPagerUpdate: { update: string; prev: boolean; next: boolean } | null = null;
  const pageSize = wantPaging ? (pageSizes[0] as number) : 10000;
  const initial = [
    `search: ${ctx.q('')}`,
    ...(sortFields.length ? ['sortBy: null', `sortDirection: ${ctx.q('asc')}`] : []),
    'page: 1',
    `pageSize: ${pageSize}`,
    ...(filterProps.length
      ? [`filters: { ${filterProps.map((fp) => `${fp.name}: ${fp.init}`).join(', ')} }`]
      : []),
  ];
  const queryName = ctx.member(`${p} query`);
  let query = ctx.state(queryName, queryType, `{ ${initial.join(', ')} }`);
  // Dropdown options come from the rows. A selected value that the rows no longer contain is
  // dropped, so the dropdown, the shown rows and the emitted query never disagree.
  const optionNames = new Map<string, string>();
  const selectFilters = activeFilters.filter((f) => f.kind === 'select');
  for (const f of selectFilters) {
    const n = f.field.name;
    const options = ctx.member(`${p} ${n} options`);
    optionNames.set(n, options);
    ctx.computed(options, 'readonly string[]', [
      f.field.optional
        ? `[...new Set(this.${read}.map((${v}) => ${textOf(ctx, v, f.field)}))].filter((value) => value !== ${ctx.q('')}).sort()`
        : `[...new Set(this.${read}.map((${v}) => ${v}.${n}))].sort()`,
    ]);
  }
  if (selectFilters.length > 0) {
    const active = ctx.member(`${p} active query`);
    const kept = selectFilters.map((f) => {
      const n = f.field.name;
      return `const ${n} = this.${optionNames.get(n)}().includes(current.filters.${n}) ? current.filters.${n} : ${ctx.q('')};`;
    });
    query = ctx.computed(active, queryType, [
      `const current = this.${queryName}();`,
      ...kept,
      `return { ...current, filters: { ...current.filters, ${selectFilters.map((f) => f.field.name).join(', ')} } };`,
    ]);
  }
  const queryChange = ctx.member(`${p} query change`);
  ctx.output(queryChange, queryType);
  const loading = wantStates ? ctx.loading() : null;

  const bulk = !!hooks.bulkRemove && wantSelect && selection === 'multiple' && local;
  // Identity: rows are the same row when their track key is equal, so selection and removal
  // survive refreshed data with new object instances. Without a usable key they are compared
  // by reference, and a finding says so.
  const trackField = new RegExp(`^${v}\\.([A-Za-z_$][\\w$]*)$`).exec(r.track)?.[1];
  const keyField = trackField
    ? fields.find((f) => f.name === trackField && !f.optional)
    : undefined;
  const keyed = keyField !== undefined && (wantSelect || wantRemove || bulk);
  if (!keyed && (wantSelect || wantRemove || bulk))
    ctx.finding(
      'LC-INT-009',
      'warning',
      `The list "${p}" has no unique identifier field, so selection and local removal compare rows by object reference: refreshed data with new objects loses the selection and shows removed rows again.`,
      rowNode,
      'Name a text layer in the row "id" (or "<name>Id"), or set "trackBy" in the binding to a stable identifier property.',
    );
  const rowKey = keyed ? ctx.member(`${v} key`) : '';
  if (keyed) ctx.method(`${rowKey}(${v}: ${T}): string`, [`return String(${r.track});`]);
  // Rows whose id is missing or shared with another row are never selected or removed: an
  // ambiguous id would act on the wrong row. The host can read the ambiguous ids.
  const ambiguous = keyed ? ctx.member(`${p} ambiguous keys`) : '';
  const usable = keyed ? ctx.member(`${v} identifiable`) : '';
  if (keyed) {
    ctx.computed(ambiguous, 'ReadonlySet<string>', [
      'const seen = new Set<string>();',
      'const ambiguous = new Set<string>();',
      `for (const row of this.${read}) {`,
      `${I}const key = this.${rowKey}(row);`,
      `${I}if (key === ${ctx.q('')} || key === ${ctx.q('undefined')} || key === ${ctx.q('null')} || seen.has(key)) {`,
      `${I}${I}ambiguous.add(key);`,
      `${I}}`,
      `${I}seen.add(key);`,
      '}',
      'return ambiguous;',
    ]);
    ctx.method(`${usable}(${v}: ${T}): boolean`, [
      `return !this.${ambiguous}().has(this.${rowKey}(${v}));`,
    ]);
  }
  const sameRow = (list: string, x: string): string =>
    keyed
      ? `${list}.some((item) => this.${rowKey}(item) === this.${rowKey}(${x}))`
      : `${list}.includes(${x})`;
  const removed = wantRemove || bulk ? ctx.member(`removed ${p}`) : '';
  const selected = wantSelect ? ctx.member(`selected ${p}`) : '';
  const selectionChange = wantSelect ? ctx.member(`${p} selection change`) : '';
  const rowsToKeys = keyed ? '.map((row) => this.' + rowKey + '(row))' : '';
  // Writers: keyed lists store keys; the selected rows are always read from the current data.
  const markRemoved = removed ? ctx.member(`mark ${p} removed`) : '';
  const setSelected = wantSelect ? ctx.member(`set selected ${p}`) : '';
  if (removed) {
    ctx.state(removed, keyed ? 'readonly string[]' : `readonly ${T}[]`, '[]');
    ctx.method(`${markRemoved}(rows: readonly ${T}[]): void`, [
      `this.${removed}.update((current) => [...current, ...rows${rowsToKeys}]);`,
    ]);
  }
  if (wantSelect) {
    const store = keyed ? ctx.member(`selected ${p} keys`) : selected;
    ctx.state(store, keyed ? 'readonly string[]' : `readonly ${T}[]`, '[]');
    if (keyed)
      ctx.computed(selected, `readonly ${T}[]`, [
        `const keys = this.${store}();`,
        `return this.${read}.filter((${v}) => keys.includes(this.${rowKey}(${v})) && this.${usable}(${v}));`,
      ]);
    ctx.method(`${setSelected}(rows: readonly ${T}[]): void`, [
      `this.${store}.set(rows${rowsToKeys});`,
    ]);
    ctx.output(selectionChange, `readonly ${T}[]`);
    if (keyed) {
      // Rows that leave the data leave the selection for good: they are not selected again if
      // they return. The change is announced once, and only when something was dropped.
      ctx.code.core.add('effect');
      ctx.code.core.add('untracked');
      ctx.add([
        `readonly ${ctx.member(`reconcile ${p} selection`)} = effect(() => {`,
        `${I}const present = new Set(this.${read}.map((${v}) => this.${rowKey}(${v})));`,
        `${I}untracked(() => {`,
        `${I}${I}const keys = this.${store}();`,
        `${I}${I}const kept = keys.filter((key) => present.has(key));`,
        `${I}${I}if (kept.length !== keys.length) {`,
        `${I}${I}${I}this.${store}.set(kept);`,
        `${I}${I}${I}this.${selectionChange}.emit(this.${selected}());`,
        `${I}${I}}`,
        `${I}});`,
        '});',
      ]);
    }
  }

  // Pipeline: source → matches (search and filters) → sorted → page.
  const matches = ctx.member(`${p} matches`);
  const conditions: string[] = [];
  if (local && wantSearch && searchFields.length)
    conditions.push(
      `(term === ${ctx.q('')} || [${searchFields.map((f) => textOf(ctx, v, f)).join(', ')}].some((value) => value.toLowerCase().includes(term)))`,
    );
  if (local)
    for (const f of activeFilters) {
      const n = f.field.name;
      if (f.kind === 'select')
        conditions.push(`(filters.${n} === ${ctx.q('')} || ${v}.${n} === filters.${n})`);
      else if (f.kind === 'boolean')
        conditions.push(`(filters.${n} === null || ${v}.${n} === filters.${n})`);
      else if (f.kind === 'range') {
        // Rows without a value never fall inside a range.
        const present = f.field.optional ? `${v}.${n} !== undefined && ${v}.${n} !== null && ` : '';
        conditions.push(`(filters.${n}Min === null || (${present}${v}.${n} >= filters.${n}Min))`);
        conditions.push(`(filters.${n}Max === null || (${present}${v}.${n} <= filters.${n}Max))`);
      } else {
        const day = `${textOf(ctx, v, f.field)}.slice(0, 10)`;
        conditions.push(`(filters.${n}From === ${ctx.q('')} || ${day} >= filters.${n}From)`);
        conditions.push(`(filters.${n}To === ${ctx.q('')} || ${day} <= filters.${n}To)`);
      }
    }
  if (removed)
    conditions.unshift(
      keyed
        ? `!this.${removed}().includes(this.${rowKey}(${v}))`
        : `!this.${removed}().includes(${v})`,
    );
  if (conditions.length === 0) ctx.computed(matches, `readonly ${T}[]`, [`this.${read}`]);
  else {
    const body: string[] = [];
    if (conditions.some((c) => c.includes('term'))) {
      body.push(`const term = this.${query}.search.trim().toLowerCase();`);
    }
    if (conditions.some((c) => c.includes('filters.')))
      body.push(`const filters = this.${query}.filters;`);
    body.push(`return this.${read}.filter(`, `${I}(${v}) =>`);
    conditions.forEach((c, i) =>
      body.push(`${I}${I}${c}${i < conditions.length - 1 ? ' &&' : ','}`),
    );
    body.push(');');
    ctx.computed(matches, `readonly ${T}[]`, body);
  }

  let sortedRead = `${matches}()`;
  if (sortFields.length) {
    const sorted = ctx.member(`${p} sorted`);
    if (local) {
      ctx.helper('compareValues', [
        '/** Orders numbers numerically and text naturally; absent values come last. */',
        'function compareValues(',
        `${I}a: string | number | null | undefined,`,
        `${I}b: string | number | null | undefined,`,
        '): number {',
        `${I}if (a === b) {`,
        `${I}${I}return 0;`,
        `${I}}`,
        `${I}if (a === undefined || a === null) {`,
        `${I}${I}return 1;`,
        `${I}}`,
        `${I}if (b === undefined || b === null) {`,
        `${I}${I}return -1;`,
        `${I}}`,
        `${I}if (typeof a === ${ctx.q('number')} && typeof b === ${ctx.q('number')}) {`,
        `${I}${I}return a - b;`,
        `${I}}`,
        `${I}return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: ${ctx.q('base')} });`,
        '}',
      ]);
      ctx.computed(sorted, `readonly ${T}[]`, [
        `const { sortBy, sortDirection } = this.${query};`,
        `const rows = this.${matches}();`,
        'if (sortBy === null) {',
        `${I}return rows;`,
        '}',
        `const factor = sortDirection === ${ctx.q('asc')} ? 1 : -1;`,
        'return [...rows].sort((a, b) => factor * compareValues(a[sortBy], b[sortBy]));',
      ]);
      sortedRead = `${sorted}()`;
    }
  }

  const pageCount = ctx.member(`${p} page count`);
  const total = local ? null : ctx.member(`${p} total`);
  let totalRead = `this.${sortedRead}.length`;
  if (total && wantPaging)
    totalRead = `this.${ctx.input(total, 'number', '0')} || this.${read}.length`;
  ctx.computed(pageCount, 'number', [
    `Math.max(1, Math.ceil((${totalRead}) / this.${query}.pageSize))`,
  ]);
  const pageRows = ctx.member(`${p} page`);
  if (local && wantPaging)
    ctx.computed(pageRows, `readonly ${T}[]`, [
      `const { page, pageSize } = this.${query};`,
      `const start = (Math.min(page, this.${pageCount}()) - 1) * pageSize;`,
      `return this.${sortedRead}.slice(start, start + pageSize);`,
    ]);
  else ctx.computed(pageRows, `readonly ${T}[]`, [`this.${sortedRead}`]);
  repeat.listExpr = `${pageRows}()`;

  // Query changes: emit, return to page 1 where needed, and keep only selected rows that still match.
  const update = ctx.member(`update ${p} query`);
  const updateBody = [
    `const next: ${queryType} = { ...this.${query}, ...change };`,
    `this.${queryName}.set(next);`,
    `this.${queryChange}.emit(next);`,
  ];
  if (wantSelect && local)
    updateBody.push(
      `const visible = this.${matches}();`,
      `const kept = this.${selected}().filter((${v}) => ${sameRow('visible', v)});`,
      `if (kept.length !== this.${selected}().length) {`,
      `${I}this.${setSelected}(kept);`,
      `${I}this.${selectionChange}.emit(kept);`,
      '}',
    );
  ctx.method(`${update}(change: Partial<${queryType}>): void`, updateBody);

  // ---- controls -------------------------------------------------------------------------------
  const toolbarItems: ViewNode[] = [];
  const fieldShared = ctx.sharedCls('field');
  const checkShared = ctx.sharedCls('check');
  const toolbarShared = ctx.sharedCls('toolbar');
  const pagerShared = ctx.sharedCls('pager');
  const stateShared = ctx.sharedCls('state');
  const fieldClass = fieldShared.name;
  const checkClass = checkShared.name;
  const toolbarClass = toolbarShared.name;
  const pagerClass = pagerShared.name;
  const stateClass = stateShared.name;
  const labelled = (label: string, control: ViewElement): ViewElement =>
    el('label', [fieldClass], [], [el('span', [], [], [txt(label)]), control]);
  const valueOf = ctx.controlValueHelper();

  let debounced = false;
  let resetSpec: { reset: string; button: string | null } | null = null;
  let selectClass = '';
  /** Statements that cancel a pending debounced search (used by reset). */
  const cancelSearch: string[] = [];
  let searchValue = `${query}.search`;
  if (wantSearch) {
    const onSearch = ctx.member(`on ${p} search`);
    const designSearch = findDesignSearch(ctx);
    const debounce = ctx.offer({
      id: id('debounce'),
      group: 'collection',
      label: 'Debounced search',
      target,
      description: `Waits ${ctx.config.interactions.debounceMs} ms after the last keystroke before searching.`,
      defaultOn: false,
    });
    debounced = debounce && ctx.config.interactions.debounceMs > 0;
    if (debounced) {
      const timer = ctx.member(`${p} search timer`);
      // The box shows what was typed at once; the query follows after the delay.
      const text = ctx.member(`${p} search text`);
      ctx.add([`private ${timer}: ReturnType<typeof setTimeout> | undefined;`]);
      ctx.state(text, 'string', ctx.q(''));
      searchValue = `${text}()`;
      cancelSearch.push(`clearTimeout(this.${timer});`, `this.${text}.set(${ctx.q('')});`);
      ctx.method(`${onSearch}(event: Event): void`, [
        `const search = ${valueOf}(event);`,
        `this.${text}.set(search);`,
        `clearTimeout(this.${timer});`,
        `this.${timer} = setTimeout(() => this.${update}({ search, page: 1 }), ${ctx.config.interactions.debounceMs});`,
      ]);
      ctx.onDestroy(`clearTimeout(this.${timer});`);
    } else
      ctx.method(`${onSearch}(event: Event): void`, [
        `this.${update}({ search: ${valueOf}(event), page: 1 });`,
      ]);
    if (designSearch) {
      searchClass = designSearch.classes[0] ?? '';
      removeAttr(designSearch, '[formControl]');
      ctx.dropControl(getAttr(designSearch, 'name'));
      setAttr(designSearch, bind('(input)', `${onSearch}($event)`));
      setAttr(designSearch, bind('[value]', searchValue));
    } else {
      toolbarItems.push(
        labelled(
          'Search',
          el(
            'input',
            [(searchClass = ctx.cls('search'))],
            [
              attr('type', 'search'),
              attr('autocomplete', 'off'),
              bind('[value]', searchValue),
              bind('(input)', `${onSearch}($event)`),
            ],
          ),
        ),
      );
    }
  }

  const setFilter = wantFilters && activeFilters.length ? ctx.member(`set ${p} filter`) : '';
  if (setFilter)
    ctx.method(`${setFilter}(change: Partial<${filtersType}>): void`, [
      `this.${update}({ filters: { ...this.${query}.filters, ...change }, page: 1 });`,
    ]);
  for (const f of setFilter ? activeFilters : []) {
    const n = f.field.name;
    if (f.kind === 'select') {
      const options = optionNames.get(n) as string;
      const handler = ctx.member(`on ${p} ${n} filter`);
      ctx.method(`${handler}(event: Event): void`, [
        `this.${setFilter}({ ${n}: ${valueOf}(event) });`,
      ]);
      const optionVar = 'option';
      const optionNodes: ViewNode[] = [
        el(
          'option',
          [],
          [attr('value', ''), bind('[selected]', `${query}.filters.${n} === ''`)],
          [txt(allLabel(f.control))],
        ),
        {
          type: 'repeat',
          itemVar: optionVar,
          listExpr: `${options}()`,
          track: optionVar,
          ...(ctx.config.controlFlow === 'directives' ? { trackFn: ctx.trackByValue() } : {}),
          children: [
            el(
              'option',
              [],
              [
                bind('[value]', optionVar),
                bind('[selected]', `${query}.filters.${n} === ${optionVar}`),
              ],
              [{ type: 'interp', expr: optionVar }],
            ),
          ],
        },
      ];
      if (ctx.config.controlFlow === 'directives') ctx.out.usesNgFor = true;
      if (f.control) {
        removeAttr(f.control, '[formControl]', 'formControlName');
        ctx.dropControl(getAttr(f.control, 'name'));
        f.control.children = optionNodes;
        setAttr(f.control, bind('(change)', `${handler}($event)`));
      } else
        toolbarItems.push(
          labelled(
            f.label,
            el('select', [], [bind('(change)', `${handler}($event)`)], optionNodes),
          ),
        );
    } else if (f.kind === 'boolean') {
      const handler = ctx.member(`on ${p} ${n} filter`);
      ctx.method(`${handler}(event: Event): void`, [
        `const checked = event.target instanceof HTMLInputElement && event.target.checked;`,
        `this.${setFilter}({ ${n}: checked ? true : null });`,
      ]);
      toolbarItems.push(
        el(
          'label',
          [checkClass],
          [],
          [
            el(
              'input',
              [],
              [
                attr('type', 'checkbox'),
                bind('[checked]', `${query}.filters.${n} === true`),
                bind('(change)', `${handler}($event)`),
              ],
            ),
            el('span', [], [], [txt(`${f.label} only`)]),
          ],
        ),
      );
    } else {
      const [lo, hi, type, loLabel, hiLabel] =
        f.kind === 'range'
          ? [`${n}Min`, `${n}Max`, 'number', `${f.label} from`, `${f.label} to`]
          : [`${n}From`, `${n}To`, 'date', `${f.label} from`, `${f.label} to`];
      if (f.kind === 'range')
        ctx.helper('numberOrNull', [
          'function numberOrNull(value: string): number | null {',
          `${I}const parsed = value.trim() === ${ctx.q('')} ? Number.NaN : Number(value);`,
          `${I}return Number.isFinite(parsed) ? parsed : null;`,
          '}',
        ]);
      for (const [bound, label] of [
        [lo, loLabel],
        [hi, hiLabel],
      ] as const) {
        const handler = ctx.member(`on ${p} ${bound}`);
        const valueExpr =
          f.kind === 'range' ? `numberOrNull(${valueOf}(event))` : `${valueOf}(event)`;
        ctx.method(`${handler}(event: Event): void`, [
          `this.${setFilter}({ ${bound}: ${valueExpr} });`,
        ]);
        toolbarItems.push(
          labelled(
            label,
            el(
              'input',
              [],
              [
                attr('type', type),
                bind('[value]', `${query}.filters.${bound} ?? ''`),
                bind('(input)', `${handler}($event)`),
              ],
            ),
          ),
        );
      }
    }
  }
  if (wantSearch || setFilter) {
    const reset = ctx.member(`reset ${p} filters`);
    const resetChange = [`search: ${ctx.q('')}`, 'page: 1'];
    if (filterProps.length)
      resetChange.push(
        `filters: { ${filterProps.map((fp) => `${fp.name}: ${fp.init}`).join(', ')} }`,
      );
    ctx.method(`${reset}(): void`, [
      ...cancelSearch,
      `this.${update}({ ${resetChange.join(', ')} });`,
    ]);
    // The design's own "Reset filters" button resets the state instead of only emitting.
    const designReset = findDesignReset(ctx);
    if (designReset) {
      dropOutput(ctx, simpleClick(designReset));
      setAttr(designReset, bind('(click)', `${reset}()`));
    } else
      toolbarItems.push(
        el(
          'button',
          [ctx.cls('reset')],
          [attr('type', 'button'), bind('(click)', `${reset}()`)],
          [txt('Reset filters')],
        ),
      );
    resetSpec = { reset, button: designReset?.classes[0] ?? null };
  }

  // Sorting
  let sortBy = '';
  if (sortFields.length) {
    sortBy = ctx.member(`sort ${p} by`);
    ctx.method(`${sortBy}(key: ${sortKeyType}): void`, [
      `const { sortBy, sortDirection } = this.${query};`,
      `const direction = sortBy === key && sortDirection === ${ctx.q('asc')} ? ${ctx.q('desc')} : ${ctx.q('asc')};`,
      `this.${update}({ sortBy: key, sortDirection: direction, page: 1 });`,
    ]);
    if (headerSort && header) {
      const ariaSort = ctx.member(`${p} aria sort`);
      ctx.method(
        `${ariaSort}(key: ${sortKeyType}): ${['ascending', 'descending', 'none'].map((x) => ctx.q(x)).join(' | ')}`,
        [
          `const { sortBy, sortDirection } = this.${query};`,
          `if (sortBy !== key) {`,
          `${I}return ${ctx.q('none')};`,
          '}',
          `return sortDirection === ${ctx.q('asc')} ? ${ctx.q('ascending')} : ${ctx.q('descending')};`,
        ],
      );
      const sortClass = ctx.cls('sort');
      headerCells.forEach((cell, i) => {
        const fname = cells[i];
        if (!fname || !sortFields.some((f) => f.name === fname)) return;
        cell.children = [
          el(
            'button',
            [sortClass],
            [attr('type', 'button'), bind('(click)', `${sortBy}('${fname}')`)],
            cell.children,
          ),
        ];
        setAttr(cell, bind('[attr.aria-sort]', `${ariaSort}('${fname}')`));
      });
      ctx.rule(sortClass, [
        ['all', 'unset'],
        ['cursor', 'pointer'],
        ['display', 'inline-flex'],
        ['align-items', 'center'],
      ]);
    } else {
      const onSortBy = ctx.member(`on ${p} sort by`);
      const sortKeys = ctx.member(`${p} sort keys`);
      ctx.add([
        `readonly ${sortKeys}: readonly ${sortKeyType}[] = [${sortFields.map((f) => ctx.q(f.name)).join(', ')}];`,
      ]);
      ctx.method(`${onSortBy}(event: Event): void`, [
        `const value = ${valueOf}(event);`,
        `const key = this.${sortKeys}.find((candidate) => candidate === value) ?? null;`,
        `this.${update}({ sortBy: key, page: 1 });`,
      ]);
      const toggle = ctx.member(`toggle ${p} sort direction`);
      ctx.method(`${toggle}(): void`, [
        `const direction = this.${query}.sortDirection === ${ctx.q('asc')} ? ${ctx.q('desc')} : ${ctx.q('asc')};`,
        `this.${update}({ sortDirection: direction });`,
      ]);
      const dirLabel = ctx.member(`${p} direction label`);
      ctx.computed(dirLabel, 'string', [
        `this.${query}.sortDirection === ${ctx.q('asc')} ? ${ctx.q('Ascending')} : ${ctx.q('Descending')}`,
      ]);
      toolbarItems.push(
        labelled(
          'Sort by',
          el(
            'select',
            [],
            [bind('(change)', `${onSortBy}($event)`)],
            [
              el(
                'option',
                [],
                [attr('value', ''), bind('[selected]', `${query}.sortBy === null`)],
                [txt('Original order')],
              ),
              ...sortFields.map((f) =>
                el(
                  'option',
                  [],
                  [attr('value', f.name), bind('[selected]', `${query}.sortBy === '${f.name}'`)],
                  [txt(f.label)],
                ),
              ),
            ],
          ),
        ),
        el(
          'button',
          [ctx.cls('direction')],
          [attr('type', 'button'), bind('(click)', `${toggle}()`)],
          [{ type: 'interp', expr: `${dirLabel}()` }],
        ),
      );
    }
  }

  // Row selection
  if (wantSelect) {
    const isSelected = ctx.member(`is ${v} selected`);
    const toggleRow = ctx.member(`toggle ${v} selection`);
    toggleRowName = toggleRow;
    ctx.method(`${isSelected}(${v}: ${T}): boolean`, [
      `return ${sameRow(`this.${selected}()`, v)};`,
    ]);
    ctx.method(
      `${toggleRow}(${v}: ${T}): void`,
      selection === 'multiple'
        ? [
            ...(keyed ? [`if (!this.${usable}(${v})) {`, `${I}return;`, '}'] : []),
            `const current = this.${selected}();`,
            `const next = ${sameRow('current', v)} ? current.filter((item) => ${keyed ? `this.${rowKey}(item) !== this.${rowKey}(${v})` : `item !== ${v}`}) : [...current, ${v}];`,
            `this.${setSelected}(next);`,
            `this.${selectionChange}.emit(next);`,
          ]
        : [
            ...(keyed ? [`if (!this.${usable}(${v})) {`, `${I}return;`, '}'] : []),
            `const next = [${v}];`,
            `this.${setSelected}(next);`,
            `this.${selectionChange}.emit(next);`,
          ],
    );
    const label = ctx.member(`${v} selection label`);
    const first = searchFields[0] ?? fields.find((f) => f.kind === 'string');
    ctx.method(`${label}(${v}: ${T}): string`, [
      first
        ? `return ${ctx.q('Select ')} + ${textOf(ctx, v, first)};`
        : `return ${ctx.q('Select row')};`,
    ]);
    // Radio groups are document-wide: each component instance gets its own group name.
    let radioGroup = '';
    if (selection === 'single') {
      radioGroup = ctx.member(`${p} selection group`);
      ctx.helper('nextInstanceId', ['let nextInstanceId = 0;']);
      ctx.add([
        `readonly ${radioGroup} = ${ctx.q(`${ctx.domId(`${p} selection`)}-`)} + String((nextInstanceId += 1));`,
      ]);
    }
    selectClass = ctx.cls('select');
    const box = el(
      'input',
      [selectClass],
      [
        attr('type', selection === 'multiple' ? 'checkbox' : 'radio'),
        ...(selection === 'single' ? [bind('[name]', radioGroup)] : []),
        bind('[checked]', `${isSelected}(${v})`),
        ...(keyed ? [bind('[disabled]', `!${usable}(${v})`)] : []),
        bind('(change)', `${toggleRow}(${v})`),
        bind('[attr.aria-label]', `${label}(${v})`),
      ],
    );
    const tableRow = getAttr(row, 'role') === 'row';
    row.children.unshift(tableRow ? el('span', [], [attr('role', 'cell')], [box]) : box);
    if (tableRow && header) {
      const srOnly = ctx.srOnly();
      header.children.unshift(
        el(
          'span',
          [],
          [attr('role', 'columnheader')],
          [el('span', [srOnly], [], [txt('Selected')])],
        ),
      );
    }
    if (selection === 'multiple') {
      const allSelected = ctx.member(`all ${p} selected`);
      ctx.computed(allSelected, 'boolean', [
        `this.${pageRows}().length > 0 && this.${pageRows}().every((${v}) => ${sameRow(`this.${selected}()`, v)})`,
      ]);
      const toggleAll = ctx.member(`toggle all ${p}`);
      ctx.method(`${toggleAll}(event: Event): void`, [
        `const checked = event.target instanceof HTMLInputElement && event.target.checked;`,
        `const page = this.${pageRows}()${keyed ? `.filter((${v}) => this.${usable}(${v}))` : ''};`,
        `const rest = this.${selected}().filter((${v}) => !${sameRow('page', v)});`,
        `const next = checked ? [...rest, ...page] : rest;`,
        `this.${setSelected}(next);`,
        `this.${selectionChange}.emit(next);`,
      ]);
      toolbarItems.push(
        el(
          'label',
          [checkClass],
          [],
          [
            el(
              'input',
              [],
              [
                attr('type', 'checkbox'),
                bind('[checked]', `${allSelected}()`),
                bind('(change)', `${toggleAll}($event)`),
              ],
            ),
            el('span', [], [], [txt('Select all on this page')]),
          ],
        ),
      );
    }
  }

  // Expandable rows
  if (wantExpand) {
    const expanded = ctx.member(`expanded ${p}`);
    ctx.state(expanded, `readonly ${T}[]`, '[]');
    const isExpanded = ctx.member(`is ${v} expanded`);
    const toggleExpanded = ctx.member(`toggle ${v} details`);
    ctx.method(`${isExpanded}(${v}: ${T}): boolean`, [`return this.${expanded}().includes(${v});`]);
    ctx.method(`${toggleExpanded}(${v}: ${T}): void`, [
      `this.${expanded}.update((rows) => (rows.includes(${v}) ? rows.filter((item) => item !== ${v}) : [...rows, ${v}]));`,
    ]);
    const tableRow = getAttr(row, 'role') === 'row';
    const detailsClass = ctx.cls('details');
    const button = el(
      'button',
      [ctx.cls('expand')],
      [
        attr('type', 'button'),
        bind('[attr.aria-expanded]', `${isExpanded}(${v})`),
        bind('(click)', `${toggleExpanded}(${v})`),
      ],
      [txt('Details')],
    );
    const details = el(
      'dl',
      [detailsClass],
      [bind('[hidden]', `!${isExpanded}(${v})`)],
      fields.map((f) =>
        el(
          'div',
          [],
          [],
          [
            el('dt', [], [], [txt(f.label)]),
            el('dd', [], [], [{ type: 'interp', expr: `${v}.${f.name}` }]),
          ],
        ),
      ),
    );
    if (tableRow) {
      row.children.push(el('span', [], [attr('role', 'cell')], [button, details]));
      if (header)
        header.children.push(
          el(
            'span',
            [],
            [attr('role', 'columnheader')],
            [el('span', [ctx.srOnly()], [], [txt('Details')])],
          ),
        );
    } else row.children.push(button, details);
    ctx.rule(detailsClass, [
      ['flex-basis', '100%'],
      ['margin', '0'],
      ['display', 'grid'],
      ['grid-template-columns', 'max-content 1fr'],
      ['gap', '4px 12px'],
    ]);
    ctx.rule(detailsClass, [['display', 'contents']], ' div');
    ctx.rule(detailsClass, [['margin', '0']], ' dd');
    const rowCls = row.classes[0];
    if (rowCls) ctx.rule(rowCls, [['flex-wrap', 'wrap']]);
  }

  // Row actions (functional): confirm, remove locally, keep the typed event.
  let removeRowMember = '';
  if (wantRemove) {
    const removeRow = ctx.member(`remove ${v}`);
    removeRowMember = removeRow;
    const toastLine = hooks.toast?.('Item removed.') ?? null;
    const removeBody = [
      ...(keyed ? [`if (!this.${usable}(${v})) {`, `${I}return;`, '}'] : []),
      `this.${markRemoved}([${v}]);`,
    ];
    if (wantSelect)
      removeBody.push(
        `if (${sameRow(`this.${selected}()`, v)}) {`,
        `${I}const next = this.${selected}().filter((item) => ${keyed ? `this.${rowKey}(item) !== this.${rowKey}(${v})` : `item !== ${v}`});`,
        `${I}this.${setSelected}(next);`,
        `${I}this.${selectionChange}.emit(next);`,
        '}',
      );
    if (wantPaging)
      removeBody.push(
        `if (this.${query}.page > this.${pageCount}()) {`,
        `${I}this.${update}({ page: this.${pageCount}() });`,
        '}',
      );
    if (toastLine) removeBody.push(toastLine);
    for (const b of removeButtons) {
      const click = getAttr(b, '(click)') as string;
      const output = click.slice(0, click.indexOf('.'));
      const emitted = click.slice(click.indexOf('(') + 1, -1) || v;
      const handler = ctx.member(`request ${output}`);
      const dialog = hooks.confirmFor?.(viewText(b), r.rowLayer);
      const confirm =
        dialog?.confirmRow(T, (rowExpr) => {
          const act = [
            `this.${removeRow}(${rowExpr});`,
            `this.${output}.emit(${emitted.replace(new RegExp(`^${v}\\b`), rowExpr)});`,
          ];
          // A row the data no longer contains (refreshed while the dialog was open) is not acted on.
          return keyed
            ? [
                `if (${sameRow(`this.${read}`, rowExpr)} && this.${usable}(${rowExpr})) {`,
                ...act.map((l) => `${I}${l}`),
                '}',
              ]
            : act;
        }) ?? null;
      if (confirm && dialog) {
        ctx.method(`${handler}(${v}: ${T}): void`, confirm(v));
        // Clicking now asks first: the builder's "click emits" test no longer applies.
        for (let k = ctx.out.clickTargets.length - 1; k >= 0; k -= 1)
          if (ctx.out.clickTargets[k]?.output === output) ctx.out.clickTargets.splice(k, 1);
        const rowCls = row.classes[0];
        const btnCls = b.classes[0];
        const sampleRows = r.fields[0]?.values.length ?? 0;
        const fullPage = wantPaging && sampleRows > (pageSizes[0] ?? sampleRows);
        if (rowCls && btnCls && !r.model && sampleRows > 0)
          ctx.spec(`should ask before ${humanize(output).toLowerCase()}`, [
            'const host = fixture.nativeElement as HTMLElement;',
            `const before = host.querySelectorAll(${ctx.q(`.${rowCls}`)}).length;`,
            'let emitted = 0;',
            `component.${output}.subscribe(() => {`,
            `${I}emitted += 1;`,
            '});',
            `host.querySelector<HTMLButtonElement>(${ctx.q(`.${rowCls} .${btnCls}`)})?.click();`,
            'fixture.detectChanges();',
            'expect(emitted).toBe(0);',
            `component.${dialog.confirm}();`,
            'fixture.detectChanges();',
            'expect(emitted).toBe(1);',
            // The row leaves the list (a full page is refilled from the next one).
            `expect(host.querySelectorAll(${ctx.q(`.${rowCls}`)}).length).toBe(before${fullPage ? '' : ' - 1'});`,
          ]);
      } else {
        ctx.method(`${handler}(${v}: ${T}): void`, [
          `this.${removeRow}(${v});`,
          `this.${output}.emit(${emitted});`,
        ]);
      }
      setAttr(b, bind('(click)', `${handler}(${v})`));
    }
    ctx.method(`${removeRow}(${v}: ${T}): void`, removeBody);
  }

  // Pager, empty and loading states
  const after: ViewNode[] = [];
  if (wantPaging) {
    // The page shown: the requested page, clamped when rows went away.
    const current = ctx.member(`current ${p} page`);
    ctx.computed(current, 'number', [`Math.min(this.${query}.page, this.${pageCount}())`]);
    const pagerLabel = ctx.member(`${p} page label`);
    ctx.computed(pagerLabel, 'string', [
      `${ctx.q('Page ')} + String(this.${current}()) + ${ctx.q(' of ')} + String(this.${pageCount}())`,
    ]);
    const prev = ctx.member(`previous ${p} page`);
    const next = ctx.member(`next ${p} page`);
    const hasPrev = ctx.member(`has previous ${p} page`);
    const hasNext = ctx.member(`has next ${p} page`);
    ctx.computed(hasPrev, 'boolean', [`this.${current}() > 1`]);
    ctx.computed(hasNext, 'boolean', [`this.${current}() < this.${pageCount}()`]);
    ctx.method(`${prev}(): void`, [
      `this.${update}({ page: Math.max(1, this.${current}() - 1) });`,
    ]);
    ctx.method(`${next}(): void`, [
      `this.${update}({ page: Math.min(this.${pageCount}(), this.${current}() + 1) });`,
    ]);
    const onSize = ctx.member(`on ${p} page size`);
    ctx.method(`${onSize}(event: Event): void`, [
      `const size = Number(${valueOf}(event));`,
      `this.${update}({ pageSize: size > 0 ? size : this.${query}.pageSize, page: 1 });`,
    ]);
    // Pagination the design already has is bound to the list; only what is missing is generated.
    const own = adoptDesignPager(
      ctx,
      { matches, query, current, pagerLabel, prev, next, hasPrev, hasNext },
      // The pagination of this list is in the container the list sits in, never in another list's.
      getAttr(parent, 'role') === 'table'
        ? (parentOfElement(ctx.out.root, parent) ?? parent)
        : parent,
      new Set(),
    );
    const designPager = own.prev || own.next || own.label || own.range;
    if (designPager) designPagerUpdate = { update, prev: own.prev, next: own.next };
    const navItems: ViewNode[] = [
      ...(own.prev
        ? []
        : [
            el(
              'button',
              [],
              [
                attr('type', 'button'),
                bind('[disabled]', `!${hasPrev}()`),
                bind('(click)', `${prev}()`),
              ],
              [txt('Previous')],
            ),
          ]),
      ...(own.label || own.range
        ? []
        : [
            el(
              'span',
              [],
              [attr('aria-live', 'polite')],
              [{ type: 'interp', expr: `${pagerLabel}()` }],
            ),
          ]),
      ...(own.next
        ? []
        : [
            el(
              'button',
              [],
              [
                attr('type', 'button'),
                bind('[disabled]', `!${hasNext}()`),
                bind('(click)', `${next}()`),
              ],
              [txt('Next')],
            ),
          ]),
      ...(designPager
        ? []
        : [
            labelled(
              'Rows per page',
              el(
                'select',
                [],
                [bind('(change)', `${onSize}($event)`)],
                pageSizes.map((s) =>
                  el(
                    'option',
                    [],
                    [attr('value', String(s)), bind('[selected]', `${query}.pageSize === ${s}`)],
                    [txt(String(s))],
                  ),
                ),
              ),
            ),
          ]),
    ];
    if (navItems.length > 0)
      after.push(el('nav', [pagerClass], [attr('aria-label', pagerLabelText)], navItems));
  }
  bindDesignCounts(
    ctx,
    r,
    read,
    removed
      ? (x) =>
          keyed
            ? `this.${removed}().includes(this.${rowKey}(${x}))`
            : `this.${removed}().includes(${x})`
      : null,
    new Set(),
  );
  if (wantStates) {
    const hasRows = ctx.member(`has ${p}`);
    const emptyLabel = ctx.member(`${p} empty label`);
    ctx.computed(hasRows, 'boolean', [`this.${pageRows}().length > 0`]);
    const labels = ctx.config.integration.labels;
    ctx.computed(emptyLabel, 'string', [
      `this.${read}.length === 0 ? ${ctx.q(labels.empty)} : ${ctx.q('No results match the search or filters.')}`,
    ]);
    after.push(
      el(
        'p',
        [stateClass],
        [attr('role', 'status'), bind('[hidden]', `${hasRows}() || ${loading}`)],
        [{ type: 'interp', expr: `${emptyLabel}()` }],
      ),
      el(
        'p',
        [stateClass],
        [attr('role', 'status'), bind('[hidden]', `!${loading}`)],
        [txt(labels.loading)],
      ),
    );
    setAttr(parent, bind('[attr.aria-busy]', `${loading}`));
  }

  // ---- placement ------------------------------------------------------------------------------
  const toolbar =
    toolbarItems.length > 0
      ? el(
          'div',
          [toolbarClass],
          [attr('role', 'group'), attr('aria-label', `${humanize(r.listName)} controls`)],
          toolbarItems,
        )
      : null;
  const isRoot = parent === ctx.out.root;
  const grand = isRoot ? null : parentOfElement(ctx.out.root, parent);
  if (grand && getAttr(parent, 'role') === 'table') {
    const i = grand.children.indexOf(parent);
    grand.children.splice(i + 1, 0, ...after);
    if (toolbar) grand.children.splice(i, 0, toolbar);
    if (hasFixedPosition(ctx, parent)) layoutFinding(ctx, rowNode);
    relaxHeight(ctx, grand);
  } else if (getAttr(parent, 'role') === 'table') {
    // The list is the component root: the rows move into a wrapper that keeps the table role.
    const tableClass = ctx.cls('table');
    const start = header ? parent.children.indexOf(header) : parent.children.indexOf(repeat);
    const end = parent.children.indexOf(repeat);
    const rows = parent.children.splice(start, end - start + 1);
    removeAttr(parent, 'role', '[attr.aria-busy]');
    const wrapper = el(
      'div',
      [tableClass],
      [attr('role', 'table'), ...(loading ? [bind('[attr.aria-busy]', loading)] : [])],
      rows,
    );
    parent.children.splice(start, 0, ...(toolbar ? [toolbar] : []), wrapper, ...after);
    ctx.rule(tableClass, [['display', 'contents']]);
    relaxHeight(ctx, parent);
  } else {
    const i = parent.children.indexOf(repeat);
    parent.children.splice(i + 1, 0, ...after);
    if (toolbar) parent.children.splice(i, 0, toolbar);
    relaxHeight(ctx, parent);
    if (hasFixedPosition(ctx, row)) layoutFinding(ctx, rowNode);
  }
  if (toolbarShared.first)
    ctx.rule(toolbarClass, [
      ['display', 'flex'],
      ['flex-wrap', 'wrap'],
      ['align-items', 'flex-end'],
      ['gap', '8px 12px'],
      ['padding', '8px 0'],
    ]);
  if (pagerShared.first)
    ctx.rule(pagerClass, [
      ['display', 'flex'],
      ['flex-wrap', 'wrap'],
      ['align-items', 'center'],
      ['gap', '8px 12px'],
      ['padding', '8px 0'],
    ]);
  if (fieldShared.first)
    ctx.rule(fieldClass, [
      ['display', 'inline-flex'],
      ['flex-direction', 'column'],
      ['gap', '4px'],
      ['font-size', '12px'],
    ]);
  if (checkShared.first)
    ctx.rule(checkClass, [
      ['display', 'inline-flex'],
      ['align-items', 'center'],
      ['gap', '6px'],
    ]);
  if (stateShared.first)
    ctx.rule(stateClass, [
      ['margin', '0'],
      ['padding', '16px 0'],
    ]);

  // ---- generated tests ------------------------------------------------------------------------
  collectionSpecs(ctx, {
    r,
    rowClass: row.classes[0],
    searchFields: local && wantSearch ? searchFields : [],
    search: wantSearch,
    debounced,
    paging: wantPaging,
    pageSizes,
    sort: sortFields.length > 0 ? sortBy : '',
    sortField: sortFields[0] ?? null,
    queryChange,
    selection: wantSelect ? { change: selectionChange, mode: selection } : null,
    states: wantStates,
    designPager: designPagerUpdate,
    identity:
      keyed && wantSelect
        ? { selected, matches, removeRow: removeRowMember, ambiguous, toggle: toggleRowName }
        : null,
    reset: resetSpec,
    searchClass,
    pagerLabel: pagerLabelText,
    selectFilter:
      local && setFilter
        ? (() => {
            const f = activeFilters.find((x) => x.kind === 'select' && x.control);
            const cls = f?.control?.classes[0];
            return f && cls ? { cls, field: f.field.name } : null;
          })()
        : null,
  });

  if (!bulk) return {};
  return {
    bulk: (action) => {
      const what = [...action.objects].join(' ') || p;
      const output = ctx.member(`${action.verb ?? 'remove'} ${what} requested`);
      ctx.output(output, `readonly ${T}[]`);
      const hasSelection = ctx.member(`has selected ${p}`);
      ctx.computed(hasSelection, 'boolean', [`this.${selected}().length > 0`]);
      const removeSelected = ctx.member(`remove selected ${p}`);
      // The rows selected when the dialog opened are the ones it removes: rows selected, or
      // data refreshed, while it is open never widen the removal.
      const pending = ctx.member(`pending ${p} removal`);
      ctx.state(pending, keyed ? 'readonly string[]' : `readonly ${T}[]`, '[]');
      const body = [
        `const queued = this.${pending}();`,
        `this.${pending}.set([]);`,
        `const rows = this.${selected}().filter((${v}) => ${keyed ? `queued.includes(this.${rowKey}(${v}))` : `queued.includes(${v})`});`,
        'if (rows.length === 0) {',
        `${I}return;`,
        '}',
        `this.${markRemoved}(rows);`,
        `this.${setSelected}([]);`,
        `this.${selectionChange}.emit([]);`,
      ];
      if (wantPaging)
        body.push(
          `if (this.${query}.page > this.${pageCount}()) {`,
          `${I}this.${update}({ page: this.${pageCount}() });`,
          '}',
        );
      body.push(`this.${output}.emit(rows);`);
      const toastLine = hooks.toast?.('Selected items removed.') ?? null;
      if (toastLine) body.push(toastLine);
      ctx.method(`${removeSelected}(): void`, body);
      return {
        open: [`this.${pending}.set(this.${selected}()${rowsToKeys});`],
        confirm: [`this.${removeSelected}();`],
        disabled: `!${hasSelection}()`,
        specs(button, dialog) {
          const rowCls = row.classes[0];
          const btnCls = button.classes[0];
          const dcls = dialog.element.classes[0];
          if (!rowCls || !btnCls || !dcls || !selectClass || r.model) return;
          const sampleRows = r.fields[0]?.values.length ?? 0;
          if (sampleRows === 0) return;
          const fullPage = wantPaging && sampleRows > (pageSizes[0] ?? sampleRows);
          const q = (x: string) => ctx.q(x);
          const setup = [
            'const host = fixture.nativeElement as HTMLElement;',
            `const dialog = host.querySelector<HTMLDialogElement>(${q(`dialog.${dcls}`)});`,
            `const button = host.querySelector<HTMLButtonElement>(${q(`.${btnCls}`)});`,
            `const before = host.querySelectorAll(${q(`.${rowCls}`)}).length;`,
            `const received: (readonly ${T}[])[] = [];`,
            `component.${output}.subscribe((rows) => {`,
            `${I}received.push(rows);`,
            '});',
            'expect(button?.disabled).toBe(true);',
            `host.querySelector<HTMLInputElement>(${q(`.${rowCls} .${selectClass}`)})?.click();`,
            'fixture.detectChanges();',
            'expect(button?.disabled).toBe(false);',
            'button?.click();',
            'fixture.detectChanges();',
            'expect(dialog?.open).toBe(true);',
            `expect(host.querySelectorAll(${q(`.${rowCls}`)}).length).toBe(before);`,
          ];
          ctx.spec(
            `should remove the selected ${humanize(p).toLowerCase()} only after confirmation`,
            [
              ...setup,
              `component.${dialog.confirm}();`,
              'fixture.detectChanges();',
              'expect(received.length).toBe(1);',
              'expect(received[0]?.length).toBe(1);',
              `expect(host.querySelectorAll(${q(`.${rowCls}`)}).length).toBe(before${fullPage ? '' : ' - 1'});`,
            ],
          );
          if (keyed && r.stateful)
            ctx.spec(
              `should not remove ${humanize(p).toLowerCase()} that the refreshed data no longer contains`,
              [
                ...setup,
                listWrite(r, `${listRead(ctx, r)}.slice(1).map((row) => ({ ...row }))`),
                'fixture.detectChanges();',
                `component.${dialog.confirm}();`,
                'fixture.detectChanges();',
                'expect(received.length).toBe(0);',
              ],
            );
          if (keyed && r.stateful && sampleRows > 1)
            ctx.spec(
              `should only remove the ${humanize(p).toLowerCase()} selected when the dialog opened`,
              [
                ...setup,
                `component.${setSelected}([...component.${selected}(), ${listRead(ctx, r)}[1] as ${T}]);`,
                'fixture.detectChanges();',
                `component.${dialog.confirm}();`,
                'fixture.detectChanges();',
                'expect(received.length).toBe(1);',
                'expect(received[0]?.length).toBe(1);',
              ],
            );
          ctx.spec(
            `should keep the selected ${humanize(p).toLowerCase()} when removal is cancelled`,
            [
              ...setup,
              `component.${dialog.cancel}();`,
              'fixture.detectChanges();',
              'expect(received.length).toBe(0);',
              `expect(host.querySelectorAll(${q(`.${rowCls}`)}).length).toBe(before);`,
            ],
          );
        },
      };
    },
  };
}

/** How generated specs read and replace the rows (an input in component mode, a signal otherwise). */
function listRead(ctx: Ctx, r: RepeatDef): string {
  return r.asInput && !ctx.signals ? `component.${r.listName}` : `component.${r.listName}()`;
}
function listWrite(r: RepeatDef, rows: string): string {
  return r.asInput
    ? `fixture.componentRef.setInput(${JSON.stringify(r.listName)}, ${rows});`
    : `component.${r.listName}.set(${rows});`;
}

/** A design button outside rows and dialogs that resets ("Reset filters", "Clear"). */
function findDesignReset(ctx: Ctx): ViewElement | null {
  let found: ViewElement | null = null;
  walk(ctx.out.root, ({ el: e, inRepeat }) => {
    if (found || inRepeat || !simpleClick(e)) return;
    if (intentOf(`${viewText(e)} ${getAttr(e, 'aria-label') ?? ''}`).verb === 'reset') found = e;
  });
  return found;
}

/** The design's "All statuses" placeholder names the empty choice; otherwise "All". */
function allLabel(control: ViewElement | undefined): string {
  const first = control?.children.find((c): c is ViewElement => c.type === 'element');
  const label = first ? viewText(first).trim() : '';
  return /^(all|any|every)\b/i.test(label) ? label : 'All';
}

function layoutFinding(ctx: Ctx, at: ReturnType<Ctx['node']>): void {
  ctx.finding(
    'LC-INT-003',
    'warning',
    'Interaction controls were added in normal flow next to absolutely positioned elements; they may overlap.',
    at,
    'Give the list and its container an auto layout (flex) in the design.',
  );
}

function findDesignSearch(ctx: Ctx): ViewElement | null {
  let found: ViewElement | null = null;
  walk(ctx.out.root, ({ el: e, inRepeat }) => {
    if (found || inRepeat || e.tag !== 'input' || getAttr(e, 'type') !== 'search') return;
    if (getAttr(e, 'formControlName') !== undefined || getAttr(e, '(input)') !== undefined) return;
    found = e;
  });
  return found;
}

interface SpecInfo {
  r: RepeatDef;
  rowClass: string | undefined;
  searchFields: Field[];
  search: boolean;
  debounced: boolean;
  paging: boolean;
  pageSizes: number[];
  sort: string;
  /** The field the generated sort test orders by (one of the sortable fields). */
  sortField: Field | null;
  queryChange: string;
  selection: { change: string; mode: 'single' | 'multiple' } | null;
  states: boolean;
  /** The class of this list's search input (several lists may each have one). */
  searchClass: string;
  /** The accessible name of this list's generated pagination. */
  pagerLabel: string;
  /** The reset method and the design button that calls it, if any. */
  reset: { reset: string; button: string | null } | null;
  /** A design dropdown that filters a text field (functional). */
  selectFilter: { cls: string; field: string } | null;
  /** Rows are identified by their track key: the specs refresh the data with new objects. */
  identity: {
    selected: string;
    matches: string;
    removeRow: string;
    ambiguous: string;
    toggle: string;
  } | null;
  /** The update method, when the design's own Next button pages the list (no generated size select). */
  designPager: { update: string; prev: boolean; next: boolean } | null;
}

function collectionSpecs(ctx: Ctx, s: SpecInfo): void {
  const { r } = s;
  const rows = r.fields[0]?.values.length ?? 0;
  if (!s.rowClass || r.model || rows === 0) return;
  const q = (x: string) => ctx.q(x);
  const sel = `.${s.rowClass}`;
  const count = `host.querySelectorAll(${q(sel)}).length`;
  const host = 'const host = fixture.nativeElement as HTMLElement;';
  const searchInput = `host.querySelector<HTMLInputElement>(${q(s.searchClass ? `input.${s.searchClass}` : 'input[type="search"]')})`;
  const typeSearch = (value: string) => [
    `const search = ${searchInput};`,
    'expect(search).not.toBeNull();',
    `if (search) {`,
    `${I}search.value = ${q(value)};`,
    `${I}search.dispatchEvent(new Event(${q('input')}));`,
    '}',
    'fixture.detectChanges();',
  ];
  const debounced = s.debounced;
  const local = ctx.functional;
  if (s.searchFields.length > 0 && !debounced) {
    const f = s.searchFields[0] as Field;
    const sample = f.values.find((x) => x.trim() !== '') ?? '';
    if (sample) {
      const term = sample.toUpperCase();
      const lower = term.toLowerCase();
      const expected = r.fields[0]?.values
        .map((_, i) =>
          s.searchFields.some((sf) => (sf.values[i] ?? '').toLowerCase().includes(lower)),
        )
        .filter(Boolean).length;
      const shown = s.paging ? Math.min(expected ?? 0, s.pageSizes[0] ?? 0) : expected;
      ctx.spec(`should search ${r.listName} case-insensitively`, [
        host,
        ...typeSearch(term),
        `expect(${count}).toBe(${shown});`,
      ]);
    }
    ctx.spec(`should show the empty state when nothing matches in ${r.listName}`, [
      host,
      ...typeSearch('no-such-value-zz'),
      `expect(${count}).toBe(0);`,
      ...(s.states
        ? [
            `const empty = Array.from(host.querySelectorAll<HTMLElement>(${q('[role="status"]')})).find((node) => !node.hidden);`,
            'expect(empty).toBeDefined();',
          ]
        : []),
    ]);
  }
  if (!local && s.search && !debounced) {
    ctx.spec(`should emit the typed ${r.listName} query when searching`, [
      host,
      `const queries: string[] = [];`,
      `component.${s.queryChange}.subscribe((query) => queries.push(query.search));`,
      ...typeSearch('abc'),
      `expect(queries).toEqual([${q('abc')}]);`,
      `expect(${count}).toBe(${rows});`,
    ]);
  }
  if (local && s.paging && rows > 1 && s.designPager) {
    // The design's own pagination replaced the generated one: drive the list through its query.
    const dp = s.designPager;
    ctx.spec(`should page through ${r.listName} with the design pagination`, [
      host,
      `component.${dp.update}({ pageSize: 1, page: 1 });`,
      'fixture.detectChanges();',
      `expect(${count}).toBe(1);`,
      `const buttons = Array.from(host.querySelectorAll<HTMLButtonElement>(${q('button')}));`,
      ...(dp.next
        ? [
            `const next = buttons.find((node) => node.textContent?.trim() === ${q('Next')});`,
            'expect(next).toBeDefined();',
            'next?.click();',
            'fixture.detectChanges();',
            `expect(${count}).toBe(1);`,
          ]
        : [
            `component.${dp.update}({ page: 2 });`,
            'fixture.detectChanges();',
            `expect(${count}).toBe(1);`,
          ]),
      ...(dp.prev && dp.next
        ? [
            `expect(host.querySelectorAll(${q(`nav[aria-label="${s.pagerLabel}"]`)}).length).toBe(0);`,
          ]
        : []),
    ]);
  } else if (local && s.paging && rows > 1) {
    ctx.spec(`should page through ${r.listName}`, [
      host,
      `const sizes = Array.from(host.querySelectorAll<HTMLSelectElement>(${q('select')})).filter((node) => node.closest(${q(`nav[aria-label="${s.pagerLabel}"]`)}));`,
      'const size = sizes[0];',
      'expect(size).toBeDefined();',
      'if (size) {',
      `${I}const option = document.createElement(${q('option')});`,
      `${I}option.value = ${q('1')};`,
      `${I}size.append(option);`,
      `${I}size.value = ${q('1')};`,
      `${I}size.dispatchEvent(new Event(${q('change')}));`,
      '}',
      'fixture.detectChanges();',
      `expect(${count}).toBe(1);`,
      `const pager = host.querySelector(${q(`nav[aria-label="${s.pagerLabel}"]`)});`,
      `const buttons = pager ? Array.from(pager.querySelectorAll<HTMLButtonElement>(${q('button')})) : [];`,
      `expect(pager?.textContent).toContain(${q(`Page 1 of ${rows}`)});`,
      'buttons[1]?.click();',
      'fixture.detectChanges();',
      `expect(pager?.textContent).toContain(${q(`Page 2 of ${rows}`)});`,
      'expect(buttons[0]?.disabled).toBe(false);',
      ...(s.searchFields.length > 0
        ? [
            ...typeSearch('no-such-value-zz'),
            `expect(pager?.textContent).toContain(${q('Page 1 of 1')});`,
          ]
        : []),
    ]);
  }
  if (local && s.sort && s.sortField) {
    const firstText = `host.querySelector(${q(sel)})?.textContent ?? ''`;
    const key = s.sortField.name;
    ctx.spec(`should sort ${r.listName} in both directions`, [
      host,
      `component.${s.sort}(${q(key)});`,
      'fixture.detectChanges();',
      `const ascending = ${firstText};`,
      `component.${s.sort}(${q(key)});`,
      'fixture.detectChanges();',
      `const descending = ${firstText};`,
      `const values = [${s.sortField.values.map((x) => q(x)).join(', ')}];`,
      'const distinct = new Set(values).size > 1;',
      'expect(distinct ? ascending !== descending : true).toBe(true);',
    ]);
  }
  const visible = (n: number) => (s.paging ? Math.min(n, s.pageSizes[0] ?? n) : n);
  const filterField = s.selectFilter
    ? r.fields.find((f) => f.name === s.selectFilter?.field)
    : undefined;
  const filterValue = filterField?.values.find((x) => x.trim() !== '');
  const selectEl = s.selectFilter
    ? `host.querySelector<HTMLSelectElement>(${q(`select.${s.selectFilter.cls}`)})`
    : '';
  const chooseFilter = (value: string) => [
    `const select = ${selectEl};`,
    'expect(select).not.toBeNull();',
    'if (select) {',
    `${I}select.value = ${q(value)};`,
    `${I}select.dispatchEvent(new Event(${q('change')}));`,
    '}',
    'fixture.detectChanges();',
  ];
  if (s.reset && !debounced && (s.search || (local && filterValue !== undefined))) {
    const steps: string[] = [host];
    const checks: string[] = [];
    if (s.search) {
      steps.push(...typeSearch('no-such-value-zz'));
      checks.push(`expect(${searchInput}?.value).toBe(${q('')});`);
    }
    if (local && filterValue !== undefined) {
      steps.push(...chooseFilter(filterValue));
      checks.push(`expect(select?.value).toBe(${q('')});`);
    }
    steps.push(
      s.reset.button
        ? `host.querySelector<HTMLButtonElement>(${q(`.${s.reset.button}`)})?.click();`
        : `component.${s.reset.reset}();`,
      'fixture.detectChanges();',
      ...checks,
    );
    if (local) steps.push(`expect(${count}).toBe(${visible(rows)});`);
    ctx.spec(`should reset the search and filters of ${r.listName}`, steps);
  }
  if (local && filterField && filterValue !== undefined && r.stateful && s.selectFilter) {
    const n = filterField.name;
    const matching = filterField.values.filter((x) => x === filterValue).length;
    const rest = rows - matching;
    ctx.spec(
      `should drop a ${humanize(n).toLowerCase()} filter that the ${r.listName} no longer contain`,
      [
        host,
        ...chooseFilter(filterValue),
        `expect(${count}).toBe(${visible(matching)});`,
        listWrite(r, `${listRead(ctx, r)}.filter((row) => row.${n} !== ${q(filterValue)})`),
        'fixture.detectChanges();',
        `expect(select?.value).toBe(${q('')});`,
        `expect(${count}).toBe(${visible(rest)});`,
      ],
    );
  }
  if (s.identity && local && r.stateful && s.selection) {
    const {
      selected,
      matches,
      removeRow,
      ambiguous: ambiguousName,
      toggle: toggleName,
    } = s.identity;
    const cur = listRead(ctx, r);
    const put = (rows: string) => listWrite(r, rows);
    const box = `host.querySelector<HTMLInputElement>(${q(`${sel} input[type="${s.selection.mode === 'multiple' ? 'checkbox' : 'radio'}"]`)})`;
    const checked = `host.querySelectorAll(${q(`${sel} input:checked`)}).length`;
    const copy = put(`${cur}.map((row) => ({ ...row }))`);
    ctx.spec(`should keep the selected ${r.listName} when the data is refreshed with new objects`, [
      host,
      `${box}?.click();`,
      'fixture.detectChanges();',
      `expect(component.${selected}().length).toBe(1);`,
      copy,
      'fixture.detectChanges();',
      `expect(component.${selected}().length).toBe(1);`,
      `expect(${checked}).toBe(1);`,
    ]);
    ctx.spec(
      `should not report selected ${r.listName} that the refreshed data no longer contains`,
      [
        host,
        `${box}?.click();`,
        'fixture.detectChanges();',
        `expect(component.${selected}().length).toBe(1);`,
        put(`${cur}.slice(1).map((row) => ({ ...row }))`),
        'fixture.detectChanges();',
        `expect(component.${selected}().length).toBe(0);`,
        `expect(${checked}).toBe(0);`,
      ],
    );
    ctx.spec(`should not select ${r.listName} again when the data brings them back`, [
      host,
      `const all = ${cur};`,
      `${box}?.click();`,
      'fixture.detectChanges();',
      `expect(component.${selected}().length).toBe(1);`,
      put('all.slice(1).map((row) => ({ ...row }))'),
      'fixture.detectChanges();',
      put('all.map((row) => ({ ...row }))'),
      'fixture.detectChanges();',
      `expect(component.${selected}().length).toBe(0);`,
      `expect(${checked}).toBe(0);`,
    ]);
    ctx.spec(`should ignore ${r.listName} without a usable identifier`, [
      host,
      put(`${cur}.map((row) => ({ ...row })).concat({ ...(${cur}[0] as ${r.itemType}) })`),
      'fixture.detectChanges();',
      `const dup = host.querySelector<HTMLInputElement>(${q(`${sel} input[type="${s.selection.mode === 'multiple' ? 'checkbox' : 'radio'}"]:disabled`)});`,
      'expect(dup).not.toBeNull();',
      `expect(component.${ambiguousName}().size).toBeGreaterThan(0);`,
      `component.${toggleName}(${cur}[0] as ${r.itemType});`,
      `expect(component.${selected}().length).toBe(0);`,
    ]);
    if (removeRow)
      ctx.spec(`should keep removed ${r.listName} hidden when the data is refreshed`, [
        `const before = component.${matches}().length;`,
        `component.${removeRow}(${cur}[0] as ${r.itemType});`,
        'fixture.detectChanges();',
        `expect(component.${matches}().length).toBe(before - 1);`,
        copy,
        'fixture.detectChanges();',
        `expect(component.${matches}().length).toBe(before - 1);`,
      ]);
  }
  if (s.selection && local) {
    ctx.spec(`should emit the selected ${r.listName}`, [
      host,
      `const received: (readonly ${r.itemType}[])[] = [];`,
      `component.${s.selection.change}.subscribe((rows) => received.push(rows));`,
      `const box = host.querySelector<HTMLInputElement>(${q(`${sel} input[type="${s.selection.mode === 'multiple' ? 'checkbox' : 'radio'}"]`)});`,
      'expect(box).not.toBeNull();',
      'box?.click();',
      'fixture.detectChanges();',
      'expect(received.length).toBe(1);',
      'expect(received[0]?.length).toBe(1);',
      ...(s.searchFields.length > 0
        ? [
            ...typeSearch('no-such-value-zz'),
            'expect(received[received.length - 1]?.length).toBe(0);',
          ]
        : []),
    ]);
  }
}
