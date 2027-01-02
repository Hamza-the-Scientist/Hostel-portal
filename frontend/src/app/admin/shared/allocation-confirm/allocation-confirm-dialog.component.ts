import { Component, HostListener, Inject, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule } from '@angular/material/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { ToastService } from '../../../core/toast.service';
import { finalize } from 'rxjs/operators';
import { AdminService } from '../../../core/admin/admin.service';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';

export interface AllocationConfirmDialogData {
  targetOpen: boolean;
  currentOpen: boolean;
  currentDeadline: string | null;
}

@Component({
  selector: 'app-allocation-confirm-dialog',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatDialogModule,
    MatDatepickerModule,
    MatNativeDateModule,
    MatFormFieldModule,
    MatInputModule,
    ModalShellComponent,
  ],
  template: `
    <app-modal-shell
      [title]="data.targetOpen ? 'Open hostel allocation?' : 'Close hostel allocation?'"
      size="confirm"
      [overlay]="false"
      [closeOnBackdrop]="!acting()"
      [closeOnEsc]="!acting()"
      (closed)="cancel()"
    >
      <div class="status-row">
        <span class="status-label">Current status:</span>
        <span class="status-pill" [class.open]="data.currentOpen" [class.closed]="!data.currentOpen">
          {{ data.currentOpen ? 'Open' : 'Closed' }}
        </span>
      </div>

      <ng-container *ngIf="data.targetOpen">
        <div class="chips-row">
          <span class="chips-label">Quick duration:</span>
          <button
            type="button"
            *ngFor="let c of quickChips"
            class="chip-btn"
            [class.active]="daysCount === c"
            (click)="selectChip(c)"
          >
            {{ c }} days
          </button>
        </div>

        <div class="picker-grid">
          <div class="field">
            <label for="alloc-days">Number of days</label>
            <input
              id="alloc-days"
              type="number"
              min="1"
              max="365"
              [ngModel]="daysCount"
              (ngModelChange)="onDaysChange($event)"
            />
          </div>

          <div class="field">
            <label for="alloc-time">Closing time (Asia/Karachi)</label>
            <input
              id="alloc-time"
              type="time"
              [ngModel]="timeString"
              (ngModelChange)="onTimeChange($event)"
            />
          </div>
        </div>

        <div class="field">
          <label>Closing Date</label>
          <mat-form-field appearance="outline" class="date-field">
            <input
              matInput
              [matDatepicker]="picker"
              [min]="minDate"
              [max]="maxDate"
              [ngModel]="selectedDate"
              (ngModelChange)="onDateChange($event)"
              (keydown.enter)="$event.preventDefault(); picker.open()"
              placeholder="Choose closing date"
            />
            <mat-datepicker-toggle matSuffix [for]="picker"></mat-datepicker-toggle>
            <mat-datepicker #picker [touchUi]="isCompactScreen()"></mat-datepicker>
          </mat-form-field>
          <span class="helper-err" *ngIf="validationError()">{{ validationError() }}</span>
        </div>

        <div class="summary-box" *ngIf="!validationError() && summaryText()">
          {{ summaryText() }}
        </div>
      </ng-container>

      <p class="confirm-copy" *ngIf="!data.targetOpen">
        New applications will be blocked. Applications already submitted will continue to be processed.
      </p>

      <div class="error-box" *ngIf="serverError()" role="alert">
        {{ serverError() }}
      </div>

      <div modal-footer class="footer-actions">
        <button type="button" class="btn-outline" [disabled]="acting()" (click)="cancel()">Cancel</button>
        <button
          type="button"
          [class]="data.targetOpen ? 'btn-open' : 'btn-close-alloc'"
          [disabled]="acting() || (data.targetOpen && !!validationError())"
          (click)="confirm()"
        >
          {{ acting() ? 'Updating...' : (data.targetOpen ? 'Open Allocation' : 'Close Allocation') }}
        </button>
      </div>
    </app-modal-shell>
  `,
  styles: [`
    .status-row { display: flex; align-items: center; gap: 0.6rem; font-size: 0.88rem; }
    .status-label { color: #64748b; font-weight: 600; }
    .status-pill { padding: 0.2rem 0.65rem; border-radius: 999px; font-weight: 700; font-size: 0.78rem; }
    .status-pill.open { background: #dcfce7; color: #166534; }
    .status-pill.closed { background: #fee2e2; color: #991b1b; }
    .confirm-copy { margin: 0; color: #334155; font-size: 0.94rem; line-height: 1.5; }
    .chips-row { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
    .chips-label { font-size: 0.82rem; font-weight: 700; color: #475569; }
    .chip-btn { border: 1.5px solid #cbd5e1; background: #fff; color: #334155; border-radius: 999px; padding: 0.3rem 0.8rem; font-size: 0.8rem; font-weight: 700; cursor: pointer; transition: all 0.15s ease; }
    .chip-btn.active { background: #015C3A; color: #fff; border-color: #015C3A; }
    .picker-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0.85rem; }
    .field { display: flex; flex-direction: column; gap: 0.35rem; }
    .field label { font-size: 0.82rem; font-weight: 700; color: #013828; }
    .field input { padding: 0.55rem 0.75rem; border: 1.5px solid #cbd5e1; border-radius: 8px; font-size: 0.92rem; }
    .date-field { width: 100%; }
    .summary-box { background: #f4fbf7; border: 1px solid #b7d8c4; color: #013828; border-radius: 10px; padding: 0.75rem 0.9rem; font-size: 0.86rem; font-weight: 600; line-height: 1.45; }
    .helper-err { color: #b91c1c; font-size: 0.8rem; font-weight: 600; }
    .error-box { background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; border-radius: 8px; padding: 0.65rem 0.85rem; font-size: 0.85rem; font-weight: 600; }
    .footer-actions { display: flex; gap: 10px; justify-content: flex-end; }
    .btn-outline { background: #fff; color: #334155; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 0.55rem 1.1rem; font-weight: 700; cursor: pointer; }
    .btn-open { background: #015C3A; color: #fff; border: none; border-radius: 8px; padding: 0.55rem 1.2rem; font-weight: 700; cursor: pointer; }
    .btn-close-alloc { background: #c53030; color: #fff; border: none; border-radius: 8px; padding: 0.55rem 1.2rem; font-weight: 700; cursor: pointer; }
    button:disabled { opacity: 0.55; cursor: not-allowed; }
  `],
})
export class AllocationConfirmDialogComponent implements OnInit {
  private dialogRef = inject(MatDialogRef<AllocationConfirmDialogComponent>);
  private admin = inject(AdminService);
  private snack = inject(ToastService);

  readonly quickChips = [7, 14, 30];
  readonly minDate = this.startOfToday();
  readonly maxDate = new Date(this.minDate.getTime() + 365 * 86_400_000);

  daysCount = 14;
  timeString = '23:59';
  selectedDate: Date | null = new Date(this.minDate.getTime() + 14 * 86_400_000);

  readonly acting = signal(false);
  readonly serverError = signal('');
  readonly isCompactScreen = signal(typeof window !== 'undefined' && window.innerWidth < 600);

  @HostListener('window:resize')
  onResize(): void {
    if (typeof window !== 'undefined') {
      this.isCompactScreen.set(window.innerWidth < 600);
    }
  }

  constructor(@Inject(MAT_DIALOG_DATA) public data: AllocationConfirmDialogData) {}

  ngOnInit(): void {
    if (this.data.targetOpen && this.data.currentDeadline) {
      const existing = new Date(this.data.currentDeadline);
      if (!isNaN(existing.getTime()) && existing.getTime() > Date.now()) {
        this.selectedDate = new Date(existing.getFullYear(), existing.getMonth(), existing.getDate());
        const hh = String(existing.getHours()).padStart(2, '0');
        const mm = String(existing.getMinutes()).padStart(2, '0');
        this.timeString = `${hh}:${mm}`;
        this.daysCount = Math.max(1, Math.round((this.selectedDate.getTime() - this.minDate.getTime()) / 86_400_000));
        return;
      }
    }
    this.selectChip(14);
  }

  private startOfToday(): Date {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  selectChip(days: number): void {
    this.daysCount = days;
    this.selectedDate = new Date(this.minDate.getTime() + days * 86_400_000);
  }

  onDaysChange(val: number): void {
    const n = Number(val);
    this.daysCount = n;
    if (!isNaN(n) && n >= 1 && n <= 365) {
      this.selectedDate = new Date(this.minDate.getTime() + Math.floor(n) * 86_400_000);
    }
  }

  onDateChange(date: Date | null): void {
    if (!date || isNaN(date.getTime())) {
      this.selectedDate = null;
      return;
    }
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    this.selectedDate = d;
    this.daysCount = Math.round((d.getTime() - this.minDate.getTime()) / 86_400_000);
  }

  onTimeChange(val: string): void {
    this.timeString = val || '23:59';
  }

  private buildTargetDateTime(): Date | null {
    if (!this.selectedDate || isNaN(this.selectedDate.getTime())) return null;
    const [hhStr, mmStr] = (this.timeString || '23:59').split(':');
    const hh = Number(hhStr);
    const mm = Number(mmStr);
    if (isNaN(hh) || isNaN(mm)) return null;
    const y = this.selectedDate.getFullYear();
    const m = String(this.selectedDate.getMonth() + 1).padStart(2, '0');
    const d = String(this.selectedDate.getDate()).padStart(2, '0');
    const hPad = String(hh).padStart(2, '0');
    const mPad = String(mm).padStart(2, '0');
    // Construct explicit Asia/Karachi (+05:00) timestamp
    return new Date(`${y}-${m}-${d}T${hPad}:${mPad}:00+05:00`);
  }

  validationError(): string {
    if (!this.data.targetOpen) return '';
    const dt = this.buildTargetDateTime();
    if (!dt || isNaN(dt.getTime())) {
      return 'Please select a valid closing date and time.';
    }
    const now = Date.now();
    if (dt.getTime() <= now) {
      return 'Closing date and time must be in the future.';
    }
    if (dt.getTime() > now + 365 * 86_400_000) {
      return 'Closing date cannot be more than 365 days in the future.';
    }
    return '';
  }

  summaryText(): string {
    const dt = this.buildTargetDateTime();
    if (!dt || !this.selectedDate) return '';
    const days = Math.max(0, Math.round((this.selectedDate.getTime() - this.minDate.getTime()) / 86_400_000));
    const formatted = new Intl.DateTimeFormat('en-GB', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Karachi',
    }).format(dt);
    return `Applications will be open for ${days} day${days === 1 ? '' : 's'}, closing on ${formatted}.`;
  }

  cancel(): void {
    this.dialogRef.close(null);
  }

  confirm(): void {
    this.serverError.set('');
    if (this.data.targetOpen && this.validationError()) return;

    const deadlineToSend = this.data.targetOpen ? this.buildTargetDateTime()?.toISOString() : undefined;

    this.acting.set(true);
    this.admin
      .setAllocationStatus(this.data.targetOpen, deadlineToSend)
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: (updated) => {
          this.snack.success(`Hostel allocation ${updated.open ? 'opened' : 'closed'}.`);
          this.dialogRef.close(updated);
        },
        error: (err) => {
          this.serverError.set(err?.error?.message || 'Failed to update allocation status.');
        },
      });
  }
}
