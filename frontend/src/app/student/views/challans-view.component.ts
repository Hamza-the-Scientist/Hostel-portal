import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { finalize } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { StudentJourneyService } from '../student-journey.service';

export interface StudentChallanItemDto {
  challanId: number;
  challanNumber: string;
  type: 'ProcessingFee' | 'FinalAllocationFee' | 'AnnualResidentFee';
  academicYear: string;
  amount: number;
  status: 'Issued' | 'SlipSubmitted' | 'Verified' | 'Expired' | 'Cancelled' | string;
  issuedAt: string;
  dueAt: string;
  dueDate: string;
  rejectionReason: string | null;
  transactionReference: string | null;
  verifiedAt: string | null;
  latestSubmission: {
    submissionId: number;
    transactionRef: string;
    depositDate: string;
    originalName: string;
    mimeType: string;
    status: 'Submitted' | 'Verified' | 'Rejected';
    rejectionReason: string | null;
    submittedAt: string;
    verifiedAt: string | null;
  } | null;
}

export interface StudentChallansResponseDto {
  challans: StudentChallanItemDto[];
  bankDetails: {
    bankName: string;
    accountTitle: string;
    accountNumberOrIban: string;
    branchName: string;
    paymentInstructions: string;
  };
  allocationOpen: boolean;
  applicationDeadline: string | null;
}

@Component({
  selector: 'app-challans-view',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe, DecimalPipe],
  template: `
    <div class="view-container">
      <div class="view-header">
        <div>
          <h2>Challans &amp; Fee Receipts</h2>
          <p class="subtitle">Download official Sindh University challans, upload bank deposit slips, and download verified receipts.</p>
        </div>
        <button type="button" class="btn-outline" (click)="loadChallans()" [disabled]="loading()">
          {{ loading() ? 'Refreshing...' : 'Refresh' }}
        </button>
      </div>

      <div *ngIf="loading()" class="state-card">Loading your fee records...</div>

      <div *ngIf="!loading() && errorMessage()" class="error-banner">
        <span>{{ errorMessage() }}</span>
        <button type="button" class="btn-outline" (click)="loadChallans()">Retry</button>
      </div>

      <ng-container *ngIf="!loading() && data() as d">
        <!-- Step 6 Allocated Seat & Live Countdown Banner -->
        <div class="alloc-banner" *ngIf="journeyService.journey()?.application?.allocation as alloc">
          <div class="alloc-info">
            <span class="type-badge">Provisional Seat Allocation</span>
            <h3>{{ alloc.hostelName }} &bull; {{ alloc.blockName }} &bull; Room {{ alloc.roomNumber }} &bull; Bed {{ alloc.bedLabel }}</h3>
            <p class="muted" *ngIf="alloc.deadlineAt">
              Payment Deadline: {{ alloc.deadlineAt | date:'medium' }}
            </p>
          </div>
          <div class="countdown-box" *ngIf="countdownText()">
            <span class="cd-label">Time Remaining</span>
            <span class="cd-value">{{ countdownText() }}</span>
          </div>
        </div>

        <!-- Bank Details Card -->
        <div class="bank-card" *ngIf="d.bankDetails as b">
          <div class="bank-title">Designated Bank Deposit Account</div>
          <div class="bank-grid">
            <div><span class="lbl">Bank:</span> <strong>{{ b.bankName }}</strong> ({{ b.branchName }})</div>
            <div><span class="lbl">Account Title:</span> <strong>{{ b.accountTitle }}</strong></div>
            <div><span class="lbl">Account / IBAN:</span> <code>{{ b.accountNumberOrIban }}</code></div>
          </div>
          <p class="bank-note" *ngIf="b.paymentInstructions">{{ b.paymentInstructions }}</p>
        </div>

        <div *ngIf="d.challans.length === 0" class="state-card">
          No fee challans have been issued for your account yet.
        </div>

        <div class="challans-list" *ngIf="d.challans.length > 0">
          <div class="challan-card" *ngFor="let c of d.challans">
            <div class="card-top">
              <div>
                <span class="type-badge">{{ formatType(c.type) }}</span>
                <h3>Challan #{{ c.challanNumber }}</h3>
                <p class="muted">Academic Year: {{ c.academicYear || '—' }} &bull; Due: {{ (c.dueAt || c.dueDate) | date:'mediumDate' }}</p>
              </div>
              <div class="amount-col">
                <div class="amount">PKR {{ c.amount | number:'1.0-0' }}</div>
                <span
                  class="status-pill"
                  [class.pill-yellow]="c.status === 'Issued'"
                  [class.pill-blue]="c.status === 'SlipSubmitted'"
                  [class.pill-green]="c.status === 'Verified'"
                  [class.pill-red]="c.status === 'Expired' || c.status === 'Cancelled'"
                >
                  {{ formatStatus(c.status) }}
                </span>
              </div>
            </div>

            <div class="pdf-actions">
              <button
                type="button"
                class="btn-outline"
                [disabled]="downloadingId() === c.challanId"
                (click)="downloadPdf(c, 'pdf')"
              >
                {{ downloadingId() === c.challanId ? 'Downloading...' : 'Download Challan PDF' }}
              </button>
              <button
                type="button"
                class="btn-primary"
                *ngIf="c.status === 'Verified'"
                [disabled]="downloadingId() === c.challanId"
                (click)="downloadPdf(c, 'receipt')"
              >
                Download Official Receipt
              </button>
            </div>

            <!-- Rejection Alert -->
            <div *ngIf="c.status === 'Issued' && c.rejectionReason" class="reject-alert">
              <strong>Previous Slip Rejected:</strong> {{ c.rejectionReason }}. Please upload a corrected deposit slip below.
            </div>

            <!-- Read-only Slip Summary when SlipSubmitted or Verified -->
            <div *ngIf="(c.status === 'SlipSubmitted' || c.status === 'Verified') && c.latestSubmission as sub" class="readonly-slip">
              <div class="kv-row">
                <span><strong>Transaction / Challan ID:</strong> <code>{{ sub.transactionRef }}</code></span>
                <span><strong>Deposit Date:</strong> {{ sub.depositDate | date:'mediumDate' }}</span>
                <span><strong>Uploaded File:</strong> {{ sub.originalName }}</span>
              </div>
              <p class="muted small" *ngIf="c.status === 'SlipSubmitted'">
                Your deposit slip is awaiting verification by the Provost Office.
              </p>
            </div>

            <!-- Closed Payment Window Notice (FinalAllocationFee past deadline before round closes) -->
            <div *ngIf="isFinalWindowClosed(c)" class="reject-alert">
              Payment window closed. Your allocation will be released when the round closes.
            </div>

            <!-- Upload Deposit Slip Form (when Issued and window open) -->
            <div *ngIf="c.status === 'Issued' && !isFinalWindowClosed(c)" class="slip-form">
              <h4>Submit Bank Deposit Slip</h4>
              <div class="form-grid">
                <div class="field">
                  <label>Transaction / Challan ID (6-30 alphanumeric)</label>
                  <input
                    type="text"
                    [(ngModel)]="formState[c.challanId].transactionRef"
                    placeholder="e.g. HBL2026123456"
                    maxlength="30"
                  />
                </div>
                <div class="field">
                  <label>Deposit Date</label>
                  <input
                    type="date"
                    [(ngModel)]="formState[c.challanId].depositDate"
                    [max]="todayStr"
                  />
                </div>
                <div class="field">
                  <label>Deposit Slip (JPG, PNG or PDF, max 5 MB)</label>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.pdf"
                    (change)="onFileSelected(c.challanId, $event)"
                  />
                </div>
              </div>
              <div class="form-actions">
                <button
                  type="button"
                  class="btn-primary"
                  [disabled]="submittingId() === c.challanId"
                  (click)="submitSlip(c)"
                >
                  {{ submittingId() === c.challanId ? 'Uploading Slip...' : 'Submit Deposit Slip' }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </ng-container>
    </div>
  `,
  styles: [`
    .view-container { max-width: 960px; margin: 0 auto; display: flex; flex-direction: column; gap: 1rem; }
    .view-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap; }
    .view-header h2 { font-size: 1.5rem; font-weight: 800; color: var(--color-primary-deep); margin: 0 0 0.25rem; }
    .subtitle { color: var(--color-text-muted); font-size: 0.9rem; margin: 0; }
    .state-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 2rem; text-align: center; color: #64748b; }
    .error-banner { background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; border-radius: 12px; padding: 1rem; display: flex; justify-content: space-between; align-items: center; }
    .bank-card { background: #f4fbf7; border: 1px solid #b7d8c4; border-radius: 12px; padding: 1rem 1.25rem; }
    .alloc-banner { background: linear-gradient(135deg, #013828, #015C3A); color: #fff; border-radius: 14px; padding: 1.15rem 1.35rem; display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; }
    .alloc-banner h3 { margin: 0.35rem 0 0.2rem; font-size: 1.1rem; color: #fff; }
    .alloc-banner .muted { color: rgba(255,255,255,0.82); }
    .alloc-banner .type-badge { background: #D4AF37; color: #013828; }
    .countdown-box { background: rgba(255,255,255,0.14); border: 1px solid rgba(212,175,55,0.6); border-radius: 10px; padding: 0.6rem 1rem; text-align: center; min-width: 170px; }
    .cd-label { display: block; font-size: 0.72rem; text-transform: uppercase; color: #D4AF37; font-weight: 700; }
    .cd-value { font-size: 1.15rem; font-weight: 800; font-family: monospace; color: #fff; }
    .bank-title { font-weight: 800; color: #015C3A; font-size: 0.85rem; text-transform: uppercase; margin-bottom: 0.5rem; }
    .bank-grid { display: flex; gap: 1.25rem; flex-wrap: wrap; font-size: 0.88rem; color: #1e293b; }
    .bank-note { margin: 0.5rem 0 0; font-size: 0.82rem; color: #475569; }
    .challans-list { display: flex; flex-direction: column; gap: 1.15rem; }
    .challan-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 1.35rem; box-shadow: 0 2px 8px rgba(0,0,0,0.04); display: flex; flex-direction: column; gap: 1rem; }
    .card-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap; }
    .type-badge { background: rgba(1,92,58,0.1); color: #015C3A; font-size: 0.72rem; font-weight: 700; padding: 0.2rem 0.6rem; border-radius: 999px; text-transform: uppercase; }
    .card-top h3 { margin: 0.35rem 0 0.2rem; font-size: 1.15rem; font-weight: 800; color: #013828; }
    .muted { margin: 0; font-size: 0.84rem; color: #64748b; }
    .muted.small { margin-top: 0.5rem; font-size: 0.8rem; }
    .amount-col { text-align: right; }
    .amount { font-size: 1.5rem; font-weight: 900; color: #015C3A; margin-bottom: 0.25rem; }
    .status-pill { display: inline-block; padding: 0.22rem 0.7rem; border-radius: 999px; font-size: 0.75rem; font-weight: 700; }
    .pill-yellow { background: #fef3c7; color: #92400e; }
    .pill-blue { background: #dbeafe; color: #1e40af; }
    .pill-green { background: #dcfce7; color: #166534; }
    .pill-red { background: #fee2e2; color: #991b1b; }
    .pdf-actions { display: flex; gap: 0.75rem; flex-wrap: wrap; }
    .btn-primary { background: #015C3A; color: #fff; border: none; border-radius: 8px; padding: 0.55rem 1.1rem; font-weight: 700; cursor: pointer; }
    .btn-outline { background: #fff; color: #015C3A; border: 1.5px solid #015C3A; border-radius: 8px; padding: 0.5rem 1rem; font-weight: 700; cursor: pointer; }
    button:disabled { opacity: 0.55; cursor: not-allowed; }
    .reject-alert { background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; border-radius: 8px; padding: 0.75rem 1rem; font-size: 0.86rem; }
    .readonly-slip { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 0.9rem 1rem; }
    .kv-row { display: flex; gap: 1.25rem; flex-wrap: wrap; font-size: 0.86rem; color: #0f172a; }
    .slip-form { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 1rem; }
    .slip-form h4 { margin: 0 0 0.75rem; color: #013828; font-size: 0.95rem; }
    .form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.85rem; }
    .field { display: flex; flex-direction: column; gap: 0.3rem; }
    .field label { font-size: 0.78rem; font-weight: 700; color: #334155; }
    .field input { padding: 0.5rem 0.7rem; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 0.86rem; background: #fff; }
    .form-actions { margin-top: 0.9rem; display: flex; justify-content: flex-end; }
  `],
})
export class ChallansViewComponent implements OnInit, OnDestroy {
  private http = inject(HttpClient);
  private snack = inject(MatSnackBar);
  readonly journeyService = inject(StudentJourneyService);
  private base = `${environment.apiBaseUrl}/students/challans`;

  readonly loading = signal(true);
  readonly errorMessage = signal('');
  readonly data = signal<StudentChallansResponseDto | null>(null);
  readonly submittingId = signal<number | null>(null);
  readonly downloadingId = signal<number | null>(null);
  readonly countdownText = signal('');

  readonly todayStr = new Date().toISOString().split('T')[0];
  formState: Record<number, { transactionRef: string; depositDate: string; file: File | null }> = {};
  private clockOffsetMs = 0;
  private timerHandle: any = null;

  ngOnInit() {
    this.loadChallans();
    this.journeyService.loadJourney().subscribe({
      next: (j) => {
        if (j?.serverNow) {
          this.clockOffsetMs = new Date(j.serverNow).getTime() - Date.now();
        }
        this.startCountdown();
      },
      error: () => {},
    });
  }

  ngOnDestroy() {
    if (this.timerHandle) clearInterval(this.timerHandle);
  }

  private startCountdown() {
    if (this.timerHandle) clearInterval(this.timerHandle);
    const tick = () => {
      const deadlineStr = this.journeyService.journey()?.application?.allocation?.deadlineAt;
      if (!deadlineStr) {
        this.countdownText.set('');
        return;
      }
      const diff = new Date(deadlineStr).getTime() - (Date.now() + this.clockOffsetMs);
      if (diff <= 0) {
        this.countdownText.set('EXPIRED');
        return;
      }
      const d = Math.floor(diff / 86400000);
      const h = Math.floor((diff % 86400000) / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      this.countdownText.set(`${d}d ${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`);
    };
    tick();
    this.timerHandle = setInterval(tick, 1000);
  }

  loadChallans() {
    this.loading.set(true);
    this.errorMessage.set('');
    this.http
      .get<StudentChallansResponseDto>(this.base)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (res) => {
          this.data.set(res);
          for (const c of res.challans || []) {
            if (!this.formState[c.challanId]) {
              this.formState[c.challanId] = {
                transactionRef: '',
                depositDate: this.todayStr,
                file: null,
              };
            }
          }
        },
        error: (err) => {
          this.errorMessage.set(err?.error?.message || 'Failed to load challans.');
        },
      });
  }

  isFinalWindowClosed(c: any): boolean {
    if (c.type !== 'FinalAllocationFee' || c.status !== 'Issued') return false;
    const d = c.dueAt || c.dueDate;
    if (!d) return false;
    return new Date(d).getTime() < Date.now() + this.clockOffsetMs;
  }

  formatType(type: string): string {
    if (type === 'ProcessingFee') return 'Processing Fee';
    if (type === 'FinalAllocationFee') return 'Final Allocation Fee';
    return 'Annual Resident Fee';
  }

  formatStatus(status: string): string {
    if (status === 'SlipSubmitted') return 'Slip Submitted (Pending Verification)';
    return status;
  }

  onFileSelected(challanId: number, event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files && input.files[0] ? input.files[0] : null;
    if (!this.formState[challanId]) {
      this.formState[challanId] = { transactionRef: '', depositDate: this.todayStr, file: null };
    }
    this.formState[challanId].file = file;
  }

  downloadPdf(challan: StudentChallanItemDto, kind: 'pdf' | 'receipt') {
    this.downloadingId.set(challan.challanId);
    this.http
      .get(`${this.base}/${challan.challanId}/${kind}`, { responseType: 'blob' })
      .pipe(finalize(() => this.downloadingId.set(null)))
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${kind === 'receipt' ? 'Receipt-' : ''}${challan.challanNumber}.pdf`;
          a.click();
          URL.revokeObjectURL(url);
        },
        error: (err) => {
          this.snack.open(err?.error?.message || 'Failed to download PDF.', 'Close', { duration: 4000 });
        },
      });
  }

  submitSlip(challan: StudentChallanItemDto) {
    const st = this.formState[challan.challanId];
    const txRef = (st?.transactionRef || '').trim();
    if (!/^[A-Za-z0-9]{6,30}$/.test(txRef)) {
      this.snack.open('Transaction ID must be 6 to 30 alphanumeric characters.', 'Close', { duration: 3500 });
      return;
    }
    if (!st?.depositDate) {
      this.snack.open('Please select the deposit date.', 'Close', { duration: 3500 });
      return;
    }
    if (!st?.file) {
      this.snack.open('Please select a deposit slip file (JPG, PNG, or PDF).', 'Close', { duration: 3500 });
      return;
    }

    const fd = new FormData();
    fd.append('transactionRef', txRef);
    fd.append('depositDate', st.depositDate);
    fd.append('file', st.file);

    this.submittingId.set(challan.challanId);
    this.http
      .post(`${this.base}/${challan.challanId}/slip`, fd)
      .pipe(finalize(() => this.submittingId.set(null)))
      .subscribe({
        next: () => {
          this.snack.open('Deposit slip submitted for verification.', '✓', { duration: 3500 });
          this.loadChallans();
          this.journeyService.loadJourney().subscribe({ error: () => {} });
        },
        error: (err) => {
          this.snack.open(err?.error?.message || 'Failed to submit deposit slip.', 'Close', { duration: 4500 });
        },
      });
  }
}
