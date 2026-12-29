import { ChangeDetectionStrategy, Component, ElementRef, EventEmitter, Input, OnDestroy, Output, ViewChild, computed, effect, signal, untracked } from '@angular/core';
import { Stock } from './models';

export interface ToastMessage {
  readonly id: number;
  readonly text: string;
}

export type StockSortKey = 'id' | 'name' | 'quantity' | 'status';

export interface StockFilters {
  readonly status: string;
}

export interface StockQuery {
  readonly search: string;
  readonly sortBy: StockSortKey | null;
  readonly sortDirection: 'asc' | 'desc';
  readonly page: number;
  readonly pageSize: number;
  readonly filters: StockFilters;
}

/** Orders numbers numerically and text naturally; absent values come last. */
function compareValues(
  a: string | number | null | undefined,
  b: string | number | null | undefined,
): number {
  if (a === b) {
    return 0;
  }
  if (a === undefined || a === null) {
    return 1;
  }
  if (b === undefined || b === null) {
    return -1;
  }
  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

function controlValue(event: Event): string {
  const target = event.target;
  return target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement
    ? target.value
    : '';
}

let nextInstanceId = 0;

@Component({
  selector: 'app-stock-manager',
  templateUrl: './stock-manager.component.html',
  styleUrl: './stock-manager.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
})
export class StockManagerComponent implements OnDestroy {
  @Input() set stockRows(value: readonly Stock[]) {
    this.stockRowsSource.set(value);
  }
  get stockRows(): readonly Stock[] {
    return this.stockRowsSource();
  }

  readonly stockRowsSource = signal<readonly Stock[]>([]);
  @Output() readonly removeRequested = new EventEmitter<string>();
  readonly toasts = signal<readonly ToastMessage[]>([]);
  private toastCount = 0;
  private readonly toastTimers = new Set<ReturnType<typeof setTimeout>>();

  showToast(text: string): void {
    this.toastCount += 1;
    const id = this.toastCount;
    this.toasts.update((items) => [...items, { id, text }]);
    const timer = setTimeout(() => {
      this.toastTimers.delete(timer);
      this.dismissToast(id);
    }, 4000);
    this.toastTimers.add(timer);
  }

  dismissToast(id: number): void {
    this.toasts.update((items) => items.filter((item) => item.id !== id));
  }

  @ViewChild('dialogRemoveItemDialog') dialogRemoveItemDialog?: ElementRef<HTMLDialogElement>;
  @Output() readonly dialogRemoveItemDialogConfirmed = new EventEmitter<void>();
  @Output() readonly dialogRemoveItemDialogCancelled = new EventEmitter<void>();
  readonly stockRowsQuery = signal<StockQuery>({ search: '', sortBy: null, sortDirection: 'asc', page: 1, pageSize: 5, filters: { status: '' } });
  readonly stockRowsStatusOptions = computed<readonly string[]>(() => [...new Set(this.stockRowsSource().map((stockRow) => (stockRow.status ?? '')))].filter((value) => value !== '').sort());

  readonly stockRowsActiveQuery = computed<StockQuery>(() => {
    const current = this.stockRowsQuery();
    const status = this.stockRowsStatusOptions().includes(current.filters.status) ? current.filters.status : '';
    return { ...current, filters: { ...current.filters, status } };
  });

  @Output() readonly stockRowsQueryChange = new EventEmitter<StockQuery>();

  @Input() set loading(value: boolean) {
    this.loadingState.set(value);
  }
  readonly loadingState = signal<boolean>(false);

  stockRowKey(stockRow: Stock): string {
    return String(stockRow.id);
  }

  readonly stockRowsAmbiguousKeys = computed<ReadonlySet<string>>(() => {
    const seen = new Set<string>();
    const ambiguous = new Set<string>();
    for (const row of this.stockRowsSource()) {
      const key = this.stockRowKey(row);
      if (key === '' || key === 'undefined' || key === 'null' || seen.has(key)) {
        ambiguous.add(key);
      }
      seen.add(key);
    }
    return ambiguous;
  });

  stockRowIdentifiable(stockRow: Stock): boolean {
    return !this.stockRowsAmbiguousKeys().has(this.stockRowKey(stockRow));
  }

  readonly removedStockRows = signal<readonly string[]>([]);

  markStockRowsRemoved(rows: readonly Stock[]): void {
    this.removedStockRows.update((current) => [...current, ...rows.map((row) => this.stockRowKey(row))]);
  }

  readonly selectedStockRowsKeys = signal<readonly string[]>([]);

  readonly selectedStockRows = computed<readonly Stock[]>(() => {
    const keys = this.selectedStockRowsKeys();
    return this.stockRowsSource().filter((stockRow) => keys.includes(this.stockRowKey(stockRow)) && this.stockRowIdentifiable(stockRow));
  });

  setSelectedStockRows(rows: readonly Stock[]): void {
    this.selectedStockRowsKeys.set(rows.map((row) => this.stockRowKey(row)));
  }

  @Output() readonly stockRowsSelectionChange = new EventEmitter<readonly Stock[]>();

  readonly reconcileStockRowsSelection = effect(() => {
    const present = new Set(this.stockRowsSource().map((stockRow) => this.stockRowKey(stockRow)));
    untracked(() => {
      const keys = this.selectedStockRowsKeys();
      const kept = keys.filter((key) => present.has(key));
      if (kept.length !== keys.length) {
        this.selectedStockRowsKeys.set(kept);
        this.stockRowsSelectionChange.emit(this.selectedStockRows());
      }
    });
  });

  readonly stockRowsMatches = computed<readonly Stock[]>(() => {
    const term = this.stockRowsActiveQuery().search.trim().toLowerCase();
    const filters = this.stockRowsActiveQuery().filters;
    return this.stockRowsSource().filter(
      (stockRow) =>
        !this.removedStockRows().includes(this.stockRowKey(stockRow)) &&
        (term === '' || [stockRow.name].some((value) => value.toLowerCase().includes(term))) &&
        (filters.status === '' || stockRow.status === filters.status),
    );
  });

  readonly stockRowsSorted = computed<readonly Stock[]>(() => {
    const { sortBy, sortDirection } = this.stockRowsActiveQuery();
    const rows = this.stockRowsMatches();
    if (sortBy === null) {
      return rows;
    }
    const factor = sortDirection === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => factor * compareValues(a[sortBy], b[sortBy]));
  });

  readonly stockRowsPageCount = computed<number>(() => Math.max(1, Math.ceil((this.stockRowsSorted().length) / this.stockRowsActiveQuery().pageSize)));

  readonly stockRowsPage = computed<readonly Stock[]>(() => {
    const { page, pageSize } = this.stockRowsActiveQuery();
    const start = (Math.min(page, this.stockRowsPageCount()) - 1) * pageSize;
    return this.stockRowsSorted().slice(start, start + pageSize);
  });

  updateStockRowsQuery(change: Partial<StockQuery>): void {
    const next: StockQuery = { ...this.stockRowsActiveQuery(), ...change };
    this.stockRowsQuery.set(next);
    this.stockRowsQueryChange.emit(next);
    const visible = this.stockRowsMatches();
    const kept = this.selectedStockRows().filter((stockRow) => visible.some((item) => this.stockRowKey(item) === this.stockRowKey(stockRow)));
    if (kept.length !== this.selectedStockRows().length) {
      this.setSelectedStockRows(kept);
      this.stockRowsSelectionChange.emit(kept);
    }
  }

  onStockRowsSearch(event: Event): void {
    this.updateStockRowsQuery({ search: controlValue(event), page: 1 });
  }

  setStockRowsFilter(change: Partial<StockFilters>): void {
    this.updateStockRowsQuery({ filters: { ...this.stockRowsActiveQuery().filters, ...change }, page: 1 });
  }

  onStockRowsStatusFilter(event: Event): void {
    this.setStockRowsFilter({ status: controlValue(event) });
  }

  resetStockRowsFilters(): void {
    this.updateStockRowsQuery({ search: '', page: 1, filters: { status: '' } });
  }

  sortStockRowsBy(key: StockSortKey): void {
    const { sortBy, sortDirection } = this.stockRowsActiveQuery();
    const direction = sortBy === key && sortDirection === 'asc' ? 'desc' : 'asc';
    this.updateStockRowsQuery({ sortBy: key, sortDirection: direction, page: 1 });
  }

  stockRowsAriaSort(key: StockSortKey): 'ascending' | 'descending' | 'none' {
    const { sortBy, sortDirection } = this.stockRowsActiveQuery();
    if (sortBy !== key) {
      return 'none';
    }
    return sortDirection === 'asc' ? 'ascending' : 'descending';
  }

  isStockRowSelected(stockRow: Stock): boolean {
    return this.selectedStockRows().some((item) => this.stockRowKey(item) === this.stockRowKey(stockRow));
  }

  toggleStockRowSelection(stockRow: Stock): void {
    if (!this.stockRowIdentifiable(stockRow)) {
      return;
    }
    const current = this.selectedStockRows();
    const next = current.some((item) => this.stockRowKey(item) === this.stockRowKey(stockRow)) ? current.filter((item) => this.stockRowKey(item) !== this.stockRowKey(stockRow)) : [...current, stockRow];
    this.setSelectedStockRows(next);
    this.stockRowsSelectionChange.emit(next);
  }

  stockRowSelectionLabel(stockRow: Stock): string {
    return 'Select ' + stockRow.name;
  }

  readonly allStockRowsSelected = computed<boolean>(() => this.stockRowsPage().length > 0 && this.stockRowsPage().every((stockRow) => this.selectedStockRows().some((item) => this.stockRowKey(item) === this.stockRowKey(stockRow))));

  toggleAllStockRows(event: Event): void {
    const checked = event.target instanceof HTMLInputElement && event.target.checked;
    const page = this.stockRowsPage().filter((stockRow) => this.stockRowIdentifiable(stockRow));
    const rest = this.selectedStockRows().filter((stockRow) => !page.some((item) => this.stockRowKey(item) === this.stockRowKey(stockRow)));
    const next = checked ? [...rest, ...page] : rest;
    this.setSelectedStockRows(next);
    this.stockRowsSelectionChange.emit(next);
  }

  readonly pendingDialogRemoveItemDialogStock = signal<Stock | null>(null);

  requestRemoveRequested(stockRow: Stock): void {
    this.pendingDialogRemoveItemDialogStock.set(stockRow);
    this.openDialogRemoveItemDialog();
  }

  removeStockRow(stockRow: Stock): void {
    if (!this.stockRowIdentifiable(stockRow)) {
      return;
    }
    this.markStockRowsRemoved([stockRow]);
    if (this.selectedStockRows().some((item) => this.stockRowKey(item) === this.stockRowKey(stockRow))) {
      const next = this.selectedStockRows().filter((item) => this.stockRowKey(item) !== this.stockRowKey(stockRow));
      this.setSelectedStockRows(next);
      this.stockRowsSelectionChange.emit(next);
    }
    if (this.stockRowsActiveQuery().page > this.stockRowsPageCount()) {
      this.updateStockRowsQuery({ page: this.stockRowsPageCount() });
    }
    this.showToast('Item removed.');
  }

  readonly currentStockRowsPage = computed<number>(() => Math.min(this.stockRowsActiveQuery().page, this.stockRowsPageCount()));
  readonly stockRowsPageLabel = computed<string>(() => 'Page ' + String(this.currentStockRowsPage()) + ' of ' + String(this.stockRowsPageCount()));
  readonly hasPreviousStockRowsPage = computed<boolean>(() => this.currentStockRowsPage() > 1);
  readonly hasNextStockRowsPage = computed<boolean>(() => this.currentStockRowsPage() < this.stockRowsPageCount());

  previousStockRowsPage(): void {
    this.updateStockRowsQuery({ page: Math.max(1, this.currentStockRowsPage() - 1) });
  }

  nextStockRowsPage(): void {
    this.updateStockRowsQuery({ page: Math.min(this.stockRowsPageCount(), this.currentStockRowsPage() + 1) });
  }

  onStockRowsPageSize(event: Event): void {
    const size = Number(controlValue(event));
    this.updateStockRowsQuery({ pageSize: size > 0 ? size : this.stockRowsActiveQuery().pageSize, page: 1 });
  }

  readonly hasStockRows = computed<boolean>(() => this.stockRowsPage().length > 0);
  readonly stockRowsEmptyLabel = computed<string>(() => this.stockRowsSource().length === 0 ? 'Nothing to show' : 'No results match the search or filters.');

  openDialogRemoveItemDialog(): void {
    const dialog = this.dialogRemoveItemDialog?.nativeElement;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }

  closeDialogRemoveItemDialog(): void {
    this.dialogRemoveItemDialog?.nativeElement.close();
  }

  confirmDialogRemoveItemDialog(): void {
    this.closeDialogRemoveItemDialog();
    const pendingDialogRemoveItemDialogStockRow = this.pendingDialogRemoveItemDialogStock();
    this.pendingDialogRemoveItemDialogStock.set(null);
    if (pendingDialogRemoveItemDialogStockRow) {
      if (this.stockRowsSource().some((item) => this.stockRowKey(item) === this.stockRowKey(pendingDialogRemoveItemDialogStockRow)) && this.stockRowIdentifiable(pendingDialogRemoveItemDialogStockRow)) {
        this.removeStockRow(pendingDialogRemoveItemDialogStockRow);
        this.removeRequested.emit(pendingDialogRemoveItemDialogStockRow.id);
      }
    }
    this.dialogRemoveItemDialogConfirmed.emit();
  }

  cancelDialogRemoveItemDialog(): void {
    this.closeDialogRemoveItemDialog();
    this.pendingDialogRemoveItemDialogStock.set(null);
    this.dialogRemoveItemDialogCancelled.emit();
  }

  onDialogRemoveItemDialogCancel(event: Event): void {
    event.preventDefault();
    this.cancelDialogRemoveItemDialog();
  }

  /** Element ids, unique for every instance of the component on a page. */
  private readonly instanceId = String((nextInstanceId += 1));
  readonly domIds = {
    dialogRemoveItemTitle: 'stock-manager-dialog-remove-item-title--' + this.instanceId,
  } as const;

  ngOnDestroy(): void {
    this.toastTimers.forEach((timer) => clearTimeout(timer));
  }
}
