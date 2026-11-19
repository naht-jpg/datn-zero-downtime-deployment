import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, signal } from '@angular/core';

/**
 * Huy hiệu góc màn hình cho biết phiên bản backend đang phục vụ (đồ án zero-downtime).
 * Đọc /health mỗi 3 giây; khi trình duyệt do Playwright điều khiển thì tắt để không tạo thêm request khi đo.
 */
@Component({
  selector: 'app-server-badge',
  template: `
    @if (enabled) {
      <div class="server-badge" [class.down]="down()" [attr.data-color]="color()">
        <span class="dot"></span>
        @if (down()) {
          Mất kết nối máy chủ
        } @else {
          Đang phục vụ: <b>{{ color() || '?' }}</b> {{ version() }}
        }
      </div>
    }
  `,
  styles: [
    `
      .server-badge {
        position: fixed;
        right: 12px;
        bottom: 12px;
        z-index: 1000;
        padding: 6px 12px;
        border-radius: 999px;
        font-size: 0.8rem;
        color: #fff;
        background: #3d444d;
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.25);
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .server-badge[data-color='blue'] { background: #1d6fd1; }
      .server-badge[data-color='green'] { background: #2e7d32; }
      .server-badge.down { background: #c0392b; }
      .dot { width: 8px; height: 8px; border-radius: 50%; background: #fff; }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServerBadgeComponent implements OnInit, OnDestroy {
  readonly enabled = typeof navigator === 'undefined' || !navigator.webdriver;
  readonly color = signal('');
  readonly version = signal('');
  readonly down = signal(false);
  private timer?: ReturnType<typeof setInterval>;

  ngOnInit(): void {
    if (!this.enabled) return;
    this.poll();
    this.timer = setInterval(() => this.poll(), 3000);
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async poll(): Promise<void> {
    if (document.hidden) return;
    try {
      const res = await fetch('/health', { cache: 'no-store' });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json().catch(() => ({}));
      this.color.set(String(data.color ?? data.APP_COLOR ?? ''));
      this.version.set(String(data.version ?? data.APP_VERSION ?? ''));
      this.down.set(false);
    } catch {
      this.down.set(true);
    }
  }
}
