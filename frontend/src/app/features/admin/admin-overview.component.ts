import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AdminApiService, AdminOverview, errorText } from './admin-api.service';
import { formatBytes } from '../../shared/image-api.service';

@Component({
  selector: 'app-admin-overview',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2>Tổng quan</h2>
    @if (error()) {
      <p class="text-danger">{{ error() }}</p>
    } @else if (o(); as o) {
      <div class="stat-cards">
        <a class="stat-card" routerLink="/admin/users"><b>{{ o.users }}</b><span>người dùng ({{ o.newUsers7d }} mới trong 7 ngày)</span></a>
        <a class="stat-card" routerLink="/admin/users" [queryParams]="{ role: 'admin' }"><b>{{ o.admins }}</b><span>quản trị viên</span></a>
        <a class="stat-card" routerLink="/admin/users" [queryParams]="{ role: 'locked' }"><b>{{ o.locked }}</b><span>tài khoản bị khoá</span></a>
        <a class="stat-card" routerLink="/admin/reports"><b [class.text-danger]="o.openReports > 0">{{ o.openReports }}</b><span>báo cáo chờ xử lý</span></a>
        <a class="stat-card" routerLink="/admin/articles"><b>{{ o.articles }}</b><span>bài viết</span></a>
        <a class="stat-card" routerLink="/admin/comments"><b>{{ o.comments }}</b><span>bình luận</span></a>
        <div class="stat-card"><b>{{ o.views24h }}</b><span>lượt xem 24 giờ qua</span></div>
        <div class="stat-card"><b>{{ o.bookmarks }}</b><span>lượt lưu đọc sau</span></div>
        @if (o.images !== undefined) {
          <div class="stat-card"><b>{{ o.images }}</b><span>ảnh đã tải lên ({{ formatBytes(o.imagesBytes || 0) }})</span></div>
        }
      </div>

      <h4>Hoạt động 14 ngày gần đây</h4>
      <div class="legend"><span class="sw sw-a"></span> bài viết <span class="sw sw-c"></span> bình luận</div>
      <div class="bars bars-2">
        @for (d of o.days; track d.date) {
          <div class="bar-col" [title]="d.date + ': ' + d.articles + ' bài, ' + d.comments + ' bình luận'">
            <div class="bar-pair">
              <div class="bar bar-a" [style.height.%]="max() ? (100 * d.articles) / max() : 0"></div>
              <div class="bar bar-c" [style.height.%]="max() ? (100 * d.comments) / max() : 0"></div>
            </div>
            <span>{{ d.date.slice(8, 10) }}/{{ d.date.slice(5, 7) }}</span>
          </div>
        }
      </div>
    } @else {
      <p>Đang tải...</p>
    }
  `,
})
export default class AdminOverviewComponent implements OnInit {
  private api = inject(AdminApiService);
  o = signal<AdminOverview | null>(null);
  max = signal(0);
  error = signal('');
  readonly formatBytes = formatBytes;

  ngOnInit() {
    this.api.overview().subscribe({
      next: r => {
        this.o.set(r.overview);
        this.max.set(Math.max(0, ...r.overview.days.map(d => Math.max(d.articles, d.comments))));
      },
      error: e => this.error.set(errorText(e)),
    });
  }
}
