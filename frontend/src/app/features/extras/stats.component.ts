import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { Article } from '../article/models/article.model';
import { SocialApiService } from './social-api.service';

interface Row {
  name: string;
  value: number;
  slug?: string;
}

/** Khám phá: số liệu tổng quan và bảng xếp hạng tính từ các bài viết mới nhất. */
@Component({
  selector: 'app-stats-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container page extras-page">
      <h2>Khám phá cộng đồng</h2>
      @if (error()) {
        <p class="text-danger">Không tải được số liệu, vui lòng thử lại.</p>
      } @else if (!ready()) {
        <p>Đang tải số liệu...</p>
      } @else {
        <div class="stat-cards">
          <div class="stat-card"><b>{{ total() }}</b><span>bài viết</span></div>
          <div class="stat-card"><b>{{ authors() }}</b><span>tác giả (trong {{ sample() }} bài mới nhất)</span></div>
          <div class="stat-card"><b>{{ likes() }}</b><span>lượt thích (trong {{ sample() }} bài mới nhất)</span></div>
          <div class="stat-card"><b>{{ tagCount() }}</b><span>tag phổ biến</span></div>
          @if (site(); as st) {
            <div class="stat-card"><b>{{ st.users }}</b><span>thành viên</span></div>
            <div class="stat-card"><b>{{ st.comments }}</b><span>bình luận</span></div>
            <div class="stat-card"><b>{{ st.views24h }}</b><span>lượt xem 24 giờ qua</span></div>
            <div class="stat-card"><b>{{ st.bookmarks }}</b><span>lượt lưu đọc sau</span></div>
          }
        </div>

        @if (trendingSupported()) {
          <div class="trend-head">
            <h4>Xem nhiều nhất</h4>
            <ul class="nav nav-pills outline-active">
              @for (p of periods; track p[0]) {
                <li class="nav-item"><a class="nav-link" [class.active]="period() === p[0]" (click)="loadTrending(p[0])">{{ p[1] }}</a></li>
              }
            </ul>
          </div>
          <ol class="rank">
            @for (a of trending(); track a.slug) {
              <li><a [routerLink]="['/article', a.slug]">{{ a.title }}</a><span>{{ a.viewsCount }} lượt xem</span></li>
            } @empty {
              <p class="hint">Chưa có lượt xem trong khoảng thời gian này.</p>
            }
          </ol>
        }

        <div class="row">
          <div class="col-md-6">
            <h4>Bài viết được thích nhiều nhất</h4>
            <ol class="rank">
              @for (r of topArticles(); track r.slug) {
                <li><a [routerLink]="['/article', r.slug]">{{ r.name }}</a><span>{{ r.value }} ♥</span></li>
              }
            </ol>
          </div>
          <div class="col-md-6">
            <h4>Tác giả tích cực nhất</h4>
            <ol class="rank">
              @for (r of topAuthors(); track r.name) {
                <li><a [routerLink]="['/profile', r.name]">{{ r.name }}</a><span>{{ r.value }} bài</span></li>
              }
            </ol>
          </div>
        </div>

        <h4>Số bài viết 7 ngày gần đây</h4>
        <div class="bars">
          @for (d of days(); track d.name) {
            <div class="bar-col">
              <div class="bar" [style.height.%]="maxDay() ? (100 * d.value) / maxDay() : 0"></div>
              <small>{{ d.value }}</small>
              <span>{{ d.name }}</span>
            </div>
          }
        </div>

        <h4>Tag phổ biến</h4>
        <div class="tag-list">
          @for (t of tags(); track t) {
            <a class="tag-default tag-pill" [routerLink]="['/tag', t]">{{ t }}</a>
          }
        </div>
      }
    </div>
  `,
})
export default class StatsComponent implements OnInit {
  private http = inject(HttpClient);
  private social = inject(SocialApiService);
  readonly periods = [
    ['24h', '24 giờ'],
    ['7d', '7 ngày'],
    ['30d', '30 ngày'],
  ];
  site = signal<{ users: number; articles: number; comments: number; views24h: number; bookmarks: number } | null>(null);
  trendingSupported = signal(false);
  trending = signal<Article[]>([]);
  period = signal('24h');

  loadTrending(p: string) {
    this.period.set(p);
    this.social.trending(p, 10).subscribe({
      next: r => {
        this.trendingSupported.set(true);
        this.trending.set(r.articles);
      },
      error: () => this.trendingSupported.set(false),
    });
  }

  ready = signal(false);
  error = signal(false);
  total = signal(0);
  sample = signal(0);
  authors = signal(0);
  likes = signal(0);
  tagCount = signal(0);
  tags = signal<string[]>([]);
  topArticles = signal<Row[]>([]);
  topAuthors = signal<Row[]>([]);
  days = signal<Row[]>([]);
  maxDay = signal(0);

  ngOnInit() {
    this.social.stats().subscribe({ next: r => this.site.set(r.stats), error: () => this.site.set(null) });
    this.loadTrending('24h');
    forkJoin({
      list: this.http.get<{ articles: Article[]; articlesCount: number }>('/articles', { params: { limit: 200 } }),
      tags: this.http.get<{ tags: string[] }>('/tags'),
    }).subscribe({
      next: ({ list, tags }) => {
        const arts = list.articles;
        this.total.set(list.articlesCount);
        this.sample.set(arts.length);
        this.likes.set(arts.reduce((s, a) => s + a.favoritesCount, 0));
        const byAuthor = new Map<string, number>();
        arts.forEach(a => byAuthor.set(a.author.username, (byAuthor.get(a.author.username) || 0) + 1));
        this.authors.set(byAuthor.size);
        this.topAuthors.set(
          [...byAuthor].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 10),
        );
        this.topArticles.set(
          [...arts]
            .sort((a, b) => b.favoritesCount - a.favoritesCount)
            .slice(0, 10)
            .map(a => ({ name: a.title, value: a.favoritesCount, slug: a.slug })),
        );
        const days: Row[] = [];
        for (let i = 6; i >= 0; i--) {
          const d = new Date();
          d.setHours(0, 0, 0, 0);
          d.setDate(d.getDate() - i);
          const next = d.getTime() + 86400000;
          days.push({
            name: `${d.getDate()}/${d.getMonth() + 1}`,
            value: arts.filter(a => {
              const t = new Date(a.createdAt).getTime();
              return t >= d.getTime() && t < next;
            }).length,
          });
        }
        this.days.set(days);
        this.maxDay.set(Math.max(0, ...days.map(d => d.value)));
        this.tags.set(tags.tags);
        this.tagCount.set(tags.tags.length);
        this.ready.set(true);
      },
      error: () => this.error.set(true),
    });
  }
}
