import { Component, inject, Inject, OnInit, signal, computed } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { ReactiveFormsModule, FormsModule, FormControl } from '@angular/forms';
import { MatTableModule } from '@angular/material/table';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialog, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { finalize } from 'rxjs/operators';
import { AdminService } from '../../core/admin/admin.service';
import { ApplicationDetailDto } from '../../core/models/admin.model';
import { StudentAvatarComponent } from '../../shared/student-avatar/student-avatar.component';
import { StudentDetailsDialogComponent } from '../shared/student-details/student-details.component';

interface ApplicationViewDto {
  id: number;
  studentId?: number;
  cnic: string;
  name: string;
  rollNo: string;
  department: string;
  province: string;
  district: string;
  batch: string;
  status: string;
  hasPhoto?: boolean;
  photoVersion?: number | null;
}

@Component({
  selector: 'app-admin-application-detail-dialog',
  standalone: true,
  imports: [CommonModule, DatePipe, FormsModule, MatIconModule, MatButtonModule, MatDialogModule, StudentAvatarComponent],
  template: `
    <div class="app-dialog">
      <div class="dialog-header">
        <div style="display:flex; justify-content:center; margin-bottom:0.45rem;">
          <app-student-avatar
            [studentId]="detail()?.student?.studentId || data.studentId"
            [name]="detail()?.student?.name || data.name"
            [hasPhoto]="data.hasPhoto"
            [photoVersion]="data.photoVersion"
            [size]="54"
          ></app-student-avatar>
        </div>
        <h2>Application #{{ data.id }} Details</h2>
        <p class="header-subtitle">{{ detail()?.student?.name || data.name }} • {{ detail()?.student?.rollNumber || data.rollNo }}</p>
      </div>

      <div class="dialog-body">
        <div class="loading-bar" *ngIf="loading()">
          <div class="loading-bar-inner"></div>
        </div>

        <ng-container *ngIf="detail() as d">
          <!-- Status & Eligibility Strip -->
          <div class="top-strip">
            <div class="strip-item">
              <span class="strip-label">Current Status</span>
              <span class="status-badge" [ngClass]="getBadgeClass(d.status)">{{ d.status }}</span>
            </div>
            <div class="strip-item">
              <span class="strip-label">Processing Fee</span>
              <span class="status-badge"
                [class.badge-success]="d.processingFee.status === 'Verified'"
                [class.badge-warning]="d.processingFee.status === 'Pending' || d.processingFee.status === 'Paid'"
                [class.badge-neutral]="d.processingFee.status === 'Not Paid'">
                {{ d.processingFee.status }} (PKR {{ d.processingFee.amount }})
              </span>
            </div>
            <div class="strip-item">
              <span class="strip-label">Eligibility</span>
              <span class="status-badge"
                [class.badge-success]="d.eligibilityResult === 'Eligible'"
                [class.badge-danger]="d.eligibilityResult === 'Ineligible'"
                [class.badge-neutral]="d.eligibilityResult === 'Pending Review'">
                {{ d.eligibilityResult }}
              </span>
            </div>
          </div>

          <!-- Student Summary -->
          <div class="section-title">Student Summary</div>
          <div class="detail-grid">
            <div class="detail-item"><span class="label">Full Name</span><span class="value">{{ d.student.name }}</span></div>
            <div class="detail-item"><span class="label">CNIC</span><span class="value mono">{{ d.student.cnic }}</span></div>
            <div class="detail-item"><span class="label">Roll Number</span><span class="value">{{ d.student.rollNumber }}</span></div>
            <div class="detail-item"><span class="label">Department / Program</span><span class="value">{{ d.student.department }} ({{ d.student.program }})</span></div>
            <div class="detail-item"><span class="label">Semester / CGPA</span><span class="value">Sem {{ d.student.semester ?? '—' }} • CGPA {{ d.student.cgpa ?? '—' }}</span></div>
            <div class="detail-item"><span class="label">District / Province</span><span class="value">{{ d.student.district }}, {{ d.student.province }}</span></div>
            <div class="detail-item"><span class="label">Contact</span><span class="value">{{ d.student.phoneNumber || '—' }} • {{ d.student.email || '—' }}</span></div>
          </div>

          <!-- Ordered Hostel Preferences -->
          <div class="section-title">Hostel Preferences</div>
          <div class="prefs-list" *ngIf="d.preferences.length > 0; else noPrefsTpl">
            <div class="pref-chip" *ngFor="let p of d.preferences">
              <span class="pref-order">#{{ p.preferenceOrder }}</span>
              <span>{{ p.hostelName }}</span>
            </div>
          </div>
          <ng-template #noPrefsTpl>
            <div class="muted-note">No hostel preferences recorded.</div>
          </ng-template>

          <!-- Admin Actions -->
          <div class="section-title">Admin Actions</div>
          <div class="actions-box">
            <div class="action-buttons">
              <button
                type="button"
                class="btn-act btn-verify"
                *ngIf="canVerifyFee(d)"
                [disabled]="acting()"
                (click)="verifyFee()"
              >
                <mat-icon>verified</mat-icon>
                {{ acting() ? 'Working...' : 'Verify Processing Fee' }}
              </button>

              <button
                type="button"
                class="btn-act btn-eligible"
                *ngIf="canMarkEligibility(d)"
                [disabled]="acting()"
                (click)="setStatus('Eligible')"
              >
                <mat-icon>check_circle</mat-icon>
                Mark Eligible
              </button>

              <button
                type="button"
                class="btn-act btn-ineligible"
                *ngIf="canMarkEligibility(d)"
                [disabled]="acting()"
                (click)="openReasonPrompt('Ineligible')"
              >
                <mat-icon>cancel</mat-icon>
                Mark Ineligible
              </button>

              <button
                type="button"
                class="btn-act btn-reject"
                *ngIf="canReject(d)"
                [disabled]="acting()"
                (click)="openReasonPrompt('Rejected')"
              >
                <mat-icon>block</mat-icon>
                Reject Application
              </button>

              <button
                type="button"
                class="btn-act btn-reopen"
                *ngIf="canReopen(d)"
                [disabled]="acting()"
                (click)="setStatus('In Processing', 'Application reopened for review.')"
              >
                <mat-icon>replay</mat-icon>
                Reopen (In Processing)
              </button>
            </div>

            <!-- Inline Reason / Confirmation Panel -->
            <div class="reason-panel" *ngIf="pendingAction() as pa">
              <div class="reason-panel__title">
                Confirm "{{ pa }}" — Reason Required
              </div>
              <textarea
                rows="2"
                [(ngModel)]="actionReason"
                placeholder="Enter reason for this decision..."
              ></textarea>
              <div class="reason-panel__btns">
                <button type="button" class="btn-cancel-sm" (click)="pendingAction.set(null)" [disabled]="acting()">Cancel</button>
                <button type="button" class="btn-confirm-sm" (click)="confirmReasonAction()" [disabled]="acting()">
                  {{ acting() ? 'Submitting...' : ('Confirm ' + pa) }}
                </button>
              </div>
            </div>

            <!-- Add Admin Remark -->
            <div class="remark-row">
              <input
                type="text"
                [(ngModel)]="remarkText"
                placeholder="Add an admin remark..."
                (keyup.enter)="saveRemark()"
              />
              <button type="button" class="btn-remark" (click)="saveRemark()" [disabled]="acting() || !remarkText.trim()">
                Add Remark
              </button>
            </div>
            <pre class="remarks-box" *ngIf="d.adminRemarks">{{ d.adminRemarks }}</pre>
          </div>

          <!-- Status History Timeline -->
          <div class="section-title">Status History Timeline</div>
          <div class="timeline" *ngIf="d.history.length > 0; else noHistTpl">
            <div class="timeline-item" *ngFor="let h of d.history">
              <div class="timeline-dot"></div>
              <div class="timeline-content">
                <div class="timeline-head">
                  <strong>{{ h.oldStatus || 'New' }} &rarr; {{ h.newStatus }}</strong>
                  <span class="timeline-date">{{ h.createdAt | date:'medium' }}</span>
                </div>
                <div class="timeline-meta">By {{ h.adminName }}</div>
                <div class="timeline-reason" *ngIf="h.reason">{{ h.reason }}</div>
              </div>
            </div>
          </div>
          <ng-template #noHistTpl>
            <div class="muted-note">No status transitions recorded yet.</div>
          </ng-template>
        </ng-container>
      </div>

      <div class="dialog-footer">
        <button
          type="button"
          class="btn-close"
          style="margin-right:auto;"
          *ngIf="detail()?.student?.studentId || data.studentId"
          (click)="openFullProfile()"
        >
          Full Student Details
        </button>
        <button class="btn-close" (click)="close()">Close</button>
      </div>
    </div>
  `,
  styles: [`
    .app-dialog { font-family: 'Inter', 'Segoe UI', sans-serif; }
    .dialog-header {
      background: linear-gradient(135deg, #013828 0%, #015C3A 60%, #017A4A 100%);
      padding: 1.75rem 1.5rem 1.15rem; margin: -24px 0 0; border-radius: 4px 4px 0 0; text-align: center;
    }
    .header-icon {
      display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px;
      border-radius: 12px; background: rgba(212, 175, 55, 0.2); color: #D4AF37; margin-bottom: 0.45rem;
    }
    .dialog-header h2 { margin: 0; color: #FFFFFF; font-size: 1.2rem; font-weight: 700; }
    .header-subtitle { margin: 0.25rem 0 0; color: rgba(255, 255, 255, 0.8); font-size: 0.82rem; }
    .dialog-body { padding: 1.25rem 1.4rem 0.75rem; max-height: 68vh; overflow-y: auto; }
    .loading-bar { width: 100%; height: 3px; background: #e2e8f0; border-radius: 2px; overflow: hidden; margin-bottom: 1rem; }
    .loading-bar-inner { width: 40%; height: 100%; background: linear-gradient(90deg, #015C3A, #D4AF37); animation: loadSlide 1.2s ease-in-out infinite; }
    @keyframes loadSlide { 0% { transform: translateX(-100%); } 100% { transform: translateX(350%); } }
    .top-strip {
      display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.65rem;
      background: #f7fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 0.75rem; margin-bottom: 1rem;
    }
    .strip-item { display: flex; flex-direction: column; gap: 0.25rem; align-items: flex-start; }
    .strip-label { font-size: 0.72rem; font-weight: 600; color: #718096; text-transform: uppercase; }
    .section-title {
      font-size: 0.78rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px;
      color: #015C3A; margin: 1rem 0 0.5rem; padding-bottom: 0.3rem; border-bottom: 1.5px solid #e2e8f0;
    }
    .detail-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.45rem; }
    .detail-item {
      display: flex; flex-direction: column; gap: 0.15rem;
      padding: 0.5rem 0.75rem; background: #f7fafc; border-radius: 8px; border: 1px solid #e2e8f0;
    }
    .label { font-weight: 600; color: #718096; font-size: 0.75rem; }
    .value { color: #1a202c; font-weight: 600; font-size: 0.84rem; word-break: break-word; }
    .mono { font-family: monospace; }
    .prefs-list { display: flex; flex-wrap: wrap; gap: 0.5rem; }
    .pref-chip {
      display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.35rem 0.75rem;
      background: #f0faf4; border: 1px solid #b7d8c4; border-radius: 999px; font-size: 0.82rem; font-weight: 600; color: #013828;
    }
    .pref-order { background: #015C3A; color: #D4AF37; padding: 0.1rem 0.45rem; border-radius: 999px; font-size: 0.72rem; }
    .actions-box { background: #f7fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 0.85rem; }
    .action-buttons { display: flex; flex-wrap: wrap; gap: 0.5rem; }
    .btn-act {
      display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.48rem 0.9rem;
      border-radius: 8px; border: none; font-size: 0.82rem; font-weight: 600; cursor: pointer; color: #fff;
    }
    .btn-act mat-icon { font-size: 16px; width: 16px; height: 16px; }
    .btn-act:disabled { opacity: 0.6; cursor: not-allowed; }
    .btn-verify { background: #015C3A; }
    .btn-eligible { background: #15803d; }
    .btn-ineligible { background: #b45309; }
    .btn-reject { background: #c53030; }
    .btn-reopen { background: #2b6cb0; }
    .reason-panel { margin-top: 0.75rem; padding: 0.75rem; background: #fff; border: 1.5px solid #cbd5e0; border-radius: 8px; }
    .reason-panel__title { font-size: 0.84rem; font-weight: 700; color: #9b2c2c; margin-bottom: 0.4rem; }
    .reason-panel textarea { width: 100%; padding: 0.5rem; border: 1px solid #cbd5e0; border-radius: 6px; font-family: inherit; box-sizing: border-box; }
    .reason-panel__btns { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 0.5rem; }
    .btn-cancel-sm { padding: 0.4rem 0.85rem; border: 1px solid #cbd5e0; border-radius: 6px; background: #fff; cursor: pointer; font-weight: 600; }
    .btn-confirm-sm { padding: 0.4rem 0.9rem; border: none; border-radius: 6px; background: #c53030; color: #fff; cursor: pointer; font-weight: 600; }
    .remark-row { display: flex; gap: 0.5rem; margin-top: 0.75rem; }
    .remark-row input { flex: 1; padding: 0.48rem 0.75rem; border: 1px solid #cbd5e0; border-radius: 8px; font-size: 0.85rem; }
    .btn-remark { padding: 0.48rem 0.95rem; border: 1.5px solid #015C3A; border-radius: 8px; background: #fff; color: #015C3A; font-weight: 700; cursor: pointer; }
    .btn-remark:hover:not(:disabled) { background: #015C3A; color: #fff; }
    .btn-remark:disabled { opacity: 0.5; cursor: not-allowed; }
    .remarks-box { margin: 0.65rem 0 0; padding: 0.65rem; background: #fff; border: 1px solid #e2e8f0; border-radius: 6px; font-size: 0.8rem; white-space: pre-wrap; font-family: inherit; color: #2d3748; }
    .timeline { display: flex; flex-direction: column; gap: 0.55rem; }
    .timeline-item { display: flex; gap: 0.65rem; align-items: flex-start; padding: 0.55rem 0.75rem; background: #f7fafc; border-radius: 8px; border: 1px solid #e2e8f0; }
    .timeline-dot { width: 10px; height: 10px; border-radius: 50%; background: #015C3A; margin-top: 0.35rem; flex-shrink: 0; }
    .timeline-content { flex: 1; }
    .timeline-head { display: flex; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap; font-size: 0.84rem; color: #013828; }
    .timeline-date { font-size: 0.75rem; color: #718096; }
    .timeline-meta { font-size: 0.76rem; color: #4a5568; margin-top: 0.1rem; }
    .timeline-reason { font-size: 0.82rem; color: #1a202c; margin-top: 0.25rem; }
    .muted-note { color: #718096; font-size: 0.84rem; }
    .dialog-footer { display: flex; justify-content: flex-end; padding: 0.9rem 1.4rem 0.25rem; border-top: 1px solid #e2e8f0; margin-top: 0.25rem; margin-bottom: 0.5rem; }
    .btn-close {
      padding: 0.55rem 1.35rem; font-size: 0.88rem; font-weight: 600;
      border: 1.5px solid #015C3A; border-radius: 8px; background: #ffffff; color: #015C3A; cursor: pointer;
    }
    .btn-close:hover { background: #015C3A; color: #ffffff; }
    .status-badge { display: inline-block; padding: 0.22rem 0.7rem; border-radius: 20px; font-size: 0.76rem; font-weight: 600; white-space: nowrap; }
    .badge-neutral { background: #edf2f7; color: #4a5568; }
    .badge-info { background: #ebf8ff; color: #2b6cb0; }
    .badge-warning { background: #fef3c7; color: #b45309; }
    .badge-success { background: #e6ffed; color: #22543d; }
    .badge-danger { background: #fff5f5; color: #c53030; }
  `]
})
export class AdminApplicationDetailDialogComponent implements OnInit {
  private admin = inject(AdminService);
  private snack = inject(MatSnackBar);
  private dialog = inject(MatDialog);
  private dialogRef = inject(MatDialogRef<AdminApplicationDetailDialogComponent>);

  detail = signal<ApplicationDetailDto | null>(null);
  loading = signal(false);
  acting = signal(false);
  pendingAction = signal<'Ineligible' | 'Rejected' | null>(null);
  actionReason = '';
  remarkText = '';
  private changed = false;

  constructor(@Inject(MAT_DIALOG_DATA) public data: ApplicationViewDto) {}

  ngOnInit() {
    this.loadDetails();
  }

  loadDetails() {
    this.loading.set(true);
    this.admin.getApplicationDetails(this.data.id)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (d) => this.detail.set(d),
        error: (err) => this.snack.open(err?.error?.message || 'Failed to load application details', 'Close', { duration: 4000 })
      });
  }

  private isCompleted(d: ApplicationDetailDto): boolean {
    return d.status === 'Allocation Complete' || d.status === 'AllocationComplete';
  }

  canVerifyFee(d: ApplicationDetailDto): boolean {
    return !this.isCompleted(d) && d.status !== 'Rejected' && d.processingFee.status !== 'Verified';
  }

  canMarkEligibility(d: ApplicationDetailDto): boolean {
    return !this.isCompleted(d) && d.status !== 'Rejected' && d.status !== 'Eligible' && d.status !== 'Ineligible';
  }

  canReject(d: ApplicationDetailDto): boolean {
    return !this.isCompleted(d) && d.status !== 'Rejected';
  }

  canReopen(d: ApplicationDetailDto): boolean {
    return d.status === 'Rejected' || d.status === 'Ineligible';
  }

  verifyFee() {
    this.acting.set(true);
    this.admin.verifyApplicationFee(this.data.id)
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: (updated) => {
          this.detail.set(updated);
          this.changed = true;
          this.snack.open('Processing fee verified & moved to In Processing', '✓', { duration: 3000 });
        },
        error: (err) => this.snack.open(err?.error?.message || 'Failed to verify fee', 'Close', { duration: 4000 })
      });
  }

  openReasonPrompt(target: 'Ineligible' | 'Rejected') {
    this.actionReason = '';
    this.pendingAction.set(target);
  }

  confirmReasonAction() {
    const target = this.pendingAction();
    if (!target) return;
    if (!this.actionReason.trim()) {
      this.snack.open('Please enter a reason.', 'Close', { duration: 3000 });
      return;
    }
    this.setStatus(target, this.actionReason.trim());
  }

  setStatus(status: string, reason?: string) {
    this.acting.set(true);
    this.admin.updateApplicationStatus(this.data.id, status, reason)
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: (updated) => {
          this.detail.set(updated);
          this.pendingAction.set(null);
          this.actionReason = '';
          this.changed = true;
          this.snack.open(`Application updated to ${status}`, '✓', { duration: 3000 });
        },
        error: (err) => this.snack.open(err?.error?.message || 'Failed to update status', 'Close', { duration: 4000 })
      });
  }

  saveRemark() {
    const text = this.remarkText.trim();
    if (!text) return;
    this.acting.set(true);
    this.admin.addApplicationRemark(this.data.id, text)
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: (updated) => {
          this.detail.set(updated);
          this.remarkText = '';
          this.changed = true;
          this.snack.open('Remark added', '✓', { duration: 2500 });
        },
        error: (err) => this.snack.open(err?.error?.message || 'Failed to add remark', 'Close', { duration: 4000 })
      });
  }

  close() {
    this.dialogRef.close(this.changed);
  }

  openFullProfile() {
    const sid = this.detail()?.student?.studentId || this.data.studentId;
    if (!sid) return;
    this.dialog.open(StudentDetailsDialogComponent, {
      width: '860px',
      maxWidth: '96vw',
      data: { studentId: sid },
    });
  }

  getBadgeClass(status: string): string {
    switch (status) {
      case 'Not Processed': return 'badge-neutral';
      case 'In Processing':
      case 'Submitted':
      case 'UnderReview': return 'badge-info';
      case 'Room Allocated': return 'badge-warning';
      case 'Eligible':
      case 'Allocation Complete':
      case 'AllocationComplete': return 'badge-success';
      case 'Ineligible':
      case 'Rejected':
      case 'Room Not Assigned': return 'badge-danger';
      default: return 'badge-neutral';
    }
  }
}

@Component({
  selector: 'app-admin-application-view',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatTableModule, MatIconModule, MatButtonModule, MatDialogModule, StudentAvatarComponent],
  template: `
    <div class="hostel-page">
      <div class="page-header">
        <div>
          <h2 class="page-title">Applications</h2>
          <p class="page-subtitle">Manage and process student hostel applications</p>
        </div>
      </div>

      <div class="controls-container">
        <div class="search-box">
          <mat-icon class="search-icon">search</mat-icon>
          <input type="text" [formControl]="searchControl" placeholder="Search by CNIC, Name, Roll No or Department..." />
        </div>
        <div class="filter-box">
          <select [formControl]="statusControl" class="status-select">
            <option value="All Statuses">All Statuses</option>
            <option value="pending">Pending (All Uncompleted)</option>
            <option value="Submitted">Submitted</option>
            <option value="UnderReview">UnderReview</option>
            <option value="In Processing">In Processing</option>
            <option value="Eligible">Eligible</option>
            <option value="Ineligible">Ineligible</option>
            <option value="Rejected">Rejected</option>
            <option value="Room Allocated">Room Allocated</option>
            <option value="Allocation Complete">Allocation Complete</option>
          </select>
        </div>
      </div>

      <div class="table-wrapper">
        <table mat-table [dataSource]="filteredApplications()" class="hostel-table">
          <ng-container matColumnDef="cnic">
            <th mat-header-cell *matHeaderCellDef>Student CNIC</th>
            <td mat-cell *matCellDef="let app">
              <span class="cnic-text">{{ app.cnic }}</span>
            </td>
          </ng-container>

          <ng-container matColumnDef="name">
            <th mat-header-cell *matHeaderCellDef>Name</th>
            <td mat-cell *matCellDef="let app">
              <div class="hostel-name-cell">
                <app-student-avatar
                  [studentId]="app.studentId"
                  [name]="app.name"
                  [hasPhoto]="app.hasPhoto"
                  [photoVersion]="app.photoVersion"
                  [size]="32"
                ></app-student-avatar>
                <span>{{ app.name }}</span>
              </div>
            </td>
          </ng-container>

          <ng-container matColumnDef="rollNo">
            <th mat-header-cell *matHeaderCellDef>Roll No</th>
            <td mat-cell *matCellDef="let app">{{ app.rollNo }}</td>
          </ng-container>

          <ng-container matColumnDef="department">
            <th mat-header-cell *matHeaderCellDef>Department</th>
            <td mat-cell *matCellDef="let app">{{ app.department }}</td>
          </ng-container>

          <ng-container matColumnDef="status">
            <th mat-header-cell *matHeaderCellDef>Status</th>
            <td mat-cell *matCellDef="let app">
              <span class="status-badge" [ngClass]="getBadgeClass(app.status)">
                {{ app.status }}
              </span>
            </td>
          </ng-container>

          <ng-container matColumnDef="actions">
            <th mat-header-cell *matHeaderCellDef>Actions</th>
            <td mat-cell *matCellDef="let app">
              <button class="action-btn view-btn" title="View & Process" (click)="viewApplication(app)">
                <mat-icon>visibility</mat-icon>
              </button>
            </td>
          </ng-container>

          <tr mat-header-row *matHeaderRowDef="displayed"></tr>
          <tr mat-row *matRowDef="let row; columns: displayed;" class="data-row"></tr>
        </table>

        <div class="empty-state" *ngIf="filteredApplications().length === 0">
          <mat-icon class="empty-icon">search_off</mat-icon>
          <h3>No Applications Found</h3>
          <p>Try adjusting your search or filter to find what you're looking for.</p>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .hostel-page { font-family: 'Inter', 'Segoe UI', sans-serif; }
    .page-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 1.5rem; }
    .page-title { margin: 0; color: #013828; font-size: 1.5rem; font-weight: 700; }
    .page-subtitle { margin: 0.25rem 0 0; color: #013828; font-size: 0.88rem; }
    .controls-container { display: flex; gap: 1rem; margin-bottom: 1.5rem; align-items: center; flex-wrap: wrap; }
    .search-box { flex: 1; min-width: 300px; position: relative; display: flex; align-items: center; }
    .search-icon { position: absolute; left: 12px; color: #718096; font-size: 20px; width: 20px; height: 20px; }
    .search-box input {
      width: 100%; padding: 0.6rem 1rem 0.6rem 2.5rem; border: 1px solid #e2e8f0; border-radius: 8px;
      font-size: 0.9rem; font-family: inherit; color: #2d3748; background: #fff; transition: all 0.2s;
    }
    .search-box input:focus { outline: none; border-color: #015C3A; box-shadow: 0 0 0 3px rgba(1, 92, 58, 0.1); }
    .filter-box { min-width: 220px; }
    .status-select {
      width: 100%; padding: 0.6rem 2rem 0.6rem 1rem; border: 1px solid #e2e8f0; border-radius: 8px;
      font-size: 0.9rem; font-family: inherit; color: #2d3748; background: #fff; cursor: pointer;
    }
    .status-select:focus { outline: none; border-color: #015C3A; box-shadow: 0 0 0 3px rgba(1, 92, 58, 0.1); }
    .empty-state { text-align: center; padding: 3rem 1rem; background: #f7fafc; border-top: 1px solid #e2e8f0; }
    .empty-icon { font-size: 48px; width: 48px; height: 48px; color: #a0aec0; margin-bottom: 0.5rem; }
    .empty-state h3 { margin: 0.5rem 0 0.25rem; color: #2d3748; font-weight: 600; }
    .empty-state p { margin: 0; color: #718096; font-size: 0.9rem; }
    .table-wrapper { border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 1px 3px rgba(0,0,0,0.06); background: #fff; }
    .hostel-table { width: 100%; }
    :host ::ng-deep .mat-mdc-header-row { background: linear-gradient(135deg, #013828, #015C3A) !important; }
    :host ::ng-deep .mat-mdc-header-cell { color: #ddd22eff !important; font-weight: 700 !important; font-size: 0.85rem !important; border-bottom: 2px solid #b7d8c4 !important; }
    :host ::ng-deep .mat-mdc-cell { font-size: 0.88rem; color: #2d3748; padding-top: 0.6rem; padding-bottom: 0.6rem; }
    :host ::ng-deep .data-row:hover { background: #f0faf4 !important; }
    .hostel-name-cell { display: flex; align-items: center; gap: 0.6rem; }
    .hostel-avatar {
      display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px;
      border-radius: 8px; background: linear-gradient(135deg, #013828, #015C3A); color: #D4AF37; font-weight: 700; font-size: 0.85rem;
    }
    .cnic-text { font-family: monospace; color: #4a5568; background: #f1f5f9; padding: 0.2rem 0.4rem; border-radius: 4px; font-size: 0.85rem; }
    .status-badge { display: inline-block; padding: 0.25rem 0.75rem; border-radius: 20px; font-size: 0.78rem; font-weight: 600; white-space: nowrap; }
    .badge-neutral { background: #edf2f7; color: #4a5568; }
    .badge-info { background: #ebf8ff; color: #2b6cb0; }
    .badge-warning { background: #fef3c7; color: #b45309; }
    .badge-success { background: #e6ffed; color: #22543d; }
    .badge-danger { background: #fff5f5; color: #c53030; }
    .action-btn { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 8px; border: none; cursor: pointer; transition: all 0.2s ease; }
    .action-btn mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .view-btn { background: #ebf8ff; color: #2b6cb0; }
    .view-btn:hover { background: #bee3f8; color: #2c5282; }
  `]
})
export class AdminApplicationViewComponent implements OnInit {
  private admin = inject(AdminService);
  private dialog = inject(MatDialog);
  private route = inject(ActivatedRoute);

  searchControl = new FormControl('');
  statusControl = new FormControl('All Statuses');

  searchQuery = signal('');
  statusQuery = signal('All Statuses');

  allApplications = signal<ApplicationViewDto[]>([]);
  displayed = ['cnic', 'name', 'rollNo', 'department', 'status', 'actions'];

  ngOnInit() {
    this.route.queryParams.subscribe(params => {
      const st = (params['status'] || '').trim();
      const targetStatus = st.toLowerCase() === 'pending' ? 'pending' : (st || 'All Statuses');
      this.statusControl.setValue(targetStatus, { emitEvent: false });
      this.statusQuery.set(targetStatus);
    });

    this.loadApplications();

    this.searchControl.valueChanges.subscribe(val => {
      this.searchQuery.set(val || '');
    });
    this.statusControl.valueChanges.subscribe(val => {
      this.statusQuery.set(val || 'All Statuses');
    });
  }

  loadApplications() {
    this.admin.getApplications().subscribe({
      next: (data) => {
        if (data && data.length > 0) {
          const mapped: ApplicationViewDto[] = data.map((app: any) => ({
            id: app.id || app.applicationId,
            studentId: app.studentId,
            cnic: app.cnic || 'N/A',
            name: app.name || 'Student',
            rollNo: app.rollNo || app.rollNumber || 'N/A',
            department: app.department || 'N/A',
            province: app.province || 'Sindh',
            district: app.district || 'N/A',
            batch: app.batch || '2021',
            status: app.status || 'Submitted',
            hasPhoto: app.hasPhoto,
            photoVersion: app.photoVersion,
          }));
          this.allApplications.set(mapped);
        } else {
          this.allApplications.set([]);
        }
      },
      error: () => this.allApplications.set([])
    });
  }

  filteredApplications = computed(() => {
    let list = this.allApplications();
    const search = this.searchQuery().toLowerCase().trim();
    const status = this.statusQuery();

    if (status === 'pending') {
      list = list.filter(app =>
        app.status !== 'AllocationComplete' && app.status !== 'Allocation Complete'
      );
    } else if (status !== 'All Statuses') {
      list = list.filter(app => app.status === status);
    }

    if (search) {
      list = list.filter(app =>
        app.cnic.toLowerCase().includes(search) ||
        app.name.toLowerCase().includes(search) ||
        app.rollNo.toLowerCase().includes(search) ||
        app.department.toLowerCase().includes(search)
      );
    }

    return list;
  });

  getBadgeClass(status: string): string {
    switch (status) {
      case 'Not Processed': return 'badge-neutral';
      case 'In Processing':
      case 'Submitted':
      case 'UnderReview': return 'badge-info';
      case 'Room Allocated': return 'badge-warning';
      case 'Eligible':
      case 'Allocation Complete':
      case 'AllocationComplete': return 'badge-success';
      case 'Ineligible':
      case 'Rejected':
      case 'Room Not Assigned': return 'badge-danger';
      default: return 'badge-neutral';
    }
  }

  viewApplication(app: ApplicationViewDto) {
    const ref = this.dialog.open(AdminApplicationDetailDialogComponent, {
      data: app,
      width: '680px',
      maxWidth: '95vw'
    });
    ref.afterClosed().subscribe(() => {
      this.loadApplications();
    });
  }
}
