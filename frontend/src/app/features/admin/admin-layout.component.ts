import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AsyncPipe } from '@angular/common';
import { UserService } from '../../core/auth/services/user.service';

/** Khung khu vực quản trị: thanh menu bên trái + nội dung từng trang. */
@Component({
  selector: 'app-admin-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, AsyncPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container page admin-page">
      <div class="admin-shell">
        <aside class="admin-side">
          <div class="admin-brand">
            <i class="ion-locked"></i> Quản trị
            @if (user$ | async; as u) {
              <small>{{ u.username }} · quản trị viên</small>
            }
          </div>
          <nav>
            <a routerLink="/admin" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }"><i class="ion-speedometer"></i> Tổng quan</a>
            <a routerLink="/admin/users" routerLinkActive="active"><i class="ion-person-stalker"></i> Người dùng &amp; phân quyền</a>
            <a routerLink="/admin/articles" routerLinkActive="active"><i class="ion-document-text"></i> Bài viết</a>
            <a routerLink="/admin/comments" routerLinkActive="active"><i class="ion-chatbubbles"></i> Bình luận</a>
            <a routerLink="/admin/reports" routerLinkActive="active"><i class="ion-flag"></i> Báo cáo vi phạm</a>
            <a routerLink="/" class="admin-back"><i class="ion-arrow-left-c"></i> Về trang web</a>
          </nav>
        </aside>
        <section class="admin-main">
          <router-outlet />
        </section>
      </div>
    </div>
  `,
})
export default class AdminLayoutComponent {
  readonly user$ = inject(UserService).currentUser;
}
