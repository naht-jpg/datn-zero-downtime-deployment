import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { combineLatest } from 'rxjs';
import { filter, map, take } from 'rxjs/operators';
import { UserService } from '../../core/auth/services/user.service';

/**
 * Chỉ cho tài khoản có role = 'admin' vào khu vực /admin. Người dùng thường hoặc chưa đăng nhập
 * bị đưa về trang chủ. Đây chỉ là lớp giao diện; backend vẫn kiểm tra quyền ở mọi API /api/admin/*.
 */
export const adminGuard = () => {
  const router = inject(Router);
  const users = inject(UserService);
  return combineLatest([users.authState, users.currentUser]).pipe(
    filter(([state]) => state !== 'loading'),
    take(1),
    map(([state, user]) => (state === 'authenticated' && user?.role === 'admin' ? true : router.createUrlTree(['/']))),
  );
};
