import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { AppNotification, SocialApiService } from './social-api.service';
import { NotificationService } from './notification.service';
import { DefaultImagePipe } from '../../shared/pipes/default-image.pipe';
import { onAvatarError } from '../../shared/avatar';

@Component({
  selector: 'app-notifications-page',
  imports: [RouterLink, DatePipe, DefaultImagePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container page extras-page">
      <div class="notif-head">
        <h2>Thông báo</h2>
        @if (items().length) {
          <button class="btn btn-sm btn-outline-secondary" (click)="readAll()">Đánh dấu tất cả đã đọc</button>
        }
      </div>
      @if (state() === 'loading') {
        <p>Đang tải thông báo...</p>
      } @else if (state() === 'unsupported') {
        <p>Phiên bản máy chủ hiện tại chưa có tính năng thông báo.</p>
      } @else if (state() === 'error') {
        <p class="text-danger">Không tải được thông báo, vui lòng thử lại.</p>
      } @else {
        <ul class="notif-list">
          @for (n of items(); track n.id) {
            <li [class.unread]="!n.read" (click)="open(n)">
              <img [src]="n.actor.image | defaultImage: n.actor.username" alt="" (error)="onAvatarError($event, n.actor.username)" />
              <div>
                <a [routerLink]="['/profile', n.actor.username]">{{ n.actor.username }}</a>
                @switch (n.type) {
                  @case ('comment') { đã bình luận bài viết }
                  @case ('favorite') { đã thích bài viết }
                  @case ('follow') { đã bắt đầu theo dõi bạn }
                  @default { có hoạt động mới }
                }
                @if (n.article) {
                  <a [routerLink]="['/article', n.article.slug]">{{ n.article.title }}</a>
                }
                <small>{{ n.createdAt | date: 'HH:mm dd/MM/yyyy' }}</small>
              </div>
            </li>
          } @empty {
            <p>Chưa có thông báo nào.</p>
          }
        </ul>
      }
    </div>
  `,
})
export default class NotificationsComponent implements OnInit {
  private api = inject(SocialApiService);
  private notifier = inject(NotificationService);
  items = signal<AppNotification[]>([]);
  state = signal<'loading' | 'ok' | 'unsupported' | 'error'>('loading');
  readonly onAvatarError = onAvatarError;

  ngOnInit() {
    this.api.notifications().subscribe({
      next: r => {
        this.items.set(r.notifications);
        this.state.set('ok');
      },
      error: e => this.state.set(e?.status === 404 ? 'unsupported' : 'error'),
    });
  }

  open(n: AppNotification) {
    if (n.read) return;
    this.api.markRead(n.id).subscribe({
      next: () => {
        this.items.update(list => list.map(x => (x.id === n.id ? { ...x, read: true } : x)));
        this.notifier.refresh();
      },
      error: () => {},
    });
  }

  readAll() {
    this.api.markAllRead().subscribe({
      next: () => {
        this.items.update(list => list.map(x => ({ ...x, read: true })));
        this.notifier.unread.set(0);
      },
      error: () => {},
    });
  }
}
