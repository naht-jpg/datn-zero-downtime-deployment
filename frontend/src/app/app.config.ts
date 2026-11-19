import { ApplicationConfig, inject, provideAppInitializer, provideZonelessChangeDetection } from '@angular/core';
import {
  PreloadAllModules,
  provideRouter,
  withInMemoryScrolling,
  withPreloading,
  withViewTransitions,
} from '@angular/router';
import { uiInterceptor } from './core/ui/ui.interceptor';

import { routes } from './app.routes';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { JwtService } from './core/auth/services/jwt.service';
import { UserService, AuthState } from './core/auth/services/user.service';
import { apiInterceptor } from './core/interceptors/api.interceptor';
import { tokenInterceptor } from './core/interceptors/token.interceptor';
import { errorInterceptor } from './core/interceptors/error.interceptor';
import { EMPTY } from 'rxjs';
import { User } from './core/auth/user.model';

/**
 * Debug interface for testing - exposes app state in a framework-agnostic way.
 * Tests can use this instead of directly accessing localStorage or internal state.
 */
export interface ConduitDebug {
  getToken: () => string | null;
  getAuthState: () => AuthState;
  getCurrentUser: () => User | null;
}

declare global {
  interface Window {
    __conduit_debug__?: ConduitDebug;
  }
}

/**
 * Sets up the debug interface on window.__conduit_debug__
 */
function setupDebugInterface(jwtService: JwtService, userService: UserService): void {
  let currentAuthState: AuthState = 'loading';
  let currentUser: User | null = null;

  userService.authState.subscribe(state => (currentAuthState = state));
  userService.currentUser.subscribe(user => (currentUser = user));

  window.__conduit_debug__ = {
    getToken: () => jwtService.getToken(),
    getAuthState: () => currentAuthState,
    getCurrentUser: () => currentUser,
  };
}

/**
 * App initializer: checks auth state at startup.
 *
 * - No token → purgeAuth() to exit 'loading' state → 'unauthenticated'
 * - Token exists → getCurrentUser() to validate it:
 *     - Success → 'authenticated'
 *     - 4XX → 'unauthenticated' (invalid token, cleared)
 *     - 5XX → 'unavailable' (server down, token kept, auto-retry)
 */
export function initAuth(jwtService: JwtService, userService: UserService) {
  return () => {
    setupDebugInterface(jwtService, userService);

    if (jwtService.getToken()) {
      // Không chặn hiển thị ứng dụng để chờ /api/user: trang hiện ngay, phần đăng nhập cập nhật sau.
      // Khi máy chủ chậm hoặc đang gián đoạn, người dùng vẫn thấy giao diện thay vì màn hình trắng.
      userService.getCurrentUser().subscribe();
      return EMPTY;
    } else {
      userService.purgeAuth();
      return EMPTY;
    }
  };
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideZonelessChangeDetection(),
    provideRouter(
      routes,
      // chuyển trang có hiệu ứng mờ dần (View Transitions API), giữ vị trí cuộn khi bấm Quay lại,
      // tải trước các trang lazy ngay sau khi trang đầu hiện ra để lần bấm sau mở tức thì
      withViewTransitions({ skipInitialTransition: true }),
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' }),
      withPreloading(PreloadAllModules),
    ),
    provideHttpClient(withInterceptors([uiInterceptor, apiInterceptor, tokenInterceptor, errorInterceptor])),
    provideAppInitializer(() => {
      const initializerFn = initAuth(inject(JwtService), inject(UserService));
      return initializerFn();
    }),
  ],
};
