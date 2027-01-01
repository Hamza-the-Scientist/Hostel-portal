// ============================================================
// interceptors/error.interceptor.ts — Global HTTP error handler
// ============================================================
import { HttpInterceptorFn, HttpErrorResponse, HttpContextToken } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { ToastService } from '../core/toast.service';

export const SILENT_HTTP_ERROR = new HttpContextToken<boolean>(() => false);

const AUTH_PUBLIC_ENDPOINTS = [
  '/api/auth/student-login',
  '/api/auth/admin-login',
  '/api/auth/register',
  '/api/auth/student-register',
];

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  const auth = inject(AuthService);
  const toast = inject(ToastService);

  const isAuthEndpoint = AUTH_PUBLIC_ENDPOINTS.some((ep) => req.url.includes(ep));
  const isSilent = req.context.get(SILENT_HTTP_ERROR);

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      if (isAuthEndpoint || isSilent) {
        return throwError(() => error);
      }

      if (error.status === 401) {
        auth.handleSessionExpired(router.url);
      } else if (error.status === 403) {
        const code = error.error?.code;
        if (code !== 'NOT_RESIDENT' && code !== 'NOT_ELIGIBLE' && code !== 'NOT_ROOMMATE') {
          toast.error(error.error?.message || 'You do not have permission to access this resource.');
        }
      } else if (error.status >= 500) {
        console.error('Server error:', error.message);
      }

      return throwError(() => error);
    })
  );
};
