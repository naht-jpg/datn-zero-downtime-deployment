import { Injectable, inject, signal } from '@angular/core';
import { UserService } from '../../core/auth/services/user.service';
import { SocialApiService } from './social-api.service';

export interface SavedArticle {
  slug: string;
  title: string;
  author: string;
  at: number;
}

/**
 * "Đọc sau" và "Đã xem gần đây".
 * - Đọc sau: lưu trên máy chủ (bảng Bookmark của v3.0.0) khi đã đăng nhập và máy chủ hỗ trợ;
 *   nếu không thì lưu trong trình duyệt như trước.
 * - Đã xem gần đây: luôn lưu trong trình duyệt.
 */
@Injectable({ providedIn: 'root' })
export class LibraryService {
  private api = inject(SocialApiService);
  private owner = 'khach';
  readonly server = signal(false);
  readonly saved = signal<SavedArticle[]>([]);
  readonly history = signal<SavedArticle[]>([]);

  constructor() {
    inject(UserService).currentUser.subscribe(u => {
      this.owner = u?.username || 'khach';
      this.history.set(this.read('history'));
      this.server.set(false);
      this.saved.set(this.read('saved'));
      if (u) this.reloadFromServer();
    });
  }

  reloadFromServer(): void {
    this.api.bookmarks().subscribe({
      next: r => {
        this.server.set(true);
        this.saved.set(
          r.bookmarks.map(b => ({
            slug: b.article.slug,
            title: b.article.title,
            author: b.article.author.username,
            at: new Date(b.savedAt).getTime(),
          })),
        );
      },
      error: () => this.server.set(false),
    });
  }

  isSaved(slug: string): boolean {
    return this.saved().some(a => a.slug === slug);
  }

  toggleSaved(a: { slug: string; title: string; author: { username: string } }): void {
    const on = !this.isSaved(a.slug);
    const list = on
      ? [{ slug: a.slug, title: a.title, author: a.author.username, at: Date.now() }, ...this.saved()]
      : this.saved().filter(x => x.slug !== a.slug);
    const previous = this.saved();
    this.saved.set(list);
    if (this.server()) {
      // cập nhật giao diện ngay, nếu máy chủ lỗi thì trả lại trạng thái cũ
      this.api.bookmark(a.slug, on).subscribe({ error: () => this.saved.set(previous) });
    } else {
      this.write('saved', list);
    }
  }

  visit(a: { slug: string; title: string; author: { username: string } }): void {
    const list = [
      { slug: a.slug, title: a.title, author: a.author.username, at: Date.now() },
      ...this.history().filter(x => x.slug !== a.slug),
    ].slice(0, 30);
    this.history.set(list);
    this.write('history', list);
  }

  clearHistory(): void {
    this.history.set([]);
    this.write('history', []);
  }

  private key(name: string) {
    return `conduit.${name}.${this.owner}`;
  }
  private read(name: string): SavedArticle[] {
    try {
      return JSON.parse(localStorage.getItem(this.key(name)) || '[]');
    } catch {
      return [];
    }
  }
  private write(name: string, v: SavedArticle[]) {
    try {
      localStorage.setItem(this.key(name), JSON.stringify(v));
    } catch {
      /* trình duyệt chặn lưu trữ: bỏ qua */
    }
  }
}
