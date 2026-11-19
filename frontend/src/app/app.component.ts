import { ChangeDetectionStrategy, Component } from '@angular/core';
import { HeaderComponent } from './core/layout/header.component';
import { RouterOutlet } from '@angular/router';
import { FooterComponent } from './core/layout/footer.component';
import { ServerBadgeComponent } from './core/layout/server-badge.component';
import { UiChromeComponent } from './core/ui/ui-chrome.component';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  imports: [HeaderComponent, RouterOutlet, FooterComponent, ServerBadgeComponent, UiChromeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {}
