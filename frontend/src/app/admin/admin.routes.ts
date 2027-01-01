// src/app/admin/admin.routes.ts
import { Routes } from '@angular/router';
import { AdminLayoutComponent } from './layout/admin-layout.component';
import { AdminDashboardComponent } from './dashboard/admin-dashboard.component';
import { HostelListComponent } from './hostels/hostel-list.component';
import { RoomListComponent } from './rooms/room-list.component';
import { EligibilityComponent } from './eligibility/eligibility.component';
import { SeatDistributionComponent } from './seat-distribution/seat-distribution.component';
import { StudentManagementComponent } from './students/student-management.component';
import { ResidentManagementComponent } from './residents/resident-management.component';
import { AdminApplicationViewComponent } from './applications/admin-application-view.component';
import { AdminMeritAllocationComponent } from './merit/admin-merit-allocation.component';
import { AdminSettingsComponent } from './settings/admin-settings.component';
import { AdminPaymentsComponent } from './payments/admin-payments.component';
import { AdminRoomChangesComponent } from './room-changes/admin-room-changes.component';
import { AdminComplaintsComponent } from './complaints/admin-complaints.component';
import { AdminFeedbackComponent } from './feedback/admin-feedback.component';

export const ADMIN_ROUTES: Routes = [
  {
    path: '',
    component: AdminLayoutComponent,
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      { path: 'dashboard', component: AdminDashboardComponent },
      { path: 'hostels', component: HostelListComponent },
      { path: 'rooms', component: RoomListComponent },
      { path: 'eligibility', component: EligibilityComponent },
      { path: 'seat-distribution', component: SeatDistributionComponent },
      { path: 'students', component: StudentManagementComponent },
      { path: 'residents', component: ResidentManagementComponent },
      { path: 'applications', component: AdminApplicationViewComponent },
      { path: 'merit', component: AdminMeritAllocationComponent },
      { path: 'payments', component: AdminPaymentsComponent },
      { path: 'room-changes', component: AdminRoomChangesComponent },
      { path: 'complaints', component: AdminComplaintsComponent },
      { path: 'feedback', component: AdminFeedbackComponent },
      {
        path: 'settings',
        component: AdminSettingsComponent,
        canDeactivate: [(comp: AdminSettingsComponent) => comp.canDeactivate()]
      }
    ]
  }
];
