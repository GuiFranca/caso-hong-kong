import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/home').then((m) => m.HomePage) },
  { path: 'host', loadComponent: () => import('./pages/host').then((m) => m.HostPage) },
  { path: 'j/:code', loadComponent: () => import('./pages/join').then((m) => m.JoinPage) },
  { path: '**', redirectTo: '' },
];
