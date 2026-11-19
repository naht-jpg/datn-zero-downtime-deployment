import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { catchError, map, switchMap } from 'rxjs/operators';
import { combineLatest, EMPTY, of } from 'rxjs';
import { DatePipe, DecimalPipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { UserService } from '../../../../core/auth/services/user.service';
import { Profile, ProfileStats } from '../../models/profile.model';
import { ProfileService } from '../../services/profile.service';
import { FollowButtonComponent } from '../../components/follow-button.component';
import { Errors } from '../../../../core/models/errors.model';
import { ListErrorsComponent } from '../../../../shared/components/list-errors.component';
import { DefaultImagePipe } from '../../../../shared/pipes/default-image.pipe';
import { onAvatarError } from '../../../../shared/avatar';
import { UiStateService } from '../../../../core/ui/ui-state.service';

@Component({
  selector: 'app-profile-page',
  templateUrl: './profile.component.html',
  imports: [
    FollowButtonComponent,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    ListErrorsComponent,
    DefaultImagePipe,
    DatePipe,
    DecimalPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly userService = inject(UserService);
  private readonly profileService = inject(ProfileService);
  private readonly ui = inject(UiStateService);
  private readonly destroyRef = inject(DestroyRef);
  readonly onAvatarError = onAvatarError;

  profile = signal<Profile | null>(null);
  isUser = signal(false);
  errors = signal<Errors | null>(null);
  /** null khi backend chưa có API số liệu (404): ẩn số liệu và các tab mới */
  stats = signal<ProfileStats | null>(null);

  ngOnInit() {
    // theo dõi tham số: bấm sang hồ sơ khác (ví dụ trong tab Người theo dõi) thì tải lại
    this.route.paramMap
      .pipe(
        map(p => p.get('username') || ''),
        switchMap(username => {
          this.errors.set(null);
          this.profile.set(null);
          this.stats.set(null);
          this.loadStats(username);
          return this.profileService.get(username).pipe(
            catchError(error => {
              this.errors.set(error.errors || { 'Lỗi': ['không tải được hồ sơ'] });
              return EMPTY;
            }),
          );
        }),
        switchMap(profile => combineLatest([of(profile), this.userService.currentUser])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(([profile, user]) => {
        this.profile.set(profile);
        this.isUser.set(profile.username === user?.username);
      });
  }

  private loadStats(username: string): void {
    this.profileService
      .stats(username)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: s => this.stats.set(s), error: () => this.stats.set(null) });
  }

  onToggleFollowing(profile: Profile) {
    const before = this.profile()?.following;
    this.profile.set(profile);
    const s = this.stats();
    if (s && before !== profile.following) {
      this.stats.set({ ...s, followersCount: Math.max(0, s.followersCount + (profile.following ? 1 : -1)) });
    }
  }

  share(): void {
    const p = this.profile();
    if (!p) return;
    const url = `${location.origin}/profile/${encodeURIComponent(p.username)}`;
    navigator.clipboard?.writeText(url).then(
      () => this.ui.toast('Đã sao chép liên kết hồ sơ.', 'ok'),
      () => this.ui.toast('Không sao chép được, hãy sao chép địa chỉ trên thanh trình duyệt.', 'error'),
    );
  }
}
