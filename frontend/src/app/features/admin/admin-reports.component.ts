import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { AppReport, REPORT_REASONS, SocialApiService } from '../extras/social-api.service';

/** Trang quản trị: xem và xử lý báo cáo vi phạm (chỉ tài khoản role = admin). */
@Component({
  selector: 'app-admin-reports-page',
  imports: [RouterLink, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div>
      <h2>Báo cáo vi phạm</h2>
      <ul class="nav nav-pills outline-active admin-tabs">
        @for (t of tabs; track t[0]) {
          <li class="nav-item">
            <a class="nav-link" [class.active]="status() === t[0]" (click)="load(t[0])">{{ t[1] }}</a>
          </li>
        }
      </ul>
      @if (error()) {
        <p class="text-danger">{{ error() }}</p>
      } @else {
        <p class="hint">{{ total() }} báo cáo</p>
        <table class="table admin-table">
          <thead>
            <tr><th>Thời gian</th><th>Người báo cáo</th><th>Lý do</th><th>Nội dung bị báo cáo</th><th></th></tr>
          </thead>
          <tbody>
            @for (r of rows(); track r.id) {
              <tr>
                <td>{{ r.createdAt | date: 'HH:mm dd/MM' }}</td>
                <td>{{ r.reporter.username }}</td>
                <td>{{ reasonText(r.reason) }}@if (r.detail) {<br /><small>{{ r.detail }}</small>}</td>
                <td>
                  @if (r.comment) {
                    Bình luận của <b>{{ r.comment.author.username }}</b>: “{{ r.comment.body }}”
                  } @else if (r.article) {
                    Bài <a [routerLink]="['/article', r.article.slug]">{{ r.article.title }}</a> của <b>{{ r.article.author.username }}</b>
                  } @else {
                    <i>Nội dung đã bị xoá</i>
                  }
                </td>
                <td class="admin-actions">
                  @if (r.status === 'open') {
                    <button class="btn btn-sm btn-outline-success" (click)="act(r, 'resolved', false)">Đã xử lý</button>
                    <button class="btn btn-sm btn-outline-danger" (click)="act(r, 'resolved', true)">Xoá nội dung</button>
                    <button class="btn btn-sm btn-outline-secondary" (click)="act(r, 'dismissed', false)">Bỏ qua</button>
                  } @else {
                    {{ r.status === 'resolved' ? 'Đã xử lý' : 'Đã bỏ qua' }}
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="5">Không có báo cáo.</td></tr>
            }
          </tbody>
        </table>
      }
    </div>
  `,
})
export default class AdminReportsComponent implements OnInit {
  private api = inject(SocialApiService);
  readonly tabs = [
    ['open', 'Chờ xử lý'],
    ['resolved', 'Đã xử lý'],
    ['dismissed', 'Đã bỏ qua'],
    ['all', 'Tất cả'],
  ];
  status = signal('open');
  rows = signal<AppReport[]>([]);
  total = signal(0);
  error = signal('');

  ngOnInit() {
    this.load('open');
  }

  reasonText(r: string) {
    return REPORT_REASONS[r] || r;
  }

  load(status: string) {
    this.status.set(status);
    this.api.reports(status).subscribe({
      next: r => {
        this.error.set('');
        this.rows.set(r.reports);
        this.total.set(r.reportsCount);
      },
      error: e =>
        this.error.set(
          e?.status === 403 ? 'Chỉ quản trị viên mới xem được trang này.' : e?.status === 404 ? 'Máy chủ chưa hỗ trợ báo cáo.' : 'Không tải được dữ liệu.',
        ),
    });
  }

  act(r: AppReport, status: 'resolved' | 'dismissed', remove: boolean) {
    this.api.resolve(r.id, status, remove).subscribe({ next: () => this.load(this.status()), error: () => this.error.set('Thao tác không thành công.') });
  }
}
