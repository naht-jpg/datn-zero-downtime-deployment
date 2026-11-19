import { Injectable, signal } from '@angular/core';

/** Chế độ sáng/tối, nhớ lựa chọn trong trình duyệt. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly dark = signal(false);

  constructor() {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem('conduit.theme');
    } catch {
      /* bỏ qua */
    }
    const prefersDark = typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches;
    this.apply(saved ? saved === 'dark' : prefersDark);
  }

  toggle(): void {
    this.apply(!this.dark());
    try {
      localStorage.setItem('conduit.theme', this.dark() ? 'dark' : 'light');
    } catch {
      /* bỏ qua */
    }
  }

  private apply(dark: boolean) {
    this.dark.set(dark);
    document.body.classList.toggle('dark', dark);
  }
}
