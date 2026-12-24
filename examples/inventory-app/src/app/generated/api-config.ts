import { InjectionToken } from '@angular/core';

/** Base URL prepended to every request path. Provide it in your application; defaults to the current origin. */
export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: () => '',
});
