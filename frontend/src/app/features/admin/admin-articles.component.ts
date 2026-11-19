import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { AdminApiService, AdminArticle, errorText } from './admin-api.service';

@Component({
  selector: 'app-admin-articles',
  imports: [FormsModule, DatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2>Bài viết</h2>
    <form class="admin-filter" (ngSubmit)="load(0)">
      <input class="form-control" name="q" [(ngModel)]="q" placeholder="Tìm theo tiêu đề hoặc tác giả" />
      <button class="btn btn-primary" type="submit">Tìm</button>
    </form>
    @if (message()) {
      <p [class.text-danger]="isError()" [class.text-success]="!isError()">{{ message() }}</p>
    }
    <p class="hint">{{ total() }} bài viết</p>
    <table class="admin-table">
      <thead>
        <tr><th>Tiêu đề</th><th>Tác giả</th><th>Ngày đăng</th><th>Xem / thích / bình luận</th><th>Báo cáo</th><th></th></tr>
      </thead>
      <tbody>
        @for (a of rows(); track a.slug) {
          <tr>
            <td><a [routerLink]="['/article', a.slug]">{{ a.title }}</a></td>
            <td>{{ a.author }}</td>
            <td>{{ a.createdAt | date: 'dd/MM/yyyy' }}</td>
            <td>{{ a.viewsCount }} / {{ a.favoritesCount }} / {{ a.commentsCount }}</td>
            <td>@if (a.reportsCount) { <span class="pill pill-red">{{ a.reportsCount }}</span> } @else { 0 }</td>
            <td>
              @if (confirming() === a.slug) {
                <button class="btn btn-sm btn-danger" (click)="remove(a)">Xác nhận xoá</button>
                <button class="btn btn-sm btn-link" (click)="confirming.set('')">Huỷ</button>
              } @else {
                <button class="btn btn-sm btn-outline-danger" (click)="confirming.set(a.slug)">Xoá</button>
              }
            </td>
          </tr>
        } @empty {
          <tr><td colspan="6">Không có bài viết phù hợp.</td></tr>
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
export default class AdminArticlesComponent implements OnInit {
  private api = inject(AdminApiService);
  q = '';
  rows = signal<AdminArticle[]>([]);
  total = signal(0);
  offset = signal(0);
  confirming = signal('');
  message = signal('');
  isError = signal(false);

  ngOnInit() {
    this.load(0);
  }

  load(offset: number) {
    this.offset.set(Math.max(0, offset));
    this.api.articles(this.q, this.offset()).subscribe({
      next: r => {
        this.rows.set(r.articles);
        this.total.set(r.articlesCount);
      },
      error: e => this.say(errorText(e), true),
    });
  }

  remove(a: AdminArticle) {
    this.confirming.set('');
    this.api.deleteArticle(a.slug).subscribe({
      next: () => {
        this.say(`Đã xoá bài "${a.title}".`, false);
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
