import { Router, Routes } from '@angular/router';
import { inject } from '@angular/core';
import { UserService } from './core/auth/services/user.service';
import { filter, map, take } from 'rxjs/operators';
import { adminGuard } from './features/admin/admin.guard';

/**
 * Guard that requires authentication. Redirects to /login if not authenticated.
 */
const requireAuth = () => {
  const router = inject(Router);
  const users = inject(UserService);
  // chờ kiểm tra đăng nhập xong (ứng dụng không còn chặn màn hình lúc khởi động để chờ /api/user)
  return users.authState.pipe(
    filter(s => s !== 'loading'),
    take(1),
    map(s => s === 'authenticated' || router.createUrlTree(['/login'])),
  );
};

/** Chỉ cho vào trang đăng nhập/đăng ký khi chưa đăng nhập. */
const requireGuest = () =>
  inject(UserService).authState.pipe(
    filter(s => s !== 'loading'),
    take(1),
    map(s => s !== 'authenticated'),
  );

export const routes: Routes = [
  {
    path: '',
    title: 'Conduit · Mạng xã hội chia sẻ bài viết',
    loadComponent: () => import('./features/article/pages/home/home.component'),
  },
  {
    path: 'tag/:tag',
    title: 'Bài viết theo tag · Conduit',
    loadComponent: () => import('./features/article/pages/home/home.component'),
  },
  {
    path: 'login',
    title: 'Đăng nhập · Conduit',
    loadComponent: () => import('./core/auth/auth.component'),
    canActivate: [requireGuest],
  },
  {
    path: 'register',
    title: 'Đăng ký · Conduit',
    loadComponent: () => import('./core/auth/auth.component'),
    canActivate: [requireGuest],
  },
  {
    path: 'settings',
    title: 'Cài đặt · Conduit',
    loadComponent: () => import('./features/settings/settings.component'),
    canActivate: [requireAuth],
  },
  {
    path: 'profile',
    loadChildren: () => import('./features/profile/profile.routes'),
  },
  {
    path: 'editor',
    children: [
      {
        path: '',
        loadComponent: () => import('./features/article/pages/editor/editor.component'),
        canActivate: [requireAuth],
      },
      {
        path: ':slug',
        loadComponent: () => import('./features/article/pages/editor/editor.component'),
        canActivate: [requireAuth],
      },
    ],
  },
  {
    path: 'search',
    title: 'Tìm kiếm · Conduit',
    loadComponent: () => import('./features/extras/search.component'),
  },
  {
    path: 'explore',
    title: 'Khám phá · Conduit',
    loadComponent: () => import('./features/extras/stats.component'),
  },
  {
    path: 'notifications',
    title: 'Thông báo · Conduit',
    loadComponent: () => import('./features/extras/notifications.component'),
  },
  {
    // Khu vực quản trị: chỉ tài khoản role = 'admin' (adminGuard); backend cũng kiểm tra quyền ở mọi API /api/admin/*
    path: 'admin',
    title: 'Quản trị · Conduit',
    canActivate: [adminGuard],
    loadComponent: () => import('./features/admin/admin-layout.component'),
    children: [
      { path: '', loadComponent: () => import('./features/admin/admin-overview.component') },
      { path: 'users', loadComponent: () => import('./features/admin/admin-users.component') },
      { path: 'articles', loadComponent: () => import('./features/admin/admin-articles.component') },
      { path: 'comments', loadComponent: () => import('./features/admin/admin-comments.component') },
      { path: 'reports', loadComponent: () => import('./features/admin/admin-reports.component') },
    ],
  },
  {
    path: 'reading-list',
    title: 'Đọc sau · Conduit',
    loadComponent: () => import('./features/extras/reading-list.component'),
  },
  {
    path: 'article/:slug',
    loadComponent: () => import('./features/article/pages/article/article.component'),
  },
];
