import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <header class="bar">
      <strong>Inventory example</strong>
      <nav aria-label="Main">
        <a routerLink="/overview" routerLinkActive="active">Overview</a>
        <a routerLink="/manage" routerLinkActive="active">Manage</a>
        <a routerLink="/form" routerLinkActive="active">Form</a>
      </nav>
    </header>
    <main class="page"><router-outlet /></main>
  `,
  styles: `
    .bar {
      display: flex;
      gap: 24px;
      align-items: center;
      padding: 12px 24px;
      background: #fff;
      border-bottom: 1px solid #ddd;
    }
    nav {
      display: flex;
      gap: 16px;
    }
    a {
      color: #3b3fd8;
      text-decoration: none;
      padding: 4px 0;
    }
    a.active {
      font-weight: 700;
      border-bottom: 2px solid #3b3fd8;
    }
    .page {
      max-width: 880px;
      margin: 24px auto;
      padding: 0 16px;
    }
  `,
})
export class AppComponent {}
