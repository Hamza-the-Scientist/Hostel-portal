import { Injectable, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Observable, of } from 'rxjs';
import { map, switchMap, tap } from 'rxjs/operators';
import { AdminService } from './admin.service';
import { AllocationStatusDto } from '../models/admin.model';
import { AllocationConfirmDialogComponent } from '../../admin/shared/allocation-confirm/allocation-confirm-dialog.component';
import { AllocationStateService } from '../allocation-state.service';

@Injectable({ providedIn: 'root' })
export class AllocationStatusService {
  private admin = inject(AdminService);
  private dialog = inject(MatDialog);
  private allocState = inject(AllocationStateService);

  readonly status = signal<AllocationStatusDto | null>(null);

  refresh(): Observable<AllocationStatusDto> {
    return this.admin.getAllocationStatus().pipe(
      tap((s) => {
        this.status.set(s);
        this.allocState.applyState(s as any);
      })
    );
  }

  openConfirmDialog(targetOpen: boolean): Observable<AllocationStatusDto | null> {
    const ensureStatus$ = this.status()
      ? of(this.status()!)
      : this.refresh();

    return ensureStatus$.pipe(
      switchMap((cur) => {
        const ref = this.dialog.open(AllocationConfirmDialogComponent, {
          width: 'min(480px, 94vw)',
          maxHeight: '90vh',
          panelClass: 'sd-shell-dialog',
          data: {
            targetOpen,
            currentOpen: cur.open,
            currentDeadline: cur.deadline,
          },
        });
        return ref.afterClosed();
      }),
      tap((updated: AllocationStatusDto | null) => {
        if (updated) {
          this.status.set(updated);
          this.allocState.applyState(updated as any);
        }
      }),
      map((updated) => updated || null)
    );
  }
}
