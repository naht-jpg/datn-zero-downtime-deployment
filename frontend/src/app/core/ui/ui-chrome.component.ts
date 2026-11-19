import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, inject, signal } from '@angular/core';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { UiStateService } from './ui-state.service';

/** Thanh tiến trình trên cùng, khung thông báo (toast) và nút lên đầu trang. */
@Component({
  selector: 'app-ui-chrome',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="top-progress" [class.active]="ui.busy()"><div class="bar"></div></div>

    <div class="toast-stack" aria-live="polite">
      @for (t of ui.toasts(); track t.id) {
        <div class="toast-item" [class]="'toast-item toast-' + t.kind" (click)="ui.dismiss(t.id)">
          {{ t.text }}
        </div>
      }
    </div>

    @if (showTop()) {
      <button class="to-top" type="button" title="Lên đầu trang" (click)="toTop()">↑</button>
    }
  `,
})
export class UiChromeComponent {
  readonly ui = inject(UiStateService);
  readonly showTop = signal(false);

  constructor() {
    inject(Router)
      .events.pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(e => {
        if (e instanceof NavigationStart) this.ui.setNavigating(true);
        if (e instanceof NavigationEnd || e instanceof NavigationCancel || e instanceof NavigationError) {
          this.ui.setNavigating(false);
        }
      });
  }

  @HostListener('window:scroll')
  onScroll() {
    this.showTop.set(window.scrollY > 600);
  }

  toTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}
