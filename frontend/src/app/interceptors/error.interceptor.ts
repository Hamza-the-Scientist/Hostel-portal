// ============================================================
// interceptors/error.interceptor.ts — Global HTTP error handler
// ============================================================
import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';

const AUTH_PUBLIC_ENDPOINTS = [
  '/api/auth/student-login',
  '/api/auth/admin-login',
  '/api/auth/register',
  '/api/auth/student-register',
];

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);

  const isAuthEndpoint = AUTH_PUBLIC_ENDPOINTS.some((ep) => req.url.includes(ep));

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      if (isAuthEndpoint) {
        return throwError(() => error);
      }

      switch (error.status) {
        case 401:
          localStorage.removeItem('access_token');
          localStorage.removeItem('current_user');
          localStorage.removeItem('user_role');
          if (router.url.includes('/admin')) {
            router.navigate(['/auth/admin-login']);
          } else {
            router.navigate(['/auth/student-login']);
          }
          break;
        case 403:
          if (error.error?.code !== 'NOT_RESIDENT' && error.error?.code !== 'NOT_ELIGIBLE') {
            router.navigate(['/']);
          }
          break;
        case 500:
          console.error('Server error:', error.message);
          break;
      }
      return throwError(() => error);
    })
  );
};
