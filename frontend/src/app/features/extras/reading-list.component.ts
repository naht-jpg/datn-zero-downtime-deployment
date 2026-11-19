import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { LibraryService } from './library.service';

@Component({
  selector: 'app-reading-list-page',
  imports: [RouterLink, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container page extras-page">
      <div class="row">
        <div class="col-md-6">
          <h3>Đọc sau ({{ lib.saved().length }})</h3>
          <p class="hint">{{ lib.server() ? 'Đồng bộ trên mọi thiết bị (lưu trên máy chủ).' : 'Lưu trong trình duyệt này.' }}</p>
          <ul class="saved-list">
            @for (a of lib.saved(); track a.slug) {
              <li>
                <a [routerLink]="['/article', a.slug]">{{ a.title }}</a>
                <small>{{ a.author }} · lưu lúc {{ a.at | date: 'HH:mm dd/MM' }}</small>
                <button class="btn btn-sm btn-outline-danger" (click)="lib.toggleSaved({ slug: a.slug, title: a.title, author: { username: a.author } })">Bỏ lưu</button>
              </li>
            } @empty {
              <p>Chưa lưu bài nào. Bấm "Đọc sau" ở trang bài viết để lưu.</p>
            }
          </ul>
        </div>
        <div class="col-md-6">
          <h3>Đã xem gần đây</h3>
          <ul class="saved-list">
            @for (a of lib.history(); track a.slug) {
              <li>
                <a [routerLink]="['/article', a.slug]">{{ a.title }}</a>
                <small>{{ a.author }} · {{ a.at | date: 'HH:mm dd/MM' }}</small>
              </li>
            } @empty {
              <p>Chưa xem bài nào.</p>
            }
          </ul>
          @if (lib.history().length) {
            <button class="btn btn-sm btn-outline-secondary" (click)="lib.clearHistory()">Xoá lịch sử</button>
          }
        </div>
      </div>
    </div>
  `,
})
export default class ReadingListComponent {
  readonly lib = inject(LibraryService);
}
