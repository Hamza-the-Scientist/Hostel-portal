import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { finalize } from 'rxjs/operators';
import { AdminService } from '../../core/admin/admin.service';
import { ToastService } from '../../core/toast.service';
import { StudentAvatarComponent } from '../../shared/student-avatar/student-avatar.component';
import { ModalShellComponent } from '../../shared/modal-shell/modal-shell.component';

@Component({
  selector: 'app-admin-feedback',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe, MatIconModule, StudentAvatarComponent, ModalShellComponent],
  template: `
    <div class="fb-page">
      <div class="page-head">
        <div>
          <h2 class="page-title">Student Feedback &amp; Suggestions</h2>
          <p class="page-sub">Private student feedback on hostels and the dormitory portal (never shown publicly).</p>
        </div>
        <button type="button" class="btn-outline" [disabled]="loading()" (click)="load()">Refresh</button>
      </div>

      <!-- Summary Cards -->
      <div class="summary-grid" *ngIf="summary() as sum">
        <div class="sum-card">
          <span class="sum-lbl">Total Feedback</span>
          <strong class="sum-val">{{ sum.total }}</strong>
        </div>
        <div class="sum-card">
          <span class="sum-lbl">Unread (New)</span>
          <strong class="sum-val green">{{ sum.newCount }}</strong>
        </div>
        <div class="sum-card sum-card--wide">
          <span class="sum-lbl">Average Rating per Hostel (Admin Only)</span>
          <div class="avg-chips" *ngIf="sum.avgRatingsByHostel?.length; else noAvgTpl">
            <span class="avg-chip" *ngFor="let a of sum.avgRatingsByHostel">
              {{ a.hostelName }}: <strong>★ {{ a.avgRating }}</strong> ({{ a.count }})
            </span>
          </div>
          <ng-template #noAvgTpl><span class="muted">No hostel ratings yet.</span></ng-template>
        </div>
      </div>

      <!-- Filters -->
      <div class="filters-bar">
        <select [(ngModel)]="filters.type" (ngModelChange)="load()">
          <option value="all">All Types</option>
          <option value="Hostel">Hostel</option>
          <option value="Portal">Portal</option>
        </select>
        <select [(ngModel)]="filters.hostelId" (ngModelChange)="load()">
          <option value="">All Hostels</option>
          <option *ngFor="let h of hostels()" [value]="h.hostelId">{{ h.name }}</option>
        </select>
        <select [(ngModel)]="filters.status" (ngModelChange)="load()">
          <option value="all">All Statuses</option>
          <option value="New">New</option>
          <option value="Read">Read</option>
          <option value="Archived">Archived</option>
        </select>
        <input type="date" [(ngModel)]="filters.from" (ngModelChange)="load()" aria-label="From date" />
        <input type="date" [(ngModel)]="filters.to" (ngModelChange)="load()" aria-label="To date" />
        <input
          type="text"
          [(ngModel)]="filters.search"
          (keyup.enter)="load()"
          placeholder="Search student, roll no, or message..."
          class="search-input"
        />
        <button type="button" class="btn-primary" (click)="load()">Filter</button>
      </div>

      <!-- Loading Skeleton -->
      <div class="card" *ngIf="loading()">
        <div class="skel-line" *ngFor="let n of [1,2,3,4]"></div>
      </div>

      <!-- Error State -->
      <div class="error-banner" *ngIf="!loading() && errorMessage()" role="alert">
        <span>{{ errorMessage() }}</span>
        <button type="button" class="btn-outline" (click)="load()">Retry</button>
      </div>

      <!-- Empty State -->
      <div class="empty-state" *ngIf="!loading() && !errorMessage() && items().length === 0">
        <h3>No feedback found</h3>
        <p>No student feedback matches your current filters.</p>
      </div>

      <!-- Table -->
      <div class="table-card" *ngIf="!loading() && !errorMessage() && items().length > 0">
        <table class="fb-table">
          <thead>
            <tr>
              <th>Student</th>
              <th>Type</th>
              <th>Hostel</th>
              <th>Rating</th>
              <th>Message</th>
              <th>Date</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            <tr *ngFor="let row of items()" class="clickable-row" (click)="openDetail(row)">
              <td>
                <div class="stu-cell">
                  <app-student-avatar
                    [studentId]="row.studentId"
                    [name]="row.studentName"
                    [hasPhoto]="row.hasPhoto"
                    [photoVersion]="row.photoVersion"
                    [size]="34"
                  ></app-student-avatar>
                  <div>
                    <div class="bold">{{ row.studentName }}</div>
                    <div class="sub">{{ row.rollNumber }}</div>
                  </div>
                </div>
              </td>
              <td><span class="type-pill">{{ row.type }}</span></td>
              <td>{{ row.hostelName || '—' }}</td>
              <td>{{ row.rating ? ('★ ' + row.rating) : '—' }}</td>
              <td class="msg-preview">{{ row.message }}</td>
              <td>{{ row.createdAt | date:'mediumDate' }}</td>
              <td>
                <span
                  class="status-pill"
                  [class.st-new]="row.status === 'New'"
                  [class.st-read]="row.status === 'Read'"
                  [class.st-arch]="row.status === 'Archived'"
                >
                  {{ row.status }}
                </span>
              </td>
              <td>
                <button
                  type="button"
                  class="btn-icon"
                  title="View Feedback"
                  (click)="openDetail(row); $event.stopPropagation()"
                >
                  <mat-icon>visibility</mat-icon>
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Detail Modal -->
      <app-modal-shell
        *ngIf="selected() as d"
        [title]="d.type + ' Feedback'"
        [subtitle]="d.studentName + ' • ' + d.rollNumber"
        size="detail"
        (closed)="selected.set(null)"
      >
        <app-student-avatar
          modal-header-extra
          [studentId]="d.studentId"
          [name]="d.studentName"
          [hasPhoto]="d.hasPhoto"
          [photoVersion]="d.photoVersion"
          [size]="44"
        ></app-student-avatar>

        <div class="detail-meta">
          <div><strong>Status:</strong> {{ d.status }}</div>
          <div><strong>Submitted:</strong> {{ d.createdAt | date:'medium' }}</div>
          <div *ngIf="d.hostelName"><strong>Hostel:</strong> {{ d.hostelName }}</div>
          <div *ngIf="d.rating"><strong>Rating:</strong> ★ {{ d.rating }} / 5</div>
        </div>

        <div class="detail-msg">{{ d.message }}</div>

        <div modal-footer class="modal-actions">
          <button
            type="button"
            class="btn-outline"
            *ngIf="d.status === 'New'"
            [disabled]="acting()"
            (click)="changeStatus(d.feedbackId, 'Read')"
          >
            Mark as read
          </button>
          <button
            type="button"
            class="btn-primary"
            *ngIf="d.status !== 'Archived'"
            [disabled]="acting()"
            (click)="changeStatus(d.feedbackId, 'Archived')"
          >
            {{ acting() ? 'Updating...' : 'Archive' }}
          </button>
          <button
            type="button"
            class="btn-outline"
            *ngIf="d.status === 'Archived'"
            [disabled]="acting()"
            (click)="changeStatus(d.feedbackId, 'Read')"
          >
            {{ acting() ? 'Updating...' : 'Restore' }}
          </button>
          <button type="button" class="btn-outline" (click)="selected.set(null)">Close</button>
        </div>
      </app-modal-shell>
    </div>
  `,
  styles: [`
    .fb-page { display: flex; flex-direction: column; gap: 1rem; }
    .page-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap; }
    .page-title { margin: 0; font-size: 1.5rem; font-weight: 800; color: #013828; }
    .page-sub { margin: 0.2rem 0 0; color: #64748b; font-size: 0.88rem; }
    .summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.85rem; }
    .sum-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 0.9rem 1.1rem; display: flex; flex-direction: column; gap: 0.25rem; }
    .sum-card--wide { grid-column: span 2; }
    .sum-lbl { font-size: 0.74rem; font-weight: 700; color: #64748b; text-transform: uppercase; }
    .sum-val { font-size: 1.5rem; font-weight: 900; color: #013828; }
    .sum-val.green { color: #15803d; }
    .avg-chips { display: flex; flex-wrap: wrap; gap: 0.45rem; }
    .avg-chip { background: #f4fbf7; border: 1px solid #bbf7d0; color: #013828; padding: 0.2rem 0.55rem; border-radius: 8px; font-size: 0.8rem; }
    .filters-bar { display: flex; gap: 0.55rem; flex-wrap: wrap; align-items: center; background: #fff; padding: 0.85rem; border-radius: 12px; border: 1px solid #e2e8f0; }
    .filters-bar select, .filters-bar input { padding: 0.45rem 0.65rem; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 0.86rem; }
    .search-input { flex: 1; min-width: 190px; }
    .card, .table-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; }
    .card { padding: 1rem; display: flex; flex-direction: column; gap: 0.6rem; }
    .skel-line { height: 26px; border-radius: 6px; background: #f1f5f9; }
    .error-banner { display: flex; justify-content: space-between; align-items: center; background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; padding: 0.85rem 1rem; border-radius: 10px; }
    .empty-state { text-align: center; padding: 3rem 1rem; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; color: #64748b; }
    .fb-table { width: 100%; border-collapse: collapse; font-size: 0.86rem; }
    .fb-table th { background: #013828; color: #D4AF37; text-align: left; padding: 0.7rem 0.8rem; }
    .fb-table td { padding: 0.7rem 0.8rem; border-bottom: 1px solid #e2e8f0; vertical-align: middle; }
    .clickable-row { cursor: pointer; }
    .clickable-row:hover { background: #f8fafc; }
    .stu-cell { display: flex; align-items: center; gap: 0.55rem; }
    .bold { font-weight: 700; color: #0f172a; }
    .sub { font-size: 0.76rem; color: #64748b; }
    .msg-preview { max-width: 260px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .type-pill { background: #ecfdf5; color: #065f46; padding: 0.16rem 0.5rem; border-radius: 999px; font-size: 0.74rem; font-weight: 700; }
    .status-pill { padding: 0.18rem 0.55rem; border-radius: 999px; font-size: 0.74rem; font-weight: 700; }
    .st-new { background: #fef3c7; color: #92400e; }
    .st-read { background: #dbeafe; color: #1e40af; }
    .st-arch { background: #f1f5f9; color: #475569; }
    .btn-icon { background: #f4fbf7; border: 1px solid #bbf7d0; color: #015C3A; border-radius: 8px; padding: 0.25rem 0.45rem; cursor: pointer; display: inline-flex; }
    .btn-primary { background: #015C3A; color: #fff; border: none; border-radius: 8px; padding: 0.48rem 0.95rem; font-weight: 700; cursor: pointer; }
    .btn-outline { background: #fff; color: #015C3A; border: 1.5px solid #015C3A; border-radius: 8px; padding: 0.45rem 0.9rem; font-weight: 700; cursor: pointer; }
    .detail-meta { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.45rem; font-size: 0.86rem; color: #334155; margin-bottom: 0.85rem; }
    .detail-msg { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 0.9rem; white-space: pre-wrap; color: #0f172a; line-height: 1.55; }
    .modal-actions { display: flex; gap: 0.6rem; justify-content: flex-end; }
  `],
})
export class AdminFeedbackComponent implements OnInit {
  private admin = inject(AdminService);
  private toast = inject(ToastService);

  readonly loading = signal(true);
  readonly acting = signal(false);
  readonly errorMessage = signal('');
  readonly items = signal<any[]>([]);
  readonly summary = signal<any>(null);
  readonly hostels = signal<any[]>([]);
  readonly selected = signal<any>(null);

  filters = { type: 'all', hostelId: '', status: 'all', from: '', to: '', search: '' };

  ngOnInit(): void {
    this.admin.getHostels().subscribe({ next: (h) => this.hostels.set(h || []), error: () => {} });
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.errorMessage.set('');
    const params: Record<string, string> = {};
    if (this.filters.type !== 'all') params['type'] = this.filters.type;
    if (this.filters.hostelId) params['hostelId'] = this.filters.hostelId;
    if (this.filters.status !== 'all') params['status'] = this.filters.status;
    if (this.filters.from) params['from'] = this.filters.from;
    if (this.filters.to) params['to'] = this.filters.to;
    if (this.filters.search.trim()) params['search'] = this.filters.search.trim();

    this.admin
      .getFeedbackList(params)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (res) => {
          this.items.set(res?.items || []);
          this.summary.set(res?.summary || null);
        },
        error: (err) => this.errorMessage.set(err?.error?.message || 'Failed to load feedback.'),
      });
  }

  openDetail(row: any): void {
    this.selected.set(row);
    this.admin.getFeedbackDetail(row.feedbackId).subscribe({
      next: (full) => {
        this.selected.set(full);
        if (row.status === 'New' && full.status === 'Read') {
          this.load();
        }
      },
      error: (err) => this.toast.error(err?.error?.message || 'Failed to load feedback detail.'),
    });
  }

  changeStatus(feedbackId: number, status: 'New' | 'Read' | 'Archived'): void {
    this.acting.set(true);
    this.admin
      .updateFeedbackStatus(feedbackId, status)
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: (updated) => {
          this.toast.success(`Feedback marked as ${updated?.status || status}.`);
          this.selected.set(null);
          this.load();
        },
        error: (err) => this.toast.error(err?.error?.message || 'Failed to update status.'),
      });
  }
}
