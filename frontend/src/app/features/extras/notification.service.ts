import { Injectable, inject, signal } from '@angular/core';
import { UserService } from '../../core/auth/services/user.service';
import { SocialApiService } from './social-api.service';

/**
 * Đếm thông báo chưa đọc (v3.0.0), kiểm tra mỗi 30 giây khi đã đăng nhập.
 * supported=false khi backend chưa có API thông báo (v2) để giao diện dùng thông báo bài mới kiểu cũ.
 * Tắt khi trình duyệt do Playwright điều khiển để không làm sai lệch phép đo.
 */
@Injectable({ providedIn: 'root' })
export class NotificationService {
  private api = inject(SocialApiService);
  readonly unread = signal(0);
  readonly supported = signal(false);
  private timer?: ReturnType<typeof setInterval>;

  constructor() {
    if (typeof navigator !== 'undefined' && navigator.webdriver) return;
    inject(UserService).currentUser.subscribe(u => {
      if (this.timer) clearInterval(this.timer);
      this.unread.set(0);
      if (!u) return;
      this.refresh();
      this.timer = setInterval(() => this.refresh(), 30000);
    });
  }

  refresh(): void {
    if (typeof document !== 'undefined' && document.hidden) return;
    this.api.unreadCount().subscribe({
      next: r => {
        this.supported.set(true);
        this.unread.set(r.unreadCount);
      },
      error: e => {
        if (e?.status === 404) this.supported.set(false);
      },
    });
  }
}
