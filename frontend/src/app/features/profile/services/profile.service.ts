import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { map, shareReplay } from 'rxjs/operators';
import { Profile, ProfileStats } from '../models/profile.model';
import { HttpClient } from '@angular/common/http';

/**
 * ProfileService - Fetches public profile data for any user by username.
 *
 * Note: This is different from UserService which uses GET /user:
 * - GET /profiles/:username → Public profile for any user (this service)
 * - GET /user → Current authenticated user's own data (UserService)
 */
@Injectable({ providedIn: 'root' })
export class ProfileService {
  constructor(private readonly http: HttpClient) {}

  get(username: string): Observable<Profile> {
    return this.http.get<{ profile: Profile }>('/profiles/' + encodeURIComponent(username)).pipe(
      map((data: { profile: Profile }) => data.profile),
      shareReplay(1),
    );
  }

  follow(username: string): Observable<Profile> {
    return this.http
      .post<{ profile: Profile }>('/profiles/' + encodeURIComponent(username) + '/follow', {})
      .pipe(map((data: { profile: Profile }) => data.profile));
  }

  unfollow(username: string): Observable<Profile> {
    return this.http
      .delete<{ profile: Profile }>('/profiles/' + encodeURIComponent(username) + '/follow')
      .pipe(map((data: { profile: Profile }) => data.profile));
  }

  /** v3.1.0; backend cũ trả 404 thì trang cá nhân ẩn số liệu và các tab mới. */
  stats(username: string): Observable<ProfileStats> {
    return this.http
      .get<{ stats: ProfileStats }>('/profiles/' + encodeURIComponent(username) + '/stats')
      .pipe(map(r => r.stats));
  }

  /** v3.1.0: người theo dõi (followers) hoặc đang theo dõi (following). */
  follows(
    username: string,
    kind: 'followers' | 'following',
    offset: number,
    limit: number,
  ): Observable<{ profiles: Profile[]; profilesCount: number }> {
    return this.http.get<{ profiles: Profile[]; profilesCount: number }>(
      '/profiles/' + encodeURIComponent(username) + '/' + kind,
      { params: { offset, limit } },
    );
  }
}
