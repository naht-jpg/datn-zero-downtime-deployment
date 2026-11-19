import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Khung xương hiển thị trong lúc chờ dữ liệu, thay cho dòng chữ "Đang tải...". */
@Component({
  selector: 'app-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (kind() === 'article') {
      <div class="sk-article">
        <div class="sk sk-title"></div>
        <div class="sk sk-line" style="width: 40%"></div>
        @for (i of rows(); track i) {
          <div class="sk sk-line"></div>
        }
        <div class="sk sk-line" style="width: 70%"></div>
      </div>
    } @else {
      @for (i of rows(); track i) {
        <div class="article-preview sk-preview">
          <div class="sk-meta"><div class="sk sk-avatar"></div><div class="sk sk-line" style="width: 120px"></div></div>
          <div class="sk sk-title"></div>
          <div class="sk sk-line" style="width: 60%"></div>
        </div>
      }
    }
  `,
})
export class SkeletonComponent {
  readonly kind = input<'list' | 'article'>('list');
  readonly count = input(3);
  rows() {
    return Array.from({ length: this.count() }, (_, i) => i);
  }
}
