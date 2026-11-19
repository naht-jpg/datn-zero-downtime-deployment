import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Article } from '../article/models/article.model';

export interface AppNotification {
  id: number;
  type: 'comment' | 'favorite' | 'follow' | string;
  createdAt: string;
  read: boolean;
  actor: { username: string; image: string | null };
  article: { slug: string; title: string } | null;
}

export interface AppReport {
  id: number;
  reason: string;
  detail: string | null;
  status: string;
  createdAt: string;
  reporter: { username: string };
  article: { slug: string; title: string; author: { username: string } } | null;
  comment: { id: number; body: string; author: { username: string } } | null;
}

export const REPORT_REASONS: Record<string, string> = {
  spam: 'Spam, quảng cáo',
  xuc_pham: 'Xúc phạm, quấy rối',
  sai_su_that: 'Thông tin sai sự thật',
  ban_quyen: 'Vi phạm bản quyền',
  khac: 'Lý do khác',
};

/** API các tính năng mới của backend v3.0.0. Trên v2 các API này trả 404, giao diện tự ẩn tính năng tương ứng. */
@Injectable({ providedIn: 'root' })
export class SocialApiService {
  private http = inject(HttpClient);

  unreadCount(): Observable<{ unreadCount: number }> {
    return this.http.get<{ unreadCount: number }>('/notifications/unread-count');
  }
  notifications(offset = 0, limit = 30): Observable<{ notifications: AppNotification[]; unreadCount: number }> {
    return this.http.get<{ notifications: AppNotification[]; unreadCount: number }>('/notifications', {
      params: { offset, limit },
    });
  }
  markAllRead() {
    return this.http.post<{ updated: number }>('/notifications/read', {});
  }
  markRead(id: number) {
    return this.http.post<{ updated: number }>(`/notifications/${id}/read`, {});
  }
  trending(period: string, limit = 10): Observable<{ period: string; articles: Article[] }> {
    return this.http.get<{ period: string; articles: Article[] }>('/articles/trending', { params: { period, limit } });
  }
  stats(): Observable<{ stats: { users: number; articles: number; comments: number; views24h: number; bookmarks: number } }> {
    return this.http.get<any>('/stats');
  }
  bookmarks(): Observable<{ bookmarks: { savedAt: string; article: Article }[]; bookmarksCount: number }> {
    return this.http.get<any>('/bookmarks', { params: { limit: 100 } });
  }
  bookmark(slug: string, on: boolean) {
    return on ? this.http.post(`/articles/${slug}/bookmark`, {}) : this.http.delete(`/articles/${slug}/bookmark`);
  }
  report(body: { reason: string; detail?: string; articleSlug?: string; commentId?: number | string }) {
    return this.http.post<{ report: { id: number } }>('/reports', { report: body });
  }
  reports(status: string): Observable<{ reports: AppReport[]; reportsCount: number }> {
    return this.http.get<any>('/reports', { params: { status, limit: 100 } });
  }
  resolve(id: number, status: 'resolved' | 'dismissed', removeContent = false) {
    return this.http.put(`/reports/${id}`, { report: { status, removeContent } });
  }
}
