// src/app/admin/residents/resident-management.component.ts
import { Component, HostListener, inject, Inject, OnInit, signal, computed } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatTableModule } from '@angular/material/table';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { ToastService } from '../../core/toast.service';
import { MatDialog, MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { finalize } from 'rxjs/operators';
import { AdminService } from '../../core/admin/admin.service';
import { ResidentChallanDto, ResidentDetailDto, ResidentDto } from '../../core/models/admin.model';
import { StudentAvatarComponent } from '../../shared/student-avatar/student-avatar.component';
import { ResidentCardPreviewComponent, ResidentCardPreviewData } from '../../shared/resident-card-preview/resident-card-preview.component';
import { StudentDetailsDialogComponent } from '../shared/student-details/student-details.component';
import { ModalShellComponent } from '../../shared/modal-shell/modal-shell.component';

/** Themed modal for full resident profile + challan history + manual payment verification */
@Component({
  selector: 'app-resident-detail-dialog',
  standalone: true,
  imports: [CommonModule, DatePipe, DecimalPipe, FormsModule, MatIconModule, MatButtonModule, MatDialogModule, StudentAvatarComponent, ResidentCardPreviewComponent, ModalShellComponent],
  template: `
    <app-modal-shell
      [title]="detail()?.studentName || data.studentName || 'Resident Profile'"
      [subtitle]="(detail()?.rollNumber || data.rollNumber) + ' • ' + (detail()?.residencyStatus || data.status)"
      size="detail"
      [overlay]="false"
      (closed)="close()"
    >
      <app-student-avatar
        modal-header-extra
        [studentId]="data.studentId"
        [name]="detail()?.studentName || data.studentName || 'Resident'"
        [hasPhoto]="data.hasPhoto"
        [photoVersion]="data.photoVersion"
        [size]="46"
      ></app-student-avatar>
      <div class="loading-bar" *ngIf="loading()">
        <div class="loading-bar-inner"></div>
      </div>

      <ng-container *ngIf="detail() as d">
          <!-- Student Details -->
          <div class="section-title">Student Details</div>
          <div class="detail-grid">
            <div class="detail-item"><span class="label">Full Name</span><span class="value">{{ d.studentName }}</span></div>
            <div class="detail-item"><span class="label">CNIC</span><span class="value mono">{{ d.cnic }}</span></div>
            <div class="detail-item"><span class="label">Roll Number</span><span class="value">{{ d.rollNumber }}</span></div>
            <div class="detail-item"><span class="label">Gender</span><span class="value">{{ d.gender || '—' }}</span></div>
            <div class="detail-item"><span class="label">Department / Program</span><span class="value">{{ d.department || '—' }} ({{ d.program || '—' }})</span></div>
            <div class="detail-item"><span class="label">Semester / District</span><span class="value">Sem {{ d.semester ?? '—' }} • {{ d.district || '—' }}</span></div>
            <div class="detail-item"><span class="label">Phone / Email</span><span class="value">{{ d.phoneNumber || '—' }} • {{ d.email || '—' }}</span></div>
            <div class="detail-item"><span class="label">Blood Group</span><span class="value">{{ d.bloodGroup || '—' }}</span></div>
          </div>

          <!-- Guardian & Emergency -->
          <div class="section-title">Guardian &amp; Emergency Details</div>
          <div class="detail-grid">
            <div class="detail-item"><span class="label">Guardian Name</span><span class="value">{{ d.guardianName || '—' }}</span></div>
            <div class="detail-item"><span class="label">Guardian Phone</span><span class="value">{{ d.guardianPhone || '—' }}</span></div>
            <div class="detail-item"><span class="label">Relation</span><span class="value">{{ d.guardianRelation || '—' }}</span></div>
            <div class="detail-item"><span class="label">Emergency Contact</span><span class="value">{{ d.emergencyContact || '—' }}</span></div>
            <div class="detail-item"><span class="label">Permanent Address</span><span class="value">{{ d.permanentAddress || '—' }}</span></div>
            <div class="detail-item"><span class="label">City</span><span class="value">{{ d.city || '—' }}</span></div>
          </div>

          <!-- Hostel Allocation -->
          <div class="section-title">Residency &amp; Room Allocation</div>
          <div class="detail-grid">
            <div class="detail-item"><span class="label">Hostel</span><span class="value">{{ d.hostelName || '—' }}</span></div>
            <div class="detail-item"><span class="label">Block / Floor</span><span class="value">{{ d.block || '—' }} • Floor {{ d.floor ?? '—' }}</span></div>
            <div class="detail-item"><span class="label">Room / Bed</span><span class="value">Room {{ d.room || '—' }} • {{ d.bed || '—' }}</span></div>
            <div class="detail-item"><span class="label">Check-in Date</span><span class="value">{{ d.checkInDate ? (d.checkInDate | date:'mediumDate') : '—' }}</span></div>
            <div class="detail-item"><span class="label">Residency Status</span><span class="value">{{ d.residencyStatus }}</span></div>
            <div class="detail-item"><span class="label">Annual Fee ({{ d.currentAcademicYear }})</span><span class="value">PKR {{ d.annualResidentFee | number:'1.0-0' }}</span></div>
          </div>

          <!-- Challan History -->
          <div class="section-title">Challan History</div>
          <div class="empty-challans" *ngIf="d.challans.length === 0">
            No annual challans have been assigned to this resident yet.
          </div>

          <div class="challan-table-wrap" *ngIf="d.challans.length > 0">
            <table class="challan-table">
              <thead>
                <tr>
                  <th>Challan #</th>
                  <th>Year</th>
                  <th>Amount</th>
                  <th>Due Date</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let c of d.challans">
                  <td>
                    <div class="mono">{{ c.challanNumber }}</div>
                    <div class="ref-sub" *ngIf="c.transactionReference">Ref: {{ c.transactionReference }} ({{ c.paymentMethod || 'Manual' }})</div>
                    <div class="rej-sub" *ngIf="c.rejectionReason">Rejected: {{ c.rejectionReason }}</div>
                  </td>
                  <td>{{ c.academicYear }}</td>
                  <td><strong>PKR {{ c.amount | number:'1.0-0' }}</strong></td>
                  <td>{{ c.dueDate | date:'mediumDate' }}</td>
                  <td>
                    <span class="challan-badge" [ngClass]="getChallanBadgeClass(c.status)">
                      {{ c.statusLabel }}
                    </span>
                  </td>
                  <td>
                    <div class="challan-actions" *ngIf="c.status === 'Pending' || c.status === 'Paid'; else doneActionTpl">
                      <button type="button" class="btn-verify-sm" (click)="startVerify(c)" [disabled]="acting()">
                        Mark Paid &amp; Verify
                      </button>
                      <button type="button" class="btn-reject-sm" (click)="startReject(c)" [disabled]="acting()">
                        Reject
                      </button>
                    </div>
                    <ng-template #doneActionTpl>
                      <span class="muted-text">{{ c.verifiedAt ? (c.verifiedAt | date:'shortDate') : '—' }}</span>
                    </ng-template>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Manual Verification Inline Form -->
          <div class="action-panel" *ngIf="verifyTarget() as vt">
            <h4>Manual Payment Verification — {{ vt.challanNumber }}</h4>
            <div class="panel-grid">
              <div>
                <label for="verifyRef">Receipt / Transaction Reference *</label>
                <input id="verifyRef" type="text" [(ngModel)]="verifyForm.transactionReference" placeholder="e.g. HBL-2026-88412" />
              </div>
              <div>
                <label for="verifyDate">Payment Date</label>
                <input id="verifyDate" type="date" [(ngModel)]="verifyForm.paymentDate" />
              </div>
            </div>
            <div class="panel-field">
              <label for="verifyNotes">Notes (optional)</label>
              <input id="verifyNotes" type="text" [(ngModel)]="verifyForm.notes" placeholder="Bank branch or counter receipt note..." />
            </div>
            <div class="panel-btns">
              <button type="button" class="btn-cancel-sm" (click)="verifyTarget.set(null)" [disabled]="acting()">Cancel</button>
              <button type="button" class="btn-confirm-green" (click)="submitVerify()" [disabled]="acting()">
                {{ acting() ? 'Verifying...' : 'Confirm & Verify' }}
              </button>
            </div>
          </div>

          <!-- Reject Payment Inline Form -->
          <div class="action-panel action-panel--danger" *ngIf="rejectTarget() as rt">
            <h4>Reject Payment — {{ rt.challanNumber }}</h4>
            <div class="panel-field">
              <label for="rejectReason">Rejection Reason *</label>
              <textarea id="rejectReason" rows="2" [(ngModel)]="rejectReason" placeholder="Explain why this payment is rejected..."></textarea>
            </div>
            <div class="panel-btns">
              <button type="button" class="btn-cancel-sm" (click)="rejectTarget.set(null)" [disabled]="acting()">Cancel</button>
              <button type="button" class="btn-confirm-red" (click)="submitReject()" [disabled]="acting()">
                {{ acting() ? 'Rejecting...' : 'Confirm Reject' }}
              </button>
            </div>
          </div>
          <!-- Resident Card Preview -->
          <div style="margin-top: 1.15rem;" *ngIf="cardPreview() as cp">
            <h4 style="margin: 0 0 0.6rem; color: #013828; font-size: 0.92rem; font-weight: 800;">Resident Card Preview</h4>
            <app-resident-card-preview [card]="cp"></app-resident-card-preview>
          </div>
        </ng-container>

      <div modal-footer style="display:flex; width:100%; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button
            type="button"
            class="btn-close"
            *ngIf="detail()?.studentId || data.studentId"
            (click)="openFullProfile()"
          >
            Full Student Details
          </button>
          <button
            type="button"
            class="btn-close"
            [disabled]="downloadingCard()"
            (click)="downloadCard()"
          >
            {{ downloadingCard() ? 'Generating PDF...' : 'Download card' }}
          </button>
        </div>
        <button class="btn-close" style="margin-left:auto;" (click)="close()">Close</button>
      </div>
    </app-modal-shell>
  `,
  styles: [`
    .resident-dialog { font-family: 'Inter', 'Segoe UI', sans-serif; }
    .dialog-header {
      background: linear-gradient(135deg, #013828 0%, #015C3A 60%, #017A4A 100%);
      padding: 1.75rem 1.5rem 1.15rem; margin: -24px 0 0; border-radius: 4px 4px 0 0; text-align: center;
    }
    .header-icon {
      display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px;
      border-radius: 12px; background: rgba(212, 175, 55, 0.2); color: #D4AF37; margin-bottom: 0.45rem;
    }
    .dialog-header h2 { margin: 0; color: #FFFFFF; font-size: 1.2rem; font-weight: 700; }
    .header-subtitle { margin: 0.25rem 0 0; color: rgba(255, 255, 255, 0.82); font-size: 0.82rem; }
    .dialog-body { padding: 1.25rem 1.4rem 0.75rem; max-height: 68vh; overflow-y: auto; }
    .loading-bar { width: 100%; height: 3px; background: #e2e8f0; border-radius: 2px; overflow: hidden; margin-bottom: 1rem; }
    .loading-bar-inner { width: 40%; height: 100%; background: linear-gradient(90deg, #015C3A, #D4AF37); animation: loadSlide 1.2s ease-in-out infinite; }
    @keyframes loadSlide { 0% { transform: translateX(-100%); } 100% { transform: translateX(350%); } }
    .section-title {
      font-size: 0.78rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px;
      color: #015C3A; margin: 1rem 0 0.5rem; padding-bottom: 0.3rem; border-bottom: 1.5px solid #e2e8f0;
    }
    .section-title:first-child { margin-top: 0; }
    .detail-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.45rem; }
    .detail-item {
      display: flex; flex-direction: column; gap: 0.15rem;
      padding: 0.5rem 0.75rem; background: #f7fafc; border-radius: 8px; border: 1px solid #e2e8f0;
    }
    .label { font-weight: 600; color: #718096; font-size: 0.74rem; }
    .value { color: #1a202c; font-weight: 600; font-size: 0.84rem; word-break: break-word; }
    .mono { font-family: monospace; font-size: 0.82rem; }
    .empty-challans { padding: 1rem; text-align: center; background: #f7fafc; border-radius: 8px; color: #718096; font-size: 0.86rem; }
    .challan-table-wrap { border: 1px solid #e2e8f0; border-radius: 10px; overflow-x: auto; }
    .challan-table { width: 100%; border-collapse: collapse; font-size: 0.82rem; }
    .challan-table th { background: #f7fafc; color: #013828; font-weight: 700; text-align: left; padding: 0.6rem 0.75rem; border-bottom: 1px solid #e2e8f0; }
    .challan-table td { padding: 0.6rem 0.75rem; border-bottom: 1px solid #edf2f7; vertical-align: middle; }
    .challan-table tr:last-child td { border-bottom: none; }
    .ref-sub { font-size: 0.72rem; color: #015C3A; margin-top: 0.15rem; }
    .rej-sub { font-size: 0.72rem; color: #c53030; margin-top: 0.15rem; }
    .challan-badge { display: inline-block; padding: 0.18rem 0.55rem; border-radius: 14px; font-size: 0.73rem; font-weight: 700; white-space: nowrap; }
    .cb-pending { background: #fef3c7; color: #b45309; }
    .cb-paid { background: #ebf8ff; color: #2b6cb0; }
    .cb-verified { background: #dcfce7; color: #166534; }
    .cb-rejected { background: #fee2e2; color: #b91c1c; }
    .cb-expired { background: #e2e8f0; color: #475569; }
    .challan-actions { display: flex; gap: 0.35rem; flex-wrap: wrap; }
    .btn-verify-sm { padding: 0.3rem 0.6rem; border: none; border-radius: 6px; background: #015C3A; color: #fff; font-size: 0.74rem; font-weight: 600; cursor: pointer; }
    .btn-reject-sm { padding: 0.3rem 0.6rem; border: none; border-radius: 6px; background: #c53030; color: #fff; font-size: 0.74rem; font-weight: 600; cursor: pointer; }
    .btn-verify-sm:disabled, .btn-reject-sm:disabled { opacity: 0.6; cursor: not-allowed; }
    .muted-text { color: #718096; font-size: 0.76rem; }
    .action-panel { margin-top: 0.85rem; padding: 0.9rem; background: #f0faf4; border: 1.5px solid #b7d8c4; border-radius: 10px; }
    .action-panel--danger { background: #fff5f5; border-color: #feb2b2; }
    .action-panel h4 { margin: 0 0 0.65rem; font-size: 0.9rem; color: #013828; }
    .action-panel--danger h4 { color: #9b2c2c; }
    .panel-grid { display: grid; grid-template-columns: 1.3fr 1fr; gap: 0.65rem; margin-bottom: 0.55rem; }
    .panel-field { margin-bottom: 0.6rem; }
    .action-panel label { display: block; font-size: 0.76rem; font-weight: 600; color: #2d3748; margin-bottom: 0.25rem; }
    .action-panel input, .action-panel textarea { width: 100%; padding: 0.45rem 0.65rem; border: 1px solid #cbd5e0; border-radius: 6px; font-size: 0.84rem; box-sizing: border-box; font-family: inherit; }
    .panel-btns { display: flex; justify-content: flex-end; gap: 0.5rem; }
    .btn-cancel-sm { padding: 0.4rem 0.85rem; border: 1px solid #cbd5e0; border-radius: 6px; background: #fff; cursor: pointer; font-weight: 600; }
    .btn-confirm-green { padding: 0.4rem 0.95rem; border: none; border-radius: 6px; background: #015C3A; color: #fff; font-weight: 600; cursor: pointer; }
    .btn-confirm-red { padding: 0.4rem 0.95rem; border: none; border-radius: 6px; background: #c53030; color: #fff; font-weight: 600; cursor: pointer; }
    .dialog-footer { display: flex; justify-content: flex-end; padding: 0.9rem 1.4rem 0.25rem; border-top: 1px solid #e2e8f0; margin-top: 0.25rem; margin-bottom: 0.5rem; }
    .btn-close {
      padding: 0.55rem 1.35rem; font-size: 0.88rem; font-weight: 600;
      border: 1.5px solid #015C3A; border-radius: 8px; background: #ffffff; color: #015C3A; cursor: pointer;
    }
    .btn-close:hover { background: #015C3A; color: #ffffff; }
  `]
})
export class ResidentDetailDialogComponent implements OnInit {
  private admin = inject(AdminService);
  private snack = inject(ToastService);
  private dialog = inject(MatDialog);
  private dialogRef = inject(MatDialogRef<ResidentDetailDialogComponent>);

  detail = signal<ResidentDetailDto | null>(null);
  cardPreview = signal<ResidentCardPreviewData | null>(null);
  loading = signal(false);
  acting = signal(false);
  downloadingCard = signal(false);
  verifyTarget = signal<ResidentChallanDto | null>(null);
  rejectTarget = signal<ResidentChallanDto | null>(null);
  verifyForm = { transactionReference: '', paymentDate: new Date().toISOString().split('T')[0], notes: '' };
  rejectReason = '';
  private changed = false;

  constructor(@Inject(MAT_DIALOG_DATA) public data: ResidentDto) {}

  ngOnInit() {
    this.loadDetails();
  }

  loadDetails() {
    if (!this.data.residentId) return;
    this.loading.set(true);
    this.admin.getResidentDetails(this.data.residentId)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (d) => this.detail.set(d),
        error: (err) => this.snack.error(err?.error?.message || 'Failed to load resident details')
      });
    this.admin.getResidentCardPreview(this.data.residentId).subscribe({
      next: (cp) => this.cardPreview.set(cp),
      error: () => {},
    });
  }

  downloadCard() {
    if (!this.data.residentId || this.downloadingCard()) return;
    const fileName = `${this.cardPreview()?.cardNumber || 'ResidentCard-' + this.data.residentId}.pdf`;
    this.downloadingCard.set(true);
    this.snack.info('Download started...');
    this.admin.downloadResidentCardPdf(this.data.residentId)
      .pipe(finalize(() => this.downloadingCard.set(false)))
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = fileName;
          a.click();
          URL.revokeObjectURL(url);
          this.snack.success(`Downloaded ${fileName}`);
        },
        error: (err) => this.snack.error(err?.error?.message || 'Failed to download resident card.'),
      });
  }

  startVerify(c: ResidentChallanDto) {
    this.rejectTarget.set(null);
    this.verifyForm = {
      transactionReference: c.transactionReference || '',
      paymentDate: new Date().toISOString().split('T')[0],
      notes: '',
    };
    this.verifyTarget.set(c);
  }

  startReject(c: ResidentChallanDto) {
    this.verifyTarget.set(null);
    this.rejectReason = '';
    this.rejectTarget.set(c);
  }

  submitVerify() {
    const target = this.verifyTarget();
    if (!target) return;
    if (!this.verifyForm.transactionReference.trim()) {
      this.snack.error('Receipt or reference number is required.');
      return;
    }
    this.acting.set(true);
    this.admin.verifyChallan(target.challanId, {
      transactionReference: this.verifyForm.transactionReference.trim(),
      paymentDate: this.verifyForm.paymentDate,
      notes: this.verifyForm.notes.trim() || undefined,
    })
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: () => {
          this.verifyTarget.set(null);
          this.changed = true;
          this.snack.success('Challan marked as Paid and Verified');
          this.loadDetails();
        },
        error: (err) => this.snack.error(err?.error?.message || 'Verification failed')
      });
  }

  submitReject() {
    const target = this.rejectTarget();
    if (!target) return;
    if (!this.rejectReason.trim()) {
      this.snack.error('Rejection reason is required.');
      return;
    }
    this.acting.set(true);
    this.admin.rejectChallan(target.challanId, this.rejectReason.trim())
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: () => {
          this.rejectTarget.set(null);
          this.changed = true;
          this.snack.success('Challan payment rejected');
          this.loadDetails();
        },
        error: (err) => this.snack.error(err?.error?.message || 'Rejection failed')
      });
  }

  getChallanBadgeClass(status: string): string {
    switch (status) {
      case 'Verified': return 'cb-verified';
      case 'Paid': return 'cb-paid';
      case 'Rejected': return 'cb-rejected';
      case 'Expired': return 'cb-expired';
      default: return 'cb-pending';
    }
  }

  close() {
    this.dialogRef.close(this.changed);
  }

  openFullProfile() {
    const sid = this.detail()?.studentId || this.data.studentId;
    if (!sid) return;
    this.dialog.open(StudentDetailsDialogComponent, {
      width: 'min(920px, 94vw)',
      maxHeight: '90vh',
      panelClass: 'sd-shell-dialog',
      data: { studentId: sid },
    });
  }
}

@Component({
  selector: 'app-resident-management',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    MatTableModule,
    MatButtonModule,
    MatIconModule,
    MatDialogModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatInputModule,
    StudentAvatarComponent,
    ModalShellComponent,
  ],
  template: `
    <div class="resident-page">
      <div class="page-header">
        <div>
          <h2 class="page-title">Residents Directory</h2>
          <p class="page-subtitle">Manage active dormitory residents, room allocations, and annual fee challans</p>
        </div>
        <div class="header-stats">
          <div class="stat-pill">
            <mat-icon>people</mat-icon>
            <span>{{ filteredResidents().length }} Active Resident{{ filteredResidents().length === 1 ? '' : 's' }}</span>
          </div>
        </div>
      </div>

      <div class="controls-bar">
        <div class="search-box">
          <mat-icon class="search-icon">search</mat-icon>
          <input
            type="text"
            [ngModel]="searchTerm()"
            (ngModelChange)="searchTerm.set($event)"
            placeholder="Search by Student Name, Roll No, CNIC, or Hostel..."
          />
        </div>
        <button class="btn-refresh" (click)="openBulkChallanModal('all')" [disabled]="loading() || residents().length === 0" style="background:#015C3A;color:#fff;border-color:#015C3A;">
          <mat-icon>receipt_long</mat-icon>
          <span>Assign to All</span>
        </button>
        <button class="btn-refresh" (click)="openBulkChallanModal('selected')" [disabled]="loading() || selectedCount() === 0">
          <mat-icon>checklist</mat-icon>
          <span>Assign to Selected ({{ selectedCount() }})</span>
        </button>
        <button class="btn-refresh" (click)="load()" [disabled]="loading()" title="Refresh List">
          <mat-icon>refresh</mat-icon>
          <span>Refresh</span>
        </button>
      </div>

      <div class="empty-state" *ngIf="!loading() && filteredResidents().length === 0">
        <mat-icon class="empty-icon">person_off</mat-icon>
        <h3>No Residents Found</h3>
        <p *ngIf="searchTerm()">No residents matched your search query "{{ searchTerm() }}".</p>
        <p *ngIf="!searchTerm()">There are currently no active residents in the dormitory system.</p>
      </div>

      <div class="table-card" *ngIf="!loading() && filteredResidents().length > 0">
        <table mat-table [dataSource]="filteredResidents()" class="resident-table">
          <ng-container matColumnDef="select">
            <th mat-header-cell *matHeaderCellDef style="width:42px;">
              <input
                type="checkbox"
                aria-label="Select all visible residents"
                [checked]="allVisibleSelected()"
                (change)="toggleSelectAll($any($event.target).checked)"
              />
            </th>
            <td mat-cell *matCellDef="let r">
              <input
                type="checkbox"
                [attr.aria-label]="'Select ' + (r.studentName || 'resident')"
                [checked]="isSelected(r.residentId)"
                (change)="toggleSelect(r.residentId, $any($event.target).checked)"
              />
            </td>
          </ng-container>

          <ng-container matColumnDef="studentName">
            <th mat-header-cell *matHeaderCellDef>Resident</th>
            <td mat-cell *matCellDef="let r">
              <div class="student-cell">
                <app-student-avatar
                  [studentId]="r.studentId"
                  [name]="r.studentName || 'Resident'"
                  [hasPhoto]="r.hasPhoto"
                  [photoVersion]="r.photoVersion"
                  [size]="36"
                ></app-student-avatar>
                <div>
                  <div class="student-name">{{ r.studentName || ('Resident #' + r.residentId) }}</div>
                  <div class="student-meta">{{ r.rollNumber || r.cnic || 'ID: ' + r.studentId }}</div>
                </div>
              </div>
            </td>
          </ng-container>

          <ng-container matColumnDef="hostelName">
            <th mat-header-cell *matHeaderCellDef>Hostel</th>
            <td mat-cell *matCellDef="let r">
              <span class="hostel-badge">{{ r.hostelName || ('Hostel #' + r.hostelId) }}</span>
            </td>
          </ng-container>

          <ng-container matColumnDef="block">
            <th mat-header-cell *matHeaderCellDef>Block</th>
            <td mat-cell *matCellDef="let r">{{ r.block }}</td>
          </ng-container>

          <ng-container matColumnDef="room">
            <th mat-header-cell *matHeaderCellDef>Room</th>
            <td mat-cell *matCellDef="let r">
              <span class="room-tag">Room {{ r.room }}</span>
            </td>
          </ng-container>

          <ng-container matColumnDef="bed">
            <th mat-header-cell *matHeaderCellDef>Bed</th>
            <td mat-cell *matCellDef="let r">
              <span class="bed-tag">{{ r.bed }}</span>
            </td>
          </ng-container>

          <ng-container matColumnDef="status">
            <th mat-header-cell *matHeaderCellDef>Residency</th>
            <td mat-cell *matCellDef="let r">
              <span class="status-badge" [class.badge-active]="r.status === 'Active' || r.isCurrentResident">
                {{ r.status || (r.isCurrentResident ? 'Active' : 'Inactive') }}
              </span>
            </td>
          </ng-container>

          <ng-container matColumnDef="actions">
            <th mat-header-cell *matHeaderCellDef>Challan &amp; Actions</th>
            <td mat-cell *matCellDef="let r">
              <div class="actions-cell">
                <button class="action-btn view-btn" title="View Resident Details & Challans" (click)="viewDetails(r)">
                  <mat-icon>visibility</mat-icon>
                </button>

                <button
                  class="btn-challan"
                  [disabled]="!!r.currentChallanId || assigningId() === r.residentId"
                  (click)="askAssignChallan(r)"
                  [title]="r.currentChallanId ? 'Annual challan already assigned' : 'Assign annual fee challan'"
                >
                  <mat-icon>receipt_long</mat-icon>
                  <span>{{ assigningId() === r.residentId ? 'Assigning...' : 'Assign Challan' }}</span>
                </button>

                <span class="challan-status-badge" [ngClass]="getChallanBadgeClass(r.challanStatus)">
                  {{ r.challanStatus || 'Not Assigned' }}
                </span>

                <button
                  class="btn-challan"
                  style="background:#fff; color:#015C3A; border:1px solid #015C3A;"
                  [disabled]="regeneratingId() === r.residentId"
                  (click)="askRegenerateCard(r)"
                  title="Regenerate Resident Card QR (invalidates old QR)"
                >
                  <mat-icon>qr_code_2</mat-icon>
                  <span>{{ regeneratingId() === r.residentId ? 'Regenerating...' : 'Regenerate Card' }}</span>
                </button>
              </div>
            </td>
          </ng-container>

          <tr mat-header-row *matHeaderRowDef="displayed"></tr>
          <tr mat-row *matRowDef="let row; columns: displayed;" class="data-row"></tr>
        </table>
      </div>

      <div class="loading-box" *ngIf="loading()">
        <div class="spinner"></div>
        <p>Loading residents directory...</p>
      </div>

      <!-- Themed Regenerate Card Confirmation Modal -->
      <div class="confirm-backdrop" *ngIf="regenTarget() as rt" (click)="regenTarget.set(null)">
        <div class="confirm-modal" (click)="$event.stopPropagation()">
          <div class="confirm-modal__header">
            <mat-icon>qr_code_2</mat-icon>
            <h3>Regenerate Resident Card QR</h3>
          </div>
          <div class="confirm-modal__body">
            <p>Generate a new QR card token for <strong>{{ rt.studentName }}</strong> ({{ rt.rollNumber }})?</p>
            <p class="fee-note">The previous QR code will be immediately invalidated and this action will be audited.</p>
          </div>
          <div class="confirm-modal__footer">
            <button type="button" class="btn-cancel-dlg" (click)="regenTarget.set(null)" [disabled]="regeneratingId() !== null">Cancel</button>
            <button type="button" class="btn-confirm-green" (click)="confirmRegenerateCard()" [disabled]="regeneratingId() !== null">
              {{ regeneratingId() !== null ? 'Regenerating...' : 'Confirm Regenerate' }}
            </button>
          </div>
        </div>
      </div>

      <!-- Themed Assign Challan Confirmation Modal -->
      <div class="confirm-backdrop" *ngIf="assignTarget() as at" (click)="assignTarget.set(null)">
        <div class="confirm-modal" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <div class="confirm-modal__header">
            <mat-icon>receipt_long</mat-icon>
            <h3>Assign Annual Resident Challan</h3>
          </div>
          <div class="confirm-modal__body">
            <p>
              Issue the annual hostel fee challan for <strong>{{ at.studentName }}</strong>
              ({{ at.academicYear || 'Current Academic Year' }})?
            </p>
            <p class="fee-note">
              The challan amount is read automatically from <strong>Admin Settings &rarr; Annual Resident Fee</strong>.
              Only one annual challan per resident per academic year is allowed.
            </p>
          </div>
          <div class="confirm-modal__footer">
            <button type="button" class="btn-cancel-dlg" (click)="assignTarget.set(null)" [disabled]="assigningId() !== null">Cancel</button>
            <button type="button" class="btn-confirm-green" (click)="confirmAssignChallan()" [disabled]="assigningId() !== null">
              {{ assigningId() !== null ? 'Assigning...' : 'Assign Challan' }}
            </button>
          </div>
        </div>
      </div>

      <!-- Bulk Annual Challan Modal -->
      <app-modal-shell
        *ngIf="bulkOpen()"
        title="Assign Annual Challans"
        subtitle="Issue annual hostel fee challans in one transaction"
        size="detail"
        [closeOnBackdrop]="!bulkSubmitting()"
        [closeOnEsc]="!bulkSubmitting()"
        (closed)="bulkOpen.set(false)"
      >
        <div style="display:flex; flex-direction:column; gap:14px;">
          <div>
            <div style="font-size:0.82rem; font-weight:700; color:#013828; margin-bottom:6px;">Target Scope</div>
            <div style="display:flex; gap:12px; flex-wrap:wrap;">
              <label style="display:inline-flex; align-items:center; gap:6px; font-size:0.88rem; cursor:pointer;">
                <input type="radio" name="bulkScope" value="all" [ngModel]="bulkScope()" (ngModelChange)="onBulkScopeChange($event)" />
                All current residents
              </label>
              <label style="display:inline-flex; align-items:center; gap:6px; font-size:0.88rem; cursor:pointer;">
                <input type="radio" name="bulkScope" value="filtered" [ngModel]="bulkScope()" (ngModelChange)="onBulkScopeChange($event)" />
                Current filtered list ({{ filteredResidents().length }})
              </label>
              <label style="display:inline-flex; align-items:center; gap:6px; font-size:0.88rem; cursor:pointer;" [style.opacity]="selectedCount() === 0 ? '0.5' : '1'">
                <input type="radio" name="bulkScope" value="selected" [disabled]="selectedCount() === 0" [ngModel]="bulkScope()" (ngModelChange)="onBulkScopeChange($event)" />
                Selected ({{ selectedCount() }})
              </label>
            </div>
          </div>

          <div *ngIf="bulkPreview() as bp" style="display:grid; grid-template-columns:1fr 1fr; gap:12px; background:#f8fafc; padding:12px; border-radius:10px; border:1px solid #e2e8f0;">
            <div>
              <div style="font-size:0.76rem; color:#64748b; font-weight:700; text-transform:uppercase;">Academic Year</div>
              <div style="font-weight:700; color:#013828;">{{ bp.academicYear }}</div>
            </div>
            <div>
              <div style="font-size:0.76rem; color:#64748b; font-weight:700; text-transform:uppercase;">Annual Fee Amount</div>
              <div style="font-weight:700; color:#013828;">
                PKR {{ bp.amount | number:'1.0-0' }}
                <a routerLink="/admin/settings" (click)="bulkOpen.set(false)" style="font-size:0.78rem; margin-left:6px; color:#015C3A; text-decoration:underline;">Edit in Settings</a>
              </div>
            </div>
          </div>

          <div>
            <label style="display:block; font-size:0.82rem; font-weight:700; color:#013828; margin-bottom:4px;">Due Date</label>
            <mat-form-field appearance="outline" style="width:100%;">
              <input
                matInput
                [matDatepicker]="bulkPicker"
                [min]="minDueDate"
                [ngModel]="bulkDueDate()"
                (ngModelChange)="bulkDueDate.set($event)"
                (keydown.enter)="$event.preventDefault(); bulkPicker.open()"
                placeholder="Choose due date"
              />
              <mat-datepicker-toggle matSuffix [for]="bulkPicker"></mat-datepicker-toggle>
              <mat-datepicker #bulkPicker [touchUi]="isCompactScreen()"></mat-datepicker>
            </mat-form-field>
          </div>

          <div *ngIf="bulkPreviewLoading()" style="font-size:0.86rem; color:#64748b;">Calculating preview...</div>

          <div *ngIf="!bulkPreviewLoading() && bulkPreview() as bp" style="background:#f4fbf7; border:1px solid #b7d8c4; border-radius:10px; padding:12px;">
            <div style="display:flex; gap:18px; align-items:center; flex-wrap:wrap;">
              <div><strong style="color:#166534; font-size:1.1rem;">{{ bp.willAssignCount }}</strong> <span style="font-size:0.88rem; color:#334155;">will be assigned</span></div>
              <div><strong style="color:#92400e; font-size:1.1rem;">{{ bp.skippedCount }}</strong> <span style="font-size:0.88rem; color:#334155;">skipped</span></div>
              <button
                *ngIf="bp.skippedCount > 0"
                type="button"
                (click)="showSkippedList.set(!showSkippedList())"
                style="margin-left:auto; background:none; border:none; color:#015C3A; font-weight:700; font-size:0.82rem; cursor:pointer; text-decoration:underline;"
              >
                {{ showSkippedList() ? 'Hide skipped' : 'Show skipped (' + bp.skippedCount + ')' }}
              </button>
            </div>
            <div *ngIf="showSkippedList() && bp.skipped?.length" style="margin-top:10px; max-height:150px; overflow-y:auto; border-top:1px solid #d1fae5; padding-top:8px; font-size:0.8rem;">
              <div *ngFor="let sk of bp.skipped" style="display:flex; justify-content:space-between; gap:8px; padding:3px 0;">
                <span><strong>{{ sk.studentName }}</strong> ({{ sk.rollNumber || '#' + sk.residentId }})</span>
                <span style="color:#92400e;">{{ sk.reason }}</span>
              </div>
            </div>
          </div>

          <label style="display:inline-flex; align-items:center; gap:8px; font-size:0.88rem; font-weight:600; color:#1e293b; cursor:pointer;">
            <input type="checkbox" [ngModel]="bulkNotify()" (ngModelChange)="bulkNotify.set($event)" />
            Notify students
          </label>
        </div>

        <div modal-footer style="display:flex; gap:10px; justify-content:flex-end;">
          <button type="button" class="btn-cancel-dlg" (click)="bulkOpen.set(false)" [disabled]="bulkSubmitting()">Cancel</button>
          <button
            type="button"
            class="btn-confirm-green"
            (click)="submitBulkChallans()"
            [disabled]="bulkSubmitting() || bulkPreviewLoading() || !bulkDueDate() || (bulkPreview()?.willAssignCount || 0) === 0"
          >
            {{ bulkSubmitting() ? 'Assigning...' : ('Assign ' + (bulkPreview()?.willAssignCount || 0) + ' challans') }}
          </button>
        </div>
      </app-modal-shell>
    </div>
  `,
  styles: [`
    .resident-page { font-family: 'Inter', 'Segoe UI', sans-serif; padding-bottom: 2rem; }
    .page-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.5rem; flex-wrap: wrap; gap: 1rem; }
    .page-title { margin: 0; color: #013828; font-size: 1.55rem; font-weight: 700; }
    .page-subtitle { margin: 0.25rem 0 0; color: #4a5568; font-size: 0.9rem; }
    .stat-pill { display: inline-flex; align-items: center; gap: 0.5rem; background: #e8f5ef; color: #015C3A; padding: 0.5rem 1rem; border-radius: 999px; font-weight: 600; font-size: 0.88rem; border: 1px solid #b7d8c4; }
    .stat-pill mat-icon { font-size: 19px; width: 19px; height: 19px; }
    .controls-bar { display: flex; justify-content: space-between; align-items: center; gap: 1rem; margin-bottom: 1.25rem; flex-wrap: wrap; }
    .search-box { flex: 1; min-width: 260px; position: relative; display: flex; align-items: center; }
    .search-icon { position: absolute; left: 12px; color: #718096; font-size: 20px; width: 20px; height: 20px; }
    .search-box input {
      width: 100%; padding: 0.65rem 1rem 0.65rem 2.5rem; border: 1px solid #cbd5e0; border-radius: 10px;
      font-size: 0.9rem; font-family: inherit; color: #2d3748; background: #fff;
    }
    .search-box input:focus { outline: none; border-color: #015C3A; box-shadow: 0 0 0 3px rgba(1, 92, 58, 0.12); }
    .btn-refresh {
      display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.6rem 1.15rem;
      background: #ffffff; border: 1px solid #cbd5e0; border-radius: 10px; color: #2d3748;
      font-weight: 600; font-size: 0.88rem; cursor: pointer;
    }
    .btn-refresh:hover:not(:disabled) { border-color: #015C3A; color: #015C3A; background: #f0faf4; }
    .btn-refresh:disabled { opacity: 0.6; cursor: not-allowed; }
    .table-card { background: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05); overflow-x: auto; }
    .resident-table { width: 100%; }
    :host ::ng-deep .mat-mdc-header-row { background: linear-gradient(135deg, #013828, #015C3A) !important; }
    :host ::ng-deep .mat-mdc-header-cell { color: #ddd22eff !important; font-weight: 700 !important; font-size: 0.84rem !important; border-bottom: 2px solid #b7d8c4 !important; }
    :host ::ng-deep .mat-mdc-cell { font-size: 0.88rem; color: #2d3748; padding-top: 0.7rem; padding-bottom: 0.7rem; }
    :host ::ng-deep .data-row:hover { background: #f0faf4 !important; }
    .student-cell { display: flex; align-items: center; gap: 0.75rem; }
    .avatar {
      width: 36px; height: 36px; border-radius: 50%; background: linear-gradient(135deg, #013828, #015C3A);
      color: #D4AF37; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 0.9rem; flex-shrink: 0;
    }
    .student-name { font-weight: 600; color: #1a202c; }
    .student-meta { font-size: 0.76rem; color: #718096; font-family: monospace; }
    .hostel-badge { display: inline-block; padding: 0.25rem 0.75rem; border-radius: 6px; font-size: 0.82rem; font-weight: 600; background: #edf2f7; color: #2d3748; }
    .room-tag { font-weight: 600; color: #013828; }
    .bed-tag { display: inline-block; padding: 0.2rem 0.6rem; border-radius: 4px; background: #f0faf4; color: #015C3A; font-weight: 600; font-size: 0.8rem; border: 1px solid #c6f6d5; }
    .status-badge { display: inline-block; padding: 0.25rem 0.75rem; border-radius: 20px; font-size: 0.78rem; font-weight: 600; background: #edf2f7; color: #4a5568; }
    .status-badge.badge-active { background: #e6ffed; color: #22543d; border: 1px solid #9ae6b4; }
    .actions-cell { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
    .action-btn { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 8px; border: none; cursor: pointer; }
    .action-btn mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .view-btn { background: #ebf8ff; color: #2b6cb0; }
    .view-btn:hover { background: #bee3f8; color: #2c5282; }
    .btn-challan {
      display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.42rem 0.8rem; border-radius: 8px; border: none;
      background: linear-gradient(135deg, #013828 0%, #015C3A 100%); color: #ffffff; font-size: 0.78rem; font-weight: 600; cursor: pointer;
    }
    .btn-challan mat-icon { font-size: 15px; width: 15px; height: 15px; }
    .btn-challan:disabled { opacity: 0.45; cursor: not-allowed; }
    .challan-status-badge { display: inline-block; padding: 0.22rem 0.65rem; border-radius: 16px; font-size: 0.74rem; font-weight: 700; white-space: nowrap; }
    .cs-none { background: #edf2f7; color: #4a5568; }
    .cs-pending { background: #fef3c7; color: #b45309; }
    .cs-paid { background: #ebf8ff; color: #2b6cb0; }
    .cs-verified { background: #dcfce7; color: #166534; }
    .cs-rejected { background: #fee2e2; color: #b91c1c; }
    .cs-expired { background: #e2e8f0; color: #475569; }
    .empty-state { text-align: center; padding: 4rem 1.5rem; background: #ffffff; border: 2px dashed #cbd5e0; border-radius: 12px; color: #718096; }
    .empty-icon { font-size: 56px; width: 56px; height: 56px; color: #a0aec0; margin-bottom: 0.5rem; }
    .empty-state h3 { margin: 0.5rem 0 0.25rem; color: #2d3748; font-weight: 600; }
    .loading-box { text-align: center; padding: 3rem; color: #718096; }
    .spinner { width: 32px; height: 32px; border: 3px solid #edf2f7; border-top-color: #015C3A; border-radius: 50%; animation: spin 0.8s linear infinite; margin: 0 auto 1rem; }
    @keyframes spin { to { transform: rotate(360deg); } }
    .confirm-backdrop {
      position: fixed; inset: 0; background: rgba(1, 30, 20, 0.55); backdrop-filter: blur(2px);
      display: flex; align-items: center; justify-content: center; z-index: 1200; padding: 1rem;
    }
    .confirm-modal { background: #fff; border-radius: 12px; width: 100%; max-width: 440px; overflow: hidden; box-shadow: 0 20px 45px rgba(0,0,0,0.25); }
    .confirm-modal__header { background: linear-gradient(135deg, #013828, #015C3A); color: #fff; padding: 1rem 1.25rem; display: flex; align-items: center; gap: 0.6rem; }
    .confirm-modal__header mat-icon { color: #D4AF37; }
    .confirm-modal__header h3 { margin: 0; font-size: 1.05rem; font-weight: 700; }
    .confirm-modal__body { padding: 1.25rem; color: #2d3748; font-size: 0.9rem; line-height: 1.5; }
    .confirm-modal__body p { margin: 0 0 0.65rem; }
    .fee-note { font-size: 0.82rem; color: #4a5568; background: #f0faf4; padding: 0.65rem; border-radius: 8px; border: 1px solid #b7d8c4; }
    .confirm-modal__footer { display: flex; justify-content: flex-end; gap: 0.65rem; padding: 0.85rem 1.25rem; background: #f7fafc; border-top: 1px solid #e2e8f0; }
    .btn-cancel-dlg { padding: 0.5rem 1rem; border-radius: 8px; border: 1px solid #cbd5e0; background: #fff; color: #4a5568; font-weight: 600; cursor: pointer; }
    .btn-confirm-green { padding: 0.5rem 1.1rem; border-radius: 8px; border: none; background: #015C3A; color: #fff; font-weight: 600; cursor: pointer; }
    .btn-confirm-green:disabled { opacity: 0.6; cursor: not-allowed; }
  `]
})
export class ResidentManagementComponent implements OnInit {
  private admin = inject(AdminService);
  private snack = inject(ToastService);
  private dialog = inject(MatDialog);

  residents = signal<ResidentDto[]>([]);
  loading = signal(false);
  searchTerm = signal('');
  assignTarget = signal<ResidentDto | null>(null);
  assigningId = signal<number | null>(null);
  regenTarget = signal<ResidentDto | null>(null);
  regeneratingId = signal<number | null>(null);
  displayed = ['select', 'studentName', 'hostelName', 'block', 'room', 'bed', 'status', 'actions'];

  selectedIds = signal<Set<number>>(new Set());
  selectedCount = computed(() => this.selectedIds().size);
  allVisibleSelected = computed(() => {
    const list = this.filteredResidents();
    const sel = this.selectedIds();
    return list.length > 0 && list.every((r) => !!r.residentId && sel.has(r.residentId));
  });

  bulkOpen = signal(false);
  bulkScope = signal<'all' | 'filtered' | 'selected'>('all');
  bulkPreview = signal<any | null>(null);
  bulkPreviewLoading = signal(false);
  bulkSubmitting = signal(false);
  bulkNotify = signal(true);
  bulkDueDate = signal<Date | null>(new Date(Date.now() + 15 * 86_400_000));
  showSkippedList = signal(false);
  readonly minDueDate = new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
  readonly isCompactScreen = signal(typeof window !== 'undefined' && window.innerWidth < 600);

  @HostListener('window:resize')
  onResize(): void {
    if (typeof window !== 'undefined') {
      this.isCompactScreen.set(window.innerWidth < 600);
    }
  }

  filteredResidents = computed(() => {
    const list = this.residents();
    const query = this.searchTerm().toLowerCase().trim();
    if (!query) return list;

    return list.filter((r) =>
      (r.studentName && r.studentName.toLowerCase().includes(query)) ||
      (r.rollNumber && r.rollNumber.toLowerCase().includes(query)) ||
      (r.cnic && r.cnic.toLowerCase().includes(query)) ||
      (r.hostelName && r.hostelName.toLowerCase().includes(query)) ||
      (r.room && r.room.toLowerCase().includes(query)) ||
      (r.block && r.block.toLowerCase().includes(query))
    );
  });

  ngOnInit() {
    this.load();
  }

  load() {
    this.loading.set(true);
    this.admin.getResidents()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (data) => this.residents.set(data || []),
        error: (err) => {
          console.error('Failed to load residents from API:', err);
          this.snack.error('Failed to load residents: ' + (err?.error?.message || err.message || 'Unknown error'), { duration: 4000 });
        }
      });
  }

  viewDetails(resident: ResidentDto) {
    const ref = this.dialog.open(ResidentDetailDialogComponent, {
      width: 'min(920px, 94vw)',
      maxHeight: '90vh',
      panelClass: 'sd-shell-dialog',
      data: resident
    });
    ref.afterClosed().subscribe((changed) => {
      if (changed) this.load();
    });
  }

  askAssignChallan(resident: ResidentDto) {
    if (resident.currentChallanId) return;
    this.assignTarget.set(resident);
  }

  confirmAssignChallan() {
    const target = this.assignTarget();
    if (!target?.residentId) return;
    this.assigningId.set(target.residentId);
    this.admin.assignChallan(target.residentId)
      .pipe(finalize(() => this.assigningId.set(null)))
      .subscribe({
        next: (res: any) => {
          this.assignTarget.set(null);
          this.snack.success(res?.message || 'Annual challan assigned successfully!');
          this.load();
        },
        error: (err) => {
          this.assignTarget.set(null);
          this.snack.error(err?.error?.message || 'Error assigning challan');
        }
      });
  }

  askRegenerateCard(resident: ResidentDto) {
    this.regenTarget.set(resident);
  }

  confirmRegenerateCard() {
    const target = this.regenTarget();
    if (!target?.residentId) return;
    this.regeneratingId.set(target.residentId);
    this.admin
      .regenerateResidentCard(target.residentId)
      .pipe(finalize(() => this.regeneratingId.set(null)))
      .subscribe({
        next: (res) => {
          this.regenTarget.set(null);
          this.snack.success(res?.message || 'Resident card QR regenerated!');
        },
        error: (err) => {
          this.regenTarget.set(null);
          this.snack.error(err?.error?.message || 'Failed to regenerate card QR');
        },
      });
  }

  getChallanBadgeClass(status?: string): string {
    if (!status || status === 'Not Assigned') return 'cs-none';
    if (status === 'Verified') return 'cs-verified';
    if (status.startsWith('Paid')) return 'cs-paid';
    if (status === 'Rejected') return 'cs-rejected';
    if (status === 'Expired') return 'cs-expired';
    return 'cs-pending';
  }

  isSelected(residentId: number): boolean {
    return this.selectedIds().has(residentId);
  }

  toggleSelect(residentId: number, checked: boolean): void {
    const next = new Set(this.selectedIds());
    if (checked) next.add(residentId);
    else next.delete(residentId);
    this.selectedIds.set(next);
  }

  toggleSelectAll(checked: boolean): void {
    const next = new Set(this.selectedIds());
    for (const r of this.filteredResidents()) {
      if (!r.residentId) continue;
      if (checked) next.add(r.residentId);
      else next.delete(r.residentId);
    }
    this.selectedIds.set(next);
  }

  openBulkChallanModal(scope: 'all' | 'filtered' | 'selected'): void {
    this.bulkScope.set(scope);
    this.showSkippedList.set(false);
    this.bulkNotify.set(true);
    this.bulkOpen.set(true);
    this.loadBulkPreview(scope);
  }

  onBulkScopeChange(scope: 'all' | 'filtered' | 'selected'): void {
    this.bulkScope.set(scope);
    this.loadBulkPreview(scope);
  }

  private loadBulkPreview(scope: 'all' | 'filtered' | 'selected'): void {
    let residentIds: number[] | undefined;
    if (scope === 'selected') {
      residentIds = Array.from(this.selectedIds());
    } else if (scope === 'filtered') {
      residentIds = this.filteredResidents()
        .map((r) => r.residentId)
        .filter((id): id is number => Boolean(id));
    }
    const apiScope: 'all' | 'filtered' | 'selected' = scope === 'filtered' ? 'selected' : scope;

    this.bulkPreviewLoading.set(true);
    this.admin
      .previewBulkResidentChallans({ scope: apiScope, residentIds })
      .pipe(finalize(() => this.bulkPreviewLoading.set(false)))
      .subscribe({
        next: (res) => {
          this.bulkPreview.set(res);
          if (res?.defaultDueDate) {
            const [y, m, d] = String(res.defaultDueDate).split('-').map(Number);
            if (y && m && d) this.bulkDueDate.set(new Date(y, m - 1, d));
          }
        },
        error: (err) => this.snack.error(err?.error?.message || 'Failed to load challan preview.'),
      });
  }

  submitBulkChallans(): void {
    const dt = this.bulkDueDate();
    if (!dt || isNaN(dt.getTime())) {
      this.snack.error('Please select a valid due date.');
      return;
    }
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    const dueDate = `${y}-${m}-${d}`;

    const scope = this.bulkScope();
    const residentIds =
      scope === 'selected'
        ? Array.from(this.selectedIds())
        : scope === 'filtered'
          ? this.filteredResidents()
              .map((r) => r.residentId)
              .filter((id): id is number => Boolean(id))
          : undefined;
    const apiScope: 'all' | 'filtered' | 'selected' = scope === 'filtered' ? 'selected' : scope;

    this.bulkSubmitting.set(true);
    this.admin
      .assignBulkResidentChallans({
        scope: apiScope,
        residentIds,
        dueDate,
        notify: this.bulkNotify(),
      })
      .pipe(finalize(() => this.bulkSubmitting.set(false)))
      .subscribe({
        next: (res) => {
          this.bulkOpen.set(false);
          this.selectedIds.set(new Set());
          this.snack.success(`${res.assigned} assigned, ${res.skipped?.length || 0} skipped`);
          this.load();
        },
        error: (err) => this.snack.error(err?.error?.message || 'Bulk challan assignment failed.'),
      });
  }
}
