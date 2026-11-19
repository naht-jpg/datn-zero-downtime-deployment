import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ArticleListComponent } from '../../article/components/article-list.component';
import { ArticleListConfig } from '../../article/models/article-list-config.model';

@Component({
  selector: 'app-profile-favorites',
  template: `@if (favoritesConfig()) {
    <app-article-list [config]="favoritesConfig()!" />
  }`,
  imports: [ArticleListComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ProfileFavoritesComponent implements OnInit {
  favoritesConfig = signal<ArticleListConfig | null>(null);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);

  ngOnInit() {
    (this.route.parent ?? this.route).paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      this.favoritesConfig.set({ type: 'all', filters: { favorited: p.get('username') || '' } });
    });
  }
}
