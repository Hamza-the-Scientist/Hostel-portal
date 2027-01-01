import { Component, Inject, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { MatTableModule } from '@angular/material/table';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { ToastService } from '../../core/toast.service';
import { finalize } from 'rxjs/operators';
import { AdminService } from '../../core/admin/admin.service';
import { PaymentRecordDto } from '../../core/models/admin.model';
import { StudentAvatarComponent } from '../../shared/student-avatar/student-avatar.component';
import { ModalShellComponent } from '../../shared/modal-shell/modal-shell.component';

@Component({
  selector: 'app-payment-slip-review-dialog',
  standalone: true,
  imports: [CommonModule, DatePipe, DecimalPipe, FormsModule, MatIconModule, MatDialogModule, StudentAvatarComponent, ModalShellComponent],
  template: `
    <app-modal-shell
      [title]="'Challan ' + (data.challanNumber || '—')"
      [subtitle]="(data.studentName || 'Unknown') + ' • ' + (data.rollNumber || data.cnic)"
      size="detail"
      [overlay]="false"
      (closed)="close()"
    >
      <app-student-avatar
        modal-header-extra
        [studentId]="data.studentId"
        [name]="data.studentName"
        [hasPhoto]="data.hasPhoto"
        [photoVersion]="data.photoVersion"
        [size]="46"
      ></app-student-avatar>
      <div class="detail-grid">
          <div class="kv"><span class="k">Fee Type</span><span class="v">{{ formatType(data.type) }}</span></div>
          <div class="kv"><span class="k">Amount</span><span class="v">PKR {{ data.amount | number:'1.0-0' }}</span></div>
          <div class="kv"><span class="k">Challan Status</span><span class="v">{{ data.status }}</span></div>
          <div class="kv"><span class="k">Due Date</span><span class="v">{{ data.dueDate ? (data.dueDate | date:'mediumDate') : '—' }}</span></div>
          <div class="kv"><span class="k">Transaction / Challan ID</span><span class="v mono">{{ data.transactionRef || '—' }}</span></div>
          <div class="kv"><span class="k">Deposit Date</span><span class="v">{{ data.depositDate ? (data.depositDate | date:'mediumDate') : '—' }}</span></div>
        </div>

        <div class="slip-section">
          <div class="section-title">Uploaded Deposit Slip</div>
          <div *ngIf="data.eligibilityWarning" class="error-box" style="margin-bottom:0.65rem; border:1px solid #fecaca;">
            <strong>Verification Blocked (Not Eligible):</strong> {{ data.eligibilityWarning }}
          </div>
          <div *ngIf="!data.submissionId" class="empty-slip">No deposit slip has been uploaded yet.</div>
          <div *ngIf="data.submissionId && loadingSlip()" class="empty-slip">Loading deposit slip...</div>
          <div *ngIf="data.submissionId && !loadingSlip() && slipError()" class="error-box">{{ slipError() }}</div>

          <div *ngIf="data.submissionId && !loadingSlip() && slipUrl()" class="slip-viewer">
            <img *ngIf="!isPdf()" [src]="slipUrl()" alt="Deposit Slip" />
            <iframe *ngIf="isPdf()" [src]="safePdfUrl()" title="Deposit Slip PDF"></iframe>
          </div>
        </div>

        <div class="reject-panel" *ngIf="showRejectBox()">
          <label class="reject-label">Rejection Reason (Required)</label>
          <textarea
            rows="2"
            [(ngModel)]="rejectReason"
            placeholder="Explain why the slip is rejected so the student can re-upload..."
          ></textarea>
          <div class="reject-actions">
            <button type="button" class="btn-outline" (click)="showRejectBox.set(false)" [disabled]="acting()">Cancel</button>
            <button type="button" class="btn-danger" (click)="confirmReject()" [disabled]="acting() || !rejectReason.trim()">
              {{ acting() ? 'Rejecting...' : 'Confirm Reject' }}
            </button>
          </div>
        </div>
      <div modal-footer style="display:flex; width:100%; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
        <div class="left-actions" *ngIf="data.submissionId && data.status !== 'Verified'">
          <button
            type="button"
            class="btn-verify"
            [disabled]="acting() || data.submissionStatus === 'Rejected' || !!data.eligibilityWarning"
            (click)="verify()"
          >
            {{ acting() ? 'Processing...' : 'Verify Payment' }}
          </button>
          <button
            type="button"
            class="btn-danger"
            *ngIf="!showRejectBox() && data.submissionStatus !== 'Rejected'"
            [disabled]="acting()"
            (click)="showRejectBox.set(true)"
          >
            Reject Slip
          </button>
        </div>
        <button type="button" class="btn-outline" style="margin-left:auto;" (click)="close()">Close</button>
      </div>
    </app-modal-shell>
  `,
  styles: [`
    .slip-dialog { font-family: 'Inter', 'Segoe UI', sans-serif; }
    .dialog-header { background: linear-gradient(135deg, #013828, #015C3A); color: #fff; padding: 1.25rem 1.5rem; margin: -24px 0 0; }
    .header-student { display: flex; align-items: center; gap: 0.9rem; }
    .dialog-header h2 { margin: 0; font-size: 1.15rem; font-weight: 700; }
    .dialog-header p { margin: 0.2rem 0 0; font-size: 0.84rem; color: rgba(255,255,255,0.85); }
    .dialog-body { padding: 1.25rem 1.5rem; max-height: 70vh; overflow-y: auto; display: flex; flex-direction: column; gap: 1rem; }
    .detail-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.55rem; }
    .kv { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 0.55rem 0.75rem; display: flex; flex-direction: column; gap: 0.15rem; }
    .k { font-size: 0.72rem; font-weight: 700; color: #64748b; text-transform: uppercase; }
    .v { font-size: 0.88rem; font-weight: 600; color: #0f172a; }
    .mono { font-family: monospace; }
    .section-title { font-size: 0.78rem; font-weight: 800; color: #015C3A; text-transform: uppercase; margin-bottom: 0.5rem; }
    .empty-slip { padding: 1.5rem; text-align: center; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 10px; color: #64748b; }
    .error-box { padding: 0.9rem; background: #fef2f2; color: #991b1b; border-radius: 8px; }
    .slip-viewer { border: 1px solid #cbd5e1; border-radius: 10px; overflow: hidden; background: #f8fafc; text-align: center; }
    .slip-viewer img { max-width: 100%; max-height: 380px; object-fit: contain; display: block; margin: 0 auto; }
    .slip-viewer iframe { width: 100%; height: 380px; border: none; }
    .reject-panel { background: #fef2f2; border: 1px solid #fecaca; border-radius: 10px; padding: 0.85rem; display: flex; flex-direction: column; gap: 0.5rem; }
    .reject-label { font-size: 0.82rem; font-weight: 700; color: #991b1b; }
    .reject-panel textarea { width: 100%; border: 1px solid #fca5a5; border-radius: 6px; padding: 0.5rem; font-family: inherit; box-sizing: border-box; }
    .reject-actions { display: flex; justify-content: flex-end; gap: 0.5rem; }
    .dialog-footer { display: flex; justify-content: space-between; align-items: center; padding: 0.9rem 1.5rem 0.5rem; border-top: 1px solid #e2e8f0; gap: 0.75rem; }
    .left-actions { display: flex; gap: 0.55rem; }
    .btn-verify { background: #015C3A; color: #fff; border: none; border-radius: 8px; padding: 0.55rem 1.1rem; font-weight: 700; cursor: pointer; }
    .btn-danger { background: #c53030; color: #fff; border: none; border-radius: 8px; padding: 0.55rem 1.1rem; font-weight: 700; cursor: pointer; }
    .btn-outline { background: #fff; color: #015C3A; border: 1.5px solid #015C3A; border-radius: 8px; padding: 0.5rem 1rem; font-weight: 700; cursor: pointer; }
    button:disabled { opacity: 0.55; cursor: not-allowed; }
  `],
})
export class PaymentSlipReviewDialogComponent implements OnInit, OnDestroy {
  private admin = inject(AdminService);
  private snack = inject(ToastService);
  private sanitizer = inject(DomSanitizer);
  private dialogRef = inject(MatDialogRef<PaymentSlipReviewDialogComponent>);

  readonly loadingSlip = signal(false);
  readonly acting = signal(false);
  readonly showRejectBox = signal(false);
  readonly slipError = signal('');
  readonly slipUrl = signal<string | null>(null);
  readonly safePdfUrl = signal<SafeResourceUrl | null>(null);
  readonly isPdf = signal(false);
  rejectReason = '';
  private rawObjectUrl: string | null = null;
  private changed = false;

  constructor(@Inject(MAT_DIALOG_DATA) public data: PaymentRecordDto) {}

  ngOnInit() {
    if (this.data.submissionId) {
      this.loadingSlip.set(true);
      this.admin
        .getPaymentSlipBlob(this.data.submissionId)
        .pipe(finalize(() => this.loadingSlip.set(false)))
        .subscribe({
          next: (blob) => {
            const pdf = blob.type === 'application/pdf' || this.data.slipMimeType === 'application/pdf';
            this.isPdf.set(pdf);
            this.rawObjectUrl = URL.createObjectURL(blob);
            this.slipUrl.set(this.rawObjectUrl);
            if (pdf) {
              this.safePdfUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(this.rawObjectUrl));
            }
          },
          error: (err) => {
            this.slipError.set(err?.error?.message || 'Failed to load deposit slip.');
          },
        });
    }
  }

  ngOnDestroy() {
    if (this.rawObjectUrl) {
      URL.revokeObjectURL(this.rawObjectUrl);
    }
  }

  formatType(t?: string): string {
    if (t === 'ProcessingFee') return 'Processing Fee (Rs. 100)';
    if (t === 'FinalAllocationFee') return 'Final Allocation Fee (Rs. 12,000)';
    return 'Annual Resident Fee';
  }

  verify() {
    if (!this.data.submissionId) return;
    this.acting.set(true);
    this.admin
      .verifyPaymentSubmission(this.data.submissionId)
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: () => {
          this.changed = true;
          this.snack.success('Payment verified successfully.');
          this.dialogRef.close(true);
        },
        error: (err) => {
          this.snack.error(err?.error?.message || 'Failed to verify payment.');
        },
      });
  }

  confirmReject() {
    if (!this.data.submissionId || !this.rejectReason.trim()) return;
    this.acting.set(true);
    this.admin
      .rejectPaymentSubmission(this.data.submissionId, this.rejectReason.trim())
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: () => {
          this.changed = true;
          this.snack.success('Payment slip rejected. Student has been notified.');
          this.dialogRef.close(true);
        },
        error: (err) => {
          this.snack.error(err?.error?.message || 'Failed to reject payment.');
        },
      });
  }

  close() {
    this.dialogRef.close(this.changed);
  }
}

@Component({
  selector: 'app-admin-payments',
  standalone: true,
  imports: [CommonModule, DecimalPipe, MatTableModule, MatIconModule, MatDialogModule, StudentAvatarComponent],
  template: `
    <div class="admin-list-page">
      <div class="page-header">
        <div>
          <h2 class="page-title">Payments &amp; Challans</h2>
          <p class="page-subtitle">Review deposit slips, verify payments, and manage student challans</p>
        </div>
        <div class="filters-row">
          <div class="filter-group">
            <label for="paymentTypeFilter">Fee Type</label>
            <select id="paymentTypeFilter" [value]="typeFilter()" (change)="onTypeChange($event)" class="status-select">
              <option value="all">All Types</option>
              <option value="ProcessingFee">Processing Fee (Rs. 100)</option>
              <option value="FinalAllocationFee">Final Allocation (Rs. 12,000)</option>
              <option value="AnnualResidentFee">Annual Resident Fee</option>
            </select>
          </div>
          <div class="filter-group">
            <label for="paymentStatusFilter">Status</label>
            <select id="paymentStatusFilter" [value]="statusFilter()" (change)="onStatusChange($event)" class="status-select">
              <option value="all">All</option>
              <option value="pending">Pending (Slip Submitted)</option>
              <option value="issued">Issued (Unpaid)</option>
              <option value="verified">Verified</option>
              <option value="expired">Expired</option>
            </select>
          </div>
        </div>
      </div>

      <div class="loading-bar" *ngIf="loading()">
        <div class="loading-bar-inner"></div>
      </div>

      <div class="error-banner" *ngIf="!loading() && errorMessage()" role="alert" style="display:flex;justify-content:space-between;align-items:center;gap:12px;background:#fef2f2;border:1px solid #fecaca;color:#991b1b;padding:0.85rem 1rem;border-radius:10px;margin-bottom:1rem;">
        <span>{{ errorMessage() }}</span>
        <button type="button" class="btn-outline" (click)="loadPayments(statusFilter(), typeFilter())">Retry</button>
      </div>

      <div class="empty-state" *ngIf="!loading() && !errorMessage() && payments().length === 0">
        <mat-icon class="empty-icon">receipt_long</mat-icon>
        <h3>No records found</h3>
        <p>There are no payment records matching the current filter.</p>
      </div>

      <div class="table-wrapper" *ngIf="!loading() && !errorMessage() && payments().length > 0">
        <div class="table-header-bar">
          <span class="record-count">
            <mat-icon>payments</mat-icon>
            {{ payments().length }} record{{ payments().length === 1 ? '' : 's' }} found
          </span>
        </div>
        <table mat-table [dataSource]="payments()" class="styled-table">
          <ng-container matColumnDef="challanNumber">
            <th mat-header-cell *matHeaderCellDef>Challan #</th>
            <td mat-cell *matCellDef="let p">
              <span class="mono-text">{{ p.challanNumber || '—' }}</span>
            </td>
          </ng-container>

          <ng-container matColumnDef="studentName">
            <th mat-header-cell *matHeaderCellDef>Student</th>
            <td mat-cell *matCellDef="let p">
              <div class="name-cell">
                <app-student-avatar
                  [studentId]="p.studentId"
                  [name]="p.studentName"
                  [hasPhoto]="p.hasPhoto"
                  [photoVersion]="p.photoVersion"
                  [size]="34"
                ></app-student-avatar>
                <div>
                  <div class="primary-text">{{ p.studentName || 'Unknown' }}</div>
                  <div class="sub-text">{{ p.rollNumber || p.cnic }}</div>
                </div>
              </div>
            </td>
          </ng-container>

          <ng-container matColumnDef="type">
            <th mat-header-cell *matHeaderCellDef>Type</th>
            <td mat-cell *matCellDef="let p">{{ formatType(p.type) }}</td>
          </ng-container>

          <ng-container matColumnDef="amount">
            <th mat-header-cell *matHeaderCellDef>Amount (PKR)</th>
            <td mat-cell *matCellDef="let p">
              <strong>{{ p.amount | number:'1.0-0' }}</strong>
            </td>
          </ng-container>

          <ng-container matColumnDef="transactionRef">
            <th mat-header-cell *matHeaderCellDef>Transaction ID</th>
            <td mat-cell *matCellDef="let p">
              <span class="mono-text" *ngIf="p.transactionRef">{{ p.transactionRef }}</span>
              <span *ngIf="!p.transactionRef">—</span>
            </td>
          </ng-container>

          <ng-container matColumnDef="status">
            <th mat-header-cell *matHeaderCellDef>Status</th>
            <td mat-cell *matCellDef="let p">
              <span class="status-badge"
                [class.badge-warning]="p.status === 'SlipSubmitted' || p.status === 'Issued'"
                [class.badge-success]="p.status === 'Verified'"
                [class.badge-danger]="p.status === 'Expired' || p.status === 'Cancelled'">
                {{ p.status === 'SlipSubmitted' ? 'Slip Submitted' : p.status }}
              </span>
            </td>
          </ng-container>

          <ng-container matColumnDef="actions">
            <th mat-header-cell *matHeaderCellDef>Actions</th>
            <td mat-cell *matCellDef="let p">
              <button type="button" class="action-btn" title="Review Slip & Payment" (click)="openReview(p)">
                <mat-icon>visibility</mat-icon>
              </button>
            </td>
          </ng-container>

          <tr mat-header-row *matHeaderRowDef="displayed"></tr>
          <tr mat-row *matRowDef="let row; columns: displayed;" class="data-row"></tr>
        </table>
      </div>
    </div>
  `,
  styles: [`
    .admin-list-page { font-family: 'Inter', 'Segoe UI', sans-serif; }
    .page-header { display: flex; justify-content: space-between; align-items: flex-end; gap: 1rem; margin-bottom: 1.25rem; flex-wrap: wrap; }
    .page-title { margin: 0; color: #013828; font-size: 1.5rem; font-weight: 700; }
    .page-subtitle { margin: 0.25rem 0 0; color: #4a5568; font-size: 0.88rem; }
    .filters-row { display: flex; gap: 0.85rem; flex-wrap: wrap; }
    .filter-group { display: flex; align-items: center; gap: 0.45rem; }
    .filter-group label { font-size: 0.82rem; font-weight: 600; color: #2d3748; }
    .status-select { padding: 0.5rem 0.9rem; border: 1px solid #cbd5e0; border-radius: 8px; background: #fff; font-size: 0.86rem; color: #1a202c; }
    .loading-bar { width: 100%; height: 3px; background: #e2e8f0; border-radius: 2px; overflow: hidden; margin-bottom: 1rem; }
    .loading-bar-inner { width: 40%; height: 100%; background: linear-gradient(90deg, #015C3A, #D4AF37); animation: loadSlide 1.2s ease-in-out infinite; }
    @keyframes loadSlide { 0% { transform: translateX(-100%); } 100% { transform: translateX(350%); } }
    .empty-state { text-align: center; padding: 3.5rem 1rem; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; }
    .empty-icon { font-size: 48px; width: 48px; height: 48px; color: #a0aec0; }
    .empty-state h3 { margin: 0.5rem 0 0.25rem; color: #2d3748; }
    .empty-state p { margin: 0; color: #718096; font-size: 0.9rem; }
    .table-wrapper { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.06); }
    .table-header-bar { padding: 0.75rem 1rem; background: #f8fafc; border-bottom: 1px solid #e2e8f0; }
    .record-count { display: inline-flex; align-items: center; gap: 0.4rem; font-size: 0.85rem; font-weight: 600; color: #015C3A; }
    .record-count mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .styled-table { width: 100%; }
    :host ::ng-deep .mat-mdc-header-row { background: linear-gradient(135deg, #013828, #015C3A) !important; }
    :host ::ng-deep .mat-mdc-header-cell { color: #ddd22eff !important; font-weight: 700 !important; font-size: 0.84rem !important; }
    :host ::ng-deep .data-row:hover { background: #f0faf4 !important; }
    .name-cell { display: flex; align-items: center; gap: 0.65rem; }
    .primary-text { font-weight: 600; color: #1a202c; }
    .sub-text { font-size: 0.78rem; color: #718096; }
    .mono-text { font-family: monospace; background: #f1f5f9; padding: 0.15rem 0.45rem; border-radius: 4px; font-size: 0.84rem; }
    .status-badge { display: inline-block; padding: 0.22rem 0.7rem; border-radius: 20px; font-size: 0.76rem; font-weight: 600; }
    .badge-warning { background: #fef3c7; color: #b45309; }
    .badge-success { background: #e6ffed; color: #22543d; }
    .badge-danger { background: #fff5f5; color: #c53030; }
    .action-btn { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 8px; border: none; background: #ebf8ff; color: #2b6cb0; cursor: pointer; }
    .action-btn:hover { background: #bee3f8; }
  `],
})
export class AdminPaymentsComponent implements OnInit {
  private admin = inject(AdminService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private dialog = inject(MatDialog);

  payments = signal<PaymentRecordDto[]>([]);
  loading = signal(true);
  errorMessage = signal('');
  statusFilter = signal<string>('all');
  typeFilter = signal<string>('all');
  displayed = ['challanNumber', 'studentName', 'type', 'amount', 'transactionRef', 'status', 'actions'];

  ngOnInit() {
    this.route.queryParams.subscribe((params) => {
      const st = (params['status'] || 'all').toLowerCase();
      const tp = params['type'] || 'all';
      this.statusFilter.set(st);
      this.typeFilter.set(tp);
      this.loadPayments(st, tp);
    });
  }

  onStatusChange(event: Event) {
    const val = (event.target as HTMLSelectElement).value;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        status: val === 'all' ? null : val,
        type: this.typeFilter() === 'all' ? null : this.typeFilter(),
      },
      queryParamsHandling: 'merge',
    });
  }

  onTypeChange(event: Event) {
    const val = (event.target as HTMLSelectElement).value;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        type: val === 'all' ? null : val,
        status: this.statusFilter() === 'all' ? null : this.statusFilter(),
      },
      queryParamsHandling: 'merge',
    });
  }

  loadPayments(status: string, type: string) {
    this.loading.set(true);
    this.errorMessage.set('');
    this.admin
      .getPayments(status === 'all' ? null : status, type === 'all' ? null : type)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (rows) => this.payments.set(rows || []),
        error: (err) => {
          this.payments.set([]);
          this.errorMessage.set(err?.error?.message || 'Failed to load payment records.');
        },
      });
  }

  formatType(t?: string): string {
    if (t === 'ProcessingFee') return 'Processing Fee';
    if (t === 'FinalAllocationFee') return 'Final Allocation';
    return 'Annual Resident';
  }

  openReview(row: PaymentRecordDto) {
    const ref = this.dialog.open(PaymentSlipReviewDialogComponent, {
      data: row,
      width: 'min(920px, 94vw)',
      maxHeight: '90vh',
      panelClass: 'sd-shell-dialog',
    });
    ref.afterClosed().subscribe((changed) => {
      if (changed) {
        this.loadPayments(this.statusFilter(), this.typeFilter());
      }
    });
  }
}
