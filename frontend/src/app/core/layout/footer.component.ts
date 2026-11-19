import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ThemeService } from '../../features/extras/theme.service';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-layout-footer',
  templateUrl: './footer.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink],
})
export class FooterComponent {
  today: number = Date.now();
  readonly theme = inject(ThemeService);
}
