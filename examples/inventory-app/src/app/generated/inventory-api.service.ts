import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from './api-config';
import { NewStock, Stock, StockPage } from './models';

@Injectable({ providedIn: 'root' })
export class InventoryApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  createStock(body: NewStock): Observable<Stock> {
    return this.http.post<Stock>(this.baseUrl + '/stock', body);
  }

  getStock(stockId: string): Observable<Stock> {
    return this.http.get<Stock>(this.baseUrl + '/stock/' + encodeURIComponent(String(stockId)));
  }

  listStock(query?: { readonly page?: number; readonly status?: readonly string[] }): Observable<StockPage> {
    let params = new HttpParams();
    if (query?.page !== undefined && query?.page !== null) params = params.set('page', String(query?.page));
    for (const value of query?.status ?? []) params = params.append('status', String(value));
    return this.http.get<StockPage>(this.baseUrl + '/stock', { params });
  }

  removeStock(stockId: string): Observable<void> {
    return this.http.delete<void>(this.baseUrl + '/stock/' + encodeURIComponent(String(stockId)));
  }
}
