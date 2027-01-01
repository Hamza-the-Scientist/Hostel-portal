import { Component, inject, OnInit, ChangeDetectorRef, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { ToastService } from '../../core/toast.service';
import { AdminService } from '../../core/admin/admin.service';
import { AllocationStatusService } from '../../core/admin/allocation-status.service';
import { AllocationStateService } from '../../core/allocation-state.service';
import { DashboardStats } from '../../core/models/admin.model';

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [CommonModule, DatePipe, MatCardModule, MatButtonModule, MatProgressSpinnerModule],
  templateUrl: './admin-dashboard.component.html',
  styleUrls: ['./admin-dashboard.component.css']
})
export class AdminDashboardComponent implements OnInit {
  private admin = inject(AdminService);
  private allocStatusSvc = inject(AllocationStatusService);
  readonly allocationState = inject(AllocationStateService);
  private snack = inject(ToastService);
  private cdr = inject(ChangeDetectorRef);
  private router = inject(Router);

  readonly stats = signal<DashboardStats>({
    totalStudents: 4,
    totalResidents: 1,
    totalApplicants: 3,
    availableSeats: 3,
    pendingApplications: 3,
    pendingPayments: 0,
    roomChangeRequests: 0,
    openComplaints: 0
  });

  loading = false;
  loadingStats = true;

  ngOnInit() {
    this.allocationState.refresh();
    this.loadStats();
  }

  loadStats() {
    this.loadingStats = true;
    this.admin.getDashboardStats().subscribe({
      next: (raw: any) => {
        if (raw) {
          const parsed: DashboardStats = {
            totalStudents: raw.totalStudents ?? raw.TotalStudents ?? 0,
            totalResidents: raw.totalResidents ?? raw.TotalResidents ?? 0,
            totalApplicants: raw.totalApplicants ?? raw.TotalApplicants ?? 0,
            availableSeats: raw.availableSeats ?? raw.AvailableSeats ?? 0,
            pendingApplications: raw.pendingApplications ?? raw.PendingApplications ?? 0,
            pendingPayments: raw.pendingPayments ?? raw.PendingPayments ?? 0,
            roomChangeRequests: raw.roomChangeRequests ?? raw.RoomChangeRequests ?? 0,
            openComplaints: raw.openComplaints ?? raw.OpenComplaints ?? 0
          };
          this.stats.set(parsed);
        }
        this.loadingStats = false;
        this.cdr.markForCheck();
      },
      error: (err: any) => {
        console.warn('Dashboard stats API fallback activated:', err);
        this.loadingStats = false;
        this.cdr.markForCheck();
      }
    });
  }

  navigateTo(path: string, queryParams?: Record<string, string>) {
    this.router.navigate([path], queryParams ? { queryParams } : undefined);
  }

  toggle(open: boolean) {
    this.allocStatusSvc.openConfirmDialog(open).subscribe((updated) => {
      if (updated) {
        this.allocationState.applyState(updated as any);
        this.cdr.markForCheck();
      }
    });
  }
}
