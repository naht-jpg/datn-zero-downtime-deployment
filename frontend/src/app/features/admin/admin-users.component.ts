import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { UserService } from '../../core/auth/services/user.service';
import { AdminApiService, AdminUser, errorText } from './admin-api.service';

/** Quản lý người dùng và phân quyền: đổi vai trò admin/user, khoá/mở khoá tài khoản. */
@Component({
  selector: 'app-admin-users',
  imports: [FormsModule, DatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2>Người dùng &amp; phân quyền</h2>
    <div class="role-help">
      <div><b>Quản trị viên</b>: vào khu vực Quản trị; xem thống kê; đổi vai trò, khoá/mở khoá tài khoản; xoá bài viết, bình luận của bất kỳ ai; xử lý báo cáo vi phạm.</div>
      <div><b>Người dùng</b>: đăng bài, bình luận, thích, theo dõi, lưu đọc sau, báo cáo vi phạm; chỉ sửa/xoá nội dung của chính mình.</div>
      <div><b>Bị khoá</b>: vẫn xem được trang web nhưng không đăng nhập và không gửi dữ liệu được.</div>
    </div>
    <form class="admin-filter" (ngSubmit)="load(0)">
      <input class="form-control" name="q" [(ngModel)]="q" placeholder="Tìm theo tên hoặc email" />
      <select class="form-control" name="role" [(ngModel)]="role" (ngModelChange)="load(0)">
        <option value="">Tất cả</option>
        <option value="admin">Quản trị viên</option>
        <option value="user">Người dùng</option>
        <option value="locked">Bị khoá</option>
      </select>
      <button class="btn btn-primary" type="submit">Tìm</button>
    </form>
    @if (message()) {
      <p [class.text-danger]="isError()" [class.text-success]="!isError()">{{ message() }}</p>
    }
    <p class="hint">{{ total() }} tài khoản</p>
    <table class="admin-table">
      <thead>
        <tr><th>Tài khoản</th><th>Ngày tạo</th><th>Bài / bình luận / người theo dõi</th><th>Vai trò</th><th>Trạng thái</th></tr>
      </thead>
      <tbody>
        @for (u of rows(); track u.id) {
          <tr [class.row-locked]="u.isLocked">
            <td>
              <a [routerLink]="['/profile', u.username]"><b>{{ u.username }}</b></a>
              @if (u.username === me()) { <span class="pill">bạn</span> }
              <br /><small>{{ u.email }}</small>
            </td>
            <td>{{ u.createdAt | date: 'dd/MM/yyyy' }}</td>
            <td>{{ u.articlesCount }} / {{ u.commentsCount }} / {{ u.followersCount }}</td>
            <td>
              <select class="form-control form-control-sm" [ngModel]="u.role" (ngModelChange)="setRole(u, $event)" [disabled]="u.username === me()">
                <option value="user">Người dùng</option>
                <option value="admin">Quản trị viên</option>
              </select>
            </td>
            <td>
              @if (u.username === me()) {
                <small>—</small>
              } @else if (u.isLocked) {
                <span class="pill pill-red">Bị khoá</span>
                <button class="btn btn-sm btn-outline-success" (click)="setLock(u, false)">Mở khoá</button>
              } @else {
                <span class="pill pill-green">Hoạt động</span>
                <button class="btn btn-sm btn-outline-danger" (click)="setLock(u, true)">Khoá</button>
              }
            </td>
          </tr>
        } @empty {
          <tr><td colspan="5">Không có tài khoản phù hợp.</td></tr>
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
export default class AdminUsersComponent implements OnInit {
  private api = inject(AdminApiService);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  q = '';
  role = '';
  rows = signal<AdminUser[]>([]);
  total = signal(0);
  offset = signal(0);
  message = signal('');
  isError = signal(false);
  me = signal('');

  constructor() {
    inject(UserService).currentUser.pipe(takeUntilDestroyed()).subscribe(u => this.me.set(u?.username || ''));
  }

  ngOnInit() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      this.role = p.get('role') || '';
      this.load(0);
    });
  }

  load(offset: number) {
    this.offset.set(Math.max(0, offset));
    this.api.users(this.q, this.role, this.offset()).subscribe({
      next: r => {
        this.rows.set(r.users);
        this.total.set(r.usersCount);
      },
      error: e => this.say(errorText(e), true),
    });
  }

  setRole(u: AdminUser, role: string) {
    this.api.updateUser(u.id, { role }).subscribe({
      next: () => {
        this.say(`Đã đổi vai trò của ${u.username} thành ${role === 'admin' ? 'quản trị viên' : 'người dùng'}.`, false);
        this.load(this.offset());
      },
      error: e => {
        this.say(errorText(e), true);
        this.load(this.offset());
      },
    });
  }

  setLock(u: AdminUser, isLocked: boolean) {
    this.api.updateUser(u.id, { isLocked }).subscribe({
      next: () => {
        this.say(`${isLocked ? 'Đã khoá' : 'Đã mở khoá'} tài khoản ${u.username}.`, false);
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
