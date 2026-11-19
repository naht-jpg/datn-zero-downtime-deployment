import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Article } from '../article/models/article.model';
import { LibraryService } from './library.service';

@Component({
  selector: 'app-bookmark-button',
  template: `
    <button type="button" class="btn btn-sm" [class.btn-secondary]="saved()" [class.btn-outline-secondary]="!saved()"
            (click)="lib.toggleSaved(article())">
      <i class="ion-bookmark"></i> {{ saved() ? 'Đã lưu' : 'Đọc sau' }}
    </button>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookmarkButtonComponent {
  readonly lib = inject(LibraryService);
  readonly article = input.required<Article>();
  readonly saved = computed(() => this.lib.saved().some(a => a.slug === this.article().slug));
}
