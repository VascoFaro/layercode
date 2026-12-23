import { Observable, of } from 'rxjs';
import { Stock, StockPage } from './models';

export const STOCK_MOCK_ROWS: readonly Stock[] = [
  { id: 'id-1', name: 'name 1', quantity: 1, status: 'active', supplier: {} },
  { id: 'id-2', name: 'name 2', quantity: 2, status: 'archived', supplier: {} },
  { id: 'id-3', name: 'name 3', quantity: 3, status: 'active', supplier: {} },
];

/** Deterministic stand-in for the `listStock` call the container makes (other service methods are not mocked); provide it with `useClass` in tests or demos. */
export class InventoryMockApiService {
  listStock(): Observable<StockPage> {
    return of({ items: STOCK_MOCK_ROWS, total: STOCK_MOCK_ROWS.length });
  }
}
