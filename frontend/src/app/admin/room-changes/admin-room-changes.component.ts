import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { MatTableModule } from '@angular/material/table';
import { MatIconModule } from '@angular/material/icon';
import { AdminService } from '../../core/admin/admin.service';
import { RoomChangeRecordDto } from '../../core/models/admin.model';

@Component({
  selector: 'app-admin-room-changes',
  standalone: true,
  imports: [CommonModule, DatePipe, MatTableModule, MatIconModule],
  template: `
    <div class="admin-list-page">
      <div class="page-header">
        <div>
          <h2 class="page-title">Room Change Requests</h2>
          <p class="page-subtitle">Resident room swap and transfer requests</p>
        </div>
        <div class="filter-group">
          <label for="rcStatusFilter">Status</label>
          <select id="rcStatusFilter" [value]="statusFilter()" (change)="onStatusChange($event)" class="status-select">
            <option value="all">All</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
      </div>

      <div class="loading-bar" *ngIf="loading()">
        <div class="loading-bar-inner"></div>
      </div>

      <div class="empty-state" *ngIf="!loading() && requests().length === 0">
        <mat-icon class="empty-icon">swap_horiz</mat-icon>
        <h3>No records found</h3>
        <p>There are no room change requests matching the current filter.</p>
      </div>

      <div class="table-wrapper" *ngIf="!loading() && requests().length > 0">
        <div class="table-header-bar">
          <span class="record-count">
            <mat-icon>swap_horiz</mat-icon>
            {{ requests().length }} request{{ requests().length === 1 ? '' : 's' }} found
          </span>
        </div>
        <table mat-table [dataSource]="requests()" class="styled-table">
          <ng-container matColumnDef="studentName">
            <th mat-header-cell *matHeaderCellDef>Resident</th>
            <td mat-cell *matCellDef="let r">
              <div class="name-cell">
                <span class="avatar">{{ (r.studentName || 'R').charAt(0) }}</span>
                <div>
                  <div class="primary-text">{{ r.studentName || 'Unknown' }}</div>
                  <div class="sub-text">{{ r.rollNumber || 'Resident #' + r.residentId }}</div>
                </div>
              </div>
            </td>
          </ng-container>

          <ng-container matColumnDef="currentRoom">
            <th mat-header-cell *matHeaderCellDef>Current Room</th>
            <td mat-cell *matCellDef="let r">
              {{ r.currentHostel || '—' }} <span *ngIf="r.currentRoom">• Room {{ r.currentRoom }}</span>
            </td>
          </ng-container>

          <ng-container matColumnDef="requestedRoom">
            <th mat-header-cell *matHeaderCellDef>Requested Room</th>
            <td mat-cell *matCellDef="let r">
              {{ r.requestedHostel || '—' }} <span *ngIf="r.requestedRoom">• Room {{ r.requestedRoom }}</span>
            </td>
          </ng-container>

          <ng-container matColumnDef="reason">
            <th mat-header-cell *matHeaderCellDef>Reason</th>
            <td mat-cell *matCellDef="let r">{{ r.reason || '—' }}</td>
          </ng-container>

          <ng-container matColumnDef="createdAt">
            <th mat-header-cell *matHeaderCellDef>Submitted</th>
            <td mat-cell *matCellDef="let r">{{ r.createdAt | date:'mediumDate' }}</td>
          </ng-container>

          <ng-container matColumnDef="status">
            <th mat-header-cell *matHeaderCellDef>Status</th>
            <td mat-cell *matCellDef="let r">
              <span class="status-badge"
                [class.badge-warning]="r.status === 'Pending'"
                [class.badge-success]="r.status === 'Approved'"
                [class.badge-danger]="r.status === 'Rejected'">
                {{ r.status }}
              </span>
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
    .page-header { display: flex; justify-content: space-between; align-items: flex-end; gap: 1rem; flex-wrap: wrap; margin-bottom: 1.5rem; }
    .page-title { margin: 0; color: #013828; font-size: 1.5rem; font-weight: 700; }
    .page-subtitle { margin: 0.25rem 0 0; color: #013828; font-size: 0.88rem; }
    .filter-group { display: flex; align-items: center; gap: 0.5rem; }
    .filter-group label { font-size: 0.82rem; font-weight: 600; color: #2d3748; }
    .status-select { padding: 0.55rem 2rem 0.55rem 0.85rem; border: 1.5px solid #cbd5e0; border-radius: 8px; background: #fff; font-size: 0.88rem; color: #1a202c; cursor: pointer; }
    .status-select:focus { outline: none; border-color: #015C3A; box-shadow: 0 0 0 3px rgba(1, 92, 58, 0.12); }
    .loading-bar { width: 100%; height: 3px; background: #e2e8f0; border-radius: 2px; overflow: hidden; margin-bottom: 1rem; }
    .loading-bar-inner { width: 40%; height: 100%; background: linear-gradient(90deg, #015C3A, #D4AF37); animation: loadSlide 1.2s ease-in-out infinite; }
    @keyframes loadSlide { 0% { transform: translateX(-100%); } 100% { transform: translateX(350%); } }
    .empty-state { text-align: center; padding: 3rem 1rem; background: #ffffff; border: 2px dashed #cbd5e0; border-radius: 12px; }
    .empty-icon { font-size: 52px; width: 52px; height: 52px; color: #a0aec0; margin-bottom: 0.5rem; }
    .empty-state h3 { margin: 0.4rem 0 0.25rem; color: #2d3748; font-weight: 600; }
    .empty-state p { margin: 0; color: #718096; font-size: 0.9rem; }
    .table-wrapper { border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 1px 3px rgba(0,0,0,0.06); background: #fff; }
    .table-header-bar { display: flex; align-items: center; padding: 0.75rem 1.25rem; background: #f7fafc; border-bottom: 1px solid #e2e8f0; }
    .record-count { display: flex; align-items: center; gap: 0.4rem; font-size: 0.82rem; font-weight: 600; color: #4a5568; }
    .record-count mat-icon { font-size: 18px; width: 18px; height: 18px; color: #015C3A; }
    .styled-table { width: 100%; }
    :host ::ng-deep .mat-mdc-header-row { background: linear-gradient(135deg, #013828, #015C3A) !important; }
    :host ::ng-deep .mat-mdc-header-cell { color: #ddd22eff !important; font-weight: 700 !important; font-size: 0.85rem !important; border-bottom: 2px solid #b7d8c4 !important; }
    :host ::ng-deep .mat-mdc-cell { font-size: 0.88rem; color: #2d3748; padding-top: 0.65rem; padding-bottom: 0.65rem; }
    :host ::ng-deep .data-row:hover { background: #f0faf4 !important; }
    .name-cell { display: flex; align-items: center; gap: 0.6rem; }
    .avatar { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 50%; background: linear-gradient(135deg, #013828, #015C3A); color: #D4AF37; font-weight: 700; font-size: 0.85rem; flex-shrink: 0; }
    .primary-text { font-weight: 600; color: #1a202c; }
    .sub-text { font-size: 0.78rem; color: #718096; }
    .status-badge { display: inline-block; padding: 0.25rem 0.75rem; border-radius: 20px; font-size: 0.78rem; font-weight: 600; background: #edf2f7; color: #4a5568; }
    .badge-warning { background: #fef3c7; color: #b45309; }
    .badge-success { background: #e6ffed; color: #22543d; }
    .badge-danger { background: #fff5f5; color: #c53030; }
  `]
})
export class AdminRoomChangesComponent implements OnInit {
  private admin = inject(AdminService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  requests = signal<RoomChangeRecordDto[]>([]);
  loading = signal(false);
  statusFilter = signal('all');
  displayed = ['studentName', 'currentRoom', 'requestedRoom', 'reason', 'createdAt', 'status'];

  ngOnInit() {
    this.route.queryParams.subscribe(params => {
      const st = (params['status'] || 'all').toLowerCase();
      this.statusFilter.set(st);
      this.loadRequests(st === 'all' ? null : st);
    });
  }

  onStatusChange(event: Event) {
    const value = (event.target as HTMLSelectElement).value;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: value === 'all' ? {} : { status: value },
    });
  }

  loadRequests(status: string | null) {
    this.loading.set(true);
    this.admin.getRoomChangeRequests(status).subscribe({
      next: (rows) => {
        this.requests.set(rows || []);
        this.loading.set(false);
      },
      error: () => {
        this.requests.set([]);
        this.loading.set(false);
      }
    });
  }
}
