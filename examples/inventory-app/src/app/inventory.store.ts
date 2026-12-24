import { Injectable, computed, signal } from '@angular/core';
import { NewStock, Stock } from './generated/models';

/** In-memory data for the "Manage" page. A real application would call the generated API service. */
@Injectable({ providedIn: 'root' })
export class InventoryStore {
  private nextId = 26;
  private readonly all = signal<readonly Stock[]>(
    Array.from({ length: 25 }, (_, i): Stock => ({
      id: `id-${i + 1}`,
      name: `Item ${String(i + 1).padStart(2, '0')}`,
      quantity: (i * 7) % 40,
      status: i % 4 === 3 ? 'archived' : 'active',
    })),
  );

  private readonly busy = signal(true);

  readonly items = this.all.asReadonly();
  /** True while the first load is simulated, so that the generated loading state is visible. */
  readonly loading = this.busy.asReadonly();
  readonly count = computed(() => this.all().length);

  constructor() {
    setTimeout(() => this.busy.set(false), 400);
  }

  add(input: NewStock): Stock {
    const created: Stock = {
      id: `id-${this.nextId++}`,
      name: input.name,
      quantity: input.quantity ?? 0,
      status: 'active',
    };
    this.all.update((rows) => [...rows, created]);
    return created;
  }

  remove(id: string): void {
    this.all.update((rows) => rows.filter((row) => row.id !== id));
  }
}
