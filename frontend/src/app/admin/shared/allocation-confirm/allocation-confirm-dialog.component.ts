import { Component, Inject, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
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
  imports: [CommonModule, DatePipe, FormsModule, MatDialogModule, ModalShellComponent],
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

      <p class="confirm-copy" *ngIf="data.targetOpen">
        Students will be able to submit hostel applications until
        <strong>{{ effectiveDeadlinePreview() ? (effectiveDeadlinePreview() | date:'medium') : 'the selected deadline' }}</strong>.
      </p>

      <p class="confirm-copy" *ngIf="!data.targetOpen">
        New applications will be blocked. Applications already submitted will continue to be processed.
      </p>

      <div class="deadline-box" *ngIf="data.targetOpen && needsNewDeadline()">
        <label for="alloc-new-deadline">New Application Deadline (must be in the future) *</label>
        <input
          id="alloc-new-deadline"
          type="datetime-local"
          [(ngModel)]="newDeadlineInput"
          [min]="minDateTimeLocal"
        />
        <span class="helper-err" *ngIf="deadlineError()">{{ deadlineError() }}</span>
      </div>

      <div class="error-box" *ngIf="serverError()" role="alert">
        {{ serverError() }}
      </div>

      <div modal-footer class="footer-actions">
        <button type="button" class="btn-outline" [disabled]="acting()" (click)="cancel()">Cancel</button>
        <button
          type="button"
          [class]="data.targetOpen ? 'btn-open' : 'btn-close-alloc'"
          [disabled]="acting()"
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
    .deadline-box { display: flex; flex-direction: column; gap: 0.4rem; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 10px; padding: 0.85rem; }
    .deadline-box label { font-size: 0.82rem; font-weight: 700; color: #013828; }
    .deadline-box input { padding: 0.5rem 0.65rem; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 0.9rem; }
    .helper-err { color: #b91c1c; font-size: 0.8rem; font-weight: 600; }
    .error-box { background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; border-radius: 8px; padding: 0.65rem 0.85rem; font-size: 0.85rem; font-weight: 600; }
    .footer-actions { display: flex; gap: 10px; justify-content: flex-end; }
    .btn-outline { background: #fff; color: #334155; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 0.55rem 1.1rem; font-weight: 700; cursor: pointer; }
    .btn-open { background: #015C3A; color: #fff; border: none; border-radius: 8px; padding: 0.55rem 1.2rem; font-weight: 700; cursor: pointer; }
    .btn-close-alloc { background: #c53030; color: #fff; border: none; border-radius: 8px; padding: 0.55rem 1.2rem; font-weight: 700; cursor: pointer; }
    button:disabled { opacity: 0.55; cursor: not-allowed; }
  `],
})
export class AllocationConfirmDialogComponent {
  private dialogRef = inject(MatDialogRef<AllocationConfirmDialogComponent>);
  private admin = inject(AdminService);
  private snack = inject(MatSnackBar);

  readonly acting = signal(false);
  readonly serverError = signal('');
  readonly deadlineError = signal('');
  newDeadlineInput = '';
  readonly minDateTimeLocal = new Date(Date.now() + 60_000).toISOString().slice(0, 16);

  constructor(@Inject(MAT_DIALOG_DATA) public data: AllocationConfirmDialogData) {}

  needsNewDeadline(): boolean {
    if (!this.data.targetOpen) return false;
    if (!this.data.currentDeadline) return true;
    const d = new Date(this.data.currentDeadline);
    return isNaN(d.getTime()) || d.getTime() <= Date.now();
  }

  effectiveDeadlinePreview(): Date | null {
    if (this.newDeadlineInput) {
      const d = new Date(this.newDeadlineInput);
      return isNaN(d.getTime()) ? null : d;
    }
    if (this.data.currentDeadline) {
      const d = new Date(this.data.currentDeadline);
      return isNaN(d.getTime()) ? null : d;
    }
    return null;
  }

  cancel(): void {
    this.dialogRef.close(null);
  }

  confirm(): void {
    this.serverError.set('');
    this.deadlineError.set('');

    let deadlineToSend: string | undefined;
    if (this.data.targetOpen && this.needsNewDeadline()) {
      if (!this.newDeadlineInput) {
        this.deadlineError.set('Please select a future application deadline.');
        return;
      }
      const parsed = new Date(this.newDeadlineInput);
      if (isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
        this.deadlineError.set('Deadline must be in the future.');
        return;
      }
      deadlineToSend = parsed.toISOString();
    }

    this.acting.set(true);
    this.admin
      .setAllocationStatus(this.data.targetOpen, deadlineToSend)
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: (updated) => {
          this.snack.open(
            `Hostel allocation ${updated.open ? 'opened' : 'closed'}.`,
            'OK',
            { duration: 3000 }
          );
          this.dialogRef.close(updated);
        },
        error: (err) => {
          this.serverError.set(err?.error?.message || 'Failed to update allocation status.');
        },
      });
  }
}
