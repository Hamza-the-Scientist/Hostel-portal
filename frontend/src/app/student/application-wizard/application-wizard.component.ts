import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ToastService } from '../../core/toast.service';
import { finalize } from 'rxjs/operators';
import { JourneyResponseDto, StudentJourneyService } from '../student-journey.service';
import { StudentProfileDto, StudentProfileService } from '../student-profile.service';
import { JourneyStepperComponent } from '../../shared/journey-stepper/journey-stepper.component';
import { StudentAvatarComponent } from '../../shared/student-avatar/student-avatar.component';
import { AllocationStateService } from '../../core/allocation-state.service';

@Component({
  selector: 'app-application-wizard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, DatePipe, JourneyStepperComponent, StudentAvatarComponent],
  template: `
    <div class="wizard-page">
      <app-journey-stepper [journey]="journey()"></app-journey-stepper>

      <div *ngIf="loading()" class="state-card">
        <div class="spinner"></div>
        <p>Loading your application status...</p>
      </div>

      <div *ngIf="!loading() && errorMessage()" class="error-banner">
        <span>{{ errorMessage() }}</span>
        <button type="button" class="btn-outline" (click)="loadAll()">Retry</button>
      </div>

      <ng-container *ngIf="!loading() && journey() as j">
        <!-- INELIGIBLE STATUS BANNER (after application marked Not Eligible) -->
        <div *ngIf="j.statusKey === 'Ineligible'" class="card red-gate-card">
          <h3>Application Not Eligible</h3>
          <p>{{ j.ineligibleReason || 'Your application does not meet current hostel eligibility rules.' }}</p>
        </div>

        <!-- PROFILE INCOMPLETE GATE -->
        <div *ngIf="!j.application && !j.profile.complete" class="card gate-card">
          <h3>Complete Your SUH-1 Profile First</h3>
          <p>You must complete your Hostel Application Form (SUH-1) and upload all required documents before submitting an application.</p>
          <ul class="missing-list">
            <li *ngFor="let item of j.profile.missing">{{ item }}</li>
          </ul>
          <a routerLink="/student/profile" class="btn-primary">Go to My Profile</a>
        </div>

        <!-- BLOCKED FROM EVERY HOSTEL (before application) -->
        <div *ngIf="!j.application && j.profile.complete && j.eligibility && !j.eligibility.eligible" class="card red-gate-card">
          <h3>Not Eligible for Hostel Accommodation</h3>
          <p *ngIf="j.eligibility.noHostelForGender">No active hostel is currently available for your gender.</p>
          <ul class="missing-list" *ngIf="j.eligibility.reasons.length > 0">
            <li *ngFor="let r of j.eligibility.reasons">{{ r }}</li>
          </ul>
        </div>

        <!-- STEP 2: AUTOMATIC HOSTEL APPLICATION CARD (eligible, not yet applied) -->
        <div *ngIf="!j.application && j.profile.complete && (!j.eligibility || j.eligibility.eligible)" class="card">
          <h2>Hostel Application</h2>
          <p class="auto-note">
            Your hostel is allotted automatically based on merit (CPN), district quota and seat availability.
            You do not need to choose a hostel.
          </p>

          <div class="checklist-box">
            <div class="chk-item done">&#10003; SUH-1 Profile &amp; Required Documents Completed</div>
            <div class="chk-item done" *ngIf="profile() as p">
              &#10003; Verified University Details ({{ p.verifiedInfo.fullName }} &bull; {{ p.verifiedInfo.rollNumber }})
            </div>
          </div>

          <div class="action-bar">
            <div
              *ngIf="!allocationState.accepting()"
              role="alert"
              style="background:#fef2f2;border:1px solid #fecaca;color:#991b1b;border-radius:8px;padding:0.65rem 0.9rem;font-weight:700;margin-bottom:0.5rem;"
            >
              Hostel allocation is currently closed.
            </div>
            <button
              type="button"
              class="btn-primary"
              [disabled]="submitting() || !allocationState.accepting()"
              (click)="submitApplication()"
            >
              {{ submitting() ? 'Submitting...' : 'Submit Application' }}
            </button>
          </div>
        </div>

        <!-- STEP 3: CONFIRM DETAILS (PendingConfirmation) -->
        <div *ngIf="j.application && j.application.status === 'PendingConfirmation'" class="card confirm-card">
          <h2>Confirm Your Application Details</h2>
          <p class="muted">
            Please verify your details below. After confirmation, your profile (except contact numbers) and documents are locked for this admission cycle, and your Rs. 100 Processing Fee challan will be issued.
          </p>

          <div class="confirm-summary" *ngIf="profile() as p">
            <div class="summary-avatar">
              <app-student-avatar
                [name]="p.verifiedInfo.fullName"
                [hasPhoto]="p.photo?.hasPhoto || false"
                [photoVersion]="p.photo?.photoVersion || 0"
                [size]="80"
              ></app-student-avatar>
              <div>
                <h3>{{ p.verifiedInfo.fullName }}</h3>
                <p class="muted">{{ p.verifiedInfo.rollNumber }} &bull; {{ p.verifiedInfo.cnic }}</p>
              </div>
            </div>

            <div class="info-grid">
              <div><span class="lbl">Department:</span> <strong>{{ p.verifiedInfo.department }}</strong></div>
              <div><span class="lbl">Program:</span> <strong>{{ p.verifiedInfo.academicProgram || p.verifiedInfo.program }}</strong></div>
              <div><span class="lbl">Year / Sem:</span> <strong>Year {{ p.verifiedInfo.academicYear }} / Sem {{ p.verifiedInfo.currentSemester ?? p.verifiedInfo.semester }}</strong></div>
              <div><span class="lbl">District:</span> <strong>{{ p.verifiedInfo.district }}</strong></div>
              <div><span class="lbl">CPN:</span> <strong>{{ p.verifiedInfo.cpn ?? 'Pending' }}</strong></div>
              <div><span class="lbl">Category:</span> <strong>{{ p.verifiedInfo.admissionCategory || 'Merit' }}</strong></div>
            </div>
          </div>

          <label class="confirm-checkbox">
            <input type="checkbox" [(ngModel)]="detailsConfirmedChecked" />
            <span>I confirm these details are correct</span>
          </label>

          <div class="action-bar">
            <button
              type="button"
              class="btn-primary"
              [disabled]="!detailsConfirmedChecked || confirming()"
              (click)="confirmDetails()"
            >
              {{ confirming() ? 'Confirming & Issuing Challan...' : 'Confirm & Proceed to Processing Fee' }}
            </button>
          </div>
        </div>

        <!-- STATUS PANEL (After Confirmation) -->
        <div *ngIf="j.application && j.application.status !== 'PendingConfirmation'" class="card status-panel">
          <div class="status-head">
            <div>
              <h2>Application Status: {{ j.statusLabel }}</h2>
              <p class="muted">
                Application #{{ j.application.applicationId }} &bull; Cycle {{ j.application.academicYear }}
              </p>
            </div>
            <span class="status-pill" [ngClass]="'pill-' + j.badgeColor">{{ j.statusLabel }}</span>
          </div>

          <!-- Waitlisted -->
          <div class="panel-box amber" *ngIf="j.application.status === 'Waitlisted'">
            <strong>You are currently on the Merit Waitlist</strong>
            <span *ngIf="j.application.waitlistRank"> (Waitlist #{{ j.application.waitlistRank }})</span>.
            <span> Your hostel will be allotted automatically if seats become available in the next round.</span>
          </div>

          <!-- Under Process / Processing Fee -->
          <div class="panel-box info" *ngIf="j.application.status === 'UnderProcess'">
            Your processing fee has been verified and your application is in the merit &amp; quota allocation pool.
          </div>

          <!-- Room Allocated -->
          <div class="panel-box green" *ngIf="j.application.allocation as alloc">
            <h3>Room Allocated: {{ alloc.hostelName }}</h3>
            <div class="alloc-grid">
              <div><span class="lbl">Block:</span> <strong>{{ alloc.blockName || '—' }}</strong></div>
              <div><span class="lbl">Room:</span> <strong>{{ alloc.roomNumber || '—' }}</strong></div>
              <div><span class="lbl">Bed:</span> <strong>{{ alloc.bedLabel || '—' }}</strong></div>
              <div *ngIf="alloc.deadlineAt">
                <span class="lbl">Fee Deadline:</span>
                <strong>{{ alloc.deadlineAt | date:'medium' }}</strong>
                <span class="cd-pill" *ngIf="countdownText()">({{ countdownText() }})</span>
              </div>
            </div>
          </div>

          <div class="action-bar" *ngIf="j.nextAction">
            <a [routerLink]="j.nextAction.route" class="btn-primary">{{ j.nextAction.label }}</a>
          </div>
        </div>
      </ng-container>
    </div>
  `,
  styles: [`
    .wizard-page { display: flex; flex-direction: column; gap: 1.25rem; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 1.5rem; box-shadow: 0 2px 10px rgba(0,0,0,0.03); }
    .card h2, .card h3 { margin: 0 0 0.5rem; color: #013828; }
    .auto-note { font-size: 0.96rem; color: #1e293b; background: #f4fbf7; border: 1px solid #bbf7d0; border-radius: 10px; padding: 1rem; margin: 0.75rem 0 1rem; }
    .checklist-box { display: flex; flex-direction: column; gap: 0.45rem; margin-bottom: 1.25rem; }
    .chk-item.done { color: #15803d; font-weight: 700; font-size: 0.9rem; }
    .muted { color: #64748b; font-size: 0.88rem; margin: 0; }

    .gate-card { border-left: 4px solid #D4AF37; }
    .red-gate-card { background: #fef2f2; border: 1px solid #fecaca; border-left: 4px solid #dc2626; }
    .red-gate-card h3 { color: #991b1b; }
    .missing-list { margin: 0.75rem 0 1rem; padding-left: 1.25rem; color: #b91c1c; font-weight: 600; }

    .confirm-summary { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 1.15rem; margin: 1rem 0; display: flex; flex-direction: column; gap: 1rem; }
    .summary-avatar { display: flex; align-items: center; gap: 1rem; }
    .summary-avatar h3 { margin: 0; color: #013828; }
    .info-grid, .alloc-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 0.65rem; font-size: 0.9rem; }
    .lbl { color: #64748b; margin-right: 0.35rem; }
    .confirm-checkbox { display: flex; align-items: center; gap: 0.6rem; font-weight: 700; color: #013828; margin: 0.75rem 0 1.25rem; cursor: pointer; }

    .status-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap; margin-bottom: 1rem; }
    .status-pill { padding: 0.3rem 0.8rem; border-radius: 999px; font-size: 0.78rem; font-weight: 800; }
    .pill-green { background: #dcfce7; color: #166534; }
    .pill-yellow { background: #fef3c7; color: #92400e; }
    .pill-blue { background: #dbeafe; color: #1e40af; }
    .pill-red { background: #fee2e2; color: #991b1b; }
    .pill-gray { background: #f1f5f9; color: #475569; }

    .panel-box { border-radius: 10px; padding: 1rem; margin-bottom: 1rem; font-size: 0.92rem; }
    .panel-box.info { background: #eff6ff; border: 1px solid #bfdbfe; color: #1e40af; }
    .panel-box.amber { background: #fffbeb; border: 1px solid #fde68a; color: #92400e; }
    .panel-box.green { background: #f0fdf4; border: 1px solid #bbf7d0; color: #166534; }
    .panel-box.green h3 { margin: 0 0 0.65rem; color: #166534; }
    .cd-pill { margin-left: 0.4rem; background: #fef3c7; color: #92400e; padding: 0.12rem 0.45rem; border-radius: 6px; font-size: 0.78rem; }

    .action-bar { display: flex; gap: 0.75rem; align-items: center; }
    .btn-primary { background: #015C3A; color: #fff; border: none; border-radius: 8px; padding: 0.65rem 1.25rem; font-weight: 700; cursor: pointer; text-decoration: none; display: inline-block; }
    .btn-primary:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-outline { background: #fff; color: #015C3A; border: 1.5px solid #015C3A; border-radius: 8px; padding: 0.5rem 1rem; font-weight: 700; cursor: pointer; }
    .state-card { background: #fff; border-radius: 12px; padding: 2rem; text-align: center; color: #64748b; }
    .error-banner { background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; border-radius: 10px; padding: 1rem; display: flex; justify-content: space-between; align-items: center; }
  `],
})
export class ApplicationWizardComponent implements OnInit, OnDestroy {
  private journeyService = inject(StudentJourneyService);
  private profileService = inject(StudentProfileService);
  readonly allocationState = inject(AllocationStateService);
  private snack = inject(ToastService);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly journey = signal<JourneyResponseDto | null>(null);
  readonly profile = signal<StudentProfileDto | null>(null);
  readonly submitting = signal(false);
  readonly confirming = signal(false);
  readonly countdownText = signal('');
  detailsConfirmedChecked = false;

  private timerHandle: any = null;
  private clockOffsetMs = 0;

  ngOnInit() {
    this.loadAll();
    this.timerHandle = setInterval(() => this.updateCountdown(), 1000);
  }

  ngOnDestroy() {
    if (this.timerHandle) clearInterval(this.timerHandle);
  }

  loadAll() {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.journeyService
      .loadJourney()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (j) => {
          this.journey.set(j);
          if (j.serverNow) this.clockOffsetMs = new Date(j.serverNow).getTime() - Date.now();
          this.updateCountdown();
          this.profileService.getProfile().subscribe({ next: (p) => this.profile.set(p), error: () => {} });
        },
        error: (err) => this.errorMessage.set(err?.error?.message || 'Failed to load application state.'),
      });
  }

  private updateCountdown() {
    const dl = this.journey()?.application?.allocation?.deadlineAt;
    if (!dl) { this.countdownText.set(''); return; }
    const diff = new Date(dl).getTime() - (Date.now() + this.clockOffsetMs);
    if (diff <= 0) { this.countdownText.set('Deadline passed'); return; }
    const d = Math.floor(diff / 86400000);
    const h = Math.floor((diff % 86400000) / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    this.countdownText.set(`${d}d ${h}h ${m}m left`);
  }

  submitApplication() {
    this.submitting.set(true);
    this.journeyService
      .submitApplication()
      .pipe(finalize(() => this.submitting.set(false)))
      .subscribe({
        next: (j) => {
          this.journey.set(j);
          this.snack.error('Application submitted. Please confirm your details.');
        },
        error: (err) => {
          this.snack.error(err?.error?.message || 'Submission failed');
        },
      });
  }

  confirmDetails() {
    this.confirming.set(true);
    this.journeyService
      .confirmApplication()
      .pipe(finalize(() => this.confirming.set(false)))
      .subscribe({
        next: (j) => {
          this.journey.set(j);
          this.snack.error('Details confirmed and Rs. 100 challan issued.');
        },
        error: (err) => {
          this.snack.error(err?.error?.message || 'Confirmation failed');
        },
      });
  }
}
