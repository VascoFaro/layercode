export interface NewStock {
  readonly name: string;
  readonly quantity?: number;
}

export interface Stock {
  readonly id: string;
  readonly name: string;
  readonly quantity?: number;
  readonly status?: 'active' | 'archived';
  readonly supplier?: { readonly city?: string };
}

export interface StockPage {
  readonly items: readonly Stock[];
  readonly total: number;
}
