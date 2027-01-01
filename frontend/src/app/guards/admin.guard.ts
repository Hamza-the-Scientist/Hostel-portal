import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { ToastService } from '../core/toast.service';

export const adminGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const toast = inject(ToastService);

  if (!auth.isLoggedIn()) {
    return router.createUrlTree(['/auth/admin-login'], {
      queryParams: state.url ? { returnUrl: state.url } : undefined,
    });
  }

  const role = auth.userRole();
  if (role === 'Admin' || role === 'SuperAdmin') {
    return true;
  }

  toast.warning('You do not have permission to access the Admin Portal.');
  return router.createUrlTree(['/student/dashboard']);
};
