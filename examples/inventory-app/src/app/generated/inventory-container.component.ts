import { ChangeDetectionStrategy, Component, DestroyRef, EventEmitter, Output, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { InventoryApiService } from './inventory-api.service';
import { Stock } from './models';
import { InventoryComponent } from './inventory.component';

@Component({
  selector: 'app-inventory-container',
  templateUrl: './inventory-container.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [InventoryComponent],
})
export class InventoryContainerComponent {
  private readonly service = inject(InventoryApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly state = signal<'loading' | 'ready' | 'empty' | 'error'>('loading');
  readonly rows = signal<readonly Stock[]>([]);
  @Output() readonly removeRequested = new EventEmitter<string>();

  constructor() {
    this.load();
  }

  /** Loads (or reloads) the rows; also used by the retry button. */
  load(): void {
    this.state.set('loading');
    this.service.listStock()
      .pipe(map((response) => response.items), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => {
          this.rows.set(rows);
          this.state.set(rows.length === 0 ? 'empty' : 'ready');
        },
        error: () => this.state.set('error'),
      });
  }
}
