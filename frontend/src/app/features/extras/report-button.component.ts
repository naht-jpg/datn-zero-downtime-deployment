import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { REPORT_REASONS, SocialApiService } from './social-api.service';

/** Nút "Báo cáo" cho bài viết hoặc bình luận (v3.0.0). */
@Component({
  selector: 'app-report-button',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state() === 'done') {
      <span class="report-done">Đã gửi báo cáo, cảm ơn bạn.</span>
    } @else if (!open()) {
      <button type="button" class="btn btn-sm btn-link report-link" (click)="open.set(true)">
        <i class="ion-flag"></i> Báo cáo
      </button>
    } @else {
      <form class="report-form" (ngSubmit)="send()">
        <select class="form-control form-control-sm" name="reason" [(ngModel)]="reason">
          @for (r of reasons; track r[0]) {
            <option [value]="r[0]">{{ r[1] }}</option>
          }
        </select>
        <input class="form-control form-control-sm" name="detail" [(ngModel)]="detail" placeholder="Mô tả thêm (không bắt buộc)" />
        <button class="btn btn-sm btn-danger" type="submit" [disabled]="state() === 'sending'">Gửi</button>
        <button class="btn btn-sm btn-link" type="button" (click)="open.set(false)">Huỷ</button>
        @if (state() === 'error') {
          <span class="text-danger">{{ message() }}</span>
        }
      </form>
    }
  `,
})
export class ReportButtonComponent {
  private api = inject(SocialApiService);
  readonly articleSlug = input<string>();
  readonly commentId = input<string | number>();
  readonly reasons = Object.entries(REPORT_REASONS);
  reason = 'spam';
  detail = '';
  open = signal(false);
  state = signal<'idle' | 'sending' | 'done' | 'error'>('idle');
  message = signal('');

  send() {
    this.state.set('sending');
    this.api
      .report({
        reason: this.reason,
        detail: this.detail || undefined,
        ...(this.commentId() ? { commentId: this.commentId() } : { articleSlug: this.articleSlug() }),
      })
      .subscribe({
        next: () => this.state.set('done'),
        error: e => {
          this.state.set('error');
          this.message.set(e?.status === 404 ? 'Máy chủ chưa hỗ trợ báo cáo.' : 'Gửi không thành công, vui lòng thử lại.');
        },
      });
  }
}
