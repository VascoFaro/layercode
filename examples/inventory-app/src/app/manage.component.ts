import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Stock } from './generated/models';
import { InventoryStore } from './inventory.store';

const PAGE_SIZE = 5;

@Component({
  selector: 'app-manage',
  imports: [FormsModule],
  templateUrl: './manage.component.html',
  styleUrl: './manage.component.css',
})
export class ManageComponent {
  readonly query = signal('');
  readonly status = signal<'all' | 'active' | 'archived'>('all');
  readonly page = signal(1);
  readonly pending = signal<Stock | null>(null);
  readonly error = signal('');

  newName = '';
  newQuantity: number | null = 0;

  readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const s = this.status();
    return this.store
      .items()
      .filter((row) => (s === 'all' || row.status === s) && row.name.toLowerCase().includes(q));
  });
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filtered().length / PAGE_SIZE)));
  readonly visible = computed(() => {
    const start = (Math.min(this.page(), this.pageCount()) - 1) * PAGE_SIZE;
    return this.filtered().slice(start, start + PAGE_SIZE);
  });

  constructor(protected readonly store: InventoryStore) {}

  setQuery(value: string): void {
    this.query.set(value);
    this.page.set(1);
  }

  setStatus(value: string): void {
    this.status.set(value === 'active' || value === 'archived' ? value : 'all');
    this.page.set(1);
  }

  go(delta: number): void {
    this.page.update((p) => Math.min(this.pageCount(), Math.max(1, p + delta)));
  }

  add(): void {
    const name = this.newName.trim();
    if (name.length === 0) {
      this.error.set('A name is required.');
      return;
    }
    if (this.newQuantity === null || this.newQuantity < 0) {
      this.error.set('Quantity must be zero or more.');
      return;
    }
    this.store.add({ name, quantity: this.newQuantity });
    this.error.set('');
    this.newName = '';
    this.newQuantity = 0;
  }

  confirmRemove(): void {
    const row = this.pending();
    if (row) this.store.remove(row.id);
    this.pending.set(null);
    this.page.update((p) => Math.min(p, this.pageCount()));
  }
}
