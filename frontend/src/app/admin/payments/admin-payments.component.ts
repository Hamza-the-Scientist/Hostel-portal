import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { MatTableModule } from '@angular/material/table';
import { MatIconModule } from '@angular/material/icon';
import { AdminService } from '../../core/admin/admin.service';
import { PaymentRecordDto } from '../../core/models/admin.model';

@Component({
  selector: 'app-admin-payments',
  standalone: true,
  imports: [CommonModule, DatePipe, DecimalPipe, MatTableModule, MatIconModule],
  template: `
    <div class="admin-list-page">
      <div class="page-header">
        <div>
          <h2 class="page-title">Payments & Challans</h2>
          <p class="page-subtitle">Track hostel processing fees and challan payment statuses</p>
        </div>
        <div class="filter-group">
          <label for="paymentStatusFilter">Status</label>
          <select id="paymentStatusFilter" [value]="statusFilter()" (change)="onStatusChange($event)" class="status-select">
            <option value="all">All</option>
            <option value="pending">Pending (Not Verified)</option>
            <option value="paid">Paid (Awaiting Verification)</option>
            <option value="verified">Verified</option>
            <option value="rejected">Rejected</option>
            <option value="expired">Expired</option>
          </select>
        </div>
      </div>

      <div class="loading-bar" *ngIf="loading()">
        <div class="loading-bar-inner"></div>
      </div>

      <div class="empty-state" *ngIf="!loading() && payments().length === 0">
        <mat-icon class="empty-icon">receipt_long</mat-icon>
        <h3>No records found</h3>
        <p>There are no payment records matching the current filter.</p>
      </div>

      <div class="table-wrapper" *ngIf="!loading() && payments().length > 0">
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
                <span class="avatar">{{ (p.studentName || 'S').charAt(0) }}</span>
                <div>
                  <div class="primary-text">{{ p.studentName || 'Unknown' }}</div>
                  <div class="sub-text">{{ p.rollNumber || p.cnic }}</div>
                </div>
              </div>
            </td>
          </ng-container>

          <ng-container matColumnDef="department">
            <th mat-header-cell *matHeaderCellDef>Department</th>
            <td mat-cell *matCellDef="let p">{{ p.department || '—' }}</td>
          </ng-container>

          <ng-container matColumnDef="amount">
            <th mat-header-cell *matHeaderCellDef>Amount (PKR)</th>
            <td mat-cell *matCellDef="let p">
              <strong>{{ p.amount | number:'1.0-0' }}</strong>
            </td>
          </ng-container>

          <ng-container matColumnDef="dueDate">
            <th mat-header-cell *matHeaderCellDef>Due Date</th>
            <td mat-cell *matCellDef="let p">{{ p.dueDate ? (p.dueDate | date:'mediumDate') : '—' }}</td>
          </ng-container>

          <ng-container matColumnDef="status">
            <th mat-header-cell *matHeaderCellDef>Status</th>
            <td mat-cell *matCellDef="let p">
              <span class="status-badge"
                [class.badge-warning]="p.status === 'Pending' || p.status === 'Paid'"
                [class.badge-success]="p.status === 'Verified'"
                [class.badge-danger]="p.status === 'Rejected'">
                {{ p.status === 'Paid' ? 'Paid (awaiting verification)' : p.status }}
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
    .mono-text { font-family: 'Consolas', 'Monaco', monospace; font-size: 0.83rem; color: #4a5568; background: #f1f5f9; padding: 0.2rem 0.45rem; border-radius: 4px; }
    .status-badge { display: inline-block; padding: 0.25rem 0.75rem; border-radius: 20px; font-size: 0.78rem; font-weight: 600; background: #edf2f7; color: #4a5568; }
    .badge-warning { background: #fef3c7; color: #b45309; }
    .badge-success { background: #e6ffed; color: #22543d; }
    .badge-danger { background: #fee2e2; color: #b91c1c; }
  `]
})
export class AdminPaymentsComponent implements OnInit {
  private admin = inject(AdminService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  payments = signal<PaymentRecordDto[]>([]);
  loading = signal(false);
  statusFilter = signal('all');
  displayed = ['challanNumber', 'studentName', 'department', 'amount', 'dueDate', 'status'];

  ngOnInit() {
    this.route.queryParams.subscribe(params => {
      const st = (params['status'] || 'all').toLowerCase();
      this.statusFilter.set(st);
      this.loadPayments(st === 'all' ? null : st);
    });
  }

  onStatusChange(event: Event) {
    const value = (event.target as HTMLSelectElement).value;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: value === 'all' ? {} : { status: value },
    });
  }

  loadPayments(status: string | null) {
    this.loading.set(true);
    this.admin.getPayments(status).subscribe({
      next: (rows) => {
        this.payments.set(rows || []);
        this.loading.set(false);
      },
      error: () => {
        this.payments.set([]);
        this.loading.set(false);
      }
    });
  }
}
