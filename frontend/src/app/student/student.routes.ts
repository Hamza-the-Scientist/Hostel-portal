// student/student.routes.ts
import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { catchError, map, of } from 'rxjs';
import { ResidencyService } from './residency.service';

export const residentOnlyGuard: CanActivateFn = () => {
  const residencyService = inject(ResidencyService);
  const router = inject(Router);
  const snack = inject(MatSnackBar);

  return residencyService.getResidencyStatus().pipe(
    map((res) => {
      if (res?.isExistingResident) {
        return true;
      }
      snack.open('Available after you become a hostel resident.', 'OK', { duration: 3500 });
      return router.createUrlTree(['/student/dashboard']);
    }),
    catchError(() => {
      snack.open('Available after you become a hostel resident.', 'OK', { duration: 3500 });
      return of(router.createUrlTree(['/student/dashboard']));
    })
  );
};

export const STUDENT_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./layout/layout.component').then((m) => m.LayoutComponent),
    children: [
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./dashboard/dashboard.component').then((m) => m.DashboardComponent),
      },
      {
        path: 'profile',
        loadComponent: () =>
          import('./profile/profile.component').then((m) => m.ProfileComponent),
      },
      {
        path: 'apply',
        loadComponent: () =>
          import('./application-wizard/application-wizard.component').then(
            (m) => m.ApplicationWizardComponent
          ),
      },
      {
        path: 'hostel',
        loadComponent: () =>
          import('./views/hostel-view.component').then((m) => m.HostelViewComponent),
      },
      {
        path: 'room-change',
        canActivate: [residentOnlyGuard],
        loadComponent: () =>
          import('./room-change/room-change.component').then((m) => m.RoomChangeComponent),
      },
      {
        path: 'merit-result',
        redirectTo: 'dashboard',
        pathMatch: 'full',
      },
      {
        path: 'challans',
        loadComponent: () =>
          import('./views/challans-view.component').then((m) => m.ChallansViewComponent),
      },
      {
        path: 'notifications',
        loadComponent: () =>
          import('./views/notifications-view.component').then((m) => m.NotificationsViewComponent),
      },
      {
        path: 'complaints',
        canActivate: [residentOnlyGuard],
        loadComponent: () =>
          import('./views/complaints-view.component').then((m) => m.ComplaintsViewComponent),
      },
      {
        path: 'feedback',
        loadComponent: () =>
          import('./views/feedback-view.component').then((m) => m.FeedbackViewComponent),
      },
      {
        path: 'settings',
        loadComponent: () =>
          import('./views/settings-view.component').then((m) => m.SettingsViewComponent),
      },
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
    ],
  },
];
