import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { Stock } from './models';

@Component({
  selector: 'app-inventory',
  templateUrl: './inventory.component.html',
  styleUrl: './inventory.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
})
export class InventoryComponent {
  @Input() inventoryRows: readonly Stock[] = [];
  @Output() readonly removeRequested = new EventEmitter<string>();
}
