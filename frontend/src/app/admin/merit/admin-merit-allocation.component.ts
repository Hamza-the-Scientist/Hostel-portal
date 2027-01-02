import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { ToastService } from '../../core/toast.service';
import { Subject, Subscription } from 'rxjs';
import { debounceTime, distinctUntilChanged, finalize } from 'rxjs/operators';
import { AdminService } from '../../core/admin/admin.service';
import { StudentAvatarComponent } from '../../shared/student-avatar/student-avatar.component';
import { ModalShellComponent } from '../../shared/modal-shell/modal-shell.component';

@Component({
  selector: 'app-admin-merit-allocation',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    DecimalPipe,
    DatePipe,
    MatButtonModule,
    StudentAvatarComponent,
    ModalShellComponent,
  ],
  template: `
    <div class="merit-page">
      <!-- Top Header with Round Selector -->
      <div class="page-header">
        <div>
          <div class="title-row">
            <h2 class="page-title">Merit &amp; Room Allocation</h2>
            <span class="round-badge" *ngIf="currentRound() as cr" [ngClass]="'r-status-' + cr.status">
              Round {{ cr.roundNumber }} &bull; {{ formatRoundStatus(cr.status) }}
            </span>
          </div>
          <p class="page-subtitle">
            Cycle: {{ academicYear() }} &bull; Strict round stages: Eligibility &rarr; Merit List &rarr; Seat Distribution &rarr; Allocate &amp; Challans &rarr; Close Round
          </p>
        </div>

        <div class="header-right">
          <div class="round-selector" *ngIf="rounds().length > 0">
            <label for="merit-round-select">Round:</label>
            <select id="merit-round-select" [ngModel]="selectedRoundNumber()" (ngModelChange)="onRoundChange($event)">
              <option *ngFor="let r of rounds()" [ngValue]="r.roundNumber">
                Round {{ r.roundNumber }} ({{ formatRoundStatus(r.status) }})
              </option>
            </select>
          </div>

          <div class="actions">
            <button
              type="button"
              class="btn-outline"
              [disabled]="acting() || !canRunEligibility()"
              [title]="eligibilityBtnTooltip()"
              (click)="promptAction('eligibility')"
            >
              {{ currentRound()?.status === 'Allocated' ? 'Run Eligibility Check (Close Round)' : 'Run Eligibility Check' }}
            </button>

            <button
              type="button"
              class="btn-outline"
              [disabled]="acting() || readinessLoading() || !canGenerateMerit()"
              [title]="meritBtnTooltip()"
              (click)="promptAction('merit')"
            >
              {{ readinessLoading() ? 'Checking Seats...' : 'Generate Merit List' }}
            </button>

            <button
              type="button"
              class="btn-primary"
              [disabled]="acting() || !canAllocate()"
              [title]="allocateBtnTooltip()"
              (click)="promptAction('allocate')"
            >
              Allocate Rooms
            </button>

            <button
              type="button"
              class="btn-outline"
              style="border-color:#d4af37; color:#013828; font-weight:800;"
              [disabled]="acting() || !canStartSecondRound()"
              [title]="startSecondRoundTooltip()"
              (click)="openStartNextModal()"
            >
              Start Round {{ (currentRound()?.roundNumber || 1) + 1 }}
            </button>

            <button
              type="button"
              class="btn-gold"
              [disabled]="acting() || !canDownloadPdf()"
              [title]="canDownloadPdf() ? 'Download full merit list PDF' : 'Generate the merit list first'"
              (click)="downloadPdf()"
            >
              Download PDF
            </button>

            <button
              *ngIf="!publishedInfo()?.isActive || publishedInfo()?.needsRepublish"
              type="button"
              class="btn-primary"
              [disabled]="acting() || !canPublish()"
              [title]="canPublish() ? 'Publish merit list to public portal' : 'Available after allocation'"
              (click)="openPublishDialog()"
            >
              {{ publishedInfo()?.needsRepublish ? 'Republish' : 'Publish' }}
            </button>

            <button
              *ngIf="publishedInfo()?.isActive && !publishedInfo()?.needsRepublish"
              type="button"
              class="btn-outline"
              [disabled]="acting()"
              (click)="confirmUnpublishOpen.set(true)"
            >
              Unpublish
            </button>

            <button
              *ngIf="demoResetEnabled()"
              type="button"
              class="btn-danger-outline"
              [disabled]="acting()"
              (click)="openResetModal()"
            >
              Reset
            </button>
          </div>
          <div class="pub-meta-row" *ngIf="publishedInfo() as pi">
            <span class="pub-badge">Published v{{ pi.version }} on {{ pi.publishedAt | date:'mediumDate' }}</span>
          </div>
          <div class="sd-status-line" *ngIf="readiness() as rd" [class.sd-ok]="rd.ready" [class.sd-warn]="!rd.ready">
            <ng-container *ngIf="rd.ready; else sdNotDoneTpl">
              Seat distribution: Done for {{ rd.hostels.length }} of {{ rd.hostels.length }} hostels
            </ng-container>
            <ng-template #sdNotDoneTpl>
              Seat distribution: Not done ({{ countReadyHostels(rd.hostels) }} of {{ rd.hostels.length }} hostels ready)
            </ng-template>
          </div>
        </div>
      </div>

      <!-- 5-Step Progress Bar -->
      <div class="stepper-card" *ngIf="currentRound() as cr">
        <div class="step-item" [class.done]="stepState(1) === 'done'" [class.current]="stepState(1) === 'current'">
          <span class="step-num">1</span>
          <span class="step-lbl">Eligibility</span>
        </div>
        <div class="step-line" [class.done]="stepState(1) === 'done'"></div>
        <div class="step-item" [class.done]="stepState(2) === 'done'" [class.current]="stepState(2) === 'current'">
          <span class="step-num">2</span>
          <span class="step-lbl">Merit List</span>
        </div>
        <div class="step-line" [class.done]="stepState(2) === 'done'"></div>
        <div class="step-item" [class.done]="stepState(3) === 'done'" [class.current]="stepState(3) === 'current'">
          <span class="step-num">3</span>
          <span class="step-lbl">Allocate &amp; Challans</span>
        </div>
        <div class="step-line" [class.done]="stepState(3) === 'done'"></div>
        <div class="step-item" [class.done]="stepState(4) === 'done'" [class.current]="stepState(4) === 'current'">
          <span class="step-num">4</span>
          <div class="step-lbl">
            Fee Collection
            <span class="timer-pill" *ngIf="cr.status === 'Allocated' && countdownText()">
              {{ countdownText() }}
            </span>
          </div>
        </div>
        <div class="step-line" [class.done]="stepState(4) === 'done'"></div>
        <div class="step-item" [class.done]="stepState(5) === 'done'" [class.current]="stepState(5) === 'current'">
          <span class="step-num">5</span>
          <span class="step-lbl">Close Round</span>
        </div>
      </div>

      <!-- Republish Warning Banner -->
      <div class="warn-banner" *ngIf="publishedInfo()?.needsRepublish">
        <span>
          Results changed after publishing ({{ summary()?.released || 0 }} seats released). Republish to update the public list.
        </span>
        <button type="button" class="btn-primary sm" [disabled]="acting()" (click)="openPublishDialog()">Republish Now</button>
      </div>

      <!-- Seat Distribution Prompt Banner (when 409 DISTRIBUTE_SEATS_FIRST occurs) -->
      <div class="warn-banner" *ngIf="needsSeatDistribution()">
        <span>Seat distribution is required for this round before allocating rooms.</span>
        <a routerLink="/admin/seat-distribution" class="btn-outline sm">Go to Seat Distribution &rarr;</a>
      </div>

      <!-- Documents Pending Info Card -->
      <div class="info-banner" *ngIf="documentsPendingCount() > 0">
        <strong>Documents pending: {{ documentsPendingCount() }}</strong>
        <span>application(s) in DocumentRejected status are excluded from this pool until the student replaces rejected documents.</span>
      </div>

      <!-- Summary Cards -->
      <div class="summary-grid" *ngIf="summary() as s">
        <div class="sum-card"><span class="sum-lbl">Pool</span><span class="sum-val">{{ s.pool }}</span></div>
        <div class="sum-card"><span class="sum-lbl">Eligible</span><span class="sum-val green">{{ s.eligible }}</span></div>
        <div class="sum-card"><span class="sum-lbl">Excluded</span><span class="sum-val red">{{ s.excluded }}</span></div>
        <div class="sum-card"><span class="sum-lbl">Seats (Vacant / Total)</span><span class="sum-val green">{{ s.vacantSeats }} / {{ s.totalSeats }}</span></div>
        <div class="sum-card"><span class="sum-lbl">Allocated</span><span class="sum-val blue">{{ s.allocated }}</span></div>
        <div class="sum-card"><span class="sum-lbl">Waitlisted</span><span class="sum-val amber">{{ s.waitlisted }}</span></div>
        <div class="sum-card"><span class="sum-lbl">Fees Verified</span><span class="sum-val green">{{ s.feesVerified }}</span></div>
        <div class="sum-card"><span class="sum-lbl">Fees Pending</span><span class="sum-val blue">{{ s.feesPending }}</span></div>
        <div class="sum-card"><span class="sum-lbl">Overdue</span><span class="sum-val red">{{ s.overdue }}</span></div>
        <ng-container *ngIf="currentRound()?.status === 'Closed'">
          <div class="sum-card"><span class="sum-lbl">Released</span><span class="sum-val red">{{ s.released }}</span></div>
          <div class="sum-card"><span class="sum-lbl">Vacant Seats Now</span><span class="sum-val green">{{ s.vacantSeatsNow }}</span></div>
        </ng-container>
      </div>

      <!-- Rule Compliance Card -->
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

      <!-- District Quota Usage -->
      <div class="quota-usage-card" *ngIf="quotaUsage().length > 0">
        <div class="quota-usage-title">Round {{ currentRound()?.roundNumber }} District Quota Usage (Used / Quota)</div>
        <div class="quota-usage-grid">
          <div class="quota-chip" *ngFor="let q of quotaUsage()">
            <span class="q-hostel">{{ q.hostelName }}</span>
            <span class="q-val">{{ q.used }} / {{ q.quota }}</span>
          </div>
        </div>
      </div>

      <!-- Tabs -->
      <div class="tab-bar">
        <button type="button" class="tab-btn" [class.active]="activeTab() === 'merit'" (click)="activeTab.set('merit')">
          Merit List ({{ rows().length }})
        </button>
        <button type="button" class="tab-btn" [class.active]="activeTab() === 'excluded'" (click)="activeTab.set('excluded')">
          Excluded ({{ excluded().length }})
        </button>
        <button type="button" class="tab-btn" [class.active]="activeTab() === 'fees'" (click)="activeTab.set('fees')">
          Fee Tracking ({{ feeTracking().length }})
        </button>
      </div>

      <!-- Filters -->
      <div class="filters-bar">
        <select [(ngModel)]="filters.hostelId" (change)="loadResults()">
          <option value="">All Hostels</option>
          <option *ngFor="let h of hostelOptions()" [value]="h.hostelId">{{ h.name }}</option>
        </select>
        <input type="text" [(ngModel)]="filters.district" (keyup.enter)="loadResults()" placeholder="Filter District..." />
        <select [(ngModel)]="filters.gender" (change)="loadResults()">
          <option value="all">All Genders</option>
          <option value="Male">Male</option>
          <option value="Female">Female</option>
        </select>
        <select [(ngModel)]="filters.status" (change)="loadResults()">
          <option value="all">All Statuses</option>
          <option value="UnderProcess">Under Process</option>
          <option value="RoomAllocatedFeePending">Room Allocated - Fee Pending</option>
          <option value="FinalFeeVerificationPending">Final Fee Verification Pending</option>
          <option value="Waitlisted">Waitlisted</option>
          <option value="Ineligible">Not Eligible</option>
          <option value="ResidentActive">Resident Active</option>
          <option value="AllocationExpired">Allocation Expired</option>
        </select>
        <input type="text" [(ngModel)]="filters.search" (ngModelChange)="onSearchChange($event)" (keyup.enter)="page.set(1); loadResults()" placeholder="Search name / roll / CNIC..." />
        <button type="button" class="btn-outline" (click)="page.set(1); loadResults()">Apply Filters</button>
      </div>

      <!-- Progress bar during loading or long actions -->
      <div *ngIf="loading() || acting()" style="width:100%; height:4px; background:#e2e8f0; border-radius:999px; overflow:hidden; margin-bottom:10px;">
        <div style="width:45%; height:100%; background:linear-gradient(90deg, #015C3A, #D4AF37); animation: sdSlide 1.1s infinite ease-in-out;"></div>
      </div>

      <!-- Tab 1: Merit List -->
      <ng-container *ngIf="activeTab() === 'merit'">
        <div class="empty-state" *ngIf="!loading() && rows().length === 0">
          No eligible applicants in this round yet.
        </div>
        <div class="table-wrapper" *ngIf="rows().length > 0">
          <table class="sd-table">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Student</th>
                <th>Roll No &amp; CNIC</th>
                <th>Dept / District</th>
                <th>Category</th>
                <th>CPN</th>
                <th>Allocated Hostel / Room</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let r of rows(); trackBy: trackByAppId">
                <td class="bold">
                  <span *ngIf="r.rank">#{{ r.rank }} <span class="sub" *ngIf="r.districtRank">(D#{{ r.districtRank }})</span></span>
                  <span *ngIf="!r.rank && r.waitlistRank">WL #{{ r.waitlistRank }}</span>
                  <span *ngIf="!r.rank && !r.waitlistRank">&mdash;</span>
                </td>
                <td>
                  <div class="stu-cell">
                    <app-student-avatar
                      [studentId]="r.studentId"
                      [name]="r.studentName"
                      [hasPhoto]="r.hasPhoto"
                      [photoVersion]="r.photoVersion"
                      [size]="34"
                    ></app-student-avatar>
                    <div>
                      <div class="bold">{{ r.studentName }}</div>
                      <div class="sub">{{ r.gender }}</div>
                    </div>
                  </div>
                </td>
                <td>
                  <div>{{ r.rollNumber }}</div>
                  <div class="sub">{{ r.cnic }}</div>
                </td>
                <td>
                  <div>{{ r.department || '&mdash;' }}</div>
                  <div class="sub">{{ r.district || '&mdash;' }}</div>
                </td>
                <td>{{ r.category }}</td>
                <td>
                  <span *ngIf="(r.cpn ?? r.meritScore) !== null && (r.cpn ?? r.meritScore) !== undefined" class="bold">{{ (r.cpn ?? r.meritScore) | number:'1.2-2' }}</span>
                  <span *ngIf="(r.cpn ?? r.meritScore) === null || (r.cpn ?? r.meritScore) === undefined" class="warn-txt">CPN missing</span>
                </td>
                <td>
                  <div *ngIf="r.allocatedHostelName" class="bold green-txt">{{ r.allocatedHostelName }}</div>
                  <div *ngIf="r.roomNumber" class="sub">Room {{ r.roomNumber }} / {{ r.bedLabel }}</div>
                  <span *ngIf="!r.allocatedHostelName">&mdash;</span>
                </td>
                <td><span class="badge">{{ r.applicationStatus }}</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </ng-container>

      <!-- Tab 2: Excluded -->
      <ng-container *ngIf="activeTab() === 'excluded'">
        <div class="empty-state" *ngIf="!loading() && excluded().length === 0">
          No excluded applicants in this round.
        </div>
        <div class="table-wrapper" *ngIf="excluded().length > 0">
          <table class="sd-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Roll No &amp; CNIC</th>
                <th>District / Dept</th>
                <th>CPN</th>
                <th>Status</th>
                <th>Exclusion Reason</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let r of excluded()">
                <td>
                  <div class="stu-cell">
                    <app-student-avatar
                      [studentId]="r.studentId"
                      [name]="r.studentName"
                      [hasPhoto]="r.hasPhoto"
                      [photoVersion]="r.photoVersion"
                      [size]="34"
                    ></app-student-avatar>
                    <div class="bold">{{ r.studentName }}</div>
                  </div>
                </td>
                <td>
                  <div>{{ r.rollNumber }}</div>
                  <div class="sub">{{ r.cnic }}</div>
                </td>
                <td>
                  <div>{{ r.district || '&mdash;' }}</div>
                  <div class="sub">{{ r.department || '&mdash;' }}</div>
                </td>
                <td>{{ (r.cpn ?? r.meritScore) !== null && (r.cpn ?? r.meritScore) !== undefined ? ((r.cpn ?? r.meritScore) | number:'1.2-2') : 'CPN missing' }}</td>
                <td><span class="badge badge-red">{{ r.applicationStatus }}</span></td>
                <td class="warn-txt">{{ r.ineligibleReason || 'Ineligible' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </ng-container>

      <!-- Tab 3: Fee Tracking -->
      <ng-container *ngIf="activeTab() === 'fees'">
        <div class="empty-state" *ngIf="!loading() && feeTracking().length === 0">
          No provisional or confirmed allocations in this round yet.
        </div>
        <div class="table-wrapper" *ngIf="feeTracking().length > 0">
          <table class="sd-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Hostel / Room</th>
                <th>Challan #</th>
                <th>Amount</th>
                <th>Deadline</th>
                <th>Fee Status</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let f of feeTracking(); trackBy: trackByAppId">
                <td>
                  <div class="stu-cell">
                    <app-student-avatar
                      [studentId]="f.studentId"
                      [name]="f.studentName"
                      [hasPhoto]="f.hasPhoto"
                      [photoVersion]="f.photoVersion"
                      [size]="34"
                    ></app-student-avatar>
                    <div>
                      <div class="bold">{{ f.studentName }}</div>
                      <div class="sub">{{ f.rollNumber }} &bull; {{ f.district }}</div>
                    </div>
                  </div>
                </td>
                <td>
                  <div class="bold">{{ f.hostelName }}</div>
                  <div class="sub">Room {{ f.roomNumber }} / {{ f.bedLabel }}</div>
                </td>
                <td><code>{{ f.challanNumber }}</code></td>
                <td>PKR {{ f.amount | number:'1.0-0' }}</td>
                <td>{{ f.deadlineAt ? (f.deadlineAt | date:'medium') : '&mdash;' }}</td>
                <td>
                  <span
                    class="badge"
                    [class.badge-green]="f.feeState === 'Verified'"
                    [class.badge-blue]="f.feeState === 'Pending Verification'"
                    [class.badge-amber]="f.feeState === 'Unpaid'"
                    [class.badge-red]="f.feeState === 'Overdue' || f.feeState === 'Expired'"
                  >
                    {{ f.feeState }}
                  </span>
                  <span class="badge" style="margin-left:6px; background:#fef3c7; color:#92400e;" *ngIf="f.isManual">Manual</span>
                  <span class="badge" style="margin-left:4px; background:#fee2e2; color:#991b1b;" *ngIf="f.quotaOverride">Quota Override</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </ng-container>

      <!-- Server-side Pagination Bar -->
      <div *ngIf="totalForActiveTab() > pageSize" style="display:flex; justify-content:space-between; align-items:center; margin-top:12px; padding:10px 14px; background:#fff; border:1px solid #e2e8f0; border-radius:10px; font-size:0.86rem;">
        <span>Showing page {{ page() }} ({{ totalForActiveTab() }} total records)</span>
        <div style="display:flex; gap:8px;">
          <button type="button" class="btn-outline sm" [disabled]="page() <= 1 || loading()" (click)="goToPage(page() - 1)">Previous</button>
          <button type="button" class="btn-outline sm" [disabled]="page() * pageSize >= totalForActiveTab() || loading()" (click)="goToPage(page() + 1)">Next</button>
        </div>
      </div>

      <!-- Start Second Round (Early Close) Confirmation Modal -->
      <app-modal-shell
        *ngIf="startNextModalOpen()"
        [title]="'Close Round ' + (currentRound()?.roundNumber || 1) + ' & Start Round ' + ((currentRound()?.roundNumber || 1) + 1)"
        subtitle="Release unpaid provisional seats early and open the next round"
        size="detail"
        [closeOnBackdrop]="!startingNext()"
        [closeOnEsc]="!startingNext()"
        (closed)="startNextModalOpen.set(false)"
      >
        <div *ngIf="startNextLoading()" style="padding:1rem 0; color:#64748b;">Loading live round counts...</div>
        <ng-container *ngIf="!startNextLoading() && startNextPreview() as sp">
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:10px; margin-bottom:12px;">
            <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:10px; padding:10px;">
              <div style="font-size:0.75rem; font-weight:700; color:#166534; text-transform:uppercase;">Fees Verified</div>
              <div style="font-size:1.3rem; font-weight:800; color:#166534;">{{ sp.feeVerifiedCount }}</div>
              <div style="font-size:0.75rem; color:#15803d;">Keep their seats</div>
            </div>
            <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:10px; padding:10px;">
              <div style="font-size:0.75rem; font-weight:700; color:#1e40af; text-transform:uppercase;">Pending Slips</div>
              <div style="font-size:1.3rem; font-weight:800; color:#1e40af;">{{ sp.pendingSlipsCount }}</div>
              <div style="font-size:0.75rem; color:#1d4ed8;">Must be 0 to proceed</div>
            </div>
            <div style="background:#fef2f2; border:1px solid #fecaca; border-radius:10px; padding:10px;">
              <div style="font-size:0.75rem; font-weight:700; color:#991b1b; text-transform:uppercase;">Unpaid to Release</div>
              <div style="font-size:1.3rem; font-weight:800; color:#991b1b;">{{ sp.unpaidCount }}</div>
              <div style="font-size:0.75rem; color:#b91c1c;">Released immediately</div>
            </div>
            <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:10px; padding:10px;">
              <div style="font-size:0.75rem; font-weight:700; color:#92400e; text-transform:uppercase;">Waitlist Entering</div>
              <div style="font-size:1.3rem; font-weight:800; color:#92400e;">{{ sp.waitlistedCount }}</div>
              <div style="font-size:0.75rem; color:#b45309;">Vacant after: {{ sp.vacantTotalAfter }}</div>
            </div>
          </div>

          <div *ngIf="sp.pendingSlipsCount > 0" style="background:#fef2f2; border:1px solid #fecaca; color:#991b1b; border-radius:10px; padding:10px 12px; margin-bottom:12px; font-weight:600; font-size:0.88rem;">
            Blocked: {{ sp.pendingSlipsCount }} payment slip(s) are waiting for verification.
            <a routerLink="/admin/payments" (click)="startNextModalOpen.set(false)" style="color:#991b1b; text-decoration:underline; margin-left:6px;">Go to Payments tab &rarr;</a>
          </div>

          <div *ngIf="sp.unpaidCount > 0" style="margin-bottom:12px; border:1px solid #e2e8f0; border-radius:10px; padding:10px 12px;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <strong style="font-size:0.86rem; color:#0f172a;">Unpaid allocations to be released ({{ sp.unpaidCount }})</strong>
              <button type="button" (click)="showUnpaidList.set(!showUnpaidList())" style="background:none; border:none; color:#015C3A; font-weight:700; font-size:0.82rem; cursor:pointer; text-decoration:underline;">
                {{ showUnpaidList() ? 'Hide list' : 'Show list' }}
              </button>
            </div>
            <div *ngIf="showUnpaidList()" style="margin-top:8px; max-height:140px; overflow-y:auto; font-size:0.8rem; border-top:1px solid #f1f5f9; padding-top:6px;">
              <div *ngFor="let u of sp.unpaidList" style="display:flex; justify-content:space-between; padding:3px 0;">
                <span><strong>{{ u.studentName }}</strong> ({{ u.rollNumber }})</span>
                <span style="color:#64748b;">{{ u.hostelName }} &bull; Room {{ u.roomNumber }} / {{ u.bedLabel }}</span>
              </div>
            </div>
          </div>

          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px 12px; margin-bottom:12px;">
            <div style="font-size:0.8rem; font-weight:700; color:#013828; margin-bottom:6px;">Vacant Beds After Release (Per Hostel)</div>
            <div style="display:flex; flex-wrap:wrap; gap:8px;">
              <span *ngFor="let h of sp.vacantPerHostelAfter" style="background:#fff; border:1px solid #cbd5e1; border-radius:999px; padding:3px 10px; font-size:0.78rem; font-weight:600;">
                {{ h.hostelName }}: <strong>{{ h.vacantAfterRelease }}</strong>
              </span>
            </div>
          </div>

          <div style="background:#fffbeb; border:1px solid #fde68a; color:#92400e; border-radius:10px; padding:10px 12px; margin-bottom:12px; font-size:0.86rem; font-weight:600;">
            Warning: Unpaid students lose their seat immediately and will not enter the next round. They will be notified.
          </div>

          <label style="display:inline-flex; align-items:center; gap:8px; font-size:0.88rem; font-weight:700; color:#0f172a; cursor:pointer;">
            <input type="checkbox" [ngModel]="understandEarlyClose()" (ngModelChange)="understandEarlyClose.set($event)" />
            I understand that unpaid provisional seats will be released immediately
          </label>
        </ng-container>

        <div modal-footer style="display:flex; gap:10px; justify-content:flex-end;">
          <button type="button" class="btn-outline" (click)="startNextModalOpen.set(false)" [disabled]="startingNext()">Cancel</button>
          <button
            type="button"
            class="btn-primary"
            (click)="confirmStartNextRound()"
            [disabled]="startingNext() || startNextLoading() || !understandEarlyClose() || !startNextPreview()?.canStartNext"
          >
            {{
              startingNext()
                ? 'Closing Round...'
                : (startNextPreview()?.willCreateNextRound
                    ? ('Close Round ' + (currentRound()?.roundNumber || 1) + ' and Start Round ' + ((currentRound()?.roundNumber || 1) + 1))
                    : ('Close Round ' + (currentRound()?.roundNumber || 1)))
            }}
          </button>
        </div>
      </app-modal-shell>

      <!-- Confirmation Modal -->
      <app-modal-shell
        *ngIf="confirmState() as cs"
        [title]="cs.title"
        size="confirm"
        [closeOnBackdrop]="!acting()"
        [closeOnEsc]="!acting()"
        (closed)="confirmState.set(null)"
      >
        <p style="margin:0;">{{ cs.message }}</p>
        <div modal-footer class="modal-actions">
          <button type="button" class="btn-outline" [disabled]="acting()" (click)="confirmState.set(null)">Cancel</button>
          <button type="button" class="btn-primary" [disabled]="acting()" (click)="confirmRun()">
            {{ acting() ? 'Working...' : 'Confirm' }}
          </button>
        </div>
      </app-modal-shell>

      <!-- Publish Confirmation Modal -->
      <app-modal-shell
        *ngIf="publishPreview() as pp"
        [title]="publishedInfo()?.needsRepublish ? 'Republish merit list?' : 'Publish merit list?'"
        size="detail"
        [closeOnBackdrop]="!acting()"
        [closeOnEsc]="!acting()"
        (closed)="publishPreview.set(null)"
      >
        <p style="margin:0; color:#334155;">
          Round {{ pp.roundNumber }} merit list will become visible on the public website.
        </p>
        <p style="margin:0;">
          Allocated: <strong>{{ pp.allocatedCount }}</strong> &bull;
          Waitlisted: <strong>{{ pp.waitlistedCount }}</strong> &bull;
          Total Public Rows: <strong>{{ pp.totalCount }}</strong>
        </p>
        <div class="table-wrapper" *ngIf="pp.previewRows?.length > 0">
          <table class="sd-table">
            <thead>
              <tr>
                <th>Sr</th><th>CNIC</th><th>Department</th><th>Hostel</th><th>Room</th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let r of pp.previewRows">
                <td>{{ r.sr }}</td>
                <td style="font-family: monospace;">{{ r.cnic }}</td>
                <td>{{ r.department }}</td>
                <td>{{ r.hostel }}</td>
                <td>{{ r.room }}</td>
                <td>{{ r.status }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div modal-footer class="modal-actions">
          <button type="button" class="btn-outline" [disabled]="acting()" (click)="publishPreview.set(null)">Cancel</button>
          <button type="button" class="btn-primary" [disabled]="acting()" (click)="confirmPublish()">
            {{ acting() ? 'Publishing...' : (publishedInfo()?.needsRepublish ? 'Republish' : 'Publish') }}
          </button>
        </div>
      </app-modal-shell>

      <!-- Unpublish Confirmation Modal -->
      <app-modal-shell
        *ngIf="confirmUnpublishOpen()"
        [title]="'Unpublish Round ' + (currentRound()?.roundNumber || '') + ' Merit List'"
        size="confirm"
        [closeOnBackdrop]="!acting()"
        [closeOnEsc]="!acting()"
        (closed)="confirmUnpublishOpen.set(false)"
      >
        <p style="margin:0;">This will immediately remove the merit list from the public website and home page.</p>
        <div modal-footer class="modal-actions">
          <button type="button" class="btn-outline" [disabled]="acting()" (click)="confirmUnpublishOpen.set(false)">Cancel</button>
          <button type="button" class="btn-primary" [disabled]="acting()" (click)="confirmUnpublish()">
            {{ acting() ? 'Unpublishing...' : 'Unpublish' }}
          </button>
        </div>
      </app-modal-shell>

      <!-- Run Seat Distribution First Modal -->
      <app-modal-shell
        *ngIf="readinessModalOpen()"
        title="Run Seat Distribution first"
        size="detail"
        (closed)="readinessModalOpen.set(false)"
      >
        <p style="margin:0;color:#334155;">
          Every active hostel in Round {{ currentRound()?.roundNumber || 1 }} must have an up-to-date seat distribution before generating the merit list.
        </p>
        <div class="table-wrapper" *ngIf="readiness()?.hostels?.length">
          <table class="sd-table">
            <thead>
              <tr>
                <th>Hostel</th>
                <th>Gender</th>
                <th>Status</th>
                <th>Applicants (Then vs Now)</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let h of readiness()?.hostels">
                <td class="bold">{{ h.name }}</td>
                <td>{{ h.gender }}</td>
                <td>
                  <span
                    class="badge"
                    [class.badge-green]="h.state === 'DONE'"
                    [class.badge-amber]="h.state === 'OUTDATED'"
                    [class.badge-red]="h.state === 'NOT_DISTRIBUTED'"
                  >
                    {{ h.state === 'DONE' ? 'Done' : (h.state === 'OUTDATED' ? 'Outdated' : 'Not distributed') }}
                  </span>
                </td>
                <td>
                  <ng-container *ngIf="h.state === 'NOT_DISTRIBUTED'">
                    &mdash; vs {{ h.applicantsNow }}
                  </ng-container>
                  <ng-container *ngIf="h.state !== 'NOT_DISTRIBUTED'">
                    {{ h.applicantsAtDistribution ?? 0 }} vs {{ h.applicantsNow }}
                  </ng-container>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div modal-footer class="modal-actions">
          <button type="button" class="btn-outline" (click)="readinessModalOpen.set(false)">Cancel</button>
          <button type="button" class="btn-primary" (click)="goToSeatDistribution()">Go to Seat Distribution</button>
        </div>
      </app-modal-shell>

      <!-- Cycle Reset Modal -->
      <app-modal-shell
        *ngIf="resetModalOpen()"
        title="Reset merit list and new-student allocation"
        size="detail"
        [closeOnBackdrop]="!acting()"
        [closeOnEsc]="!acting()"
        (closed)="resetModalOpen.set(false)"
      >
        <p class="pub-warn-box" style="margin:0;">
          &#9888; This resets the current admission cycle ({{ academicYear() }}) so the merit &amp; allocation demo can be re-run cleanly.
        </p>

        <div class="reset-modes">
          <label class="mode-option">
            <input type="radio" name="resetMode" value="merit_only" [(ngModel)]="resetMode" (change)="loadResetPreview()" />
            <div>
              <strong>Merit &amp; allocation only</strong>
              <div class="sub">Keeps verified Rs. 100 applications &amp; challans; reverts them to Under Process, removes allocations/quotas/rounds, and frees beds.</div>
            </div>
          </label>
          <label class="mode-option">
            <input type="radio" name="resetMode" value="new_applicants_all" [(ngModel)]="resetMode" (change)="loadResetPreview()" />
            <div>
              <strong>New applicants, everything</strong>
              <div class="sub">Does everything above plus deletes scoped Fresh applications &amp; Rs. 100 challans so students return to Ready to Apply.</div>
            </div>
          </label>
        </div>

        <div class="sub" *ngIf="resetPreviewLoading()">Calculating reset impact...</div>

        <div class="table-wrapper" *ngIf="!resetPreviewLoading() && resetPreview() as rp">
          <table class="sd-table">
            <thead>
              <tr><th>Item</th><th>Count</th><th>Item</th><th>Count</th></tr>
            </thead>
            <tbody>
              <tr>
                <td>Applications Reverted</td><td class="bold">{{ rp.applicationsReverted }}</td>
                <td>Applications Deleted</td><td class="bold">{{ rp.applicationsDeleted }}</td>
              </tr>
              <tr>
                <td>Allocations Removed</td><td class="bold">{{ rp.allocationsRemoved }}</td>
                <td>Cycle Residents Removed</td><td class="bold">{{ rp.cycleResidentsRemoved }}</td>
              </tr>
              <tr>
                <td>Challans Removed</td><td class="bold">{{ rp.challansRemoved }}</td>
                <td>Slip Files Removed</td><td class="bold">{{ rp.slipFilesRemoved }}</td>
              </tr>
              <tr>
                <td>Beds Freed</td><td class="bold">{{ rp.bedsFreed }}</td>
                <td>Merit / Quota Rows</td><td class="bold">{{ rp.meritRowsRemoved }} / {{ rp.quotaRowsRemoved }}</td>
              </tr>
              <tr>
                <td>Rounds / Published Lists</td><td class="bold">{{ rp.roundsRemoved }} / {{ rp.publishedListsRemoved }}</td>
                <td>Notifications Removed</td><td class="bold">{{ rp.notificationsRemoved }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="safe-box">
          <strong>Kept safe:</strong> User accounts, student profiles, SUH-1 forms, uploaded student documents, legacy residents, hostels/rooms/beds, eligibility &amp; district/category rules, AdminSettings, and AuditLogs.
        </div>

        <div class="reset-confirm-field">
          <label for="reset-confirm-input">Type <code>RESET</code> to confirm</label>
          <input id="reset-confirm-input" type="text" [(ngModel)]="resetConfirmText" placeholder="RESET" />
        </div>

        <div modal-footer class="modal-actions">
          <button type="button" class="btn-outline" [disabled]="acting()" (click)="resetModalOpen.set(false)">Cancel</button>
          <button
            type="button"
            class="btn-danger"
            [disabled]="acting() || resetPreviewLoading() || !resetPreview() || resetConfirmText !== 'RESET'"
            (click)="confirmReset()"
          >
            {{ acting() ? 'Resetting...' : 'Reset Cycle' }}
          </button>
        </div>
      </app-modal-shell>
    </div>
  `,
  styles: [`
    .merit-page { display: flex; flex-direction: column; gap: 1.1rem; }
    .page-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap; }
    .title-row { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; }
    .page-title { margin: 0; font-size: 1.55rem; font-weight: 800; color: #013828; }
    .page-subtitle { margin: 0.2rem 0 0; color: #54656f; font-size: 0.88rem; }
    .header-right { display: flex; flex-direction: column; align-items: flex-end; gap: 0.55rem; }
    .round-selector { display: flex; align-items: center; gap: 0.45rem; font-size: 0.86rem; font-weight: 700; color: #013828; }
    .round-selector select { padding: 0.4rem 0.7rem; border: 1.5px solid #015C3A; border-radius: 8px; font-weight: 700; color: #013828; background: #fff; }
    .actions { display: flex; gap: 0.5rem; flex-wrap: wrap; align-items: center; }

    .btn-primary { background: #015C3A; color: #fff; border: none; border-radius: 8px; padding: 0.5rem 0.95rem; font-weight: 700; cursor: pointer; }
    .btn-gold { background: #D4AF37; color: #013828; border: none; border-radius: 8px; padding: 0.5rem 0.95rem; font-weight: 800; cursor: pointer; }
    .btn-outline { background: #fff; color: #015C3A; border: 1.5px solid #015C3A; border-radius: 8px; padding: 0.45rem 0.9rem; font-weight: 700; cursor: pointer; text-decoration: none; }
    .btn-outline.sm { padding: 0.3rem 0.7rem; font-size: 0.8rem; }
    .btn-danger-outline { background: #fff; color: #b91c1c; border: 1.5px solid #dc2626; border-radius: 8px; padding: 0.45rem 0.9rem; font-weight: 700; cursor: pointer; }
    .btn-danger { background: #dc2626; color: #fff; border: none; border-radius: 8px; padding: 0.5rem 1rem; font-weight: 700; cursor: pointer; }
    .reset-modes { display: flex; flex-direction: column; gap: 0.55rem; }
    .mode-option { display: flex; align-items: flex-start; gap: 0.6rem; padding: 0.65rem 0.8rem; border: 1px solid #cbd5e1; border-radius: 10px; cursor: pointer; }
    .safe-box { background: #f0fdf4; border: 1px solid #86efac; color: #166534; border-radius: 8px; padding: 0.65rem 0.85rem; font-size: 0.83rem; }
    .reset-confirm-field { display: flex; flex-direction: column; gap: 0.3rem; font-size: 0.86rem; font-weight: 700; color: #0f172a; }
    .reset-confirm-field input { padding: 0.5rem 0.75rem; border: 1.5px solid #cbd5e1; border-radius: 8px; font-weight: 700; }
    .btn-disabled-pub { background: #e2e8f0; color: #64748b; border: 1px solid #cbd5e1; border-radius: 8px; padding: 0.45rem 0.9rem; font-weight: 700; cursor: not-allowed; }
    button:disabled { opacity: 0.55; cursor: not-allowed; }

    .sd-status-line { font-size: 0.82rem; font-weight: 700; padding: 0.28rem 0.65rem; border-radius: 8px; display: inline-block; margin-top: 0.25rem; }
    .sd-status-line.sd-ok { background: #dcfce7; color: #166534; }
    .sd-status-line.sd-warn { background: #fee2e2; color: #991b1b; }

    .round-badge { padding: 0.22rem 0.7rem; border-radius: 999px; font-size: 0.76rem; font-weight: 800; background: #e2e8f0; color: #1e293b; }
    .r-status-EligibilityDone, .r-status-MeritGenerated { background: #dbeafe; color: #1e40af; }
    .r-status-Allocated { background: #fef3c7; color: #92400e; }
    .r-status-Closed { background: #dcfce7; color: #166534; }

    .stepper-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 0.85rem 1.15rem; display: flex; align-items: center; gap: 0.5rem; overflow-x: auto; }
    .step-item { display: flex; align-items: center; gap: 0.45rem; white-space: nowrap; color: #64748b; font-size: 0.84rem; font-weight: 700; }
    .step-num { width: 24px; height: 24px; border-radius: 999px; background: #e2e8f0; color: #475569; display: inline-flex; align-items: center; justify-content: center; font-size: 0.76rem; font-weight: 800; }
    .step-item.current { color: #013828; }
    .step-item.current .step-num { background: #D4AF37; color: #013828; }
    .step-item.done { color: #15803d; }
    .step-item.done .step-num { background: #015C3A; color: #fff; }
    .step-line { flex: 1; min-width: 18px; height: 2px; background: #e2e8f0; }
    .step-line.done { background: #015C3A; }
    .timer-pill { margin-left: 0.35rem; background: #fef3c7; color: #92400e; padding: 0.12rem 0.45rem; border-radius: 6px; font-size: 0.74rem; }

    .warn-banner { background: #fffbeb; border: 1px solid #fde68a; color: #92400e; border-radius: 10px; padding: 0.75rem 1rem; display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; font-weight: 600; font-size: 0.88rem; }
    .info-banner { background: #eff6ff; border: 1px solid #bfdbfe; color: #1e40af; border-radius: 10px; padding: 0.7rem 1rem; display: flex; gap: 0.5rem; flex-wrap: wrap; font-size: 0.86rem; }

    .summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(135px, 1fr)); gap: 0.75rem; }
    .sum-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 0.8rem 1rem; display: flex; flex-direction: column; gap: 0.18rem; }
    .sum-lbl { font-size: 0.72rem; font-weight: 700; color: #64748b; text-transform: uppercase; }
    .sum-val { font-size: 1.4rem; font-weight: 900; color: #013828; }
    .sum-val.green { color: #15803d; }
    .sum-val.blue { color: #1d4ed8; }
    .sum-val.amber { color: #b45309; }
    .sum-val.red { color: #b91c1c; }

    .compliance-card { border-radius: 12px; padding: 0.85rem 1.1rem; font-size: 0.88rem; }
    .comp-pass { background: #dcfce7; border: 1px solid #86efac; color: #166534; }
    .comp-fail { background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; }
    .comp-list { margin: 0.45rem 0 0; padding-left: 1.25rem; font-size: 0.82rem; }

    .quota-usage-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 0.8rem 1.05rem; display: flex; flex-direction: column; gap: 0.5rem; }
    .quota-usage-title { font-size: 0.76rem; font-weight: 800; color: #013828; text-transform: uppercase; }
    .quota-usage-grid { display: flex; flex-wrap: wrap; gap: 0.55rem; }
    .quota-chip { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 0.35rem 0.7rem; display: flex; align-items: center; gap: 0.5rem; font-size: 0.83rem; }
    .q-hostel { font-weight: 700; color: #0f172a; }
    .q-val { font-weight: 800; color: #015C3A; background: #dcfce7; padding: 0.1rem 0.48rem; border-radius: 999px; font-size: 0.76rem; }

    .tab-bar { display: flex; gap: 0.5rem; border-bottom: 2px solid #e2e8f0; padding-bottom: 0.5rem; }
    .tab-btn { background: #fff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 0.45rem 1rem; font-weight: 700; color: #475569; cursor: pointer; }
    .tab-btn.active { background: #015C3A; color: #fff; border-color: #015C3A; }
    .filters-bar { display: flex; gap: 0.55rem; flex-wrap: wrap; background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 0.7rem; }
    .filters-bar select, .filters-bar input { padding: 0.42rem 0.7rem; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 0.84rem; }

    .table-wrapper { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; overflow-x: auto; }
    .sd-table { width: 100%; border-collapse: collapse; font-size: 0.84rem; }
    .sd-table th { background: linear-gradient(135deg, #013828, #015C3A); color: #ddd22eff; text-align: left; padding: 0.65rem 0.7rem; font-weight: 700; white-space: nowrap; }
    .sd-table td { padding: 0.6rem 0.7rem; border-bottom: 1px solid #e2e8f0; color: #1e293b; vertical-align: middle; }
    .stu-cell { display: flex; align-items: center; gap: 0.55rem; }
    .bold { font-weight: 700; }
    .sub { font-size: 0.75rem; color: #64748b; }
    .green-txt { color: #15803d; }
    .warn-txt { color: #b91c1c; font-weight: 600; }
    .badge { display: inline-block; background: #edf2f7; color: #1e293b; padding: 0.18rem 0.55rem; border-radius: 999px; font-size: 0.73rem; font-weight: 700; }
    .badge-green { background: #dcfce7; color: #166534; }
    .badge-blue { background: #dbeafe; color: #1e40af; }
    .badge-amber { background: #fef3c7; color: #92400e; }
    .badge-red { background: #fee2e2; color: #991b1b; }
    .empty-state { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 2rem; text-align: center; color: #64748b; }

    .modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.45); display: flex; align-items: center; justify-content: center; z-index: 1000; }
    .modal-card { background: #fff; border-radius: 14px; padding: 1.5rem; max-width: 460px; width: 92%; box-shadow: 0 12px 32px rgba(0,0,0,0.2); }
    .modal-card.modal-wide { max-width: 720px; display: flex; flex-direction: column; gap: 0.75rem; }
    .pub-meta-row { display: flex; justify-content: flex-end; }
    .pub-badge { background: #dcfce7; color: #166534; border: 1px solid #86efac; padding: 0.2rem 0.65rem; border-radius: 999px; font-size: 0.75rem; font-weight: 700; }
    .pub-warn-box { background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; border-radius: 8px; padding: 0.65rem 0.85rem; font-size: 0.84rem; font-weight: 700; }
    .mask-check { display: flex; align-items: center; gap: 0.5rem; font-size: 0.86rem; font-weight: 600; color: #0f172a; cursor: pointer; }
    .btn-primary.sm { padding: 0.35rem 0.75rem; font-size: 0.82rem; }
    .modal-card h3 { margin: 0 0 0.5rem; color: #013828; }
    .modal-card p { margin: 0 0 1.25rem; color: #475569; font-size: 0.9rem; }
    .modal-actions { display: flex; justify-content: flex-end; gap: 0.65rem; }
  `],
})
export class AdminMeritAllocationComponent implements OnInit, OnDestroy {
  private admin = inject(AdminService);
  private snack = inject(ToastService);
  private router = inject(Router);

  readonly academicYear = signal('2025-2026');
  readonly rounds = signal<any[]>([]);
  readonly currentRound = signal<any>(null);
  readonly publishedInfo = signal<any>(null);
  readonly selectedRoundNumber = signal<number | undefined>(undefined);
  readonly publishPreview = signal<any>(null);
  readonly confirmUnpublishOpen = signal(false);
  maskCnicOption = true;
  readonly canCloseInfo = signal<{ canClose: boolean; reason: string | null; pendingSlipsCount: number }>({
    canClose: false,
    reason: null,
    pendingSlipsCount: 0,
  });
  readonly documentsPendingCount = signal(0);
  readonly summary = signal<any>(null);
  readonly rows = signal<any[]>([]);
  readonly excluded = signal<any[]>([]);
  readonly feeTracking = signal<any[]>([]);
  readonly quotaUsage = signal<any[]>([]);
  readonly compliance = signal<any>(null);
  readonly hostelOptions = signal<any[]>([]);
  readonly activeTab = signal<'merit' | 'excluded' | 'fees'>('merit');
  readonly loading = signal(false);
  readonly acting = signal(false);
  readonly readinessLoading = signal(false);
  readonly readinessModalOpen = signal(false);
  readonly readiness = signal<{ ready: boolean; hostels: any[] } | null>(null);
  readonly needsSeatDistribution = signal(false);
  readonly countdownText = signal('');
  readonly confirmState = signal<{ key: 'eligibility' | 'merit' | 'allocate'; title: string; message: string } | null>(null);
  readonly demoResetEnabled = signal(false);
  readonly resetModalOpen = signal(false);
  readonly resetPreviewLoading = signal(false);
  readonly resetPreview = signal<any>(null);
  resetMode: 'merit_only' | 'new_applicants_all' = 'merit_only';
  resetConfirmText = '';

  readonly page = signal(1);
  readonly pageSize = 50;
  readonly paginationMeta = signal<{ totalRows: number; totalExcluded: number; totalFeeTracking: number }>({
    totalRows: 0,
    totalExcluded: 0,
    totalFeeTracking: 0,
  });

  readonly startNextModalOpen = signal(false);
  readonly startNextLoading = signal(false);
  readonly startingNext = signal(false);
  readonly startNextPreview = signal<any | null>(null);
  readonly showUnpaidList = signal(false);
  readonly understandEarlyClose = signal(false);

  private searchInput$ = new Subject<string>();
  private searchSub?: Subscription;

  filters = { hostelId: '', district: '', gender: 'all', status: 'all', search: '' };
  private timerHandle: any = null;
  private clockOffsetMs = 0;

  readonly canRunEligibility = computed(() => {
    const cr = this.currentRound();
    if (!cr) return false;
    if (cr.status === 'Closed') return false;
    if (cr.status === 'Allocated') return this.canCloseInfo().canClose;
    return ['EligibilityPending', 'EligibilityDone', 'MeritGenerated'].includes(cr.status);
  });

  readonly canGenerateMerit = computed(() => {
    const cr = this.currentRound();
    return cr?.status === 'EligibilityDone' || cr?.status === 'MeritGenerated';
  });

  readonly canAllocate = computed(() => this.currentRound()?.status === 'MeritGenerated');
  readonly canDownloadPdf = computed(() => {
    const st = this.currentRound()?.status;
    return st === 'MeritGenerated' || st === 'Allocated' || st === 'Closed';
  });
  readonly canPublish = computed(() => {
    const st = this.currentRound()?.status;
    return st === 'Allocated' || st === 'Closed';
  });

  ngOnInit() {
    this.searchSub = this.searchInput$
      .pipe(debounceTime(350), distinctUntilChanged())
      .subscribe(() => {
        this.page.set(1);
        this.loadResults();
      });
    this.admin.getAdminConfig().subscribe({
      next: (cfg) => this.demoResetEnabled.set(Boolean(cfg?.demoResetEnabled)),
      error: () => this.demoResetEnabled.set(false),
    });
    this.loadHostels();
    this.loadResults();
    this.checkCompliance();
    this.timerHandle = setInterval(() => this.updateCountdown(), 1000);
  }

  ngOnDestroy() {
    if (this.timerHandle) clearInterval(this.timerHandle);
    this.searchSub?.unsubscribe();
  }

  loadHostels() {
    this.admin.getHostels().subscribe({
      next: (res: any) => this.hostelOptions.set(Array.isArray(res) ? res : res?.hostels || []),
      error: () => {},
    });
  }

  onRoundChange(roundNo: number) {
    this.selectedRoundNumber.set(roundNo);
    this.needsSeatDistribution.set(false);
    this.loadResults();
  }

  readonly canStartSecondRound = computed(() => {
    const cr = this.currentRound();
    if (!cr || cr.status !== 'Allocated') return false;
    return (this.summary()?.waitlisted || 0) > 0;
  });

  startSecondRoundTooltip(): string {
    const cr = this.currentRound();
    if (!cr) return 'No active round';
    if (cr.status !== 'Allocated') return `Available only in Allocated stage (current: ${cr.status})`;
    if ((this.summary()?.waitlisted || 0) <= 0) return 'No waitlisted applicants in this round';
    return 'Close this round early and open the next round for waitlisted applicants';
  }

  trackByAppId(_idx: number, item: any): number {
    return item.applicationId;
  }

  totalForActiveTab(): number {
    const tab = this.activeTab();
    const m = this.paginationMeta();
    if (tab === 'merit') return m.totalRows;
    if (tab === 'excluded') return m.totalExcluded;
    return m.totalFeeTracking;
  }

  goToPage(nextPage: number) {
    this.page.set(Math.max(1, nextPage));
    this.loadResults();
  }

  onSearchChange(val: string) {
    this.filters.search = val;
    this.searchInput$.next(val);
  }

  openStartNextModal() {
    const cr = this.currentRound();
    if (!cr?.roundId) return;
    this.understandEarlyClose.set(false);
    this.showUnpaidList.set(false);
    this.startNextModalOpen.set(true);
    this.startNextLoading.set(true);
    this.admin
      .previewStartNextRound(cr.roundId)
      .pipe(finalize(() => this.startNextLoading.set(false)))
      .subscribe({
        next: (res) => this.startNextPreview.set(res),
        error: (err) => {
          this.startNextModalOpen.set(false);
          this.snack.error(err?.error?.message || 'Failed to load round close preview.');
        },
      });
  }

  confirmStartNextRound() {
    const cr = this.currentRound();
    if (!cr?.roundId || !this.understandEarlyClose()) return;
    this.startingNext.set(true);
    this.admin
      .startNextRound(cr.roundId)
      .pipe(finalize(() => this.startingNext.set(false)))
      .subscribe({
        next: (res) => {
          this.startNextModalOpen.set(false);
          if (res?.nextRoundNumber) {
            this.selectedRoundNumber.set(res.nextRoundNumber);
            this.snack.success(`Round ${cr.roundNumber} closed. Round ${res.nextRoundNumber} is now open!`);
          } else {
            this.snack.success(`Round ${cr.roundNumber} closed. Cycle complete (no remaining waitlist/vacant seats).`);
          }
          this.page.set(1);
          this.loadResults();
        },
        error: (err) => this.snack.error(err?.error?.message || 'Failed to close round early.'),
      });
  }

  loadResults() {
    this.loading.set(true);
    const params: Record<string, string> = {
      page: String(this.page()),
      pageSize: String(this.pageSize),
    };
    if (this.selectedRoundNumber()) params['roundNumber'] = String(this.selectedRoundNumber());
    if (this.filters.hostelId) params['hostelId'] = String(this.filters.hostelId);
    if (this.filters.district.trim()) params['district'] = this.filters.district.trim();
    if (this.filters.gender !== 'all') params['gender'] = this.filters.gender;
    if (this.filters.status !== 'all') params['status'] = this.filters.status;
    if (this.filters.search.trim()) params['search'] = this.filters.search.trim();

    this.admin
      .getMeritResults(params)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (res) => {
          this.academicYear.set(res.academicYear || '2025-2026');
          this.rounds.set(res.rounds || []);
          this.currentRound.set(res.currentRound || null);
          this.publishedInfo.set(res.publishedInfo || null);
          if (res.currentRound?.roundNumber) this.selectedRoundNumber.set(res.currentRound.roundNumber);
          if (res.serverNow) this.clockOffsetMs = new Date(res.serverNow).getTime() - Date.now();
          this.canCloseInfo.set(res.canCloseInfo || { canClose: false, reason: null, pendingSlipsCount: 0 });
          this.documentsPendingCount.set(res.documentsPendingCount || 0);
          this.summary.set(res.summary || null);
          this.rows.set(res.rows || []);
          this.excluded.set(res.excluded || []);
          this.feeTracking.set(res.feeTracking || []);
          this.quotaUsage.set(res.quotaUsage || []);
          if (res.pagination) {
            this.paginationMeta.set({
              totalRows: res.pagination.totalRows ?? (res.rows || []).length,
              totalExcluded: res.pagination.totalExcluded ?? (res.excluded || []).length,
              totalFeeTracking: res.pagination.totalFeeTracking ?? (res.feeTracking || []).length,
            });
          }
          this.updateCountdown();
          if (res.currentRound?.roundId) {
            this.loadReadiness(res.currentRound.roundId);
          } else {
            this.readiness.set(null);
          }
        },
        error: (err) => {
          this.snack.error(err?.error?.message || 'Failed to load merit & allocation data');
        },
      });
  }

  private updateCountdown() {
    const cr = this.currentRound();
    if (!cr || cr.status !== 'Allocated' || !cr.deadlineAt) {
      this.countdownText.set('');
      return;
    }
    const diff = new Date(cr.deadlineAt).getTime() - (Date.now() + this.clockOffsetMs);
    if (diff <= 0) {
      this.countdownText.set('Deadline Passed');
      return;
    }
    const d = Math.floor(diff / 86400000);
    const h = Math.floor((diff % 86400000) / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    this.countdownText.set(`${d}d ${h}h ${m}m ${s}s left`);
  }

  checkCompliance() {
    this.admin.runComplianceCheck().subscribe({
      next: (res) => this.compliance.set(res),
      error: () => {},
    });
  }

  formatRoundStatus(status: string): string {
    const map: Record<string, string> = {
      EligibilityPending: 'Eligibility Pending',
      EligibilityDone: 'Eligibility Done',
      MeritGenerated: 'Merit Generated',
      Allocated: 'Allocated (Fee Window)',
      Closed: 'Closed',
    };
    return map[status] || status;
  }

  stepState(step: number): 'done' | 'current' | 'pending' {
    const st = this.currentRound()?.status;
    const order: Record<string, number> = {
      EligibilityPending: 1,
      EligibilityDone: 2,
      MeritGenerated: 3,
      Allocated: 4,
      Closed: 6,
    };
    const cur = order[st] || 1;
    if (step < cur) return 'done';
    if (step === cur) return 'current';
    return 'pending';
  }

  eligibilityBtnTooltip(): string {
    const cr = this.currentRound();
    if (!cr) return '';
    if (cr.status === 'Closed') return 'This round is closed';
    if (cr.status === 'Allocated') return this.canCloseInfo().reason || 'Release unpaid seats and close this round';
    return 'Evaluate all pool applicants against eligibility rules';
  }

  meritBtnTooltip(): string {
    const st = this.currentRound()?.status;
    if (st === 'EligibilityDone' || st === 'MeritGenerated') return 'Rank eligible applicants by CPN';
    return 'Run Eligibility Check first';
  }

  allocateBtnTooltip(): string {
    const st = this.currentRound()?.status;
    if (st === 'MeritGenerated') return 'Allocate vacant seats by district quota and merit rank';
    return 'Generate Merit List first';
  }

  loadReadiness(roundId: number) {
    this.admin.getMeritRoundReadiness(roundId).subscribe({
      next: (res) => this.readiness.set(res),
      error: () => {},
    });
  }

  countReadyHostels(hostels: any[]): number {
    return (hostels || []).filter((h) => h.state === 'DONE').length;
  }

  goToSeatDistribution() {
    this.readinessModalOpen.set(false);
    const rn = this.currentRound()?.roundNumber || this.selectedRoundNumber();
    this.router.navigate(['/admin/seat-distribution'], {
      queryParams: rn ? { roundNumber: rn } : {},
    });
  }

  promptAction(key: 'eligibility' | 'merit' | 'allocate') {
    const cr = this.currentRound();
    const rn = cr?.roundNumber || 1;
    if (key === 'eligibility') {
      if (cr?.status === 'Allocated') {
        this.confirmState.set({
          key,
          title: `Close Round ${rn} & Release Unpaid Seats`,
          message:
            'This will re-check rules, expire unpaid provisional allocations, release those beds back to Available, close this round, and auto-create the next round if waitlisted applicants and vacant seats remain.',
        });
      } else {
        this.confirmState.set({
          key,
          title: `Run Eligibility Check (Round ${rn})`,
          message: `Evaluate all Round ${rn} pool applicants against active district, category, and academic rules. Ineligible applicants will move to Not Eligible and appear in Excluded.`,
        });
      }
    } else if (key === 'merit') {
      if (!cr?.roundId) return;
      this.readinessLoading.set(true);
      this.admin
        .getMeritRoundReadiness(cr.roundId)
        .pipe(finalize(() => this.readinessLoading.set(false)))
        .subscribe({
          next: (rd) => {
            this.readiness.set(rd);
            if (!rd.ready) {
              this.readinessModalOpen.set(true);
              return;
            }
            this.confirmState.set({
              key,
              title: `Generate Merit List (Round ${rn})`,
              message: 'Rank all eligible pool applicants by CPN descending (tie-break: Rs. 100 verification time, then roll number) and compute district ranks.',
            });
          },
          error: (err) => {
            this.snack.error(err?.error?.message || 'Failed to check seat distribution readiness');
          },
        });
    } else {
      this.confirmState.set({
        key,
        title: `Allocate Rooms & Issue Challans (Round ${rn})`,
        message: 'Allocate available beds in merit order using this round’s distributed district quotas, issue Rs. 12,000 Final Allocation Fee challans, and waitlist unmatched applicants.',
      });
    }
  }

  confirmRun() {
    const cs = this.confirmState();
    if (!cs) return;
    const rn = this.selectedRoundNumber();

    const obs =
      cs.key === 'eligibility'
        ? this.admin.runEligibilityCheck(rn)
        : cs.key === 'merit'
          ? this.admin.generateMerit(rn)
          : this.admin.allocateRooms(rn);

    this.acting.set(true);
    obs.pipe(finalize(() => this.acting.set(false))).subscribe({
      next: (res: any) => {
        this.confirmState.set(null);
        this.needsSeatDistribution.set(false);
        const msg =
          res?.summaryText ||
          (res?.action === 'CLOSE_ROUND'
            ? `Round ${res.roundNumber} closed. Released ${res.summaryJson?.released || 0} unpaid seat(s).`
            : res?.action === 'ELIGIBILITY_CHECK'
              ? `Eligibility checked: ${res.eligible} eligible, ${res.excluded} excluded.`
              : `Merit list generated: ${res.rankedEligible} ranked.`);
        this.snack.success(msg);
        if (res?.nextRoundNumber) this.selectedRoundNumber.set(res.nextRoundNumber);
        this.loadResults();
        this.checkCompliance();
      },
      error: (err) => {
        this.confirmState.set(null);
        if (err?.error?.code === 'SEAT_DISTRIBUTION_REQUIRED') {
          this.readiness.set({ ready: false, hostels: err.error.hostels || [] });
          this.readinessModalOpen.set(true);
        } else if (err?.error?.code === 'DISTRIBUTE_SEATS_FIRST') {
          this.needsSeatDistribution.set(true);
        }
        this.snack.error(err?.error?.message || 'Action failed');
      },
    });
  }

  downloadPdf() {
    const cr = this.currentRound();
    if (!cr) return;

    this.acting.set(true);
    this.admin
      .downloadMeritRoundPdf(cr.roundId)
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          const fileName = `merit-list-round-${cr.roundNumber}-${this.academicYear()}.pdf`;
          a.download = fileName;
          a.click();
          URL.revokeObjectURL(url);
          this.snack.success(`Downloaded ${fileName}`);
        },
        error: (err) => {
          this.snack.error(err?.error?.message || 'PDF download failed');
        },
      });
  }

  openPublishDialog() {
    this.maskCnicOption = true;
    this.refreshPublishPreview();
  }

  refreshPublishPreview() {
    const cr = this.currentRound();
    if (!cr) return;
    this.acting.set(true);
    this.admin
      .getPublishPreview(cr.roundId, this.maskCnicOption)
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: (res) => this.publishPreview.set(res),
        error: (err) => {
          this.snack.error(err?.error?.message || 'Failed to load publish preview');
        },
      });
  }

  confirmPublish() {
    const cr = this.currentRound();
    if (!cr) return;
    this.acting.set(true);
    this.admin
      .publishMeritRound(cr.roundId, this.maskCnicOption)
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: (res) => {
          this.publishPreview.set(null);
          this.snack.error(`Round ${cr.roundNumber} published (v${res.version})`);
          this.loadResults();
        },
        error: (err) => {
          this.snack.error(err?.error?.message || 'Publish failed');
        },
      });
  }

  confirmUnpublish() {
    const cr = this.currentRound();
    if (!cr) return;
    this.acting.set(true);
    this.admin
      .unpublishMeritRound(cr.roundId)
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: (res) => {
          this.confirmUnpublishOpen.set(false);
          this.snack.error(res?.message || 'Merit list unpublished');
          this.loadResults();
        },
        error: (err) => {
          this.confirmUnpublishOpen.set(false);
          this.snack.error(err?.error?.message || 'Unpublish failed');
        },
      });
  }

  openResetModal() {
    this.resetMode = 'merit_only';
    this.resetConfirmText = '';
    this.resetModalOpen.set(true);
    this.loadResetPreview();
  }

  loadResetPreview() {
    this.resetPreviewLoading.set(true);
    this.admin
      .previewCycleReset(this.resetMode)
      .pipe(finalize(() => this.resetPreviewLoading.set(false)))
      .subscribe({
        next: (res) => this.resetPreview.set(res),
        error: (err) => {
          this.resetPreview.set(null);
          this.snack.error(err?.error?.message || 'Failed to load reset preview');
        },
      });
  }

  confirmReset() {
    this.acting.set(true);
    this.admin
      .executeCycleReset(this.resetMode, this.resetConfirmText)
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: (res) => {
          this.resetModalOpen.set(false);
          const appCount = this.resetMode === 'merit_only' ? `${res.applicationsReverted} applications back to Under Process` : `${res.applicationsDeleted} applications deleted`;
          this.snack.error(`${appCount}, ${res.allocationsRemoved} allocations removed, ${res.bedsFreed} beds freed`);
          this.selectedRoundNumber.set(1);
          this.loadResults();
          this.checkCompliance();
        },
        error: (err) => {
          this.snack.error(err?.error?.message || 'Reset failed');
        },
      });
  }
}
