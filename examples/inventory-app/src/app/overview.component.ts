import { Component } from '@angular/core';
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
    <app-inventory-container (removeRequested)="store.remove($event)"></app-inventory-container>
  `,
})
export class OverviewComponent {
  constructor(protected readonly store: InventoryStore) {}
}
