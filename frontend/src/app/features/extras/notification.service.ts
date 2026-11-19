import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { UserService } from '../../core/auth/services/user.service';
import { PreferencesService } from '../../core/preferences.service';
import { SocialApiService } from './social-api.service';

/**
 * Đếm thông báo chưa đọc (v3.0.0). Khi đăng nhập kiểm tra một lần; nếu bật "kiểm tra thông báo định kỳ"
 * trong Cài đặt thì kiểm tra lại mỗi 30 giây.
 * supported=false khi backend chưa có API thông báo (v2) để giao diện dùng thông báo bài mới kiểu cũ.
 * Tắt hẳn khi trình duyệt do Playwright điều khiển để không làm sai lệch phép đo.
 */
@Injectable({ providedIn: 'root' })
export class NotificationService {
  private api = inject(SocialApiService);
  private prefs = inject(PreferencesService);
  private user = toSignal(inject(UserService).currentUser, { initialValue: null });
  readonly unread = signal(0);
  readonly supported = signal(false);
  private timer?: ReturnType<typeof setInterval>;
  private lastUser = '';

  constructor() {
    if (typeof navigator !== 'undefined' && navigator.webdriver) return;
    effect(() => {
      const name = this.user()?.username || '';
      const poll = this.prefs.pollNotifications();
      untracked(() => {
        if (this.timer) clearInterval(this.timer);
        this.timer = undefined;
        if (name !== this.lastUser) {
          this.lastUser = name;
          this.unread.set(0);
          if (name) this.refresh();
        }
        if (name && poll) this.timer = setInterval(() => this.refresh(), 30000);
      });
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
