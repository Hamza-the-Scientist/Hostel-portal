import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { ToastService } from '../../core/toast.service';
import { finalize } from 'rxjs/operators';
import { AdminService } from '../../core/admin/admin.service';
import { ModalShellComponent } from '../../shared/modal-shell/modal-shell.component';

@Component({
  selector: 'app-seat-distribution',
  standalone: true,
  imports: [CommonModule, FormsModule, DecimalPipe, DatePipe, MatButtonModule, ModalShellComponent],
  template: `
    <div class="sd-page">
      <div class="page-header">
        <div>
          <h2 class="page-title">District Seat Distribution</h2>
          <p class="page-subtitle">
            Cycle: {{ academicYear() }} &bull; Proportional district quotas calculated automatically from fee-verified eligible applicants
          </p>
        </div>
        <div class="header-actions">
          <div class="round-sel-wrap" *ngIf="rounds().length > 0">
            <label for="sd-round-select">Round:</label>
            <select id="sd-round-select" [ngModel]="selectedRoundNumber()" (ngModelChange)="onRoundChange($event)">
              <option *ngFor="let r of rounds(); trackBy: trackByRound" [ngValue]="r.roundNumber">
                Round {{ r.roundNumber }} ({{ r.status }})
              </option>
            </select>
          </div>
          <button
            type="button"
            class="btn-gold"
            [disabled]="acting() || loading()"
            (click)="openConfirm(true)"
          >
            {{ acting() ? 'Distributing...' : 'Distribute All Hostels' }}
          </button>
          <button type="button" class="btn-outline" [disabled]="loading()" (click)="loadAll()">
            Refresh
          </button>
        </div>
      </div>

      <!-- Loading Skeleton -->
      <ng-container *ngIf="loading() && !summary()">
        <div class="summary-grid">
          <div class="sum-card skeleton-card" *ngFor="let n of [1,2,3,4]">
            <div class="skeleton-line sm"></div>
            <div class="skeleton-line lg"></div>
          </div>
        </div>
        <div class="card">
          <div class="skeleton-line md"></div>
          <div class="skeleton-line full" *ngFor="let n of [1,2,3,4,5]"></div>
        </div>
      </ng-container>

      <!-- Top Summary Cards -->
      <div class="summary-grid" *ngIf="summary() as s">
        <div class="sum-card">
          <span class="sum-lbl">Applications Submitted</span>
          <span class="sum-val">{{ s.totals?.submitted || 0 }}</span>
        </div>
        <div class="sum-card">
          <span class="sum-lbl">Fee-Verified (Counted)</span>
          <span class="sum-val green">{{ s.totals?.feeVerifiedCounted || 0 }}</span>
        </div>
        <div class="sum-card">
          <span class="sum-lbl">Blocked by Rules</span>
          <span class="sum-val red">{{ s.totals?.blockedByRule || 0 }}</span>
        </div>
        <div class="sum-card">
          <span class="sum-lbl">Hostels Distributed</span>
          <span class="sum-val blue">
            {{ s.totals?.hostelsDistributed || 0 }} of {{ s.totals?.totalHostels || 0 }}
          </span>
        </div>
      </div>

      <!-- Per-Hostel Overview Table + Selector -->
      <div class="card" *ngIf="!loading() || summary()">
        <div class="card-head">
          <h3>Hostel Overview</h3>
          <div class="selector-wrap" *ngIf="hostels().length > 0">
            <label for="hostel-select">Selected Hostel:</label>
            <select
              id="hostel-select"
              [ngModel]="selectedHostelId()"
              (ngModelChange)="selectHostel($event)"
            >
              <option *ngFor="let h of hostels(); trackBy: trackByHostel" [ngValue]="h.hostelId">
                {{ h.name }} ({{ h.gender }}) &mdash; {{ h.status }}
              </option>
            </select>
          </div>
        </div>

        <div class="table-scroll" *ngIf="hostels().length > 0; else noHostelsTpl">
          <table class="sd-table">
            <thead>
              <tr>
                <th>Hostel</th>
                <th>Gender</th>
                <th>Capacity</th>
                <th>Counted Applicants</th>
                <th>Open Pool</th>
                <th>Status</th>
                <th>Last Distributed</th>
              </tr>
            </thead>
            <tbody>
              <tr
                *ngFor="let h of hostels(); trackBy: trackByHostel"
                class="clickable-row"
                [class.selected-row]="h.hostelId === selectedHostelId()"
                (click)="selectHostel(h.hostelId)"
              >
                <td class="bold">{{ h.name }}</td>
                <td>{{ h.gender }}</td>
                <td>{{ h.capacity }}</td>
                <td>{{ h.countedApplicants }}</td>
                <td>{{ h.openPoolSeats }}</td>
                <td>
                  <span
                    class="badge"
                    [class.badge-green]="h.status === 'Distributed'"
                    [class.badge-lock]="h.status === 'Locked'"
                    [class.badge-gray]="h.status === 'Not distributed'"
                  >
                    <span *ngIf="h.status === 'Locked'">&#128274; </span>{{ h.status }}
                  </span>
                </td>
                <td>{{ h.lastDistributedAt ? (h.lastDistributedAt | date:'medium') : '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <ng-template #noHostelsTpl>
          <div class="empty-state">No active hostels found.</div>
        </ng-template>
      </div>

      <!-- Selected Hostel Detail & Quota Breakdown -->
      <div class="card" *ngIf="previewLoading() && !preview()">
        <div class="skeleton-line md"></div>
        <div class="skeleton-line full" *ngFor="let n of [1,2,3,4]"></div>
      </div>

      <div class="card" *ngIf="preview() as p">
        <div class="card-head">
          <div>
            <div class="title-row">
              <h3>{{ p.hostelName }} ({{ p.gender }})</h3>
              <span
                class="badge"
                [class.badge-green]="p.status === 'Distributed'"
                [class.badge-lock]="p.status === 'Locked'"
                [class.badge-amber]="p.status === 'Not distributed'"
              >
                <span *ngIf="p.status === 'Locked'">&#128274; </span>
                {{ p.status === 'Not distributed' ? 'Not Distributed (Live Preview)' : p.status }}
              </span>
              <span class="sum-check-badge" [class.ok]="sumMatchesCapacity()" [class.warn]="!sumMatchesCapacity()">
                <ng-container *ngIf="p.openPoolSeats === 0; else openPoolCheck">
                  Final seats = capacity ({{ p.sumFinalSeats }} = {{ p.capacity }})
                </ng-container>
                <ng-template #openPoolCheck>
                  District seats ({{ p.sumFinalSeats }}) + Open Pool ({{ p.openPoolSeats }}) = Capacity ({{ p.capacity }})
                </ng-template>
              </span>
              <span class="muted" *ngIf="previewLoading()">Updating...</span>
            </div>
            <p class="muted" *ngIf="p.lastDistributedAt">
              Last distributed on {{ p.lastDistributedAt | date:'medium' }}
            </p>
          </div>

          <div class="action-col">
            <button
              type="button"
              class="btn-primary"
              [disabled]="acting() || p.locked || p.totalApplicants === 0"
              [title]="p.locked ? 'Seats are locked because allocation has started.' : (p.totalApplicants === 0 ? 'No counted applicants for this hostel.' : '')"
              (click)="openConfirm(false)"
            >
              {{ acting() ? 'Distributing...' : (p.status === 'Distributed' ? 'Re-Distribute Seats' : 'Distribute Seats') }}
            </button>
            <span class="lock-reason" *ngIf="p.locked">
              &#128274; Locked: allocation has already started for this hostel.
            </span>
          </div>
        </div>

        <!-- Formula Explanation Panel -->
        <div class="formula-box">
          <strong>Proportional Quota Formula (Live Numbers):</strong>
          <span>
            Capacity = <strong>{{ p.capacity }}</strong> beds &bull;
            Counted Pool (N) = <strong>{{ p.totalApplicants }}</strong> fee-verified eligible applicants &bull;
            Share = (District Applicants &divide; {{ p.totalApplicants || 0 }}) &times; 100% &bull;
            Calculated = Share &times; {{ p.capacity }} &bull;
            Rounded (0.5 up) &amp; reconciled via Largest-Remainder &amp; Applicant Cap &bull;
            Open Merit Pool = <strong>{{ p.openPoolSeats }}</strong> seats.
          </span>
        </div>

        <div *ngIf="p.districts?.length > 0; else noApplicantsTpl" class="table-scroll">
          <table class="sd-table">
            <thead>
              <tr>
                <th>District</th>
                <th>Submitted</th>
                <th>Counted Applicants</th>
                <th>Share %</th>
                <th>Calculated Seats</th>
                <th>Rounded</th>
                <th>Adjustment</th>
                <th>Final Seats</th>
                <th>Allocated So Far</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let d of p.districts; trackBy: trackByDistrict" [class.blocked-row]="d.isBlockedDistrict">
                <td>
                  <span class="bold">{{ d.districtName }}</span>
                  <span class="badge badge-red ml-6" *ngIf="d.isBlockedDistrict">Blocked by rule</span>
                </td>
                <td>{{ d.submitted }}</td>
                <td class="bold">{{ d.countedApplicants }}</td>
                <td>{{ d.sharePercent | number:'1.2-2' }}%</td>
                <td>{{ d.rawSeats | number:'1.2-2' }}</td>
                <td>{{ d.roundedSeats }}</td>
                <td>
                  <span *ngIf="d.adjustment > 0" class="adj-badge plus">+{{ d.adjustment }} adjusted</span>
                  <span *ngIf="d.adjustment < 0" class="adj-badge minus">{{ d.adjustment }} adjusted</span>
                  <span *ngIf="d.adjustment === 0" class="muted">0</span>
                </td>
                <td class="bold green-txt">{{ d.finalSeats }}</td>
                <td>{{ d.seatsAllocated }} / {{ d.finalSeats }}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr class="totals-row">
                <td>Total ({{ p.districts.length }} districts)</td>
                <td>{{ p.totalSubmitted }}</td>
                <td>{{ p.totalApplicants }}</td>
                <td>{{ p.totalApplicants > 0 ? '100.00%' : '0.00%' }}</td>
                <td>{{ p.sumFinalSeats | number:'1.2-2' }}</td>
                <td>&mdash;</td>
                <td>&mdash;</td>
                <td class="green-txt">{{ p.sumFinalSeats }}</td>
                <td>{{ totalAllocatedSoFar() }} / {{ p.sumFinalSeats }}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        <ng-template #noApplicantsTpl>
          <div class="empty-state">
            No counted (fee-verified &amp; eligible) applicants have selected {{ p.hostelName }} yet.
          </div>
        </ng-template>
      </div>

      <!-- Confirmation Modal -->
      <app-modal-shell
        *ngIf="confirmMode() !== null"
        [title]="confirmMode() === 'all' ? 'Distribute Seats for All Hostels' : ('Distribute Seats: ' + preview()?.hostelName)"
        size="confirm"
        (closed)="confirmMode.set(null)"
      >
        <p *ngIf="confirmMode() === 'single' && preview() as p" style="margin:0;">
          Capacity: <strong>{{ p.capacity }}</strong> beds &bull;
          Counted Applicants: <strong>{{ p.totalApplicants }}</strong> &bull;
          District Quotas: <strong>{{ p.sumFinalSeats }}</strong> &bull;
          Open Pool: <strong>{{ p.openPoolSeats }}</strong>.
        </p>
        <p *ngIf="confirmMode() === 'all'" style="margin:0;">
          This will recompute and save proportional district quotas for all unlocked hostels in cycle
          <strong>{{ academicYear() }}</strong>.
        </p>
        <div class="formula-note">
          Formula: Each district receives <code>round((applicants / N) &times; capacity)</code> reconciled by largest-remainder and capped at its applicant count.
        </div>
        <div class="warn-box" *ngIf="showOpenDeadlineWarning()">
          &#9888; Hostel allocation is still open or the application deadline has not passed. More applications may still arrive, and you can re-distribute until allocation starts.
        </div>
        <div modal-footer class="modal-actions">
          <button type="button" class="btn-outline" [disabled]="acting()" (click)="confirmMode.set(null)">Cancel</button>
          <button type="button" class="btn-primary" [disabled]="acting()" (click)="confirmDistribute()">
            {{ acting() ? 'Saving...' : 'Confirm & Distribute' }}
          </button>
        </div>
      </app-modal-shell>
    </div>
  `,
  styles: [`
    .sd-page { display: flex; flex-direction: column; gap: 1.15rem; }
    .page-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap; }
    .page-title { margin: 0; font-size: 1.55rem; font-weight: 800; color: #013828; }
    .page-subtitle { margin: 0.2rem 0 0; color: #54656f; font-size: 0.9rem; }
    .header-actions { display: flex; gap: 0.55rem; flex-wrap: wrap; align-items: center; }
    .round-sel-wrap { display: flex; align-items: center; gap: 0.45rem; font-size: 0.86rem; font-weight: 700; color: #013828; }
    .round-sel-wrap select { padding: 0.44rem 0.7rem; border: 1.5px solid #015C3A; border-radius: 8px; font-weight: 700; color: #013828; background: #fff; }
    .btn-primary { background: #015C3A; color: #fff; border: none; border-radius: 8px; padding: 0.52rem 1rem; font-weight: 700; cursor: pointer; }
    .btn-gold { background: #D4AF37; color: #013828; border: none; border-radius: 8px; padding: 0.52rem 1rem; font-weight: 800; cursor: pointer; }
    .btn-outline { background: #fff; color: #015C3A; border: 1.5px solid #015C3A; border-radius: 8px; padding: 0.48rem 0.95rem; font-weight: 700; cursor: pointer; }
    button:disabled { opacity: 0.55; cursor: not-allowed; }

    .summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 0.85rem; }
    .sum-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 0.95rem 1.15rem; display: flex; flex-direction: column; gap: 0.2rem; }
    .sum-lbl { font-size: 0.74rem; font-weight: 700; color: #64748b; text-transform: uppercase; }
    .sum-val { font-size: 1.55rem; font-weight: 900; color: #013828; }
    .sum-val.green { color: #15803d; }
    .sum-val.blue { color: #1d4ed8; }
    .sum-val.red { color: #b91c1c; }

    .skeleton-card { gap: 0.5rem; }
    .skeleton-line { height: 14px; border-radius: 6px; background: linear-gradient(90deg, #e2e8f0 25%, #f1f5f9 50%, #e2e8f0 75%); background-size: 200% 100%; animation: skel 1.2s infinite linear; }
    .skeleton-line.sm { width: 55%; height: 11px; }
    .skeleton-line.md { width: 32%; height: 18px; }
    .skeleton-line.lg { width: 42%; height: 26px; }
    .skeleton-line.full { width: 100%; height: 32px; }
    @keyframes skel { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }

    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 1.15rem; display: flex; flex-direction: column; gap: 0.9rem; }
    .card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap; }
    .card-head h3 { margin: 0; color: #013828; font-size: 1.1rem; font-weight: 800; }
    .title-row { display: flex; align-items: center; gap: 0.65rem; flex-wrap: wrap; }
    .selector-wrap { display: flex; align-items: center; gap: 0.5rem; font-size: 0.88rem; font-weight: 600; color: #334155; }
    .selector-wrap select { padding: 0.42rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 0.88rem; }
    .action-col { display: flex; flex-direction: column; align-items: flex-end; gap: 0.3rem; }
    .lock-reason { font-size: 0.76rem; color: #b91c1c; font-weight: 600; }

    .formula-box { background: #f4fbf7; border: 1px solid #bbf7d0; color: #013828; border-radius: 10px; padding: 0.75rem 1rem; font-size: 0.85rem; display: flex; flex-direction: column; gap: 0.25rem; }
    .table-scroll { overflow-x: auto; }
    .sd-table { width: 100%; border-collapse: collapse; font-size: 0.87rem; }
    .sd-table th { background: linear-gradient(135deg, #013828, #015C3A); color: #ddd22eff; text-align: left; padding: 0.68rem 0.75rem; font-weight: 700; white-space: nowrap; }
    .sd-table td { padding: 0.65rem 0.75rem; border-bottom: 1px solid #e2e8f0; color: #1e293b; }
    .clickable-row { cursor: pointer; transition: background 0.15s; }
    .clickable-row:hover { background: #f8fafc; }
    .selected-row { background: #f0fdf4 !important; }
    .blocked-row { background: #f8fafc; color: #94a3b8; }
    .blocked-row td { color: #94a3b8; }
    .totals-row td { background: #f8fafc; font-weight: 800; border-top: 2px solid #cbd5e1; color: #013828; }

    .bold { font-weight: 700; }
    .muted { color: #64748b; font-size: 0.82rem; margin: 0.2rem 0 0; }
    .green-txt { color: #15803d; }
    .ml-6 { margin-left: 0.45rem; }
    .badge { display: inline-block; padding: 0.2rem 0.58rem; border-radius: 999px; font-size: 0.74rem; font-weight: 700; }
    .badge-green { background: #dcfce7; color: #166534; }
    .badge-amber { background: #fef3c7; color: #92400e; }
    .badge-gray { background: #f1f5f9; color: #475569; }
    .badge-lock { background: #ede9fe; color: #5b21b6; }
    .badge-red { background: #fee2e2; color: #991b1b; }
    .sum-check-badge { padding: 0.22rem 0.65rem; border-radius: 999px; font-size: 0.76rem; font-weight: 700; }
    .sum-check-badge.ok { background: #dcfce7; color: #166534; border: 1px solid #86efac; }
    .sum-check-badge.warn { background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; }
    .adj-badge { padding: 0.16rem 0.48rem; border-radius: 6px; font-size: 0.74rem; font-weight: 700; }
    .adj-badge.plus { background: #dcfce7; color: #166534; }
    .adj-badge.minus { background: #fef3c7; color: #92400e; }

    .empty-state { padding: 2rem; text-align: center; color: #64748b; background: #f8fafc; border-radius: 10px; }

    .formula-note { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 0.65rem 0.8rem; font-size: 0.82rem; color: #475569; }
    .warn-box { background: #fffbeb; border: 1px solid #fde68a; color: #92400e; border-radius: 8px; padding: 0.65rem 0.8rem; font-size: 0.83rem; font-weight: 600; }
    .modal-actions { display: flex; justify-content: flex-end; gap: 0.65rem; margin-top: 0.35rem; }
  `],
})
export class SeatDistributionComponent implements OnInit {
  private admin = inject(AdminService);
  private snack = inject(ToastService);
  private route = inject(ActivatedRoute);

  readonly academicYear = signal('2025-2026');
  readonly rounds = signal<any[]>([]);
  readonly selectedRoundNumber = signal<number | undefined>(undefined);
  readonly summary = signal<any>(null);
  readonly hostels = signal<any[]>([]);
  readonly selectedHostelId = signal<number | null>(null);
  readonly preview = signal<any>(null);
  readonly loading = signal(false);
  readonly previewLoading = signal(false);
  readonly acting = signal(false);
  readonly confirmMode = signal<'single' | 'all' | null>(null);

  readonly sumMatchesCapacity = computed(() => {
    const p = this.preview();
    if (!p) return false;
    return (p.sumFinalSeats || 0) + (p.openPoolSeats || 0) === (p.capacity || 0);
  });

  readonly totalAllocatedSoFar = computed(() => {
    const p = this.preview();
    if (!p?.districts) return 0;
    return p.districts.reduce((s: number, d: any) => s + (d.seatsAllocated || 0), 0);
  });

  trackByHostel = (_: number, h: any) => h.hostelId;
  trackByDistrict = (_: number, d: any) => d.districtId ?? d.districtName;
  trackByRound = (_: number, r: any) => r.roundNumber;

  ngOnInit() {
    const qRound = Number(this.route.snapshot.queryParamMap.get('roundNumber'));
    if (Number.isFinite(qRound) && qRound > 0) {
      this.selectedRoundNumber.set(qRound);
    }
    this.loadAll();
  }

  loadAll() {
    this.loading.set(true);
    this.admin
      .getSeatDistributionSummary(undefined, this.selectedRoundNumber())
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (res) => {
          this.academicYear.set(res.academicYear || '2025-2026');
          this.rounds.set(res.rounds || []);
          if (res.roundNumber) this.selectedRoundNumber.set(res.roundNumber);
          this.summary.set(res);
          const list = res.hostels || [];
          this.hostels.set(list);
          const currentId = this.selectedHostelId();
          const targetId =
            currentId && list.some((h: any) => h.hostelId === currentId)
              ? currentId
              : list[0]?.hostelId ?? null;
          if (targetId) {
            this.selectHostel(targetId);
          } else {
            this.preview.set(null);
          }
        },
        error: (err) => {
          this.snack.error(err?.error?.message || 'Failed to load seat distribution summary');
        },
      });
  }

  onRoundChange(roundNo: number) {
    this.selectedRoundNumber.set(roundNo);
    this.loadAll();
  }

  selectHostel(hostelId: number) {
    this.selectedHostelId.set(hostelId);
    this.previewLoading.set(true);
    this.admin
      .getSeatDistributionPreview(hostelId, this.academicYear(), this.selectedRoundNumber())
      .pipe(finalize(() => this.previewLoading.set(false)))
      .subscribe({
        next: (res) => this.preview.set(res),
        error: (err) => {
          this.snack.error(err?.error?.message || 'Failed to load hostel quota preview');
        },
      });
  }

  openConfirm(all: boolean) {
    this.confirmMode.set(all ? 'all' : 'single');
  }

  showOpenDeadlineWarning(): boolean {
    const s = this.summary();
    if (!s) return false;
    if (s.allocationOpen) return true;
    if (s.applicationDeadline) {
      return new Date(s.applicationDeadline).getTime() > Date.now();
    }
    return false;
  }

  confirmDistribute() {
    const mode = this.confirmMode();
    if (!mode) return;
    const payload =
      mode === 'all'
        ? { all: true, academicYear: this.academicYear(), roundNumber: this.selectedRoundNumber() }
        : { hostelId: this.selectedHostelId() || undefined, academicYear: this.academicYear(), roundNumber: this.selectedRoundNumber() };

    this.acting.set(true);
    this.admin
      .distributeSeats(payload)
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: (res) => {
          this.confirmMode.set(null);
          this.snack.success(res?.message || 'Seats distributed successfully');
          this.loadAll();
        },
        error: (err) => {
          this.confirmMode.set(null);
          this.snack.error(err?.error?.message || 'Seat distribution failed');
        },
      });
  }
}
