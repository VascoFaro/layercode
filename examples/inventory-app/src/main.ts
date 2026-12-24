import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, withHashLocation } from '@angular/router';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { InventoryApiService } from './app/generated/inventory-api.service';
import { InventoryMockApiService } from './app/generated/inventory-mock';

bootstrapApplication(AppComponent, {
  providers: [
    provideRouter(routes, withHashLocation()),
    // The example runs without a backend: the generated mock replaces the generated HTTP service.
    { provide: InventoryApiService, useClass: InventoryMockApiService },
  ],
}).catch((error: unknown) => console.error(error));
