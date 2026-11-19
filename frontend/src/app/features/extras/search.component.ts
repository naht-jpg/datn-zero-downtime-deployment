import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, forkJoin, of } from 'rxjs';
import { Article } from '../article/models/article.model';
import { Profile } from '../profile/models/profile.model';
import { DefaultImagePipe } from '../../shared/pipes/default-image.pipe';
import { onAvatarError } from '../../shared/avatar';

/** Tìm kiếm: tác giả (đúng tên), tag (chứa từ khoá), bài viết (tiêu đề/mô tả/nội dung trong các bài gần nhất). */
@Component({
  selector: 'app-search-page',
  imports: [RouterLink, FormsModule, DatePipe, DefaultImagePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container page extras-page">
      <h2>Tìm kiếm</h2>
      <form class="search-form" (ngSubmit)="go()">
        <input class="form-control form-control-lg" name="q" [(ngModel)]="q" placeholder="Nhập từ khoá, tên tác giả hoặc tag..." />
        <button class="btn btn-lg btn-primary" type="submit">Tìm</button>
      </form>

      @if (loading()) {
        <p>Đang tìm...</p>
      } @else if (error()) {
        <p class="text-danger">Không tải được kết quả, vui lòng thử lại.</p>
      } @else if (searched()) {
        @if (author(); as p) {
          <h4>Tác giả</h4>
          <a class="search-author" [routerLink]="['/profile', p.username]">
            <img [src]="p.image | defaultImage: p.username" alt="" (error)="onAvatarError($event, p.username)" /> {{ p.username }}
          </a>
        }
        @if (tags().length) {
          <h4>Tag</h4>
          <div class="tag-list">
            @for (t of tags(); track t) {
              <a class="tag-default tag-pill" [routerLink]="['/tag', t]">{{ t }}</a>
            }
          </div>
        }
        <h4>Bài viết ({{ articles().length }})</h4>
        <p class="hint">Tìm trong {{ scanned() }} bài viết mới nhất.</p>
        @for (a of articles(); track a.slug) {
          <div class="article-preview">
            <a [routerLink]="['/article', a.slug]" class="preview-link">
              <h1>{{ a.title }}</h1>
              <p>{{ a.description }}</p>
            </a>
            <small>{{ a.author.username }} · {{ a.createdAt | date: 'dd/MM/yyyy' }} · {{ a.favoritesCount }} lượt thích</small>
          </div>
        } @empty {
          <p>Không có bài viết phù hợp.</p>
        }
      }
    </div>
  `,
})
export default class SearchComponent implements OnInit {
  private http = inject(HttpClient);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  q = '';
  readonly onAvatarError = onAvatarError;
  loading = signal(false);
  error = signal(false);
  searched = signal(false);
  author = signal<Profile | null>(null);
  tags = signal<string[]>([]);
  articles = signal<Article[]>([]);
  scanned = signal(0);

  ngOnInit() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      this.q = p.get('q') || '';
      if (this.q.trim()) this.run(this.q.trim());
    });
  }

  go() {
    void this.router.navigate(['/search'], { queryParams: { q: this.q.trim() } });
  }

  private run(q: string) {
    const needle = q.toLowerCase();
    this.loading.set(true);
    this.error.set(false);
    forkJoin({
      profile: this.http.get<{ profile: Profile }>(`/profiles/${encodeURIComponent(q)}`).pipe(catchError(() => of(null))),
      tags: this.http.get<{ tags: string[] }>('/tags'),
      list: this.http.get<{ articles: Article[] }>('/articles', { params: { limit: 200 } }),
    }).subscribe({
      next: ({ profile, tags, list }) => {
        this.author.set(profile?.profile ?? null);
        this.tags.set(tags.tags.filter(t => t.toLowerCase().includes(needle)));
        this.scanned.set(list.articles.length);
        this.articles.set(
          list.articles.filter(a =>
            [a.title, a.description, a.body, a.tagList.join(' ')].some(s => (s || '').toLowerCase().includes(needle)),
          ),
        );
        this.loading.set(false);
        this.searched.set(true);
      },
      error: () => {
        this.loading.set(false);
        this.error.set(true);
      },
    });
  }
}
