// src/app/admin/residents/resident-management.component.ts
import { Component, inject, OnInit, ChangeDetectorRef, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatTableModule } from '@angular/material/table';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { AdminService } from '../../core/admin/admin.service';
import { ResidentDto } from '../../core/models/admin.model';

@Component({
  selector: 'app-resident-management',
  standalone: true,
  imports: [CommonModule, FormsModule, MatTableModule, MatButtonModule, MatIconModule, MatSnackBarModule],
  template: `
    <div class="residents-page">
      <!-- Header -->
      <div class="page-header">
        <div class="header-left">
          <div class="header-icon-box">
            <mat-icon>hotel</mat-icon>
          </div>
          <div>
            <h1 class="page-title">Current Residents</h1>
            <p class="page-subtitle">Manage active dormitory residents, room allocations, and fee challans</p>
          </div>
        </div>
        <div class="header-actions">
          <button class="btn-refresh" (click)="load()" title="Reload data">
            <mat-icon [class.spinning]="loading">refresh</mat-icon>
            Refresh
          </button>
        </div>
      </div>

      <!-- Filter Bar -->
      <div class="filter-card">
        <div class="search-box">
          <mat-icon class="search-icon">search</mat-icon>
          <input
            type="text"
            [(ngModel)]="searchTerm"
            placeholder="Search by student name, roll number, hostel, or room..."
            class="search-input"
          />
          <button *ngIf="searchTerm" (click)="searchTerm = ''" class="clear-btn">
            <mat-icon>close</mat-icon>
          </button>
        </div>
        <div class="count-badge">
          <mat-icon>people</mat-icon>
          <span>{{ filteredResidents().length }} Active Resident{{ filteredResidents().length === 1 ? '' : 's' }}</span>
        </div>
      </div>

      <!-- Loading State -->
      <div class="loading-state" *ngIf="loading">
        <div class="spinner"></div>
        <p>Loading residents from database...</p>
      </div>

      <!-- Empty State -->
      <div class="empty-state" *ngIf="!loading && filteredResidents().length === 0">
        <mat-icon class="empty-icon">hotel_class</mat-icon>
        <h3>No Residents Found</h3>
        <p *ngIf="searchTerm">No residents match your search term "{{ searchTerm }}".</p>
        <p *ngIf="!searchTerm">No resident records are currently active in the database.</p>
      </div>

      <!-- Table Card -->
      <div class="table-card" *ngIf="!loading && filteredResidents().length > 0">
        <table mat-table [dataSource]="filteredResidents()" class="resident-table">
          <!-- Student Name Column -->
          <ng-container matColumnDef="studentName">
            <th mat-header-cell *matHeaderCellDef>Student Name</th>
            <td mat-cell *matCellDef="let r">
              <div class="student-cell">
                <div class="avatar">{{ r.studentName ? r.studentName.charAt(0) : 'S' }}</div>
                <div class="student-info">
                  <span class="name-text">{{ r.studentName || 'Student #' + r.studentId }}</span>
                  <span class="roll-text">{{ r.rollNumber || r.cnic || 'ID: ' + r.studentId }}</span>
                </div>
              </div>
            </td>
          </ng-container>

          <!-- Hostel Column -->
          <ng-container matColumnDef="hostelName">
            <th mat-header-cell *matHeaderCellDef>Hostel</th>
            <td mat-cell *matCellDef="let r">
              <span class="hostel-name">{{ r.hostelName || 'Hostel #' + r.hostelId }}</span>
            </td>
          </ng-container>

          <!-- Block Column -->
          <ng-container matColumnDef="block">
            <th mat-header-cell *matHeaderCellDef>Block</th>
            <td mat-cell *matCellDef="let r">
              <span class="block-badge">{{ r.block || 'Block A' }}</span>
            </td>
          </ng-container>

          <!-- Room Column -->
          <ng-container matColumnDef="room">
            <th mat-header-cell *matHeaderCellDef>Room</th>
            <td mat-cell *matCellDef="let r">
              <span class="room-pill">{{ r.room || 'N/A' }}</span>
            </td>
          </ng-container>

          <!-- Bed Column -->
          <ng-container matColumnDef="bed">
            <th mat-header-cell *matHeaderCellDef>Bed</th>
            <td mat-cell *matCellDef="let r">
              <span class="bed-text">{{ r.bed || 'Bed-1' }}</span>
            </td>
          </ng-container>

          <!-- Status Column -->
          <ng-container matColumnDef="status">
            <th mat-header-cell *matHeaderCellDef>Status</th>
            <td mat-cell *matCellDef="let r">
              <span class="status-badge" [class.badge-active]="r.status === 'Active' || r.isCurrentResident">
                {{ r.status || (r.isCurrentResident ? 'Active' : 'Inactive') }}
              </span>
            </td>
          </ng-container>

          <!-- Actions Column -->
          <ng-container matColumnDef="actions">
            <th mat-header-cell *matHeaderCellDef>Actions</th>
            <td mat-cell *matCellDef="let r">
              <button class="btn-challan" (click)="assignChallan(r)" title="Assign fee challan to resident">
                <mat-icon>receipt_long</mat-icon>
                <span>Assign Challan</span>
              </button>
            </td>
          </ng-container>

          <tr mat-header-row *matHeaderRowDef="displayed"></tr>
          <tr mat-row *matRowDef="let row; columns: displayed;" class="resident-row"></tr>
        </table>
      </div>
    </div>
  `,
  styles: [`
    .residents-page {
      padding: 1.5rem;
      max-width: 1300px;
      margin: 0 auto;
    }

    /* ── Header ── */
    .page-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 1.5rem;
    }
    .header-left {
      display: flex;
      align-items: center;
      gap: 1rem;
    }
    .header-icon-box {
      width: 48px;
      height: 48px;
      border-radius: 12px;
      background: linear-gradient(135deg, #013828 0%, #015C3A 100%);
      color: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 4px 12px rgba(1, 92, 58, 0.25);
    }
    .header-icon-box mat-icon {
      font-size: 26px;
      width: 26px;
      height: 26px;
    }
    .page-title {
      font-size: 1.5rem;
      font-weight: 700;
      color: #1a202c;
      margin: 0;
    }
    .page-subtitle {
      font-size: 0.88rem;
      color: #718096;
      margin: 0.25rem 0 0;
    }
    .btn-refresh {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      padding: 0.55rem 1.1rem;
      background: #ffffff;
      border: 1.5px solid #015C3A;
      color: #015C3A;
      border-radius: 8px;
      font-weight: 600;
      font-size: 0.85rem;
      cursor: pointer;
      transition: all 0.2s ease;
    }
    .btn-refresh:hover {
      background: #015C3A;
      color: #ffffff;
    }
    .spinning {
      animation: spin 1s linear infinite;
    }
    @keyframes spin {
      100% { transform: rotate(360deg); }
    }

    /* ── Filter Card ── */
    .filter-card {
      background: #ffffff;
      border-radius: 12px;
      padding: 1rem 1.25rem;
      margin-bottom: 1.25rem;
      display: flex;
      justify-content: space-between;
      align-items: center;
      box-shadow: 0 1px 3px rgba(0,0,0,0.06);
      border: 1px solid #e2e8f0;
      gap: 1rem;
    }
    .search-box {
      position: relative;
      flex: 1;
      max-width: 500px;
      display: flex;
      align-items: center;
    }
    .search-icon {
      position: absolute;
      left: 12px;
      color: #a0aec0;
      font-size: 20px;
      width: 20px;
      height: 20px;
    }
    .search-input {
      width: 100%;
      padding: 0.6rem 2.2rem 0.6rem 2.5rem;
      border: 1.5px solid #e2e8f0;
      border-radius: 8px;
      font-size: 0.88rem;
      color: #2d3748;
      outline: none;
      transition: border-color 0.2s ease;
    }
    .search-input:focus {
      border-color: #015C3A;
      box-shadow: 0 0 0 3px rgba(1, 92, 58, 0.1);
    }
    .clear-btn {
      position: absolute;
      right: 8px;
      background: none;
      border: none;
      color: #a0aec0;
      cursor: pointer;
      display: flex;
      align-items: center;
    }
    .count-badge {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      background: #e6ffed;
      color: #015C3A;
      padding: 0.45rem 0.9rem;
      border-radius: 20px;
      font-size: 0.82rem;
      font-weight: 600;
    }
    .count-badge mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
    }

    /* ── Table Card ── */
    .table-card {
      background: #ffffff;
      border-radius: 12px;
      overflow: hidden;
      box-shadow: 0 1px 3px rgba(0,0,0,0.06);
      border: 1px solid #e2e8f0;
    }
    .resident-table {
      width: 100%;
      border-collapse: collapse;
    }
    .resident-table th {
      background: #f7fafc;
      color: #4a5568;
      font-weight: 600;
      font-size: 0.78rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      padding: 0.85rem 1rem;
      border-bottom: 2px solid #edf2f7;
    }
    .resident-table td {
      padding: 0.9rem 1rem;
      border-bottom: 1px solid #edf2f7;
      font-size: 0.88rem;
      color: #2d3748;
      vertical-align: middle;
    }
    .resident-row:hover {
      background-color: #f7fafc;
    }

    /* Student Cell */
    .student-cell {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }
    .avatar {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: linear-gradient(135deg, #015C3A 0%, #028054 100%);
      color: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      font-size: 0.88rem;
      flex-shrink: 0;
    }
    .student-info {
      display: flex;
      flex-direction: column;
    }
    .name-text {
      font-weight: 600;
      color: #1a202c;
    }
    .roll-text {
      font-size: 0.75rem;
      color: #718096;
      font-family: monospace;
    }
    .hostel-name {
      font-weight: 500;
      color: #2d3748;
    }
    .block-badge {
      display: inline-block;
      padding: 0.2rem 0.55rem;
      background: #edf2f7;
      color: #4a5568;
      border-radius: 6px;
      font-size: 0.78rem;
      font-weight: 500;
    }
    .room-pill {
      display: inline-block;
      padding: 0.2rem 0.6rem;
      background: #ebf8ff;
      color: #2b6cb0;
      border-radius: 12px;
      font-weight: 600;
      font-size: 0.8rem;
    }
    .bed-text {
      font-weight: 500;
      color: #4a5568;
    }
    .status-badge {
      display: inline-block;
      padding: 0.25rem 0.65rem;
      border-radius: 20px;
      font-size: 0.75rem;
      font-weight: 600;
      background: #edf2f7;
      color: #718096;
    }
    .badge-active {
      background: #e6ffed;
      color: #015C3A;
    }

    /* Actions */
    .btn-challan {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.4rem 0.8rem;
      background: #ffffff;
      border: 1px solid #015C3A;
      color: #015C3A;
      border-radius: 6px;
      font-size: 0.78rem;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .btn-challan mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
    }
    .btn-challan:hover {
      background: #015C3A;
      color: #ffffff;
    }

    /* Loading & Empty */
    .loading-state, .empty-state {
      background: #ffffff;
      border-radius: 12px;
      padding: 3rem 1.5rem;
      text-align: center;
      border: 1px solid #e2e8f0;
      color: #718096;
    }
    .empty-icon {
      font-size: 48px;
      width: 48px;
      height: 48px;
      color: #cbd5e0;
      margin-bottom: 0.5rem;
    }
    .empty-state h3 {
      font-size: 1.15rem;
      font-weight: 600;
      color: #2d3748;
      margin: 0 0 0.5rem;
    }
    .spinner {
      width: 32px;
      height: 32px;
      border: 3px solid #edf2f7;
      border-top-color: #015C3A;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
      margin: 0 auto 1rem;
    }
  `]
})
export class ResidentManagementComponent implements OnInit {
  private admin = inject(AdminService);
  private snack = inject(MatSnackBar);
  private cdr = inject(ChangeDetectorRef);

  residents = signal<ResidentDto[]>([]);
  loading = false;
  searchTerm = '';
  displayed = ['studentName', 'hostelName', 'block', 'room', 'bed', 'status', 'actions'];

  filteredResidents = computed(() => {
    const list = this.residents();
    const query = this.searchTerm.toLowerCase().trim();
    if (!query) return list;

    return list.filter((r) =>
      (r.studentName && r.studentName.toLowerCase().includes(query)) ||
      (r.rollNumber && r.rollNumber.toLowerCase().includes(query)) ||
      (r.cnic && r.cnic.toLowerCase().includes(query)) ||
      (r.hostelName && r.hostelName.toLowerCase().includes(query)) ||
      (r.room && r.room.toLowerCase().includes(query)) ||
      (r.block && r.block.toLowerCase().includes(query))
    );
  });

  ngOnInit() {
    this.load();
  }

  load() {
    this.loading = true;
    this.admin.getResidents().subscribe({
      next: (data) => {
        this.loading = false;
        this.residents.set(data || []);
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.loading = false;
        console.error('Failed to load residents from API:', err);
        this.snack.open('Failed to load residents: ' + (err.message || 'Unknown error'), 'Close', { duration: 4000 });
        this.cdr.detectChanges();
      }
    });
  }

  assignChallan(resident: ResidentDto) {
    const amountStr = prompt(`Enter fee challan amount for ${resident.studentName || 'Resident #' + resident.residentId} (PKR):`, '25000');
    if (amountStr !== null) {
      const amount = Number(amountStr);
      if (!isNaN(amount) && amount > 0) {
        this.admin.assignChallan(resident.residentId!, amount).subscribe({
          next: (res: any) => {
            this.snack.open(res?.message || `Challan of PKR ${amount} assigned successfully!`, 'OK', { duration: 3000 });
          },
          error: (err) => {
            this.snack.open('Error assigning challan: ' + (err.message || 'Server error'), 'Close', { duration: 4000 });
          }
        });
      } else {
        this.snack.open('Please enter a valid numeric amount.', 'Close', { duration: 2500 });
      }
    }
  }
}
