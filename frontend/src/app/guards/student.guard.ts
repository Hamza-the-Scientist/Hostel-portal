import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { ToastService } from '../core/toast.service';

export const studentGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const toast = inject(ToastService);

  if (!auth.isLoggedIn()) {
    return router.createUrlTree(['/auth/student-login'], {
      queryParams: state.url ? { returnUrl: state.url } : undefined,
    });
  }

  const role = auth.userRole();
  if (role === 'Student') {
    return true;
  }

  toast.warning('Admin accounts must use the Admin Portal.');
  return router.createUrlTree(['/admin/dashboard']);
};
