import { Component, signal } from '@angular/core';
import { InventoryContainerComponent } from './generated/inventory-container.component';
import { InventoryStore } from './inventory.store';

@Component({
  selector: 'app-overview',
  imports: [InventoryContainerComponent],
  template: `
    <h1>Overview</h1>
    <p>
      {{ store.count() }} items are tracked. The list below is the generated container with its mock
      service.
    </p>
    <app-inventory-container
      (removeRequested)="hint.set('Remove items on the Manage page.')"
    ></app-inventory-container>
    <p role="status">{{ hint() }}</p>
  `,
})
export class OverviewComponent {
  readonly hint = signal('');
  constructor(protected readonly store: InventoryStore) {}
}
