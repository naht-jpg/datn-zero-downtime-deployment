import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { throwError } from 'rxjs';
import { catchError, finalize } from 'rxjs/operators';
import { UiStateService } from './ui-state.service';

// Các request chạy ngầm định kỳ: không hiện thanh tiến trình, không báo lỗi
const BACKGROUND = ['/notifications/unread-count', '/articles/feed?limit=1'];

/**
 * - Hiện thanh tiến trình mỏng trên cùng khi có request đang chạy.
 * - Khi máy chủ không phản hồi hoặc trả 5xx, hiện thông báo dễ hiểu cho người dùng
 *   (đây chính là thứ người dùng thấy khi hệ thống triển khai không có cơ chế không gián đoạn).
 */
export const uiInterceptor: HttpInterceptorFn = (req, next) => {
  const ui = inject(UiStateService);
  const background = BACKGROUND.some(p => req.urlWithParams.includes(p));
  if (!background) ui.requestStarted();
  return next(req).pipe(
    catchError((err: HttpErrorResponse) => {
      if (!background && (err.status === 0 || err.status >= 500)) {
        ui.toast(
          req.method === 'GET'
            ? 'Máy chủ tạm thời không phản hồi, vui lòng tải lại sau giây lát.'
            : 'Máy chủ đang gián đoạn, thao tác của bạn CHƯA được lưu. Vui lòng thử lại.',
          'error',
          5000,
        );
      }
      return throwError(() => err);
    }),
    finalize(() => {
      if (!background) ui.requestEnded();
    }),
  );
};
