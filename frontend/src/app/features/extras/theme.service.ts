import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import { PreferencesService } from '../../core/preferences.service';

/**
 * Chế độ sáng/tối. Lựa chọn (Sáng / Tối / Theo hệ thống) lưu trong PreferencesService;
 * nút nổi ở góc và mục trong menu tài khoản đều gọi toggle() nên luôn đồng bộ với trang Cài đặt.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private prefs = inject(PreferencesService);
  private systemDark = signal(false);
  readonly dark = computed(() => {
    const t = this.prefs.theme();
    return t === 'dark' || (t === 'system' && this.systemDark());
  });

  constructor() {
    if (typeof matchMedia !== 'undefined') {
      const mq = matchMedia('(prefers-color-scheme: dark)');
      this.systemDark.set(mq.matches);
      const onChange = (e: MediaQueryListEvent) => this.systemDark.set(e.matches);
      mq.addEventListener?.('change', onChange);
      inject(DestroyRef).onDestroy(() => mq.removeEventListener?.('change', onChange));
    }
    effect(() => document.body.classList.toggle('dark', this.dark()));
  }

  /** Đổi sang chế độ ngược lại với chế độ đang hiển thị. */
  toggle(): void {
    this.prefs.update({ theme: this.dark() ? 'light' : 'dark' });
  }
}
