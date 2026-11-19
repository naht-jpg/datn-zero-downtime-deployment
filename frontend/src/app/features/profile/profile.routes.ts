import { Routes } from '@angular/router';
import { ProfileComponent } from './pages/profile/profile.component';

const routes: Routes = [
  {
    path: '',
    children: [
      {
        path: ':username',
        component: ProfileComponent,
        children: [
          {
            path: '',
            loadComponent: () => import('./components/profile-articles.component'),
          },
          {
            path: 'favorites',
            loadComponent: () => import('./components/profile-favorites.component'),
          },
          // v3.1.0
          {
            path: 'followers',
            data: { kind: 'followers' },
            loadComponent: () => import('./components/profile-follows.component'),
          },
          {
            path: 'following',
            data: { kind: 'following' },
            loadComponent: () => import('./components/profile-follows.component'),
          },
          {
            path: 'bookmarks',
            loadComponent: () => import('./components/profile-bookmarks.component'),
          },
        ],
      },
    ],
  },
];

export default routes;
