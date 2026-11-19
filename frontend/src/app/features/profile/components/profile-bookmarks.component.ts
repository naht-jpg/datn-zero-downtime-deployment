import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { combineLatest } from 'rxjs';
import { filter } from 'rxjs/operators';
import { Article } from '../../article/models/article.model';
import { ArticlePreviewComponent } from '../../article/components/article-preview.component';
import { SocialApiService } from '../../extras/social-api.service';
import { UserService } from '../../../core/auth/services/user.service';
import { SkeletonComponent } from '../../../core/ui/skeleton.component';

/** Tab "Đọc sau" trên hồ sơ của chính mình (dùng /api/bookmarks). */
@Component({
  selector: 'app-profile-bookmarks',
  imports: [ArticlePreviewComponent, SkeletonComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (state()) {
      @case ('loading') { <app-skeleton kind="list" [count]="2" /> }
      @case ('other') { <p class="follow-empty">Danh sách Đọc sau chỉ hiện trên hồ sơ của chính bạn.</p> }
      @case ('unsupported') {
        <p class="follow-empty">Máy chủ hiện tại chưa lưu Đọc sau trên tài khoản. Xem danh sách lưu trong trình duyệt ở trang <a routerLink="/reading-list">Đọc sau</a>.</p>
      }
      @case ('error') { <p class="text-danger follow-empty">Không tải được danh sách, vui lòng thử lại.</p> }
      @default {
        @for (a of articles(); track a.slug) {
          <app-article-preview [articleInput]="a" />
        } @empty {
          <p class="follow-empty">Chưa lưu bài nào. Bấm "Đọc sau" ở trang bài viết để lưu.</p>
        }
      }
    }
  `,
})
export default class ProfileBookmarksComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private api = inject(SocialApiService);
  private users = inject(UserService);
  private destroyRef = inject(DestroyRef);
  articles = signal<Article[]>([]);
  state = signal<'loading' | 'ok' | 'other' | 'unsupported' | 'error'>('loading');

  ngOnInit(): void {
    combineLatest([(this.route.parent ?? this.route).paramMap, this.users.authState.pipe(filter(s => s !== 'loading'))])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([params]) => {
        const me = this.users.getCurrentUserSync();
        if (!me || me.username !== params.get('username')) {
          this.state.set('other');
          return;
        }
        this.state.set('loading');
        this.api.bookmarks().subscribe({
          next: r => {
            this.articles.set(r.bookmarks.map(b => b.article));
            this.state.set('ok');
          },
          error: e => this.state.set(e?.status === 404 ? 'unsupported' : 'error'),
        });
      });
  }
}
