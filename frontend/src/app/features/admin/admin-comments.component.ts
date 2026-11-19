import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { AdminApiService, AdminComment, errorText } from './admin-api.service';

@Component({
  selector: 'app-admin-comments',
  imports: [FormsModule, DatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2>Bình luận</h2>
    <form class="admin-filter" (ngSubmit)="load(0)">
      <input class="form-control" name="q" [(ngModel)]="q" placeholder="Tìm theo nội dung hoặc người viết" />
      <button class="btn btn-primary" type="submit">Tìm</button>
    </form>
    @if (message()) {
      <p [class.text-danger]="isError()" [class.text-success]="!isError()">{{ message() }}</p>
    }
    <p class="hint">{{ total() }} bình luận</p>
    <table class="admin-table">
      <thead>
        <tr><th>Nội dung</th><th>Người viết</th><th>Bài viết</th><th>Thời gian</th><th>Báo cáo</th><th></th></tr>
      </thead>
      <tbody>
        @for (c of rows(); track c.id) {
          <tr>
            <td>{{ c.body }}</td>
            <td>{{ c.author }}</td>
            <td><a [routerLink]="['/article', c.article.slug]">{{ c.article.title }}</a></td>
            <td>{{ c.createdAt | date: 'HH:mm dd/MM' }}</td>
            <td>@if (c.reportsCount) { <span class="pill pill-red">{{ c.reportsCount }}</span> } @else { 0 }</td>
            <td>
              @if (confirming() === c.id) {
                <button class="btn btn-sm btn-danger" (click)="remove(c)">Xác nhận xoá</button>
                <button class="btn btn-sm btn-link" (click)="confirming.set(0)">Huỷ</button>
              } @else {
                <button class="btn btn-sm btn-outline-danger" (click)="confirming.set(c.id)">Xoá</button>
              }
            </td>
          </tr>
        } @empty {
          <tr><td colspan="6">Không có bình luận phù hợp.</td></tr>
        }
      </tbody>
    </table>
    <div class="admin-pager">
      <button class="btn btn-sm btn-outline-secondary" [disabled]="offset() === 0" (click)="load(offset() - 20)">‹ Trước</button>
      <span>{{ offset() + 1 }}–{{ offset() + rows().length }} / {{ total() }}</span>
      <button class="btn btn-sm btn-outline-secondary" [disabled]="offset() + 20 >= total()" (click)="load(offset() + 20)">Sau ›</button>
    </div>
  `,
})
export default class AdminCommentsComponent implements OnInit {
  private api = inject(AdminApiService);
  q = '';
  rows = signal<AdminComment[]>([]);
  total = signal(0);
  offset = signal(0);
  confirming = signal(0);
  message = signal('');
  isError = signal(false);

  ngOnInit() {
    this.load(0);
  }

  load(offset: number) {
    this.offset.set(Math.max(0, offset));
    this.api.comments(this.q, this.offset()).subscribe({
      next: r => {
        this.rows.set(r.comments);
        this.total.set(r.commentsCount);
      },
      error: e => this.say(errorText(e), true),
    });
  }

  remove(c: AdminComment) {
    this.confirming.set(0);
    this.api.deleteComment(c.id).subscribe({
      next: () => {
        this.say('Đã xoá bình luận.', false);
        this.load(this.offset());
      },
      error: e => this.say(errorText(e), true),
    });
  }

  private say(m: string, err: boolean) {
    this.message.set(m);
    this.isError.set(err);
  }
}
