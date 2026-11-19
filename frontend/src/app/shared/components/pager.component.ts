import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/**
 * Phân trang gọn một dòng: ‹ 1 … 29 30 31 … 199 ›  kèm "Trang x / y".
 * Luôn hiện trang đầu, trang cuối, trang hiện tại ±1; gần đầu/cuối thì hiện thêm cho đủ 7 ô.
 * Không hiện gì khi chỉ có 1 trang.
 */
@Component({
  selector: 'app-pager',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (total() > 1) {
      <nav class="pager" aria-label="Phân trang">
        <ul class="pagination">
          <li class="page-item" [class.disabled]="page() <= 1">
            <button type="button" class="page-link" (click)="go(page() - 1)" [disabled]="page() <= 1" aria-label="Trang trước">‹</button>
          </li>
          @for (p of pages(); track $index) {
            @if (p === 0) {
              <li class="page-item disabled"><span class="page-link" aria-hidden="true">…</span></li>
            } @else {
              <li class="page-item" [class.active]="p === page()">
                <button type="button" class="page-link" (click)="go(p)" [attr.aria-current]="p === page() ? 'page' : null">{{ p }}</button>
              </li>
            }
          }
          <li class="page-item" [class.disabled]="page() >= total()">
            <button type="button" class="page-link" (click)="go(page() + 1)" [disabled]="page() >= total()" aria-label="Trang sau">›</button>
          </li>
        </ul>
        <span class="pager-info">Trang {{ page() }} / {{ total() }}</span>
      </nav>
    }
  `,
})
export class PagerComponent {
  readonly page = input.required<number>();
  readonly total = input.required<number>();
  readonly pageChange = output<number>();

  /** Các số trang cần hiện; 0 nghĩa là dấu "…". */
  readonly pages = computed(() => pageWindow(this.page(), this.total()));

  go(p: number): void {
    if (p >= 1 && p <= this.total() && p !== this.page()) this.pageChange.emit(p);
  }
}

export function pageWindow(cur: number, total: number): number[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  let middle: number[];
  if (cur <= 4) middle = [2, 3, 4, 5];
  else if (cur >= total - 3) middle = [total - 4, total - 3, total - 2, total - 1];
  else middle = [cur - 1, cur, cur + 1];
  const out = [1];
  if (middle[0] > 2) out.push(0);
  out.push(...middle);
  if (middle[middle.length - 1] < total - 1) out.push(0);
  out.push(total);
  return out;
}
