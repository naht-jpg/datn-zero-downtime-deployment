import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface AdminOverview {
  users: number;
  admins: number;
  locked: number;
  newUsers7d: number;
  articles: number;
  comments: number;
  openReports: number;
  views24h: number;
  bookmarks: number;
  notifications: number;
  images?: number; // v3.1.0
  imagesBytes?: number; // v3.1.0
  days: { date: string; articles: number; comments: number }[];
}
export interface AdminUser {
  id: number;
  username: string;
  email: string;
  image: string | null;
  role: 'admin' | 'user';
  isLocked: boolean;
  createdAt: string;
  articlesCount: number;
  commentsCount: number;
  followersCount: number;
}
export interface AdminArticle {
  slug: string;
  title: string;
  createdAt: string;
  author: string;
  commentsCount: number;
  favoritesCount: number;
  viewsCount: number;
  reportsCount: number;
}
export interface AdminComment {
  id: number;
  body: string;
  createdAt: string;
  author: string;
  article: { slug: string; title: string };
  reportsCount: number;
}

const params = (q: string, offset: number, extra: Record<string, string> = {}) => ({ q, offset, limit: 20, ...extra });

/** API khu vực quản trị /api/admin/* (backend trả 403 nếu không phải quản trị viên). */
@Injectable({ providedIn: 'root' })
export class AdminApiService {
  private http = inject(HttpClient);

  overview(): Observable<{ overview: AdminOverview }> {
    return this.http.get<{ overview: AdminOverview }>('/admin/overview');
  }
  users(q: string, role: string, offset: number): Observable<{ users: AdminUser[]; usersCount: number }> {
    return this.http.get<any>('/admin/users', { params: params(q, offset, { role }) });
  }
  updateUser(id: number, user: { role?: string; isLocked?: boolean }) {
    return this.http.put<{ user: AdminUser }>(`/admin/users/${id}`, { user });
  }
  articles(q: string, offset: number): Observable<{ articles: AdminArticle[]; articlesCount: number }> {
    return this.http.get<any>('/admin/articles', { params: params(q, offset) });
  }
  deleteArticle(slug: string) {
    return this.http.delete(`/admin/articles/${encodeURIComponent(slug)}`);
  }
  comments(q: string, offset: number): Observable<{ comments: AdminComment[]; commentsCount: number }> {
    return this.http.get<any>('/admin/comments', { params: params(q, offset) });
  }
  deleteComment(id: number) {
    return this.http.delete(`/admin/comments/${id}`);
  }
}

/** Lấy thông báo lỗi dễ đọc từ phản hồi của backend. */
export function errorText(e: any): string {
  if (e?.status === 403) return 'Bạn không có quyền thực hiện thao tác này.';
  if (e?.status === 404) return 'Không tìm thấy, hoặc máy chủ chưa có tính năng quản trị (cần backend v3.0.0).';
  const errs = e?.error?.errors || e?.errors;
  if (errs) return Object.entries(errs).map(([k, v]) => `${k}: ${(v as string[]).join(', ')}`).join('; ');
  return 'Thao tác không thành công, vui lòng thử lại.';
}
