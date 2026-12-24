import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatIconModule } from '@angular/material/icon';
import { finalize } from 'rxjs/operators';
import { AdminService } from '../../core/admin/admin.service';

@Component({
  selector: 'app-admin-merit-allocation',
  standalone: true,
  imports: [CommonModule, FormsModule, DecimalPipe, MatButtonModule, MatSnackBarModule, MatTableModule, MatIconModule],
  template: `
    <div class="merit-page">
      <div class="page-header">
        <div>
          <h2 class="page-title">Merit &amp; Room Allocation</h2>
          <p class="page-subtitle">Cycle: {{ academicYear() }} &bull; Run eligibility, generate merit list, preview dry-runs, and allocate beds</p>
        </div>
        <div class="actions">
          <button type="button" class="btn-outline" [disabled]="acting()" (click)="promptAction('eligibility', 'Run Eligibility Check', 'Evaluate all Under Process & Waitlisted applications against hostel eligibility rules?')">
            Run Eligibility Check
          </button>
          <button type="button" class="btn-outline" [disabled]="acting()" (click)="promptAction('merit', 'Generate Merit List', 'Regenerate merit ranks by CPN (tie-break: fee verification time, then roll number)?')">
            Generate Merit List
          </button>
          <button type="button" class="btn-gold" [disabled]="acting()" (click)="runDryPreview()">
            {{ acting() ? 'Working...' : 'Preview (Dry Run)' }}
          </button>
          <button type="button" class="btn-primary" [disabled]="acting()" (click)="promptAction('allocate', 'Allocate Rooms', 'Allocate vacant beds to Under Process applicants in merit order (Provisional)?')">
            Allocate Rooms
          </button>
          <button type="button" class="btn-outline" [disabled]="acting()" (click)="promptAction('secondRound', 'Start Second Round', 'Allocate currently available beds to Waitlisted applicants?')">
            Start Second Round
          </button>
          <button type="button" class="btn-outline" [disabled]="acting()" (click)="expireNow()">
            Expire Overdue
          </button>
          <button type="button" class="btn-outline" [disabled]="acting()" (click)="checkCompliance()">
            Compliance Check
          </button>
        </div>
      </div>

      <!-- Summary Cards -->
      <div class="summary-grid" *ngIf="summary() as s">
        <div class="sum-card"><span class="sum-lbl">Under Process</span><span class="sum-val">{{ s.underProcess }}</span></div>
        <div class="sum-card"><span class="sum-lbl">Eligible</span><span class="sum-val">{{ s.eligible }}</span></div>
        <div class="sum-card"><span class="sum-lbl">Available Seats</span><span class="sum-val green">{{ s.seats }}</span></div>
        <div class="sum-card"><span class="sum-lbl">Allocated</span><span class="sum-val blue">{{ s.allocated }}</span></div>
        <div class="sum-card"><span class="sum-lbl">Waitlisted</span><span class="sum-val amber">{{ s.waitlisted }}</span></div>
        <div class="sum-card"><span class="sum-lbl">Excluded</span><span class="sum-val red">{{ s.excluded ?? excluded().length }}</span></div>
      </div>

      <!-- Compliance Card -->
      <div *ngIf="compliance() as comp" class="compliance-card" [class.comp-pass]="comp.passed" [class.comp-fail]="!comp.passed">
        <div class="comp-head">
          <strong>
            {{ comp.passed ? ('Rule compliance: Passed (0 violations across ' + comp.checkedCount + ' checks)') : ('Rule compliance: ' + comp.violations.length + ' violation(s) found') }}
          </strong>
        </div>
        <ul *ngIf="!comp.passed && comp.violations.length > 0" class="comp-list">
          <li *ngFor="let v of comp.violations">
            <strong>{{ v.studentName }} ({{ v.rollNumber }})</strong> &bull; {{ v.hostel }} [{{ v.source }}]: {{ v.reason }}
          </li>
        </ul>
      </div>

      <!-- Quota Usage Summary -->
      <div class="quota-usage-card" *ngIf="quotaUsage().length > 0">
        <div class="quota-usage-title">District Quota Usage (Used / Quota)</div>
        <div class="quota-usage-grid">
          <div class="quota-chip" *ngFor="let q of quotaUsage()">
            <span class="q-hostel">{{ q.hostelName }}</span>
            <span class="q-val">{{ q.used }} / {{ q.quota }}</span>
          </div>
        </div>
      </div>

      <!-- Last Run / Preview Summary Banner -->
      <div class="run-banner" *ngIf="lastSummary() as ls">
        <strong>{{ ls.dryRun ? 'DRY RUN PREVIEW (Rolled Back):' : 'ALLOCATION COMPLETED:' }}</strong>
        <span>{{ ls.summaryText }}</span>
      </div>

      <!-- Tabs: Eligible Merit List | Excluded -->
      <div class="tab-bar">
        <button type="button" class="tab-btn" [class.active]="activeTab() === 'eligible'" (click)="activeTab.set('eligible')">
          Merit List ({{ rows().length }})
        </button>
        <button type="button" class="tab-btn" [class.active]="activeTab() === 'excluded'" (click)="activeTab.set('excluded')">
          Excluded ({{ excluded().length }})
        </button>
      </div>

      <!-- Filters -->
      <div class="filters-bar">
        <select [(ngModel)]="filters.gender" (change)="loadResults()">
          <option value="all">All Genders</option>
          <option value="Male">Male</option>
          <option value="Female">Female</option>
        </select>
        <input type="text" [(ngModel)]="filters.department" (keyup.enter)="loadResults()" placeholder="Filter Department..." />
        <input type="text" [(ngModel)]="filters.district" (keyup.enter)="loadResults()" placeholder="Filter District..." />
        <select [(ngModel)]="filters.status" (change)="loadResults()">
          <option value="all">All Statuses</option>
          <option value="UnderProcess">Under Process</option>
          <option value="RoomAllocatedFeePending">Room Allocated - Fee Pending</option>
          <option value="Waitlisted">Waitlisted</option>
          <option value="Ineligible">Not Eligible</option>
          <option value="ResidentActive">Resident Active</option>
          <option value="AllocationExpired">Allocation Expired</option>
        </select>
        <button type="button" class="btn-outline" (click)="loadResults()">Apply Filters</button>
      </div>

      <!-- Eligible Merit Table -->
      <ng-container *ngIf="activeTab() === 'eligible'">
        <div class="empty-state" *ngIf="!loading() && rows().length === 0">
          No eligible merit records found. Run Eligibility Check or Generate Merit List to populate this table.
        </div>

        <div class="table-wrapper" *ngIf="rows().length > 0">
          <table mat-table [dataSource]="rows()" class="merit-table">
            <ng-container matColumnDef="rank">
              <th mat-header-cell *matHeaderCellDef>Rank</th>
              <td mat-cell *matCellDef="let r">
                <strong>{{ r.rank ? ('#' + r.rank) : (r.waitlistRank ? ('WL #' + r.waitlistRank) : '—') }}</strong>
              </td>
            </ng-container>
            <ng-container matColumnDef="studentName">
              <th mat-header-cell *matHeaderCellDef>Student</th>
              <td mat-cell *matCellDef="let r">
                <div class="primary">{{ r.studentName }}</div>
                <div class="sub">{{ r.rollNumber }} &bull; {{ r.gender }}</div>
              </td>
            </ng-container>
            <ng-container matColumnDef="department">
              <th mat-header-cell *matHeaderCellDef>Department / District</th>
              <td mat-cell *matCellDef="let r">
                <div>{{ r.department || '—' }}</div>
                <div class="sub">{{ r.district || '—' }}</div>
              </td>
            </ng-container>
            <ng-container matColumnDef="meritScore">
              <th mat-header-cell *matHeaderCellDef>CPN</th>
              <td mat-cell *matCellDef="let r">
                <span *ngIf="r.meritScore !== null">{{ r.meritScore | number:'1.2-2' }}</span>
                <span *ngIf="r.meritScore === null" class="warn-txt">CPN missing</span>
              </td>
            </ng-container>
            <ng-container matColumnDef="status">
              <th mat-header-cell *matHeaderCellDef>Status</th>
              <td mat-cell *matCellDef="let r">
                <span class="badge">{{ r.applicationStatus }}</span>
              </td>
            </ng-container>
            <ng-container matColumnDef="allocatedHostelName">
              <th mat-header-cell *matHeaderCellDef>Allocated Hostel</th>
              <td mat-cell *matCellDef="let r">{{ r.allocatedHostelName || '—' }}</td>
            </ng-container>

            <tr mat-header-row *matHeaderRowDef="displayed"></tr>
            <tr mat-row *matRowDef="let row; columns: displayed;"></tr>
          </table>
        </div>
      </ng-container>

      <!-- Excluded Table -->
      <ng-container *ngIf="activeTab() === 'excluded'">
        <div class="empty-state" *ngIf="!loading() && excluded().length === 0">
          No excluded applicants.
        </div>

        <div class="table-wrapper" *ngIf="excluded().length > 0">
          <table mat-table [dataSource]="excluded()" class="merit-table">
            <ng-container matColumnDef="studentName">
              <th mat-header-cell *matHeaderCellDef>Student</th>
              <td mat-cell *matCellDef="let r">
                <div class="primary">{{ r.studentName }}</div>
                <div class="sub">{{ r.rollNumber }} &bull; {{ r.gender }}</div>
              </td>
            </ng-container>
            <ng-container matColumnDef="department">
              <th mat-header-cell *matHeaderCellDef>Department / District</th>
              <td mat-cell *matCellDef="let r">
                <div>{{ r.department || '—' }}</div>
                <div class="sub">{{ r.district || '—' }}</div>
              </td>
            </ng-container>
            <ng-container matColumnDef="meritScore">
              <th mat-header-cell *matHeaderCellDef>CPN</th>
              <td mat-cell *matCellDef="let r">
                <span *ngIf="r.meritScore !== null">{{ r.meritScore | number:'1.2-2' }}</span>
                <span *ngIf="r.meritScore === null" class="warn-txt">CPN missing</span>
              </td>
            </ng-container>
            <ng-container matColumnDef="status">
              <th mat-header-cell *matHeaderCellDef>Status</th>
              <td mat-cell *matCellDef="let r">
                <span class="badge badge-red">{{ r.applicationStatus }}</span>
              </td>
            </ng-container>
            <ng-container matColumnDef="ineligibleReason">
              <th mat-header-cell *matHeaderCellDef>Exclusion Reason</th>
              <td mat-cell *matCellDef="let r">
                <span class="warn-txt">{{ r.ineligibleReason || 'Does not meet current eligibility rules' }}</span>
              </td>
            </ng-container>

            <tr mat-header-row *matHeaderRowDef="excludedDisplayed"></tr>
            <tr mat-row *matRowDef="let row; columns: excludedDisplayed;"></tr>
          </table>
        </div>
      </ng-container>

      <!-- Themed Confirmation Modal -->
      <div class="modal-backdrop" *ngIf="confirmState() as cs" (click)="confirmState.set(null)">
        <div class="modal-card" (click)="$event.stopPropagation()">
          <h3>{{ cs.title }}</h3>
          <p>{{ cs.message }}</p>
          <div class="modal-actions">
            <button type="button" class="btn-outline" (click)="confirmState.set(null)" [disabled]="acting()">Cancel</button>
            <button type="button" class="btn-primary" (click)="executeConfirmed()" [disabled]="acting()">
              {{ acting() ? 'Running...' : 'Confirm' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .merit-page { font-family: 'Inter', 'Segoe UI', sans-serif; display: flex; flex-direction: column; gap: 1.15rem; }
    .page-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap; }
    .page-title { margin: 0; color: #013828; font-size: 1.5rem; font-weight: 800; }
    .page-subtitle { margin: 0.25rem 0 0; color: #64748b; font-size: 0.88rem; }
    .actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
    .btn-primary { background: #015C3A; color: #fff; border: none; border-radius: 8px; padding: 0.5rem 0.95rem; font-weight: 700; cursor: pointer; }
    .btn-gold { background: #D4AF37; color: #013828; border: none; border-radius: 8px; padding: 0.5rem 0.95rem; font-weight: 800; cursor: pointer; }
    .btn-outline { background: #fff; color: #015C3A; border: 1.5px solid #015C3A; border-radius: 8px; padding: 0.45rem 0.9rem; font-weight: 700; cursor: pointer; }
    button:disabled { opacity: 0.55; cursor: not-allowed; }
    .summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 0.85rem; }
    .sum-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 0.9rem 1.1rem; display: flex; flex-direction: column; gap: 0.2rem; }
    .sum-lbl { font-size: 0.74rem; font-weight: 700; color: #64748b; text-transform: uppercase; }
    .sum-val { font-size: 1.5rem; font-weight: 900; color: #013828; }
    .sum-val.green { color: #15803d; }
    .sum-val.blue { color: #1d4ed8; }
    .sum-val.amber { color: #b45309; }
    .sum-val.red { color: #b91c1c; }
    .compliance-card { border-radius: 12px; padding: 0.9rem 1.15rem; font-size: 0.9rem; }
    .comp-pass { background: #dcfce7; border: 1px solid #86efac; color: #166534; }
    .comp-fail { background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; }
    .comp-list { margin: 0.5rem 0 0; padding-left: 1.25rem; font-size: 0.84rem; }
    .quota-usage-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 0.85rem 1.1rem; display: flex; flex-direction: column; gap: 0.6rem; }
    .quota-usage-title { font-size: 0.78rem; font-weight: 800; color: #013828; text-transform: uppercase; letter-spacing: 0.03em; }
    .quota-usage-grid { display: flex; flex-wrap: wrap; gap: 0.65rem; }
    .quota-chip { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 0.4rem 0.75rem; display: flex; align-items: center; gap: 0.6rem; font-size: 0.85rem; }
    .q-hostel { font-weight: 700; color: #0f172a; }
    .q-val { font-weight: 800; color: #015C3A; background: #dcfce7; padding: 0.12rem 0.5rem; border-radius: 999px; font-size: 0.78rem; }
    .run-banner { background: #f4fbf7; border: 1px solid #015C3A; color: #013828; border-radius: 10px; padding: 0.85rem 1rem; display: flex; gap: 0.6rem; flex-wrap: wrap; }
    .tab-bar { display: flex; gap: 0.5rem; border-bottom: 2px solid #e2e8f0; padding-bottom: 0.5rem; }
    .tab-btn { background: #fff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 0.45rem 1rem; font-weight: 700; color: #475569; cursor: pointer; }
    .tab-btn.active { background: #015C3A; color: #fff; border-color: #015C3A; }
    .filters-bar { display: flex; gap: 0.65rem; flex-wrap: wrap; background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 0.75rem; }
    .filters-bar select, .filters-bar input { padding: 0.45rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 0.86rem; }
    .table-wrapper { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; }
    .merit-table { width: 100%; }
    :host ::ng-deep .mat-mdc-header-row { background: linear-gradient(135deg, #013828, #015C3A) !important; }
    :host ::ng-deep .mat-mdc-header-cell { color: #ddd22eff !important; font-weight: 700 !important; }
    .primary { font-weight: 700; color: #0f172a; }
    .sub { font-size: 0.76rem; color: #64748b; }
    .warn-txt { color: #b91c1c; font-weight: 600; }
    .badge { background: #edf2f7; color: #1e293b; padding: 0.2rem 0.55rem; border-radius: 999px; font-size: 0.75rem; font-weight: 700; }
    .badge-red { background: #fee2e2; color: #991b1b; }
    .empty-state { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 2rem; text-align: center; color: #64748b; }
    .modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.45); display: flex; align-items: center; justify-content: center; z-index: 1000; }
    .modal-card { background: #fff; border-radius: 14px; padding: 1.5rem; max-width: 440px; width: 92%; box-shadow: 0 12px 32px rgba(0,0,0,0.2); }
    .modal-card h3 { margin: 0 0 0.5rem; color: #013828; }
    .modal-card p { margin: 0 0 1.25rem; color: #475569; font-size: 0.9rem; }
    .modal-actions { display: flex; justify-content: flex-end; gap: 0.65rem; }
  `],
})
export class AdminMeritAllocationComponent implements OnInit {
  private admin = inject(AdminService);
  private snack = inject(MatSnackBar);

  readonly academicYear = signal('2025-2026');
  readonly summary = signal<any>(null);
  readonly rows = signal<any[]>([]);
  readonly excluded = signal<any[]>([]);
  readonly quotaUsage = signal<any[]>([]);
  readonly compliance = signal<any>(null);
  readonly activeTab = signal<'eligible' | 'excluded'>('eligible');
  readonly loading = signal(false);
  readonly acting = signal(false);
  readonly lastSummary = signal<any>(null);
  readonly confirmState = signal<{ key: 'eligibility' | 'merit' | 'allocate' | 'secondRound'; title: string; message: string } | null>(null);

  filters = { gender: 'all', department: '', district: '', status: 'all' };
  displayed = ['rank', 'studentName', 'department', 'meritScore', 'status', 'allocatedHostelName'];
  excludedDisplayed = ['studentName', 'department', 'meritScore', 'status', 'ineligibleReason'];

  ngOnInit() {
    this.loadResults();
    this.checkCompliance();
  }

  loadResults() {
    this.loading.set(true);
    const params: Record<string, string> = {};
    if (this.filters.gender !== 'all') params['gender'] = this.filters.gender;
    if (this.filters.department.trim()) params['department'] = this.filters.department.trim();
    if (this.filters.district.trim()) params['district'] = this.filters.district.trim();
    if (this.filters.status !== 'all') params['status'] = this.filters.status;

    this.admin
      .getMeritResults(params)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (res) => {
          this.academicYear.set(res.academicYear || '2025-2026');
          this.summary.set(res.summary || null);
          this.rows.set(res.rows || []);
          this.excluded.set(res.excluded || []);
          this.quotaUsage.set(res.quotaUsage || []);
        },
        error: () => {
          this.rows.set([]);
          this.excluded.set([]);
        },
      });
  }

  checkCompliance() {
    this.admin.runComplianceCheck().subscribe({
      next: (res) => this.compliance.set(res),
      error: () => {},
    });
  }

  promptAction(key: 'eligibility' | 'merit' | 'allocate' | 'secondRound', title: string, message: string) {
    this.confirmState.set({ key, title, message });
  }

  runDryPreview() {
    this.acting.set(true);
    this.admin
      .allocateRooms(true)
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: (res) => {
          this.lastSummary.set(res);
          this.snack.open(`Dry run: ${res.summaryText}`, 'OK', { duration: 5000 });
        },
        error: (err) => this.snack.open(err?.error?.message || 'Dry run failed.', 'Close', { duration: 4000 }),
      });
  }

  expireNow() {
    this.acting.set(true);
    this.admin
      .expireOverdueAllocations()
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: (res) => {
          this.snack.open(`Expired ${res.expiredCount || 0} overdue allocation(s).`, 'OK', { duration: 3000 });
          this.loadResults();
          this.checkCompliance();
        },
        error: (err) => this.snack.open(err?.error?.message || 'Failed to expire allocations.', 'Close', { duration: 4000 }),
      });
  }

  executeConfirmed() {
    const cs = this.confirmState();
    if (!cs) return;
    this.acting.set(true);
    const req$ =
      cs.key === 'eligibility'
        ? this.admin.runEligibilityCheck()
        : cs.key === 'merit'
          ? this.admin.generateMerit()
          : cs.key === 'allocate'
            ? this.admin.allocateRooms(false)
            : this.admin.startSecondRound(false);

    req$.pipe(finalize(() => this.acting.set(false))).subscribe({
      next: (res) => {
        this.confirmState.set(null);
        if (cs.key === 'allocate' || cs.key === 'secondRound') {
          this.lastSummary.set(res);
          if (res.compliance) this.compliance.set(res.compliance);
          this.snack.open(res.summaryText || 'Allocation complete.', 'OK', { duration: 5000 });
        } else {
          this.snack.open(`${cs.title} completed.`, 'OK', { duration: 3000 });
        }
        this.loadResults();
        this.checkCompliance();
      },
      error: (err) => {
        this.snack.open(err?.error?.message || `${cs.title} failed.`, 'Close', { duration: 4500 });
      },
    });
  }
}
