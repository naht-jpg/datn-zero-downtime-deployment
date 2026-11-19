import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { UserService } from '../auth/services/user.service';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AsyncPipe } from '@angular/common';
import { DefaultImagePipe } from '../../shared/pipes/default-image.pipe';
import { FeedNotifierService } from '../../features/extras/feed-notifier.service';
import { NotificationService } from '../../features/extras/notification.service';

@Component({
  selector: 'app-layout-header',
  templateUrl: './header.component.html',
  imports: [RouterLinkActive, RouterLink, AsyncPipe, DefaultImagePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeaderComponent {
  private userService = inject(UserService);
  private router = inject(Router);
  readonly notifier = inject(FeedNotifierService);
  readonly notifications = inject(NotificationService);
  currentUser$ = this.userService.currentUser;
  authState$ = this.userService.authState;

  search(ev: Event, q: string) {
    ev.preventDefault();
    if (q.trim()) void this.router.navigate(['/search'], { queryParams: { q: q.trim() } });
  }
}
