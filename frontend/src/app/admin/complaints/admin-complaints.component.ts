import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MatTableModule } from '@angular/material/table';
import { MatIconModule } from '@angular/material/icon';
import { finalize } from 'rxjs/operators';
import { AdminService } from '../../core/admin/admin.service';
import { ToastService } from '../../core/toast.service';
import { StudentAvatarComponent } from '../../shared/student-avatar/student-avatar.component';
import { ModalShellComponent } from '../../shared/modal-shell/modal-shell.component';

@Component({
  selector: 'app-admin-complaints',
  standalone: true,
  imports: [CommonModule, DatePipe, FormsModule, MatTableModule, MatIconModule, StudentAvatarComponent, ModalShellComponent],
  template: `
    <div class="admin-list-page">
      <div class="page-header">
        <div>
          <h2 class="page-title">Resident Complaints</h2>
          <p class="page-subtitle">Monitor, review, and resolve maintenance and hostel complaints</p>
        </div>
        <div class="filter-group">
          <label for="complaintStatusFilter">Status</label>
          <select id="complaintStatusFilter" [value]="statusFilter()" (change)="onStatusChange($event)" class="status-select">
            <option value="all">All</option>
            <option value="open">Pending / Open</option>
            <option value="Under Review">Under Review</option>
            <option value="In Progress">In Progress</option>
            <option value="Completed">Completed</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>
      </div>

      <div class="loading-bar" *ngIf="loading()">
        <div class="loading-bar-inner"></div>
      </div>

      <div class="empty-state" *ngIf="!loading() && complaints().length === 0">
        <mat-icon class="empty-icon">report_problem</mat-icon>
        <h3>No records found</h3>
        <p>There are no complaints matching the current filter.</p>
      </div>

      <div class="table-wrapper" *ngIf="!loading() && complaints().length > 0">
        <div class="table-header-bar">
          <span class="record-count">
            <mat-icon>report_problem</mat-icon>
            {{ complaints().length }} complaint{{ complaints().length === 1 ? '' : 's' }} found
          </span>
        </div>
        <table mat-table [dataSource]="complaints()" class="styled-table">
          <ng-container matColumnDef="studentName">
            <th mat-header-cell *matHeaderCellDef>Resident</th>
            <td mat-cell *matCellDef="let c">
              <div class="name-cell">
                <app-student-avatar
                  [studentId]="c.studentId"
                  [name]="c.studentName || 'Resident'"
                  [hasPhoto]="c.hasPhoto"
                  [photoVersion]="c.photoVersion"
                  [size]="36"
                ></app-student-avatar>
                <div>
                  <div class="primary-text">{{ c.studentName || 'Unknown' }}</div>
                  <div class="sub-text">{{ c.rollNumber || 'Resident #' + c.residentId }}</div>
                </div>
              </div>
            </td>
          </ng-container>

          <ng-container matColumnDef="location">
            <th mat-header-cell *matHeaderCellDef>Hostel / Room</th>
            <td mat-cell *matCellDef="let c">
              {{ c.hostel || '—' }} <span *ngIf="c.room">&bull; Room {{ c.room }}</span>
            </td>
          </ng-container>

          <ng-container matColumnDef="category">
            <th mat-header-cell *matHeaderCellDef>Category</th>
            <td mat-cell *matCellDef="let c">
              <span class="cat-badge">{{ c.category }}</span>
            </td>
          </ng-container>

          <ng-container matColumnDef="description">
            <th mat-header-cell *matHeaderCellDef>Description</th>
            <td mat-cell *matCellDef="let c">{{ c.description }}</td>
          </ng-container>

          <ng-container matColumnDef="createdAt">
            <th mat-header-cell *matHeaderCellDef>Submitted</th>
            <td mat-cell *matCellDef="let c">{{ c.createdAt | date:'mediumDate' }}</td>
          </ng-container>

          <ng-container matColumnDef="status">
            <th mat-header-cell *matHeaderCellDef>Status</th>
            <td mat-cell *matCellDef="let c">
              <span class="status-badge"
                [class.badge-warning]="c.status === 'Submitted' || c.status === 'Open' || c.status === 'Under Review'"
                [class.badge-info]="c.status === 'In Progress'"
                [class.badge-success]="c.status === 'Completed' || c.status === 'Resolved'"
                [class.badge-danger]="c.status === 'Rejected'">
                {{ c.status }}
              </span>
            </td>
          </ng-container>

          <ng-container matColumnDef="actions">
            <th mat-header-cell *matHeaderCellDef>Action</th>
            <td mat-cell *matCellDef="let c">
              <button type="button" class="btn-view" (click)="openDetail(c)">Manage</button>
            </td>
          </ng-container>

          <tr mat-header-row *matHeaderRowDef="displayed"></tr>
          <tr mat-row *matRowDef="let row; columns: displayed;" class="data-row"></tr>
        </table>
      </div>

      <!-- Detail & Action Modal -->
      <app-modal-shell
        *ngIf="selected() as sel"
        [title]="'Complaint #' + sel.complaintId"
        [subtitle]="(sel.studentName || 'Resident') + ' • ' + (sel.rollNumber || '')"
        size="detail"
        [closeOnBackdrop]="!acting()"
        [closeOnEsc]="!acting()"
        (closed)="selected.set(null)"
      >
        <div class="detail-head-student">
          <app-student-avatar
            [studentId]="sel.studentId"
            [name]="sel.studentName || 'Resident'"
            [hasPhoto]="sel.hasPhoto"
            [photoVersion]="sel.photoVersion"
            [size]="48"
          ></app-student-avatar>
          <div>
            <div class="bold">{{ sel.studentName }}</div>
            <div class="sub">{{ sel.hostel || '—' }} &bull; Room {{ sel.room || '—' }} &bull; {{ sel.category }}</div>
          </div>
          <span class="status-badge" style="margin-left:auto;">{{ sel.status }}</span>
        </div>

        <div class="desc-box">
          <div class="lbl">Complaint Description</div>
          <p>{{ sel.description }}</p>
          <a *ngIf="sel.hasAttachment" [href]="admin.getComplaintAttachmentUrl(sel.complaintId)" target="_blank" rel="noopener" class="att-link">
            View Attachment
          </a>
        </div>

        <div class="action-box" *ngIf="canAct(sel.status)">
          <div class="lbl">Resolution / Admin Note</div>
          <textarea
            rows="2"
            [(ngModel)]="actionNote"
            placeholder="Enter note (required for Completed or Rejected)..."
          ></textarea>
          <div class="btn-row">
            <button
              type="button"
              class="btn-step"
              *ngIf="sel.status === 'Submitted' || sel.status === 'Open'"
              [disabled]="acting()"
              (click)="updateStatus('Under Review')"
            >
              Mark Under Review
            </button>
            <button
              type="button"
              class="btn-step"
              *ngIf="sel.status === 'Submitted' || sel.status === 'Open' || sel.status === 'Under Review'"
              [disabled]="acting()"
              (click)="updateStatus('In Progress')"
            >
              Mark In Progress
            </button>
            <button
              type="button"
              class="btn-complete"
              [disabled]="acting()"
              (click)="updateStatus('Completed')"
            >
              Mark Completed
            </button>
            <button
              type="button"
              class="btn-reject"
              [disabled]="acting()"
              (click)="updateStatus('Rejected')"
            >
              Reject
            </button>
          </div>
        </div>

        <div class="timeline-box">
          <div class="lbl">Status History</div>
          <div *ngIf="!sel.statusHistory?.length" class="sub">No history recorded yet.</div>
          <div *ngFor="let h of sel.statusHistory" class="hist-row">
            <strong>{{ h.from ? (h.from + ' → ') : '' }}{{ h.to }}</strong>
            <span class="sub">by {{ h.by }} &bull; {{ h.at | date:'medium' }}</span>
            <div *ngIf="h.note" class="hist-note">{{ h.note }}</div>
          </div>
        </div>

        <div modal-footer>
          <button type="button" class="btn-outline" (click)="selected.set(null)">Close</button>
        </div>
      </app-modal-shell>
    </div>
  `,
  styles: [`
    .admin-list-page { font-family: 'Inter', 'Segoe UI', sans-serif; }
    .page-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 1.5rem; gap: 1rem; flex-wrap: wrap; }
    .page-title { font-size: 1.6rem; font-weight: 800; color: #013828; margin: 0 0 0.25rem; }
    .page-subtitle { color: #64748b; font-size: 0.9rem; margin: 0; }
    .filter-group { display: flex; align-items: center; gap: 0.6rem; }
    .filter-group label { font-size: 0.85rem; font-weight: 600; color: #475569; }
    .status-select { padding: 0.55rem 0.9rem; border-radius: 8px; border: 1.5px solid #cbd5e1; background: #fff; font-size: 0.9rem; font-weight: 600; color: #1e293b; }
    .loading-bar { width: 100%; height: 3px; background: #e2e8f0; border-radius: 2px; overflow: hidden; margin-bottom: 1rem; }
    .loading-bar-inner { width: 40%; height: 100%; background: linear-gradient(90deg, #015C3A, #D4AF37); animation: loadSlide 1.2s infinite; }
    @keyframes loadSlide { 0% { transform: translateX(-100%); } 100% { transform: translateX(350%); } }
    .empty-state { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 3rem 1.5rem; text-align: center; color: #64748b; }
    .empty-icon { font-size: 48px; width: 48px; height: 48px; color: #94a3b8; margin-bottom: 0.5rem; }
    .table-wrapper { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden; box-shadow: 0 2px 10px rgba(0,0,0,0.04); }
    .table-header-bar { padding: 0.85rem 1.25rem; background: #f8fafc; border-bottom: 1px solid #e2e8f0; }
    .record-count { display: inline-flex; align-items: center; gap: 0.4rem; font-size: 0.85rem; font-weight: 600; color: #015C3A; }
    .styled-table { width: 100%; }
    .name-cell { display: flex; align-items: center; gap: 0.75rem; padding: 0.35rem 0; }
    .primary-text { font-weight: 600; color: #1e293b; }
    .sub-text { font-size: 0.78rem; color: #64748b; }
    .cat-badge { padding: 0.2rem 0.6rem; border-radius: 6px; background: #f1f5f9; color: #334155; font-size: 0.78rem; font-weight: 600; }
    .status-badge { display: inline-block; padding: 0.25rem 0.7rem; border-radius: 20px; font-size: 0.76rem; font-weight: 700; background: #e2e8f0; color: #334155; }
    .badge-warning { background: #fef3c7; color: #92400e; }
    .badge-info { background: #dbeafe; color: #1e40af; }
    .badge-danger { background: #fee2e2; color: #991b1b; }
    .badge-success { background: #dcfce7; color: #166534; }
    .btn-view { padding: 0.35rem 0.85rem; border-radius: 8px; border: 1.5px solid #015C3A; background: #fff; color: #015C3A; font-weight: 700; cursor: pointer; font-size: 0.8rem; }
    .btn-view:hover { background: #015C3A; color: #fff; }
    .detail-head-student { display: flex; align-items: center; gap: 12px; background: #f8fafc; padding: 12px 14px; border-radius: 10px; border: 1px solid #e2e8f0; }
    .bold { font-weight: 700; color: #0f172a; }
    .sub { font-size: 0.82rem; color: #64748b; }
    .lbl { font-size: 0.78rem; font-weight: 800; color: #015C3A; text-transform: uppercase; margin-bottom: 6px; }
    .desc-box, .action-box, .timeline-box { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px; }
    .desc-box p { margin: 0; color: #1e293b; line-height: 1.5; }
    .att-link { display: inline-block; margin-top: 8px; color: #015C3A; font-weight: 700; text-decoration: underline; }
    .action-box textarea { width: 100%; padding: 8px 10px; border: 1.5px solid #cbd5e1; border-radius: 8px; font-family: inherit; box-sizing: border-box; margin-bottom: 10px; }
    .btn-row { display: flex; gap: 8px; flex-wrap: wrap; }
    .btn-step { background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; border-radius: 8px; padding: 7px 12px; font-weight: 700; cursor: pointer; }
    .btn-complete { background: #015C3A; color: #fff; border: none; border-radius: 8px; padding: 7px 14px; font-weight: 700; cursor: pointer; }
    .btn-reject { background: #c53030; color: #fff; border: none; border-radius: 8px; padding: 7px 14px; font-weight: 700; cursor: pointer; }
    .btn-outline { background: #fff; color: #334155; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 7px 14px; font-weight: 700; cursor: pointer; }
    .hist-row { padding: 8px 0; border-top: 1px solid #f1f5f9; font-size: 0.86rem; }
    .hist-note { color: #334155; margin-top: 3px; }
  `]
})
export class AdminComplaintsComponent implements OnInit {
  readonly admin = inject(AdminService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  displayed = ['studentName', 'location', 'category', 'description', 'createdAt', 'status', 'actions'];
  complaints = signal<any[]>([]);
  loading = signal(true);
  acting = signal(false);
  statusFilter = signal('all');
  selected = signal<any | null>(null);
  actionNote = '';

  ngOnInit() {
    this.route.queryParams.subscribe((params) => {
      const s = params['status'] || 'all';
      this.statusFilter.set(s);
      this.loadComplaints(s);
    });
  }

  onStatusChange(event: Event) {
    const val = (event.target as HTMLSelectElement).value;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: val === 'all' ? {} : { status: val },
    });
  }

  loadComplaints(status: string) {
    this.loading.set(true);
    this.admin.getComplaints(status === 'all' ? undefined : status)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (rows) => this.complaints.set(rows || []),
        error: () => this.toast.error('Failed to load complaints.'),
      });
  }

  openDetail(c: any) {
    this.actionNote = '';
    this.selected.set(c);
  }

  canAct(status: string): boolean {
    return status !== 'Completed' && status !== 'Rejected' && status !== 'Resolved';
  }

  updateStatus(nextStatus: string) {
    const sel = this.selected();
    if (!sel) return;
    if ((nextStatus === 'Completed' || nextStatus === 'Rejected') && !this.actionNote.trim()) {
      this.toast.warning(`Please enter a note before marking as ${nextStatus}.`);
      return;
    }

    this.acting.set(true);
    this.admin.updateComplaintStatus(sel.complaintId, { status: nextStatus, note: this.actionNote.trim() || undefined })
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: () => {
          this.toast.success(`Complaint marked as ${nextStatus}.`);
          this.selected.set(null);
          this.loadComplaints(this.statusFilter());
        },
        error: (err) => this.toast.error(err?.error?.message || 'Failed to update complaint.'),
      });
  }
}
