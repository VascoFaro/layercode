import { Routes } from '@angular/router';
import { ManageComponent } from './manage.component';
import { OverviewComponent } from './overview.component';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'overview' },
  { path: 'overview', component: OverviewComponent, title: 'Overview' },
  { path: 'manage', component: ManageComponent, title: 'Manage stock' },
  { path: '**', redirectTo: 'overview' },
];
