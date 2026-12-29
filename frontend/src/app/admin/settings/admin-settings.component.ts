import { Component, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable, Subject, of } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { AdminService } from '../../core/admin/admin.service';
import { AllocationStatusService } from '../../core/admin/allocation-status.service';
import { AdminSettingsDto } from '../../core/models/admin.model';
import { ModalShellComponent } from '../../shared/modal-shell/modal-shell.component';

type SettingsSection = 'allocation' | 'fees' | 'bank' | 'session';

@Component({
  selector: 'app-admin-settings',
  standalone: true,
  imports: [CommonModule, DatePipe, DecimalPipe, ReactiveFormsModule, MatIconModule, ModalShellComponent],
  template: `
    <div class="settings-page">
      <div class="page-header">
        <h2>Settings</h2>
        <p class="subtitle">Manage hostel allocation windows, fee schedules, bank details, and the active admission cycle.</p>
      </div>

      <div class="settings-layout">
        <!-- Left Section Navigation -->
        <nav class="settings-nav" aria-label="Settings sections">
          <button
            type="button"
            class="nav-item"
            [class.active]="activeSection() === 'allocation'"
            (click)="activeSection.set('allocation')"
          >
            <mat-icon>event_available</mat-icon>
            <span>Allocation</span>
          </button>
          <button
            type="button"
            class="nav-item"
            [class.active]="activeSection() === 'fees'"
            (click)="activeSection.set('fees')"
          >
            <mat-icon>payments</mat-icon>
            <span>Fees &amp; Deadlines</span>
            <span class="dirty-dot" *ngIf="feesForm.dirty" title="Unsaved changes"></span>
          </button>
          <button
            type="button"
            class="nav-item"
            [class.active]="activeSection() === 'bank'"
            (click)="activeSection.set('bank')"
          >
            <mat-icon>account_balance</mat-icon>
            <span>Bank Details</span>
            <span class="dirty-dot" *ngIf="bankForm.dirty" title="Unsaved changes"></span>
          </button>
          <button
            type="button"
            class="nav-item"
            [class.active]="activeSection() === 'session'"
            (click)="activeSection.set('session')"
          >
            <mat-icon>school</mat-icon>
            <span>Academic Session</span>
            <span class="dirty-dot" *ngIf="sessionForm.dirty" title="Unsaved changes"></span>
          </button>
        </nav>

        <!-- Section Content -->
        <div class="settings-content">
          <div *ngIf="loading()" class="section-card muted">Loading settings...</div>

          <!-- 1. ALLOCATION -->
          <div *ngIf="!loading() && activeSection() === 'allocation'" class="section-card">
            <div class="card-head">
              <div>
                <h3>Allocation</h3>
                <p class="card-sub">Control whether students can submit new hostel applications.</p>
              </div>
              <span class="status-badge" [class.open]="allocStatus()?.open" [class.closed]="!allocStatus()?.open">
                {{ allocStatus()?.open ? 'Allocation Open' : 'Allocation Closed' }}
              </span>
            </div>

            <div class="info-grid">
              <div class="info-box">
                <span class="info-label">Application Deadline</span>
                <strong class="info-value">
                  {{ allocStatus()?.deadline ? (allocStatus()?.deadline | date:'medium') : 'Not set' }}
                </strong>
              </div>
              <div class="info-box">
                <span class="info-label">Countdown</span>
                <strong class="info-value countdown">{{ countdownText() }}</strong>
              </div>
            </div>

            <div class="card-actions">
              <button
                type="button"
                [class]="allocStatus()?.open ? 'btn-danger' : 'btn-primary'"
                (click)="toggleAllocation()"
              >
                {{ allocStatus()?.open ? 'Close Allocation' : 'Open Allocation' }}
              </button>
            </div>
          </div>

          <!-- 2. FEES & DEADLINES -->
          <form
            *ngIf="!loading() && activeSection() === 'fees'"
            [formGroup]="feesForm"
            (ngSubmit)="saveFees()"
            class="section-card"
          >
            <div class="card-head">
              <div>
                <h3>Fees &amp; Deadlines</h3>
                <p class="card-sub">Configure challan amounts and the payment window after room allocation.</p>
              </div>
            </div>

            <div class="helper-banner">
              Changing a fee affects only challans issued after saving.
            </div>

            <div class="grid-2">
              <div class="field">
                <label for="processingFee">Processing Fee (Rs.) *</label>
                <input id="processingFee" type="number" min="1" step="1" formControlName="processingFee" />
                <span class="field-err" *ngIf="feesForm.get('processingFee')?.invalid && feesForm.get('processingFee')?.touched">
                  Enter a whole number of at least Rs. 1.
                </span>
              </div>

              <div class="field">
                <label for="finalAllocationFee">Final Allocation Fee (Rs.) *</label>
                <input id="finalAllocationFee" type="number" min="1" step="1" formControlName="finalAllocationFee" />
                <span class="field-err" *ngIf="feesForm.get('finalAllocationFee')?.invalid && feesForm.get('finalAllocationFee')?.touched">
                  Enter a whole number of at least Rs. 1.
                </span>
              </div>

              <div class="field">
                <label for="allocationPaymentDeadlineDays">Payment Deadline (Days, 1–30) *</label>
                <input id="allocationPaymentDeadlineDays" type="number" min="1" max="30" step="1" formControlName="allocationPaymentDeadlineDays" />
                <span class="field-err" *ngIf="feesForm.get('allocationPaymentDeadlineDays')?.invalid && feesForm.get('allocationPaymentDeadlineDays')?.touched">
                  Must be an integer between 1 and 30 days.
                </span>
              </div>
            </div>

            <div class="card-actions">
              <button type="submit" class="btn-primary" [disabled]="!feesForm.dirty || feesForm.invalid || savingFees()">
                {{ savingFees() ? 'Saving...' : 'Save Fees & Deadlines' }}
              </button>
            </div>
          </form>

          <!-- 3. BANK DETAILS -->
          <form
            *ngIf="!loading() && activeSection() === 'bank'"
            [formGroup]="bankForm"
            (ngSubmit)="saveBank()"
            class="section-card"
          >
            <div class="card-head">
              <div>
                <h3>Bank Details</h3>
                <p class="card-sub">Printed on every generated student challan PDF.</p>
              </div>
            </div>

            <div class="grid-2">
              <div class="field">
                <label for="bankName">Bank Name *</label>
                <input id="bankName" type="text" formControlName="bankName" />
                <span class="field-err" *ngIf="bankForm.get('bankName')?.invalid && bankForm.get('bankName')?.touched">
                  Bank name is required.
                </span>
              </div>

              <div class="field">
                <label for="branchName">Branch Name *</label>
                <input id="branchName" type="text" formControlName="branchName" />
                <span class="field-err" *ngIf="bankForm.get('branchName')?.invalid && bankForm.get('branchName')?.touched">
                  Branch name is required.
                </span>
              </div>

              <div class="field">
                <label for="accountTitle">Account Title *</label>
                <input id="accountTitle" type="text" formControlName="accountTitle" />
                <span class="field-err" *ngIf="bankForm.get('accountTitle')?.invalid && bankForm.get('accountTitle')?.touched">
                  Account title is required.
                </span>
              </div>

              <div class="field">
                <label for="accountNumberOrIban">Account Number / IBAN *</label>
                <input id="accountNumberOrIban" type="text" formControlName="accountNumberOrIban" />
                <span class="field-err" *ngIf="bankForm.get('accountNumberOrIban')?.invalid && bankForm.get('accountNumberOrIban')?.touched">
                  Account number or IBAN is required.
                </span>
              </div>
            </div>

            <div class="field">
              <label for="paymentInstructions">Payment Instructions</label>
              <textarea id="paymentInstructions" rows="3" formControlName="paymentInstructions" placeholder="e.g. Deposit fee at any HBL branch and upload the stamped slip."></textarea>
            </div>

            <!-- Challan Header Preview -->
            <div class="challan-preview">
              <div class="preview-label">Challan Header Preview</div>
              <div class="preview-box">
                <div class="preview-univ">UNIVERSITY OF SINDH &mdash; DIRECTORATE OF HOSTELS</div>
                <div class="preview-bank">
                  <strong>{{ bankForm.get('bankName')?.value || 'Bank Name' }}</strong>
                  <span>({{ bankForm.get('branchName')?.value || 'Branch' }})</span>
                </div>
                <div class="preview-meta">
                  <span>Account Title: <strong>{{ bankForm.get('accountTitle')?.value || '—' }}</strong></span>
                  <span>A/C / IBAN: <strong>{{ bankForm.get('accountNumberOrIban')?.value || '—' }}</strong></span>
                </div>
                <div class="preview-inst" *ngIf="bankForm.get('paymentInstructions')?.value">
                  {{ bankForm.get('paymentInstructions')?.value }}
                </div>
              </div>
            </div>

            <div class="card-actions">
              <button type="submit" class="btn-primary" [disabled]="!bankForm.dirty || bankForm.invalid || savingBank()">
                {{ savingBank() ? 'Saving...' : 'Save Bank Details' }}
              </button>
            </div>
          </form>

          <!-- 4. ACADEMIC SESSION -->
          <form
            *ngIf="!loading() && activeSection() === 'session'"
            [formGroup]="sessionForm"
            (ngSubmit)="askSaveSession()"
            class="section-card"
          >
            <div class="card-head">
              <div>
                <h3>Academic Session</h3>
                <p class="card-sub">Defines the active admission cycle for applications, merit, and challans.</p>
              </div>
            </div>

            <div class="field" style="max-width: 320px;">
              <label for="academicYear">Academic Year (YYYY-YYYY) *</label>
              <input id="academicYear" type="text" formControlName="academicYear" placeholder="2025-2026" />
              <span class="helper-txt">Format: YYYY-YYYY (e.g. 2026-2027).</span>
              <span class="field-err" *ngIf="sessionForm.get('academicYear')?.invalid && sessionForm.get('academicYear')?.touched">
                Enter academic year in YYYY-YYYY format.
              </span>
            </div>

            <div class="card-actions">
              <button type="submit" class="btn-primary" [disabled]="!sessionForm.dirty || sessionForm.invalid || savingSession()">
                {{ savingSession() ? 'Saving...' : 'Save Academic Session' }}
              </button>
            </div>
          </form>
        </div>
      </div>

      <!-- Academic Session Change Confirmation Modal -->
      <app-modal-shell
        *ngIf="confirmSessionModal()"
        title="Start a new admission cycle?"
        size="confirm"
        [closeOnBackdrop]="!savingSession()"
        [closeOnEsc]="!savingSession()"
        (closed)="confirmSessionModal.set(false)"
      >
        <p style="margin:0; line-height:1.5; color:#334155;">
          Changing the academic session to <strong>{{ sessionForm.get('academicYear')?.value }}</strong>
          starts a new admission cycle. Existing applications from previous cycles remain archived under their own cycle.
        </p>
        <div modal-footer style="display:flex; gap:10px; justify-content:flex-end;">
          <button type="button" class="btn-outline" [disabled]="savingSession()" (click)="confirmSessionModal.set(false)">Cancel</button>
          <button type="button" class="btn-primary" [disabled]="savingSession()" (click)="confirmSaveSession()">
            {{ savingSession() ? 'Saving...' : 'Confirm Session Change' }}
          </button>
        </div>
      </app-modal-shell>

      <!-- Unsaved Changes Modal -->
      <app-modal-shell
        *ngIf="leaveConfirmModal()"
        title="Discard unsaved changes?"
        size="confirm"
        (closed)="resolveLeave(false)"
      >
        <p style="margin:0; line-height:1.5; color:#334155;">
          You have unsaved changes in Settings. Leaving this page will discard them.
        </p>
        <div modal-footer style="display:flex; gap:10px; justify-content:flex-end;">
          <button type="button" class="btn-outline" (click)="resolveLeave(false)">Stay</button>
          <button type="button" class="btn-danger" (click)="resolveLeave(true)">Discard &amp; Leave</button>
        </div>
      </app-modal-shell>
    </div>
  `,
  styles: [`
    .settings-page { max-width: 1020px; font-family: 'Inter', 'Segoe UI', sans-serif; }
    .page-header h2 { margin: 0; color: #013828; font-size: 1.55rem; font-weight: 800; }
    .subtitle { color: #64748b; font-size: 0.9rem; margin: 0.25rem 0 1.35rem; }
    .settings-layout { display: grid; grid-template-columns: 230px 1fr; gap: 1.25rem; align-items: start; }
    @media (max-width: 760px) { .settings-layout { grid-template-columns: 1fr; } }

    .settings-nav { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 0.5rem; display: flex; flex-direction: column; gap: 0.25rem; box-shadow: 0 2px 6px rgba(0,0,0,0.03); }
    .nav-item { display: flex; align-items: center; gap: 0.65rem; padding: 0.7rem 0.9rem; border: none; background: transparent; border-radius: 10px; color: #334155; font-weight: 600; font-size: 0.9rem; cursor: pointer; text-align: left; transition: background 0.15s ease; }
    .nav-item:hover { background: #f8fafc; }
    .nav-item.active { background: #f4fbf7; color: #015C3A; font-weight: 700; }
    .nav-item mat-icon { font-size: 20px; width: 20px; height: 20px; }
    .dirty-dot { width: 8px; height: 8px; border-radius: 50%; background: #d97706; margin-left: auto; }

    .section-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 1.5rem; box-shadow: 0 2px 8px rgba(0,0,0,0.04); display: flex; flex-direction: column; gap: 1.15rem; }
    .card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap; border-bottom: 1px solid #e2e8f0; padding-bottom: 0.85rem; }
    .card-head h3 { margin: 0; color: #013828; font-size: 1.15rem; font-weight: 800; }
    .card-sub { margin: 0.2rem 0 0; color: #64748b; font-size: 0.85rem; }
    .status-badge { padding: 0.3rem 0.85rem; border-radius: 999px; font-size: 0.8rem; font-weight: 700; }
    .status-badge.open { background: #dcfce7; color: #166534; }
    .status-badge.closed { background: #fee2e2; color: #991b1b; }

    .info-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 1rem; }
    @media (max-width: 600px) { .info-grid { grid-template-columns: 1fr; } }
    .info-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 0.9rem 1rem; display: flex; flex-direction: column; gap: 0.25rem; }
    .info-label { font-size: 0.76rem; font-weight: 700; color: #64748b; text-transform: uppercase; }
    .info-value { font-size: 0.98rem; color: #0f172a; }
    .countdown { color: #015C3A; }

    .helper-banner { background: #fefce8; border: 1px solid #fde047; color: #713f12; border-radius: 8px; padding: 0.65rem 0.9rem; font-size: 0.85rem; font-weight: 600; }
    .grid-2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: 1rem; }
    @media (max-width: 640px) { .grid-2 { grid-template-columns: 1fr; } }
    .field { display: flex; flex-direction: column; gap: 0.35rem; }
    .field label { font-size: 0.84rem; font-weight: 700; color: #334155; }
    .field input, .field textarea { padding: 0.6rem 0.75rem; border: 1.5px solid #cbd5e1; border-radius: 8px; font-size: 0.92rem; font-family: inherit; }
    .field input:focus, .field textarea:focus { outline: none; border-color: #015C3A; }
    .helper-txt { font-size: 0.78rem; color: #64748b; }
    .field-err { font-size: 0.78rem; color: #b91c1c; font-weight: 600; }

    .challan-preview { background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 10px; padding: 0.9rem 1rem; }
    .preview-label { font-size: 0.74rem; font-weight: 800; color: #64748b; text-transform: uppercase; margin-bottom: 0.5rem; }
    .preview-box { background: #fff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 0.85rem 1rem; font-size: 0.84rem; display: flex; flex-direction: column; gap: 0.3rem; }
    .preview-univ { font-weight: 800; color: #013828; font-size: 0.88rem; }
    .preview-bank { display: flex; gap: 0.4rem; color: #0f172a; }
    .preview-meta { display: flex; gap: 1.25rem; flex-wrap: wrap; color: #334155; }
    .preview-inst { color: #475569; font-style: italic; margin-top: 0.15rem; }

    .card-actions { display: flex; justify-content: flex-end; }
    .btn-primary { background: #015C3A; color: #fff; border: none; border-radius: 8px; padding: 0.6rem 1.25rem; font-weight: 700; cursor: pointer; font-size: 0.9rem; }
    .btn-danger { background: #c53030; color: #fff; border: none; border-radius: 8px; padding: 0.6rem 1.25rem; font-weight: 700; cursor: pointer; font-size: 0.9rem; }
    .btn-outline { background: #fff; color: #334155; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 0.55rem 1.1rem; font-weight: 700; cursor: pointer; }
    button:disabled { opacity: 0.55; cursor: not-allowed; }
    .muted { color: #64748b; }
  `],
})
export class AdminSettingsComponent implements OnInit, OnDestroy {
  private admin = inject(AdminService);
  private allocStatusSvc = inject(AllocationStatusService);
  private fb = inject(FormBuilder);
  private snack = inject(MatSnackBar);

  readonly activeSection = signal<SettingsSection>('allocation');
  readonly loading = signal(true);
  readonly savingFees = signal(false);
  readonly savingBank = signal(false);
  readonly savingSession = signal(false);
  readonly confirmSessionModal = signal(false);
  readonly leaveConfirmModal = signal(false);
  readonly nowMs = signal(Date.now());

  readonly allocStatus = this.allocStatusSvc.status;
  private timer: any = null;
  private leaveSubject: Subject<boolean> | null = null;
  private initialAcademicYear = '';

  feesForm = this.fb.group({
    processingFee: this.fb.control<number>(100, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)],
    }),
    finalAllocationFee: this.fb.control<number>(12000, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)],
    }),
    allocationPaymentDeadlineDays: this.fb.control<number>(7, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(1), Validators.max(30), Validators.pattern(/^\d+$/)],
    }),
  });

  bankForm = this.fb.group({
    bankName: this.fb.control<string>('', { nonNullable: true, validators: Validators.required }),
    branchName: this.fb.control<string>('', { nonNullable: true, validators: Validators.required }),
    accountTitle: this.fb.control<string>('', { nonNullable: true, validators: Validators.required }),
    accountNumberOrIban: this.fb.control<string>('', { nonNullable: true, validators: Validators.required }),
    paymentInstructions: this.fb.control<string>('', { nonNullable: true }),
  });

  sessionForm = this.fb.group({
    academicYear: this.fb.control<string>('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/^\d{4}-\d{4}$/)],
    }),
  });

  readonly countdownText = computed(() => {
    const dl = this.allocStatus()?.deadline;
    if (!dl) return 'No deadline configured';
    const diff = new Date(dl).getTime() - this.nowMs();
    if (diff <= 0) return 'Deadline passed';
    const d = Math.floor(diff / 86_400_000);
    const h = Math.floor((diff % 86_400_000) / 3_600_000);
    const m = Math.floor((diff % 3_600_000) / 60_000);
    const s = Math.floor((diff % 60_000) / 1000);
    return `${d}d ${h}h ${m}m ${s}s remaining`;
  });

  ngOnInit() {
    this.timer = setInterval(() => this.nowMs.set(Date.now()), 1000);
    this.allocStatusSvc.refresh().subscribe({ error: () => {} });
    this.loadSettings();
  }

  ngOnDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  hasUnsavedChanges(): boolean {
    return this.feesForm.dirty || this.bankForm.dirty || this.sessionForm.dirty;
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent) {
    if (this.hasUnsavedChanges()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  canDeactivate(): Observable<boolean> {
    if (!this.hasUnsavedChanges()) return of(true);
    this.leaveSubject = new Subject<boolean>();
    this.leaveConfirmModal.set(true);
    return this.leaveSubject.asObservable();
  }

  resolveLeave(leave: boolean) {
    this.leaveConfirmModal.set(false);
    if (this.leaveSubject) {
      this.leaveSubject.next(leave);
      this.leaveSubject.complete();
      this.leaveSubject = null;
    }
  }

  loadSettings() {
    this.loading.set(true);
    this.admin
      .getSettings()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (data: AdminSettingsDto) => {
          this.feesForm.reset({
            processingFee: Math.round(data.processingFee ?? 100),
            finalAllocationFee: Math.round(data.finalAllocationFee ?? data.hostelFee ?? 12000),
            allocationPaymentDeadlineDays: data.allocationPaymentDeadlineDays ?? 7,
          });
          this.bankForm.reset({
            bankName: data.bankName || '',
            branchName: data.branchName || '',
            accountTitle: data.accountTitle || '',
            accountNumberOrIban: data.accountNumberOrIban || '',
            paymentInstructions: data.paymentInstructions || '',
          });
          this.initialAcademicYear = data.academicYear || '';
          this.sessionForm.reset({ academicYear: this.initialAcademicYear });
        },
        error: (err) => {
          this.snack.open(err?.error?.message || 'Failed to load settings.', 'Close', { duration: 4000 });
        },
      });
  }

  toggleAllocation() {
    const curOpen = Boolean(this.allocStatus()?.open);
    this.allocStatusSvc.openConfirmDialog(!curOpen).subscribe();
  }

  saveFees() {
    if (this.feesForm.invalid || !this.feesForm.dirty) return;
    const raw = this.feesForm.getRawValue();
    this.savingFees.set(true);
    this.admin
      .updateSettings({
        processingFee: Number(raw.processingFee),
        finalAllocationFee: Number(raw.finalAllocationFee),
        hostelFee: Number(raw.finalAllocationFee),
        allocationPaymentDeadlineDays: Number(raw.allocationPaymentDeadlineDays),
      })
      .pipe(finalize(() => this.savingFees.set(false)))
      .subscribe({
        next: (updated) => {
          this.feesForm.reset({
            processingFee: Number(updated.processingFee),
            finalAllocationFee: Number(updated.finalAllocationFee),
            allocationPaymentDeadlineDays: Number(updated.allocationPaymentDeadlineDays),
          });
          this.snack.open('Fees & deadlines saved.', '✓', { duration: 3000 });
        },
        error: (err) => this.snack.open(err?.error?.message || 'Failed to save fees.', 'Close', { duration: 4000 }),
      });
  }

  saveBank() {
    if (this.bankForm.invalid || !this.bankForm.dirty) return;
    const raw = this.bankForm.getRawValue();
    this.savingBank.set(true);
    this.admin
      .updateSettings({
        bankName: raw.bankName.trim(),
        branchName: raw.branchName.trim(),
        accountTitle: raw.accountTitle.trim(),
        accountNumberOrIban: raw.accountNumberOrIban.trim(),
        paymentInstructions: raw.paymentInstructions.trim(),
      })
      .pipe(finalize(() => this.savingBank.set(false)))
      .subscribe({
        next: (updated) => {
          this.bankForm.reset({
            bankName: updated.bankName || '',
            branchName: updated.branchName || '',
            accountTitle: updated.accountTitle || '',
            accountNumberOrIban: updated.accountNumberOrIban || '',
            paymentInstructions: updated.paymentInstructions || '',
          });
          this.snack.open('Bank details saved.', '✓', { duration: 3000 });
        },
        error: (err) => this.snack.open(err?.error?.message || 'Failed to save bank details.', 'Close', { duration: 4000 }),
      });
  }

  askSaveSession() {
    if (this.sessionForm.invalid || !this.sessionForm.dirty) return;
    const nextVal = this.sessionForm.getRawValue().academicYear.trim();
    if (nextVal !== this.initialAcademicYear) {
      this.confirmSessionModal.set(true);
    }
  }

  confirmSaveSession() {
    const nextVal = this.sessionForm.getRawValue().academicYear.trim();
    this.savingSession.set(true);
    this.admin
      .updateSettings({ academicYear: nextVal })
      .pipe(finalize(() => this.savingSession.set(false)))
      .subscribe({
        next: (updated) => {
          this.confirmSessionModal.set(false);
          this.initialAcademicYear = updated.academicYear;
          this.sessionForm.reset({ academicYear: updated.academicYear });
          this.snack.open(`Academic session updated to ${updated.academicYear}.`, '✓', { duration: 3500 });
        },
        error: (err) => this.snack.open(err?.error?.message || 'Failed to update academic session.', 'Close', { duration: 4000 }),
      });
  }
}
