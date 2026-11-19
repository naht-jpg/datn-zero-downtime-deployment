import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ArticleListComponent } from '../../article/components/article-list.component';
import { ArticleListConfig } from '../../article/models/article-list-config.model';

@Component({
  selector: 'app-profile-articles',
  template: `@if (articlesConfig()) {
    <app-article-list [config]="articlesConfig()!" />
  }`,
  imports: [ArticleListComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ProfileArticlesComponent implements OnInit {
  articlesConfig = signal<ArticleListConfig | null>(null);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    // theo dõi tham số để khi chuyển sang hồ sơ khác (component được dùng lại) danh sách cũng đổi theo
    (this.route.parent ?? this.route).paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      this.articlesConfig.set({ type: 'all', filters: { author: p.get('username') || '' } });
    });
  }
}
