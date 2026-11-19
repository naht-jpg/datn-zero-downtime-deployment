import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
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
import { RouterLink } from '@angular/router';
import { LoadingState } from '../../../core/models/loading-state.model';
import { SkeletonComponent } from '../../../core/ui/skeleton.component';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PreferencesService } from '../../../core/preferences.service';
import { PagerComponent } from '../../../shared/components/pager.component';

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

      <app-pager [page]="page()" [total]="totalPages()" (pageChange)="setPageTo($event)" />
    }
  `,
  imports: [ArticlePreviewComponent, RouterLink, SkeletonComponent, PagerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArticleListComponent implements OnChanges {
  private readonly prefs = inject(PreferencesService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  query!: ArticleListConfig;
  results = signal<Article[]>([]);
  page = signal(1);
  private count = signal(0);
  loading = signal(LoadingState.NOT_LOADED);
  LoadingState = LoadingState;
  destroyRef = inject(DestroyRef);

  /** Số bài mỗi trang; bỏ trống thì lấy theo Cài đặt (mặc định 10). */
  @Input() limit?: number;
  @Input() config!: ArticleListConfig;
  @Input() currentPage = 1;
  @Input() isFollowingFeed = false;
  @Output() pageChange = new EventEmitter<number>();

  private get pageSize(): number {
    return this.limit || this.prefs.pageSize();
  }
  private usedSize = signal(10);
  readonly totalPages = computed(() => Math.ceil(this.count() / this.usedSize()));

  ngOnChanges(changes: SimpleChanges): void {
    const configChange = changes['config'];
    const pageChange = changes['currentPage'];

    if (configChange?.currentValue) {
      this.query = configChange.currentValue;
      // chỉ về trang 1 khi không có số trang đi kèm trong cùng lần thay đổi
      if (!pageChange?.currentValue) {
        this.page.set(1);
      }
    }

    if (pageChange?.currentValue) {
      this.page.set(pageChange.currentValue);
    }

    if (this.query && (configChange || pageChange)) {
      this.runQuery();
    }
  }

  constructor(private articlesService: ArticlesService) {}

  setPageTo(pageNumber: number) {
    if (pageNumber < 1 || pageNumber > this.totalPages() || pageNumber === this.page()) return;
    this.page.set(pageNumber);
    this.pageChange.emit(pageNumber);
    this.runQuery();
    // cuộn mượt lên đầu danh sách (trừ chiều cao thanh menu)
    const top = this.host.nativeElement.getBoundingClientRect().top + window.scrollY - 80;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }

  runQuery() {
    this.loading.set(LoadingState.LOADING);
    this.results.set([]);

    const size = this.pageSize;
    this.usedSize.set(size);
    this.query.filters.limit = size;
    this.query.filters.offset = size * (this.page() - 1);

    this.articlesService
      .query(this.query)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(data => {
        this.loading.set(LoadingState.LOADED);
        this.results.set(data.articles);
        this.count.set(data.articlesCount);
      });
  }
}
