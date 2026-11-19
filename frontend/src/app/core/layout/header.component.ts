import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, inject, signal, viewChild } from '@angular/core';
import { UserService } from '../auth/services/user.service';
import { NavigationStart, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AsyncPipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DefaultImagePipe } from '../../shared/pipes/default-image.pipe';
import { onAvatarError } from '../../shared/avatar';
import { FeedNotifierService } from '../../features/extras/feed-notifier.service';
import { NotificationService } from '../../features/extras/notification.service';
import { ThemeService } from '../../features/extras/theme.service';
import { UiStateService } from '../ui/ui-state.service';

@Component({
  selector: 'app-layout-header',
  templateUrl: './header.component.html',
  imports: [RouterLinkActive, RouterLink, AsyncPipe, DefaultImagePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeaderComponent {
  private userService = inject(UserService);
  private router = inject(Router);
  private ui = inject(UiStateService);
  readonly notifier = inject(FeedNotifierService);
  readonly notifications = inject(NotificationService);
  readonly theme = inject(ThemeService);
  readonly onAvatarError = onAvatarError;
  currentUser$ = this.userService.currentUser;
  authState$ = this.userService.authState;

  // menu tài khoản
  readonly menuOpen = signal(false);
  readonly menuTop = signal(60);
  private menuRoot = viewChild<ElementRef<HTMLElement>>('menuRoot');
  private menuButton = viewChild<ElementRef<HTMLButtonElement>>('menuButton');

  constructor() {
    // chuyển trang thì đóng menu
    this.router.events.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe(e => {
      if (e instanceof NavigationStart) this.menuOpen.set(false);
    });
  }

  search(ev: Event, q: string) {
    ev.preventDefault();
    if (q.trim()) void this.router.navigate(['/search'], { queryParams: { q: q.trim() } });
  }

  toggleMenu(): void {
    if (this.menuOpen()) this.menuOpen.set(false);
    else this.openMenu(false);
  }

  openMenu(focusFirst: boolean): void {
    const btn = this.menuButton()?.nativeElement;
    if (btn) this.menuTop.set(Math.round(btn.getBoundingClientRect().bottom + 6));
    this.menuOpen.set(true);
    if (focusFirst) setTimeout(() => this.items()[0]?.focus());
  }

  closeMenu(returnFocus = false): void {
    if (!this.menuOpen()) return;
    this.menuOpen.set(false);
    if (returnFocus) this.menuButton()?.nativeElement.focus();
  }

  toggleTheme(): void {
    this.theme.toggle();
  }

  logout(): void {
    this.menuOpen.set(false);
    this.userService.logout();
    this.ui.toast('Đã đăng xuất.', 'ok', 2500);
  }

  /** Bấm ra ngoài menu thì đóng. */
  @HostListener('document:click', ['$event'])
  onDocumentClick(ev: MouseEvent): void {
    if (!this.menuOpen()) return;
    const root = this.menuRoot()?.nativeElement;
    if (root && !root.contains(ev.target as Node)) this.menuOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeMenu(true);
  }

  /** Dùng Tab rời khỏi menu thì đóng. */
  onFocusOut(ev: FocusEvent): void {
    const root = this.menuRoot()?.nativeElement;
    const next = ev.relatedTarget as Node | null;
    if (root && next && !root.contains(next)) this.menuOpen.set(false);
  }

  /** Bấm một link trong menu (kể cả link tới trang đang mở) thì đóng menu. */
  onMenuClick(ev: MouseEvent): void {
    if ((ev.target as HTMLElement).closest('a[role="menuitem"]')) this.menuOpen.set(false);
  }

  /** Mũi tên lên/xuống để di chuyển giữa các mục. */
  onMenuKey(ev: KeyboardEvent): void {
    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp' && ev.key !== 'Home' && ev.key !== 'End') return;
    ev.preventDefault();
    const items = this.items();
    if (!items.length) return;
    const i = items.indexOf(document.activeElement as HTMLElement);
    let next = 0;
    if (ev.key === 'ArrowDown') next = (i + 1) % items.length;
    else if (ev.key === 'ArrowUp') next = (i - 1 + items.length) % items.length;
    else if (ev.key === 'End') next = items.length - 1;
    items[next].focus();
  }

  private items(): HTMLElement[] {
    const root = this.menuRoot()?.nativeElement;
    return root ? Array.from(root.querySelectorAll<HTMLElement>('[role="menuitem"]')) : [];
  }
}
