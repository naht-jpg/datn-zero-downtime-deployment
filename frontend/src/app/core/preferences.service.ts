import { Injectable, computed, effect, signal } from '@angular/core';

export type ThemePref = 'light' | 'dark' | 'system';
export type FontSizePref = 'sm' | 'md' | 'lg';
export type PageSizePref = 10 | 20 | 50;

export interface Preferences {
  theme: ThemePref;
  fontSize: FontSizePref;
  pageSize: PageSizePref;
  /** kiểm tra thông báo định kỳ (chuông) */
  pollNotifications: boolean;
  /** báo bài mới từ người đang theo dõi */
  feedNotifier: boolean;
}

const KEY = 'conduit.prefs';
const DEFAULTS: Preferences = { theme: 'system', fontSize: 'md', pageSize: 10, pollNotifications: true, feedNotifier: true };

/**
 * Cài đặt giao diện lưu trong trình duyệt (localStorage, key conduit.prefs).
 * Không lưu dữ liệu API nào ở đây, chỉ lựa chọn hiển thị của người dùng.
 */
@Injectable({ providedIn: 'root' })
export class PreferencesService {
  private readonly state = signal<Preferences>(this.load());

  readonly prefs = this.state.asReadonly();
  readonly theme = computed(() => this.state().theme);
  readonly fontSize = computed(() => this.state().fontSize);
  readonly pageSize = computed(() => this.state().pageSize);
  readonly pollNotifications = computed(() => this.state().pollNotifications);
  readonly feedNotifier = computed(() => this.state().feedNotifier);

  constructor() {
    // cỡ chữ khi đọc bài: gắn class lên <body>, CSS áp vào .article-content
    effect(() => {
      const size = this.fontSize();
      const body = document.body.classList;
      body.toggle('font-sm', size === 'sm');
      body.toggle('font-lg', size === 'lg');
    });
  }

  update(patch: Partial<Preferences>): void {
    this.state.update(p => this.sanitize({ ...p, ...patch }));
    try {
      localStorage.setItem(KEY, JSON.stringify(this.state()));
    } catch {
      /* trình duyệt chặn lưu trữ: chỉ áp dụng trong phiên này */
    }
  }

  private load(): Preferences {
    let saved: Partial<Preferences> = {};
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) saved = JSON.parse(raw) || {};
      else {
        // lựa chọn sáng/tối cũ (trước khi có trang Cài đặt mới)
        const old = localStorage.getItem('conduit.theme');
        if (old === 'dark' || old === 'light') saved = { theme: old };
      }
    } catch {
      /* bỏ qua, dùng mặc định */
    }
    return this.sanitize({ ...DEFAULTS, ...saved });
  }

  private sanitize(p: Preferences): Preferences {
    return {
      theme: ['light', 'dark', 'system'].includes(p.theme) ? p.theme : DEFAULTS.theme,
      fontSize: ['sm', 'md', 'lg'].includes(p.fontSize) ? p.fontSize : DEFAULTS.fontSize,
      pageSize: [10, 20, 50].includes(Number(p.pageSize)) ? (Number(p.pageSize) as PageSizePref) : DEFAULTS.pageSize,
      pollNotifications: p.pollNotifications !== false,
      feedNotifier: p.feedNotifier !== false,
    };
  }
}
