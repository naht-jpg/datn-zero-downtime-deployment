import { Injectable, computed, signal } from '@angular/core';

export interface Toast {
  id: number;
  kind: 'ok' | 'error' | 'info';
  text: string;
}

/** Trạng thái giao diện dùng chung: thanh tiến trình trên cùng và thông báo nhỏ (toast). */
@Injectable({ providedIn: 'root' })
export class UiStateService {
  private pending = signal(0);
  private navigating = signal(false);
  readonly busy = computed(() => this.pending() > 0 || this.navigating());
  readonly toasts = signal<Toast[]>([]);
  private nextId = 1;
  private lastText = '';
  private lastAt = 0;

  requestStarted() {
    this.pending.update(n => n + 1);
  }
  requestEnded() {
    this.pending.update(n => Math.max(0, n - 1));
  }
  setNavigating(v: boolean) {
    this.navigating.set(v);
  }

  toast(text: string, kind: Toast['kind'] = 'info', ms = 3500) {
    // gộp các thông báo giống nhau xuất hiện liên tiếp (ví dụ nhiều request cùng lỗi một lúc)
    if (text === this.lastText && Date.now() - this.lastAt < 3000) return;
    this.lastText = text;
    this.lastAt = Date.now();
    const t = { id: this.nextId++, kind, text };
    this.toasts.update(list => [...list.slice(-3), t]);
    setTimeout(() => this.dismiss(t.id), ms);
  }
  dismiss(id: number) {
    this.toasts.update(list => list.filter(t => t.id !== id));
  }
}
