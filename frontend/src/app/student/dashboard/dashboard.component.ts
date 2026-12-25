// student/dashboard/dashboard.component.ts
import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CommonModule, DecimalPipe } from '@angular/common';
import { forkJoin, of, catchError } from 'rxjs';
import { ResidencyService, StudentResidencyDto } from '../residency.service';
import { ApplicationWorkflowService, ApplicationDto } from '../application-workflow.service';
import { StudentProfileDto, StudentProfileService } from '../student-profile.service';
import { AuthService } from '../../core/auth.service';
import { ResidentDashboardComponent } from './resident-dashboard/resident-dashboard.component';
import { StudentAvatarComponent } from '../../shared/student-avatar/student-avatar.component';
import { JourneyStepperComponent } from '../../shared/journey-stepper/journey-stepper.component';
import { StudentJourneyService } from '../student-journey.service';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, ResidentDashboardComponent, StudentAvatarComponent, JourneyStepperComponent],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css',
})
export class DashboardComponent implements OnInit {
  private residencyService = inject(ResidencyService);
  private applicationService = inject(ApplicationWorkflowService);
  private profileService = inject(StudentProfileService);
  private authService = inject(AuthService);
  readonly journeyService = inject(StudentJourneyService);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  readonly residency = signal<StudentResidencyDto | null>(null);
  readonly application = signal<ApplicationDto | null>(null);
  readonly studentProfile = signal<StudentProfileDto | null>(null);

  // Time aware greeting
  readonly greetingTime = computed(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good Morning';
    if (hour < 17) return 'Good Afternoon';
    return 'Good Evening';
  });

  readonly studentName = computed(() => {
    const user = this.authService.currentUser();
    if (user?.firstName) {
      return `${user.firstName} ${user.lastName || ''}`.trim();
    }
    return 'Student';
  });

  // Card 1: Application Status
  readonly cardAppStatus = computed(() => {
    const res = this.residency();
    const app = this.application();
    const j = this.journeyService.journey();

    if (res?.isExistingResident) {
      return {
        title: 'Application Status',
        value: 'Active Resident',
        sub: `Hostel: ${res.hostelName}`,
        badgeClass: 'badge-success'
      };
    }

    if (j?.application?.allocation?.hostelName) {
      return {
        title: 'Application Status',
        value: j.statusLabel || 'Room Allocated',
        sub: j.application.allocation.hostelName,
        badgeClass: 'badge-success'
      };
    }

    if (j?.statusLabel && j.application) {
      return {
        title: 'Application Status',
        value: j.statusLabel,
        sub: j.application.submittedAt ? `Submitted on ${new Date(j.application.submittedAt).toLocaleDateString()}` : 'In progress',
        badgeClass: 'badge-info'
      };
    }

    if (app?.displayStatus || app?.status) {
      return {
        title: 'Application Status',
        value: app.displayStatus || app.status,
        sub: app.submittedAt ? `Submitted on ${new Date(app.submittedAt).toLocaleDateString()}` : 'In progress',
        badgeClass: 'badge-info'
      };
    }

    return {
      title: 'Application Status',
      value: 'Not Applied',
      sub: 'Start application below',
      badgeClass: 'badge-warning'
    };
  });

  // Card 2: Current Hostel
  readonly cardHostel = computed(() => {
    const res = this.residency();
    const j = this.journeyService.journey();

    if (res?.isExistingResident) {
      return {
        title: 'Current Hostel',
        value: res.hostelName || 'Assigned',
        sub: res.blockName ? `${res.blockName}` : 'Main Campus'
      };
    }

    if (j?.application?.allocation?.hostelName) {
      return {
        title: 'Allocated Hostel',
        value: j.application.allocation.hostelName,
        sub: 'System-allotted by merit & quota'
      };
    }

    return {
      title: 'Current Hostel',
      value: 'None Assigned',
      sub: 'Allotted automatically after merit'
    };
  });

  // Card 3: Current Room
  readonly cardRoom = computed(() => {
    const res = this.residency();
    const j = this.journeyService.journey();

    if (res?.isExistingResident) {
      return {
        title: 'Current Room',
        value: `Room ${res.roomNumber}`,
        sub: `${res.bedLabel}`
      };
    }

    if (j?.application?.allocation?.roomNumber) {
      return {
        title: 'Allocated Room',
        value: `Room ${j.application.allocation.roomNumber}`,
        sub: j.application.allocation.bedLabel || 'Bed assigned'
      };
    }

    return {
      title: 'Current Room',
      value: 'Unassigned',
      sub: 'Awaiting allocation'
    };
  });

  // Card 4: CPN (Verified Record Only)
  readonly cardMerit = computed(() => {
    const prof = this.studentProfile();
    const cpn = prof?.verifiedInfo?.cpn;

    if (cpn !== null && cpn !== undefined) {
      return {
        title: 'CPN',
        value: Number(cpn).toFixed(2),
        sub: 'Verified University Record'
      };
    }

    return {
      title: 'CPN',
      value: '—',
      sub: 'Verified University Record'
    };
  });

  readonly applicationSteps = [
    { title: 'Verify Identity', desc: 'Confirm your university registration and CNIC details.' },
    { title: 'Complete SUH-1 Profile', desc: 'Fill in your form and upload required documents.' },
    { title: 'Submit Application', desc: 'Submit once; hostels are allotted automatically by merit & quota.' },
    { title: 'Pay Processing Fee', desc: 'Download and pay the Rs. 100 processing fee challan.' },
    { title: 'Merit & Allotment', desc: 'Top eligible candidates are allotted rooms automatically.' },
  ];

  ngOnInit(): void {
    this.loadAllData();
  }

  loadAllData(): void {
    this.loading.set(true);
    this.error.set(null);

    forkJoin({
      residency: this.residencyService.getResidencyStatus().pipe(catchError(() => of(null))),
      application: this.applicationService.getActiveApplication().pipe(catchError(() => of(null))),
      profile: this.profileService.getProfile().pipe(catchError(() => of(null)))
    }).subscribe({
      next: ({ residency, application, profile }) => {
        if (residency) this.residency.set(residency);
        if (application) this.application.set(application);
        if (profile) this.studentProfile.set(profile);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set('Could not load dashboard data. Please try again.');
        this.loading.set(false);
      }
    });
  }

  reload(): void {
    this.loadAllData();
  }

  onResidencyChange(updated: StudentResidencyDto): void {
    this.residency.set(updated);
  }
}
