import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { User } from '../../../../core/auth/user.model';
import { Article } from '../../models/article.model';
import { ArticlesService } from '../../services/articles.service';
import { CommentsService } from '../../services/comments.service';
import { UserService } from '../../../../core/auth/services/user.service';
import { ArticleMetaComponent } from '../../components/article-meta.component';
import { AsyncPipe, NgClass } from '@angular/common';
import { MarkdownPipe } from '../../../../shared/pipes/markdown.pipe';
import { ListErrorsComponent } from '../../../../shared/components/list-errors.component';
import { ArticleCommentComponent } from '../../components/article-comment.component';
import { catchError } from 'rxjs/operators';
import { combineLatest, EMPTY } from 'rxjs';
import { Comment } from '../../models/comment.model';
import { IfAuthenticatedDirective } from '../../../../core/auth/if-authenticated.directive';
import { Errors } from '../../../../core/models/errors.model';
import { Profile } from '../../../profile/models/profile.model';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FavoriteButtonComponent } from '../../components/favorite-button.component';
import { FollowButtonComponent } from '../../../profile/components/follow-button.component';
import { DefaultImagePipe } from '../../../../shared/pipes/default-image.pipe';
import { BookmarkButtonComponent } from '../../../extras/bookmark-button.component';
import { ReportButtonComponent } from '../../../extras/report-button.component';
import { SkeletonComponent } from '../../../../core/ui/skeleton.component';
import { UiStateService } from '../../../../core/ui/ui-state.service';
import { HostListener } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { LibraryService } from '../../../extras/library.service';
import { readingMinutes, wordCount } from '../../../extras/text.utils';
import { computed } from '@angular/core';
import { onAvatarError } from '../../../../shared/avatar';

@Component({
  selector: 'app-article-page',
  templateUrl: './article.component.html',
  imports: [
    ArticleMetaComponent,
    RouterLink,
    NgClass,
    FollowButtonComponent,
    FavoriteButtonComponent,
    MarkdownPipe,
    AsyncPipe,
    ListErrorsComponent,
    FormsModule,
    ArticleCommentComponent,
    ReactiveFormsModule,
    IfAuthenticatedDirective,
    DefaultImagePipe,
    BookmarkButtonComponent,
    ReportButtonComponent,
    SkeletonComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ArticleComponent implements OnInit {
  article = signal<Article | null>(null);
  currentUser = signal<User | null>(null);
  comments = signal<Comment[]>([]);
  canModify = signal(false);
  errors = signal<Errors | null>(null);

  commentControl = new FormControl<string>('', { nonNullable: true });
  commentFormErrors = signal<Errors | null>(null);
  deleteCommentErrors = signal<Errors | null>(null);

  isSubmitting = signal(false);
  isDeleting = signal(false);
  destroyRef = inject(DestroyRef);
  private library = inject(LibraryService);
  copied = signal(false);
  readonly onAvatarError = onAvatarError;
  progress = signal(0);
  private ui = inject(UiStateService);
  private title = inject(Title);
  words = computed(() => wordCount(this.article()?.body || ''));
  minutes = computed(() => readingMinutes(this.article()?.body || ''));

  constructor(
    private readonly route: ActivatedRoute,
    private readonly articleService: ArticlesService,
    private readonly commentsService: CommentsService,
    private readonly router: Router,
    private readonly userService: UserService,
  ) {}

  ngOnInit(): void {
    const slug = this.route.snapshot.params['slug'];
    combineLatest([this.articleService.get(slug), this.commentsService.getAll(slug), this.userService.currentUser])
      .pipe(
        catchError(err => {
          this.errors.set(err.errors || { 'Lỗi': ['không tải được bài viết, vui lòng thử lại'] });
          return EMPTY;
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(([article, comments, currentUser]) => {
        this.article.set(article);
        this.library.visit(article);
        this.title.setTitle(`${article.title} · Conduit`);
        this.comments.set(comments);
        this.currentUser.set(currentUser);
        this.canModify.set(currentUser?.username === article.author.username);
      });
  }

  /** Thanh tiến độ đọc ở mép trên trang bài viết. */
  @HostListener('window:scroll')
  onScroll(): void {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    this.progress.set(max > 0 ? Math.min(100, (100 * window.scrollY) / max) : 0);
  }

  copyLink(): void {
    navigator.clipboard?.writeText(location.href).then(
      () => {
        this.copied.set(true);
        this.ui.toast('Đã sao chép liên kết bài viết.', 'ok');
        setTimeout(() => this.copied.set(false), 2000);
      },
      () => {},
    );
  }

  onToggleFavorite(favorited: boolean): void {
    this.article.update(article => {
      if (!article) return article;
      return {
        ...article,
        favorited,
        favoritesCount: favorited ? article.favoritesCount + 1 : article.favoritesCount - 1,
      };
    });
  }

  toggleFollowing(profile: Profile): void {
    this.article.update(article => {
      if (!article) return article;
      return {
        ...article,
        author: { ...article.author, following: profile.following },
      };
    });
  }

  deleteArticle(): void {
    const article = this.article();
    if (!article) return;

    this.isDeleting.set(true);

    this.articleService
      .delete(article.slug)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        void this.router.navigate(['/']);
      });
  }

  addComment() {
    const article = this.article();
    if (!article || this.isSubmitting() || !this.commentControl.value.trim()) return;

    this.isSubmitting.set(true);
    this.commentFormErrors.set(null);

    this.commentsService
      .add(article.slug, this.commentControl.value)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: comment => {
          this.comments.update(comments => [comment, ...comments]);
          this.commentControl.reset('');
          this.isSubmitting.set(false);
          this.ui.toast('Đã gửi bình luận.', 'ok', 2000);
        },
        error: errors => {
          this.isSubmitting.set(false);
          this.commentFormErrors.set(errors);
        },
      });
  }

  deleteComment(comment: Comment): void {
    const article = this.article();
    if (!article) return;

    this.deleteCommentErrors.set(null);
    this.commentsService
      .delete(comment.id, article.slug)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.comments.update(comments => comments.filter(item => item !== comment));
        },
        error: errors => {
          this.deleteCommentErrors.set(errors);
        },
      });
  }
}
