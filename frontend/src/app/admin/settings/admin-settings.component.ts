import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { MatInputModule } from '@angular/material/input';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule } from '@angular/material/core';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { finalize } from 'rxjs/operators';
import { AdminService } from '../../core/admin/admin.service';
import { AdminSettingsDto } from '../../core/models/admin.model';

@Component({
  selector: 'app-admin-settings',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatInputModule,
    MatDatepickerModule,
    MatNativeDateModule,
    MatSlideToggleModule,
    MatButtonModule,
  ],
  template: `
    <div class="settings-page">
      <div class="page-header">
        <h2>Portal &amp; Payment Settings</h2>
        <p class="subtitle">Configure admission cycle, fee amounts, payment deadlines, and university bank details.</p>
      </div>

      <form [formGroup]="settingsForm" (ngSubmit)="save()" class="settings-card">
        <div class="section-title">Admission Cycle &amp; Fees</div>
        <div class="grid-2">
          <mat-form-field appearance="outline">
            <mat-label>Academic Year</mat-label>
            <input matInput formControlName="academicYear" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Application Deadline</mat-label>
            <input matInput [matDatepicker]="picker" formControlName="applicationDeadline" />
            <mat-datepicker-toggle matSuffix [for]="picker"></mat-datepicker-toggle>
            <mat-datepicker #picker></mat-datepicker>
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Processing Fee (PKR)</mat-label>
            <input matInput type="number" min="0" formControlName="processingFee" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Final Allocation Fee (PKR)</mat-label>
            <input matInput type="number" min="0" formControlName="finalAllocationFee" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Annual Resident Fee (PKR)</mat-label>
            <input matInput type="number" min="0" formControlName="annualResidentFee" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Allocation Payment Deadline (Days)</mat-label>
            <input matInput type="number" min="1" formControlName="allocationPaymentDeadlineDays" />
          </mat-form-field>
        </div>

        <div class="toggle-row">
          <mat-slide-toggle formControlName="allocationOpen" color="primary">
            Hostel Allocation Open
          </mat-slide-toggle>
        </div>

        <div class="section-title">Bank Details (Printed on Challan PDFs)</div>
        <div class="grid-2">
          <mat-form-field appearance="outline">
            <mat-label>Bank Name</mat-label>
            <input matInput formControlName="bankName" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Branch Name</mat-label>
            <input matInput formControlName="branchName" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Account Title</mat-label>
            <input matInput formControlName="accountTitle" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Account Number / IBAN</mat-label>
            <input matInput formControlName="accountNumberOrIban" />
          </mat-form-field>
        </div>

        <mat-form-field appearance="outline" class="full-width">
          <mat-label>Payment Instructions</mat-label>
          <textarea matInput rows="3" formControlName="paymentInstructions"></textarea>
        </mat-form-field>

        <div class="actions-row">
          <button type="submit" class="btn-save" [disabled]="settingsForm.invalid || saving()">
            {{ saving() ? 'Saving...' : 'Save Settings' }}
          </button>
        </div>
      </form>
    </div>
  `,
  styles: [`
    .settings-page { max-width: 860px; font-family: 'Inter', 'Segoe UI', sans-serif; }
    .page-header h2 { margin: 0; color: #013828; font-size: 1.5rem; font-weight: 800; }
    .subtitle { color: #64748b; font-size: 0.9rem; margin: 0.25rem 0 1.25rem; }
    .settings-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 1.5rem; box-shadow: 0 2px 8px rgba(0,0,0,0.04); display: flex; flex-direction: column; gap: 0.85rem; }
    .section-title { font-size: 0.82rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; color: #015C3A; border-bottom: 1.5px solid #e2e8f0; padding-bottom: 0.35rem; margin-top: 0.35rem; }
    .grid-2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.85rem; }
    @media (max-width: 700px) { .grid-2 { grid-template-columns: 1fr; } }
    .full-width { width: 100%; }
    .toggle-row { padding: 0.25rem 0 0.5rem; }
    .actions-row { display: flex; justify-content: flex-end; }
    .btn-save { background: #015C3A; color: #fff; border: none; border-radius: 10px; padding: 0.7rem 1.5rem; font-weight: 700; cursor: pointer; font-size: 0.92rem; }
    .btn-save:hover:not(:disabled) { background: #01472c; }
    .btn-save:disabled { opacity: 0.55; cursor: not-allowed; }
  `],
})
export class AdminSettingsComponent implements OnInit {
  private admin = inject(AdminService);
  private fb = inject(FormBuilder);
  private snack = inject(MatSnackBar);

  readonly saving = signal(false);

  settingsForm = this.fb.group({
    academicYear: this.fb.control<string>('', { nonNullable: true, validators: Validators.required }),
    applicationDeadline: this.fb.control<Date | null>(null, Validators.required),
    processingFee: this.fb.control<number>(100, { nonNullable: true, validators: [Validators.required, Validators.min(0)] }),
    finalAllocationFee: this.fb.control<number>(12000, { nonNullable: true, validators: [Validators.required, Validators.min(0)] }),
    annualResidentFee: this.fb.control<number>(25000, { nonNullable: true, validators: [Validators.required, Validators.min(0)] }),
    allocationPaymentDeadlineDays: this.fb.control<number>(7, { nonNullable: true, validators: [Validators.required, Validators.min(1)] }),
    allocationOpen: this.fb.control<boolean>(true, { nonNullable: true }),
    bankName: this.fb.control<string>('', { nonNullable: true, validators: Validators.required }),
    branchName: this.fb.control<string>('', { nonNullable: true, validators: Validators.required }),
    accountTitle: this.fb.control<string>('', { nonNullable: true, validators: Validators.required }),
    accountNumberOrIban: this.fb.control<string>('', { nonNullable: true, validators: Validators.required }),
    paymentInstructions: this.fb.control<string>('', { nonNullable: true }),
  });

  ngOnInit() {
    this.admin.getSettings().subscribe({
      next: (data: AdminSettingsDto) => {
        this.settingsForm.patchValue({
          academicYear: data.academicYear,
          applicationDeadline: data.applicationDeadline ? new Date(data.applicationDeadline) : null,
          processingFee: data.processingFee,
          finalAllocationFee: data.finalAllocationFee ?? data.hostelFee ?? 12000,
          annualResidentFee: data.annualResidentFee ?? 25000,
          allocationPaymentDeadlineDays: data.allocationPaymentDeadlineDays ?? 7,
          allocationOpen: data.allocationOpen,
          bankName: data.bankName || '',
          branchName: data.branchName || '',
          accountTitle: data.accountTitle || '',
          accountNumberOrIban: data.accountNumberOrIban || '',
          paymentInstructions: data.paymentInstructions || '',
        });
      },
      error: (err) => {
        this.snack.open(err?.error?.message || 'Failed to load settings.', 'Close', { duration: 4000 });
      },
    });
  }

  save() {
    if (this.settingsForm.invalid) return;
    const raw = this.settingsForm.getRawValue();
    const dto: AdminSettingsDto = {
      academicYear: raw.academicYear,
      applicationDeadline: raw.applicationDeadline ? raw.applicationDeadline.toISOString() : null,
      processingFee: raw.processingFee,
      finalAllocationFee: raw.finalAllocationFee,
      hostelFee: raw.finalAllocationFee,
      annualResidentFee: raw.annualResidentFee,
      allocationPaymentDeadlineDays: raw.allocationPaymentDeadlineDays,
      allocationOpen: raw.allocationOpen,
      bankName: raw.bankName,
      branchName: raw.branchName,
      accountTitle: raw.accountTitle,
      accountNumberOrIban: raw.accountNumberOrIban,
      paymentInstructions: raw.paymentInstructions,
    };

    this.saving.set(true);
    this.admin
      .updateSettings(dto)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.snack.open('Settings saved successfully', '✓', { duration: 3000 });
        },
        error: (err) => {
          this.snack.open(err?.error?.message || 'Failed to save settings.', 'Close', { duration: 4000 });
        },
      });
  }
}
