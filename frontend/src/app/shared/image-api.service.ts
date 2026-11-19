import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpEvent } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface UploadedImage {
  id: number;
  url: string;
  mime: string;
  size: number;
}

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export const IMAGE_MAX_BYTES = 2 * 1024 * 1024;

/** Kiểm tra loại và dung lượng ảnh ngay ở trình duyệt; trả về thông báo lỗi hoặc null. */
export function checkImageFile(file: File | null | undefined): string | null {
  if (!file) return 'Chưa chọn ảnh.';
  if (!IMAGE_TYPES.includes(file.type)) return 'Chỉ nhận ảnh JPEG, PNG, WebP hoặc GIF.';
  if (file.size > IMAGE_MAX_BYTES) return 'Ảnh quá lớn, tối đa 2 MB.';
  return null;
}

/** Dung lượng dễ đọc kiểu Việt Nam: 12,4 MB. */
export function formatBytes(n: number): string {
  if (!n) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  const v = n / Math.pow(1024, i);
  return `${v.toLocaleString('vi-VN', { maximumFractionDigits: i === 0 ? 0 : 1 })} ${units[i]}`;
}

/** API hình ảnh v3.1.0 (/api/images). Backend cũ trả 404, nơi gọi tự chuyển về ô nhập đường dẫn ảnh. */
@Injectable({ providedIn: 'root' })
export class ImageApiService {
  private http = inject(HttpClient);

  /** Gửi nội dung ảnh thô (Content-Type theo loại file), kèm sự kiện tiến trình tải lên. */
  upload(file: File): Observable<HttpEvent<{ image: UploadedImage }>> {
    return this.http.post<{ image: UploadedImage }>('/images', file, {
      headers: { 'Content-Type': file.type },
      reportProgress: true,
      observe: 'events',
    });
  }

  delete(id: number) {
    return this.http.delete<void>(`/images/${id}`);
  }
}
