import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Subject, Subscription } from 'rxjs';
import { debounceTime, distinctUntilChanged, finalize } from 'rxjs/operators';
import { PublicMeritService } from '../public-merit.service';

@Component({
  selector: 'app-public-merit-list',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, DatePipe],
  template: `
    <div class="pm-page">
      <div class="pm-header">
        <div>
          <span class="pm-badge">OFFICIAL MERIT NOTICE</span>
          <h1 class="pm-title">University of Sindh Hostel Merit List</h1>
          <p class="pm-subtitle">Public allocation &amp; waitlist notice. Only CNIC, department, hostel, and room are published.</p>
        </div>
        <a routerLink="/auth/student-login" class="btn-portal">Student Portal Login &rarr;</a>
      </div>

      <!-- Loading Skeleton -->
      <div class="state-card skeleton-wrap" *ngIf="loadingLists()">
        <div class="skel-bar" style="width:45%;"></div>
        <div class="skel-bar" style="width:80%;"></div>
        <div class="skel-bar" style="width:65%;"></div>
      </div>

      <!-- Error State -->
      <div class="empty-card" *ngIf="!loadingLists() && loadError()">
        <h2>Could not load merit list</h2>
        <p>{{ loadError() }}</p>
        <button type="button" class="btn-primary" style="margin-top:0.75rem;" (click)="loadLists()">Retry</button>
      </div>

      <!-- Empty State -->
      <div class="empty-card" *ngIf="!loadingLists() && !loadError() && lists().length === 0">
        <h2>No merit list has been published yet.</h2>
        <p>Please check back later or log in to your Student Portal for application status updates.</p>
      </div>

      <!-- Published Lists Content -->
      <ng-container *ngIf="!loadingLists() && !loadError() && lists().length > 0">
        <!-- Round Tabs -->
        <div class="round-tabs" role="tablist" aria-label="Published Merit Rounds">
          <button
            *ngFor="let l of lists()"
            type="button"
            role="tab"
            class="round-tab"
            [attr.aria-selected]="selectedRound() === l.roundNumber"
            [class.active]="selectedRound() === l.roundNumber"
            (click)="selectRound(l.roundNumber)"
          >
            Round {{ l.roundNumber }} ({{ l.academicYear }})
          </button>
        </div>

        <ng-container *ngIf="roundData() as rd">
          <!-- 429 Rate Limit Countdown Banner (keeps last good data visible) -->
          <div
            class="deadline-note"
            *ngIf="rateLimitCountdown() > 0"
            role="status"
            style="background:#fef3c7; border-color:#f59e0b; color:#92400e;"
          >
            <strong>High traffic:</strong> Too many requests. Retrying automatically in
            <strong>{{ rateLimitCountdown() }}s</strong>...
          </div>

          <!-- Deadline Note -->
          <div class="deadline-note" *ngIf="rd.feeDeadline">
            <strong>Important:</strong> Allocated students must pay the hostel fee before
            <strong>{{ rd.feeDeadline | date:'medium' }}</strong>. Log in to your student portal for the challan.
          </div>

          <!-- Summary Chips -->
          <div class="chips-row">
            <span class="chip">Published: {{ rd.publishedAt | date:'mediumDate' }} (v{{ rd.version }})</span>
            <span class="chip green">Allocated: {{ rd.counts?.allocated || 0 }}</span>
            <span class="chip amber">Waitlisted: {{ rd.counts?.waitlisted || 0 }}</span>
            <span class="chip">Total Entries: {{ rd.counts?.total || 0 }}</span>
          </div>

          <!-- Status Tabs + Filters + Search -->
          <div class="controls-card">
            <div class="status-tabs" role="tablist" aria-label="Filter by allocation status">
              <button type="button" class="st-tab" [class.active]="statusTab === 'all'" (click)="setStatusTab('all')">
                All ({{ rd.counts?.total || 0 }})
              </button>
              <button type="button" class="st-tab" [class.active]="statusTab === 'Allocated'" (click)="setStatusTab('Allocated')">
                Allocated ({{ rd.counts?.allocated || 0 }})
              </button>
              <button type="button" class="st-tab" [class.active]="statusTab === 'Waitlisted'" (click)="setStatusTab('Waitlisted')">
                Waitlisted ({{ rd.counts?.waitlisted || 0 }})
              </button>
            </div>

            <div class="filters-grid">
              <div class="field">
                <label for="pm-search">Search CNIC</label>
                <input
                  id="pm-search"
                  type="text"
                  [ngModel]="searchQ"
                  (ngModelChange)="onSearchInput($event)"
                  (keyup.enter)="applyFilters(1)"
                  placeholder="Search CNIC (at least 4 digits, e.g. 41301)..."
                />
              </div>

              <div class="field">
                <label for="pm-hostel">Hostel</label>
                <select id="pm-hostel" [(ngModel)]="filterHostel" (change)="applyFilters(1)">
                  <option value="all">All Hostels</option>
                  <option *ngFor="let h of rd.filters?.hostels || []" [value]="h">{{ h }}</option>
                </select>
              </div>

              <div class="field">
                <label for="pm-dept">Department</label>
                <select id="pm-dept" [(ngModel)]="filterDept" (change)="applyFilters(1)">
                  <option value="all">All Departments</option>
                  <option *ngFor="let d of rd.filters?.departments || []" [value]="d">{{ d }}</option>
                </select>
              </div>

              <div class="btn-row">
                <button type="button" class="btn-primary" (click)="applyFilters(1)">Search</button>
                <button type="button" class="btn-outline" (click)="clearFilters()">Clear</button>
              </div>
            </div>
          </div>

          <div class="state-card" *ngIf="loadingEntries()">Loading entries...</div>

          <div class="empty-card" *ngIf="!loadingEntries() && rd.rows?.length === 0">
            <h3>No matching records found</h3>
            <p *ngIf="searchQ.trim()">
              Enter at least 4 CNIC digits to search, or clear filters to view all entries.
            </p>
          </div>

          <!-- Desktop Table -->
          <div class="table-card desktop-only" *ngIf="!loadingEntries() && rd.rows?.length > 0">
            <table class="pm-table">
              <thead>
                <tr>
                  <th>Sr</th>
                  <th>CNIC</th>
                  <th>Department</th>
                  <th>Hostel</th>
                  <th>Room</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let r of rd.rows">
                  <td>{{ r.sr }}</td>
                  <td class="mono">{{ r.cnic }}</td>
                  <td>{{ r.department }}</td>
                  <td class="bold">{{ r.hostel }}</td>
                  <td>{{ r.room }}</td>
                  <td>
                    <span class="badge" [class.badge-green]="r.status === 'Allocated'" [class.badge-amber]="r.status === 'Waitlisted'">
                      {{ r.status === 'Waitlisted' && r.waitlistNo ? ('Waitlisted #' + r.waitlistNo) : r.status }}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Mobile Cards -->
          <div class="mobile-cards mobile-only" *ngIf="!loadingEntries() && rd.rows?.length > 0">
            <div class="m-card" *ngFor="let r of rd.rows">
              <div class="m-top">
                <span class="mono bold">#{{ r.sr }} &bull; {{ r.cnic }}</span>
                <span class="badge" [class.badge-green]="r.status === 'Allocated'" [class.badge-amber]="r.status === 'Waitlisted'">
                  {{ r.status === 'Waitlisted' && r.waitlistNo ? ('Waitlisted #' + r.waitlistNo) : r.status }}
                </span>
              </div>
              <div class="m-row"><span>Department:</span> <strong>{{ r.department }}</strong></div>
              <div class="m-row"><span>Hostel:</span> <strong>{{ r.hostel }}</strong></div>
              <div class="m-row"><span>Room:</span> <strong>{{ r.room }}</strong></div>
            </div>
          </div>

          <!-- Pagination -->
          <div class="pagination-bar" *ngIf="rd.pagination as pg">
            <span>Page {{ pg.page }} of {{ pg.totalPages }} ({{ pg.totalFiltered }} matching rows)</span>
            <div class="pg-btns">
              <button type="button" class="btn-outline" [disabled]="pg.page <= 1" (click)="applyFilters(pg.page - 1)">Previous</button>
              <button type="button" class="btn-outline" [disabled]="pg.page >= pg.totalPages" (click)="applyFilters(pg.page + 1)">Next</button>
            </div>
          </div>
        </ng-container>
      </ng-container>
    </div>
  `,
  styles: [`
    .pm-page { max-width: 1160px; margin: 0 auto; padding: 2rem 1.25rem 3.5rem; display: flex; flex-direction: column; gap: 1.15rem; }
    .pm-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap; }
    .pm-badge { display: inline-block; background: #fef3c7; color: #92400e; font-size: 0.72rem; font-weight: 800; padding: 0.2rem 0.65rem; border-radius: 999px; letter-spacing: 0.04em; }
    .pm-title { margin: 0.35rem 0 0.2rem; font-size: 1.75rem; font-weight: 900; color: #013828; }
    .pm-subtitle { margin: 0; color: #475569; font-size: 0.92rem; }
    .btn-portal { background: #015C3A; color: #fff; text-decoration: none; padding: 0.6rem 1.1rem; border-radius: 8px; font-weight: 700; font-size: 0.88rem; }

    .round-tabs { display: flex; gap: 0.55rem; flex-wrap: wrap; }
    .round-tab { background: #fff; border: 1.5px solid #cbd5e1; color: #334155; padding: 0.55rem 1.1rem; border-radius: 10px; font-weight: 700; cursor: pointer; }
    .round-tab.active { background: #015C3A; color: #fff; border-color: #015C3A; }

    .deadline-note { background: #fffbeb; border: 1px solid #fde68a; color: #92400e; border-radius: 10px; padding: 0.85rem 1.1rem; font-size: 0.9rem; }
    .chips-row { display: flex; gap: 0.55rem; flex-wrap: wrap; }
    .chip { background: #fff; border: 1px solid #cbd5e1; color: #1e293b; border-radius: 999px; padding: 0.28rem 0.75rem; font-size: 0.8rem; font-weight: 700; }
    .chip.green { background: #dcfce7; border-color: #86efac; color: #166534; }
    .chip.amber { background: #fef3c7; border-color: #fde68a; color: #92400e; }

    .controls-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 1rem; display: flex; flex-direction: column; gap: 0.85rem; }
    .status-tabs { display: flex; gap: 0.45rem; flex-wrap: wrap; border-bottom: 1px solid #e2e8f0; padding-bottom: 0.6rem; }
    .st-tab { background: #f8fafc; border: 1px solid #cbd5e1; color: #475569; padding: 0.38rem 0.85rem; border-radius: 8px; font-weight: 700; font-size: 0.84rem; cursor: pointer; }
    .st-tab.active { background: #013828; color: #D4AF37; border-color: #013828; }

    .filters-grid { display: grid; grid-template-columns: 2fr 1fr 1fr auto; gap: 0.75rem; align-items: end; }
    .field { display: flex; flex-direction: column; gap: 0.25rem; }
    .field label { font-size: 0.76rem; font-weight: 700; color: #475569; }
    .field input, .field select { padding: 0.5rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 0.88rem; }
    .btn-row { display: flex; gap: 0.45rem; }
    .btn-primary { background: #015C3A; color: #fff; border: none; border-radius: 8px; padding: 0.54rem 1rem; font-weight: 700; cursor: pointer; }
    .btn-outline { background: #fff; color: #015C3A; border: 1.5px solid #015C3A; border-radius: 8px; padding: 0.48rem 0.9rem; font-weight: 700; cursor: pointer; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }

    .table-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; }
    .pm-table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
    .pm-table th { background: linear-gradient(135deg, #013828, #015C3A); color: #D4AF37; text-align: left; padding: 0.72rem 0.85rem; font-weight: 700; }
    .pm-table td { padding: 0.68rem 0.85rem; border-bottom: 1px solid #e2e8f0; color: #1e293b; }
    .mono { font-family: monospace; font-size: 0.88rem; }
    .bold { font-weight: 700; }
    .badge { display: inline-block; padding: 0.2rem 0.6rem; border-radius: 999px; font-size: 0.75rem; font-weight: 700; }
    .badge-green { background: #dcfce7; color: #166534; }
    .badge-amber { background: #fef3c7; color: #92400e; }

    .mobile-cards { display: none; flex-direction: column; gap: 0.75rem; }
    .m-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 0.9rem; display: flex; flex-direction: column; gap: 0.4rem; }
    .m-top { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #f1f5f9; padding-bottom: 0.4rem; }
    .m-row { display: flex; justify-content: space-between; font-size: 0.84rem; color: #475569; }

    .pagination-bar { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.75rem; font-size: 0.86rem; color: #475569; }
    .pg-btns { display: flex; gap: 0.5rem; }
    .state-card, .empty-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 2.25rem; text-align: center; color: #475569; }
    .skeleton-wrap { display: flex; flex-direction: column; gap: 0.75rem; align-items: stretch; text-align: left; }
    .skel-bar { height: 18px; border-radius: 6px; background: linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%); background-size: 200% 100%; animation: skelPulse 1.4s infinite; }
    @keyframes skelPulse { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
    .empty-card h2, .empty-card h3 { margin: 0 0 0.4rem; color: #013828; }

    @media (max-width: 768px) {
      .filters-grid { grid-template-columns: 1fr; }
      .desktop-only { display: none; }
      .mobile-only { display: flex; }
    }
  `],
})
export class PublicMeritListComponent implements OnInit, OnDestroy {
  private publicMeritSvc = inject(PublicMeritService);
  private route = inject(ActivatedRoute);

  readonly loadingLists = signal(true);
  readonly loadingEntries = signal(false);
  readonly loadError = signal('');
  readonly rateLimitCountdown = signal(0);
  readonly lists = signal<any[]>([]);
  readonly selectedRound = signal<number | null>(null);
  readonly roundData = signal<any>(null);

  statusTab: 'all' | 'Allocated' | 'Waitlisted' = 'all';
  filterHostel = 'all';
  filterDept = 'all';
  searchQ = '';

  private searchInput$ = new Subject<string>();
  private searchSub?: Subscription;
  private retryTimer: any = null;
  private pendingRetryPage = 1;

  ngOnInit() {
    this.searchSub = this.searchInput$
      .pipe(debounceTime(400), distinctUntilChanged())
      .subscribe((val) => {
        this.searchQ = val;
        this.applyFilters(1);
      });
    this.loadLists();
  }

  ngOnDestroy() {
    this.searchSub?.unsubscribe();
    this.clearRetryTimer();
  }

  private clearRetryTimer() {
    if (this.retryTimer) {
      clearInterval(this.retryTimer);
      this.retryTimer = null;
    }
  }

  onSearchInput(value: string) {
    this.searchQ = value;
    this.searchInput$.next(value);
  }

  loadLists() {
    const qRound = this.route.snapshot.queryParamMap.get('round');
    const preRound = qRound ? parseInt(qRound, 10) : null;

    this.loadingLists.set(true);
    this.loadError.set('');
    this.publicMeritSvc
      .getSummary()
      .pipe(finalize(() => this.loadingLists.set(false)))
      .subscribe({
        next: (res) => {
          const arr = res?.lists || [];
          this.lists.set(arr);
          if (arr.length > 0) {
            const target =
              preRound && arr.some((l: any) => l.roundNumber === preRound)
                ? preRound
                : arr[0].roundNumber;
            this.selectRound(target);
          }
        },
        error: (err) => {
          this.lists.set([]);
          this.loadError.set(err?.error?.message || 'Unable to load published merit lists. Please try again.');
        },
      });
  }

  selectRound(roundNumber: number) {
    this.selectedRound.set(roundNumber);
    this.statusTab = 'all';
    this.filterHostel = 'all';
    this.filterDept = 'all';
    this.searchQ = '';
    this.applyFilters(1);
  }

  setStatusTab(st: 'all' | 'Allocated' | 'Waitlisted') {
    this.statusTab = st;
    this.applyFilters(1);
  }

  clearFilters() {
    this.statusTab = 'all';
    this.filterHostel = 'all';
    this.filterDept = 'all';
    this.searchQ = '';
    this.applyFilters(1);
  }

  applyFilters(page: number) {
    const rn = this.selectedRound();
    if (!rn) return;
    this.clearRetryTimer();
    this.rateLimitCountdown.set(0);

    const params: Record<string, string> = { page: String(page), pageSize: '25' };
    if (this.statusTab !== 'all') params['status'] = this.statusTab;
    if (this.filterHostel !== 'all') params['hostel'] = this.filterHostel;
    if (this.filterDept !== 'all') params['department'] = this.filterDept;
    if (this.searchQ.trim()) params['q'] = this.searchQ.trim();

    this.loadingEntries.set(true);
    this.publicMeritSvc
      .getRoundEntries(rn, params)
      .pipe(finalize(() => this.loadingEntries.set(false)))
      .subscribe({
        next: (res) => this.roundData.set(res),
        error: (err) => {
          if (err?.status === 429) {
            const retryAfter = Math.max(1, Number(err?.error?.retryAfter || err?.headers?.get?.('Retry-After') || 5));
            this.pendingRetryPage = page;
            this.rateLimitCountdown.set(retryAfter);
            this.retryTimer = setInterval(() => {
              const cur = this.rateLimitCountdown();
              if (cur <= 1) {
                this.clearRetryTimer();
                this.rateLimitCountdown.set(0);
                this.applyFilters(this.pendingRetryPage);
              } else {
                this.rateLimitCountdown.set(cur - 1);
              }
            }, 1000);
          } else if (!this.roundData()) {
            this.roundData.set(null);
          }
        },
      });
  }
}
