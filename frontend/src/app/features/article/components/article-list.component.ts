import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  Output,
  signal,
  SimpleChanges,
} from '@angular/core';
import { ArticlesService } from '../services/articles.service';
import { ArticleListConfig } from '../models/article-list-config.model';
import { Article } from '../models/article.model';
import { ArticlePreviewComponent } from './article-preview.component';
import { NgClass } from '@angular/common';
import { RouterLink } from '@angular/router';
import { LoadingState } from '../../../core/models/loading-state.model';
import { SkeletonComponent } from '../../../core/ui/skeleton.component';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Component({
  selector: 'app-article-list',
  template: `
    @if (loading() === LoadingState.LOADING) {
      <app-skeleton kind="list" [count]="3" />
    }

    @if (loading() === LoadingState.LOADED) {
      @for (article of results(); track article.slug) {
        <app-article-preview [articleInput]="article" />
      } @empty {
        <div class="article-preview empty-feed-message">
          @if (isFollowingFeed) {
            Bảng tin của bạn đang trống. Hãy theo dõi vài tác giả để thấy bài của họ ở đây, hoặc xem
            <a routerLink="/">Tất cả bài viết</a>!
          } @else {
            Chưa có bài viết nào.
          }
        </div>
      }

      @if (totalPages().length > 1) {
        <nav class="pager">
          <ul class="pagination">
            <li class="page-item" [class.disabled]="page() === 1">
              <button class="page-link" (click)="setPageTo(page() - 1)" title="Trang trước">‹</button>
            </li>
            @for (p of pageWindow(); track $index) {
              @if (p === 0) {
                <li class="page-item disabled"><span class="page-link">…</span></li>
              } @else {
                <li class="page-item" [class.active]="p === page()">
                  <button class="page-link" (click)="setPageTo(p)">{{ p }}</button>
                </li>
              }
            }
            <li class="page-item" [class.disabled]="page() === totalPages().length">
              <button class="page-link" (click)="setPageTo(page() + 1)" title="Trang sau">›</button>
            </li>
          </ul>
          <span class="pager-info">Trang {{ page() }} / {{ totalPages().length }}</span>
        </nav>
      }
    }
  `,
  imports: [ArticlePreviewComponent, NgClass, RouterLink, SkeletonComponent],
  styles: `
    .page-link {
      cursor: pointer;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArticleListComponent implements OnChanges {
  query!: ArticleListConfig;
  results = signal<Article[]>([]);
  page = signal(1);
  totalPages = signal<number[]>([]);
  loading = signal(LoadingState.NOT_LOADED);
  LoadingState = LoadingState;
  destroyRef = inject(DestroyRef);

  @Input() limit!: number;
  @Input() config!: ArticleListConfig;
  @Input() currentPage = 1;
  @Input() isFollowingFeed = false;
  @Output() pageChange = new EventEmitter<number>();

  ngOnChanges(changes: SimpleChanges): void {
    const configChange = changes['config'];
    const pageChange = changes['currentPage'];

    if (configChange?.currentValue) {
      this.query = configChange.currentValue;
      // Only reset page if currentPage wasn't also provided in this change
      if (!pageChange?.currentValue) {
        this.page.set(1);
      }
    }

    if (pageChange?.currentValue) {
      this.page.set(pageChange.currentValue);
    }

    // Run query if we have a config and either config or page changed
    if (this.query && (configChange || pageChange)) {
      this.runQuery();
    }
  }

  constructor(private articlesService: ArticlesService) {}

  setPageTo(pageNumber: number) {
    const last = this.totalPages().length;
    if (pageNumber < 1 || pageNumber > last || pageNumber === this.page()) return;
    this.page.set(pageNumber);
    this.pageChange.emit(pageNumber);
    this.runQuery();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /** Các số trang cần hiện: trang đầu, trang cuối, 2 trang quanh trang hiện tại; 0 nghĩa là dấu "…" */
  pageWindow(): number[] {
    const total = this.totalPages().length;
    const cur = this.page();
    if (total <= 7) return this.totalPages();
    const keep = new Set([1, total, cur - 1, cur, cur + 1]);
    if (cur <= 3) [2, 3, 4].forEach(p => keep.add(p));
    if (cur >= total - 2) [total - 3, total - 2, total - 1].forEach(p => keep.add(p));
    const pages = [...keep].filter(p => p >= 1 && p <= total).sort((a, b) => a - b);
    const out: number[] = [];
    pages.forEach((p, i) => {
      if (i > 0 && p - pages[i - 1] > 1) out.push(0);
      out.push(p);
    });
    return out;
  }

  runQuery() {
    this.loading.set(LoadingState.LOADING);
    this.results.set([]);

    // Create limit and offset filter (if necessary)
    if (this.limit) {
      this.query.filters.limit = this.limit;
      this.query.filters.offset = this.limit * (this.page() - 1);
    }

    this.articlesService
      .query(this.query)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(data => {
        this.loading.set(LoadingState.LOADED);
        this.results.set(data.articles);

        // Used from http://www.jstips.co/en/create-range-0...n-easily-using-one-line/
        this.totalPages.set(
          Array.from(new Array(Math.ceil(data.articlesCount / this.limit)), (val, index) => index + 1),
        );
      });
  }
}
