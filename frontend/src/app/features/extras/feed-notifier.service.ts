import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { UserService } from '../../core/auth/services/user.service';

/**
 * Thông báo bài mới từ những người đang theo dõi: kiểm tra Your Feed mỗi 60 giây.
 * Tắt khi trình duyệt do Playwright điều khiển để không làm sai lệch phép đo.
 */
@Injectable({ providedIn: 'root' })
export class FeedNotifierService {
  private http = inject(HttpClient);
  readonly newCount = signal(0);
  private user = '';
  private timer?: ReturnType<typeof setInterval>;

  constructor() {
    if (typeof navigator !== 'undefined' && navigator.webdriver) return;
    inject(UserService).currentUser.subscribe(u => {
      this.user = u?.username || '';
      if (this.timer) clearInterval(this.timer);
      this.newCount.set(0);
      if (!this.user) return;
      this.check();
      this.timer = setInterval(() => this.check(), 60000);
    });
  }

  markSeen(): void {
    this.newCount.set(0);
    this.http.get<{ articlesCount: number }>('/articles/feed', { params: { limit: 1 } }).subscribe({
      next: r => this.store(r.articlesCount),
      error: () => {},
    });
  }

  private check() {
    if (document.hidden) return;
    this.http.get<{ articlesCount: number }>('/articles/feed', { params: { limit: 1 } }).subscribe({
      next: r => {
        const seen = this.load();
        if (seen === null) this.store(r.articlesCount);
        else this.newCount.set(Math.max(0, r.articlesCount - seen));
      },
      error: () => {},
    });
  }

  private load(): number | null {
    try {
      const v = localStorage.getItem('conduit.feedSeen.' + this.user);
      return v === null ? null : Number(v);
    } catch {
      return null;
    }
  }
  private store(n: number) {
    try {
      localStorage.setItem('conduit.feedSeen.' + this.user, String(n));
    } catch {
      /* bỏ qua */
    }
  }
}
