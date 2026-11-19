import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { combineLatest } from 'rxjs';
import { ProfileService } from '../services/profile.service';
import { Profile } from '../models/profile.model';
import { FollowButtonComponent } from './follow-button.component';
import { UserService } from '../../../core/auth/services/user.service';
import { DefaultImagePipe } from '../../../shared/pipes/default-image.pipe';
import { onAvatarError } from '../../../shared/avatar';
import { PagerComponent } from '../../../shared/components/pager.component';
import { SkeletonComponent } from '../../../core/ui/skeleton.component';

const PAGE_SIZE = 20;

/** Tab "Người theo dõi" / "Đang theo dõi" trên trang cá nhân (v3.1.0). */
@Component({
  selector: 'app-profile-follows',
  imports: [RouterLink, FollowButtonComponent, DefaultImagePipe, PagerComponent, SkeletonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state() === 'loading') {
      <app-skeleton kind="list" [count]="2" />
    } @else if (state() === 'error') {
      <p class="text-danger follow-empty">Không tải được danh sách, vui lòng thử lại.</p>
    } @else {
      <ul class="follow-list">
        @for (p of profiles(); track p.username) {
          <li>
            <a [routerLink]="['/profile', p.username]" class="follow-avatar">
              <img [src]="p.image | defaultImage: p.username" alt="" loading="lazy" (error)="onAvatarError($event, p.username)" />
            </a>
            <div class="follow-info">
              <a [routerLink]="['/profile', p.username]" class="follow-name">{{ p.username }}</a>
              @if (p.bio) {
                <small>{{ p.bio }}</small>
              }
            </div>
            @if (me() && me()!.username !== p.username) {
              <app-follow-button [profile]="p" (toggle)="onToggle($event)" />
            }
          </li>
        } @empty {
          <li class="follow-empty">
            {{ kind() === 'followers' ? 'Chưa có ai theo dõi.' : 'Chưa theo dõi ai.' }}
          </li>
        }
      </ul>
      <app-pager [page]="page()" [total]="totalPages()" (pageChange)="load($event)" />
    }
  `,
})
export default class ProfileFollowsComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private profiles$ = inject(ProfileService);
  private destroyRef = inject(DestroyRef);
  readonly me = toSignal(inject(UserService).currentUser, { initialValue: null });
  readonly onAvatarError = onAvatarError;

  kind = signal<'followers' | 'following'>('followers');
  username = signal('');
  profiles = signal<Profile[]>([]);
  page = signal(1);
  totalPages = signal(0);
  state = signal<'loading' | 'ok' | 'error'>('loading');

  ngOnInit(): void {
    combineLatest([(this.route.parent ?? this.route).paramMap, this.route.data])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([params, data]) => {
        this.username.set(params.get('username') || '');
        this.kind.set(data['kind'] === 'following' ? 'following' : 'followers');
        this.load(1);
      });
  }

  load(page: number): void {
    this.state.set('loading');
    this.page.set(page);
    this.profiles$
      .follows(this.username(), this.kind(), (page - 1) * PAGE_SIZE, PAGE_SIZE)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: r => {
          this.profiles.set(r.profiles);
          this.totalPages.set(Math.ceil(r.profilesCount / PAGE_SIZE));
          this.state.set('ok');
        },
        error: () => this.state.set('error'),
      });
  }

  onToggle(updated: Profile): void {
    this.profiles.update(list => list.map(p => (p.username === updated.username ? { ...p, following: updated.following } : p)));
  }
}
