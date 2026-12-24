import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CdkDrag, CdkDragDrop, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { MatSnackBar } from '@angular/material/snack-bar';
import { finalize } from 'rxjs/operators';
import {
  EligibleHostelDto,
  JourneyResponseDto,
  StudentJourneyService,
} from '../student-journey.service';
import { StudentProfileDto, StudentProfileService } from '../student-profile.service';
import { JourneyStepperComponent } from '../../shared/journey-stepper/journey-stepper.component';
import { StudentAvatarComponent } from '../../shared/student-avatar/student-avatar.component';

@Component({
  selector: 'app-application-wizard',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    CdkDropList,
    CdkDrag,
    JourneyStepperComponent,
    StudentAvatarComponent,
  ],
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
        <!-- INELIGIBLE STATUS BANNER -->
        <div *ngIf="j.statusKey === 'Ineligible'" class="card red-gate-card">
          <span class="badge badge-red">Not Eligible</span>
          <h2>Your Application is Not Eligible</h2>
          <p class="red-reason">{{ j.ineligibleReason || 'Your profile does not satisfy current hostel eligibility rules.' }}</p>
          <p class="muted">You can continue using your profile and account, but hostel allocation is blocked under current rules.</p>
        </div>

        <!-- STEP 1 GATE: PROFILE INCOMPLETE -->
        <div *ngIf="!j.profile.complete && !j.application" class="card gate-card">
          <div class="gate-header">
            <span class="badge badge-yellow">Profile Incomplete</span>
            <h2>Complete Your Profile Before Applying</h2>
            <p>Please complete the required SUH-1 fields and upload all mandatory documents on your profile page.</p>
          </div>

          <ul class="missing-list" *ngIf="j.profile.missing.length">
            <li *ngFor="let item of j.profile.missing">{{ item }}</li>
          </ul>

          <div class="actions-row">
            <a routerLink="/student/profile" class="btn-primary">Go to My Profile &rarr;</a>
          </div>
        </div>

        <!-- STEP 2: ELIGIBLE HOSTEL SELECTION & DRAG-AND-DROP PREFERENCES -->
        <div
          *ngIf="(j.statusKey === 'ReadyToApply' && j.profile.complete) || editingPreferences()"
          class="card"
        >
          <div class="card-header-row">
            <div>
              <span class="badge badge-blue">Step 2 &bull; Hostel Preferences</span>
              <h2>{{ editingPreferences() ? 'Update Hostel Preferences' : 'Select Eligible Hostels' }}</h2>
              <p class="muted">
                Only hostels matching your gender, district, category, and academic rules are selectable.
              </p>
            </div>
            <button
              *ngIf="editingPreferences()"
              type="button"
              class="btn-outline"
              (click)="cancelEditPreferences()"
            >
              Cancel Edit
            </button>
          </div>

          <div *ngIf="loadingHostels()" class="inline-loading">Checking hostel eligibility...</div>

          <!-- ALL BLOCKED RED BANNER -->
          <div *ngIf="!loadingHostels() && allBlocked()" class="red-gate-banner">
            <strong>Not Eligible for Hostel Accommodation</strong>
            <p>{{ primaryBlockReason() || 'You are not eligible for any hostel under current rules.' }}</p>
          </div>

          <div *ngIf="!loadingHostels() && !allBlocked() && eligibleHostels().length > 0" class="selection-grid">
            <!-- Left: Eligible Hostels + Greyed-out Blocked Hostels -->
            <div class="hostels-column">
              <h3 class="col-title">Eligible Hostels ({{ eligibleHostels().length }})</h3>
              <div class="hostel-cards">
                <div
                  *ngFor="let h of eligibleHostels()"
                  class="hostel-card"
                  [class.selected]="isSelected(h.hostelId)"
                  (click)="toggleHostel(h)"
                >
                  <div class="hostel-top">
                    <div>
                      <h4>{{ h.name }}</h4>
                      <span class="hostel-loc">{{ h.location || 'Main Campus' }}</span>
                    </div>
                    <span class="vacant-pill" [class.low]="h.availableBeds === 0">
                      {{ h.availableBeds }} vacant beds
                    </span>
                  </div>

                  <div class="hostel-meta">
                    <span>Rating: <strong>{{ h.rating | number:'1.1-1' }}</strong> / 5</span>
                    <span>Capacity: {{ h.totalCapacity }}</span>
                    <span>{{ h.gender }}</span>
                  </div>

                  <div class="amenities-row" *ngIf="h.keyAmenities?.length">
                    <span class="amenity-chip" *ngFor="let am of h.keyAmenities | slice:0:4">{{ am }}</span>
                  </div>

                  <div class="hostel-footer">
                    <span class="elig-note">{{ h.eligibilityReason }}</span>
                    <button
                      type="button"
                      class="btn-select"
                      [class.active]="isSelected(h.hostelId)"
                      (click)="$event.stopPropagation(); toggleHostel(h)"
                    >
                      {{ isSelected(h.hostelId) ? 'Selected #' + getOrder(h.hostelId) : '+ Select' }}
                    </button>
                  </div>
                </div>
              </div>

              <!-- Blocked Hostels (same gender or other) shown greyed out with reason -->
              <ng-container *ngIf="blockedHostels().length > 0">
                <h3 class="col-title" style="margin-top:1.25rem; color:#64748b;">Ineligible Hostels ({{ blockedHostels().length }})</h3>
                <div class="hostel-cards">
                  <div *ngFor="let bh of blockedHostels()" class="hostel-card blocked">
                    <div class="hostel-top">
                      <div>
                        <h4>{{ bh.name }}</h4>
                        <span class="hostel-loc">{{ bh.location || 'Main Campus' }} &bull; {{ bh.gender }}</span>
                      </div>
                      <span class="badge badge-red">Blocked</span>
                    </div>
                    <div class="blocked-reason">{{ bh.reasons?.[0] || bh.eligibilityReason }}</div>
                  </div>
                </div>
              </ng-container>
            </div>

            <!-- Right: Drag-and-Drop Priority Order -->
            <div class="priority-column">
              <h3 class="col-title">Your Priority Order ({{ selectedHostels().length }})</h3>
              <p class="muted small">Drag items to reorder, or use arrows. #1 is your highest preference.</p>

              <div *ngIf="selectedHostels().length === 0" class="empty-priority">
                Select at least one hostel from the left to build your preference list.
              </div>

              <div
                cdkDropList
                (cdkDropListDropped)="onDrop($event)"
                class="priority-list"
                *ngIf="selectedHostels().length > 0"
              >
                <div
                  *ngFor="let item of selectedHostels(); let i = index"
                  cdkDrag
                  class="priority-item"
                >
                  <div class="drag-handle" title="Drag to reorder">&#8942;&#8942;</div>
                  <div class="order-num">#{{ i + 1 }}</div>
                  <div class="priority-info">
                    <strong>{{ item.name }}</strong>
                    <span>{{ item.availableBeds }} vacant &bull; {{ item.location || 'Main Campus' }}</span>
                  </div>
                  <div class="priority-controls">
                    <button type="button" class="icon-btn" [disabled]="i === 0" (click)="moveItem(i, -1)" title="Move up">&uarr;</button>
                    <button type="button" class="icon-btn" [disabled]="i === selectedHostels().length - 1" (click)="moveItem(i, 1)" title="Move down">&darr;</button>
                    <button type="button" class="icon-btn remove" (click)="removeHostel(item.hostelId)" title="Remove">&times;</button>
                  </div>
                </div>
              </div>

              <div class="submit-box">
                <button
                  type="button"
                  class="btn-primary full-width"
                  [disabled]="submitting() || selectedHostels().length === 0"
                  (click)="submitPreferences()"
                >
                  {{ submitting() ? 'Saving...' : (editingPreferences() ? 'Save Updated Preferences' : 'Submit Hostel Application') }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- STEP 3: CONFIRM DETAILS (PendingConfirmation) -->
        <div
          *ngIf="j.application && j.statusKey === 'PendingConfirmation' && !editingPreferences()"
          class="card confirm-card"
        >
          <div class="card-header-row">
            <div>
              <span class="badge badge-yellow">{{ j.statusLabel }}</span>
              <h2>Step 3: Review &amp; Confirm Your Application Details</h2>
              <p class="muted">
                Please verify every detail below. Once confirmed, your university record, SUH-1 form, documents, and hostel preferences will be locked for this admission cycle ({{ j.application.academicYear }}).
              </p>
            </div>
            <button type="button" class="btn-outline" (click)="startEditPreferences()">
              Edit Preferences
            </button>
          </div>

          <ng-container *ngIf="profile() as p">
            <div class="summary-top">
              <app-student-avatar
                [name]="p.verifiedInfo.fullName"
                [hasPhoto]="p.photo?.hasPhoto"
                [photoVersion]="p.photo?.photoVersion"
                [size]="72"
              ></app-student-avatar>
              <div>
                <h3>{{ p.verifiedInfo.fullName }}</h3>
                <p class="muted">{{ p.verifiedInfo.rollNumber }} &bull; {{ p.verifiedInfo.department }}</p>
              </div>
            </div>

            <div class="summary-grid">
              <div class="summary-field"><label>CNIC</label><span>{{ p.verifiedInfo.cnic }}</span></div>
              <div class="summary-field"><label>Home District</label><span>{{ p.verifiedInfo.district }}</span></div>
              <div class="summary-field"><label>Program</label><span>{{ p.verifiedInfo.academicProgram || p.verifiedInfo.program }}</span></div>
              <div class="summary-field"><label>Academic Year / Semester</label><span>{{ p.verifiedInfo.academicYear }} &bull; Semester {{ p.verifiedInfo.currentSemester || p.verifiedInfo.semester }}</span></div>
              <div class="summary-field"><label>CPN</label><span>{{ p.verifiedInfo.cpn !== null && p.verifiedInfo.cpn !== undefined ? (p.verifiedInfo.cpn | number:'1.2-2') : 'Not Assigned' }}</span></div>
              <div class="summary-field"><label>Admission Category</label><span>{{ p.verifiedInfo.admissionCategory || 'Merit' }}</span></div>
            </div>
          </ng-container>

          <div class="chosen-hostels-box">
            <h4>Chosen Hostels (in priority order)</h4>
            <ol class="pref-ordered-list">
              <li *ngFor="let pref of j.application.preferences">
                <span class="pref-order">#{{ pref.preferenceOrder }}</span>
                <span class="pref-name">{{ pref.hostelName }}</span>
              </li>
            </ol>
          </div>

          <div class="confirm-checkbox-row">
            <label class="checkbox-label">
              <input type="checkbox" [(ngModel)]="confirmChecked" />
              <span>I confirm these details are correct and understand that my application will be locked for this admission cycle.</span>
            </label>
          </div>

          <div class="actions-row">
            <button
              type="button"
              class="btn-primary"
              [disabled]="!confirmChecked || confirming()"
              (click)="confirmDetails()"
            >
              {{ confirming() ? 'Confirming...' : 'Confirm Details &amp; Lock Application' }}
            </button>
          </div>
        </div>

        <!-- POST-CONFIRMATION SUMMARY -->
        <div
          *ngIf="j.application && j.statusKey !== 'PendingConfirmation' && j.statusKey !== 'Ineligible' && !editingPreferences()"
          class="card locked-card"
        >
          <div class="card-header-row">
            <div>
              <span class="badge" [ngClass]="'badge-' + j.badgeColor">{{ j.statusLabel }}</span>
              <h2>Application #{{ j.application.applicationId }} ({{ j.application.academicYear }})</h2>
              <p class="muted">
                Your details were confirmed on {{ j.application.confirmedAt ? (j.application.confirmedAt | date:'medium') : 'record' }} and are locked for this admission cycle.
              </p>
            </div>
            <a routerLink="/student/profile" class="btn-outline">View Locked Profile</a>
          </div>

          <div class="chosen-hostels-box">
            <h4>Submitted Hostel Preferences</h4>
            <ol class="pref-ordered-list">
              <li *ngFor="let pref of j.application.preferences">
                <span class="pref-order">#{{ pref.preferenceOrder }}</span>
                <span class="pref-name">{{ pref.hostelName }}</span>
              </li>
            </ol>
          </div>
        </div>
      </ng-container>
    </div>
  `,
  styles: [`
    .wizard-page { max-width: 1100px; margin: 0 auto; display: flex; flex-direction: column; gap: 1.25rem; }
    .card, .state-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 1.5rem; box-shadow: 0 2px 8px rgba(0,0,0,0.04); }
    .red-gate-card { border: 1.5px solid #fecaca; background: #fff5f5; }
    .red-reason { color: #991b1b; font-weight: 700; font-size: 0.96rem; margin: 0.5rem 0; }
    .red-gate-banner { background: #fef2f2; border: 1.5px solid #fecaca; color: #991b1b; border-radius: 12px; padding: 1.15rem; }
    .red-gate-banner p { margin: 0.35rem 0 0; font-size: 0.9rem; }
    .state-card { text-align: center; padding: 2.5rem; color: #475569; }
    .spinner { width: 32px; height: 32px; border: 3px solid #e2e8f0; border-top-color: #015C3A; border-radius: 50%; margin: 0 auto 0.75rem; animation: spin 0.8s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    .error-banner { background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; border-radius: 12px; padding: 1rem 1.25rem; display: flex; justify-content: space-between; align-items: center; }
    .card-header-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; margin-bottom: 1.25rem; flex-wrap: wrap; }
    h2 { margin: 0.4rem 0 0.25rem; color: #014229; font-size: 1.3rem; font-weight: 800; }
    .muted { color: #64748b; font-size: 0.88rem; margin: 0; }
    .muted.small { font-size: 0.8rem; margin-bottom: 0.75rem; }
    .badge { display: inline-block; padding: 0.25rem 0.7rem; border-radius: 999px; font-size: 0.75rem; font-weight: 700; }
    .badge-yellow { background: #fef3c7; color: #92400e; }
    .badge-blue { background: #dbeafe; color: #1e40af; }
    .badge-green { background: #dcfce7; color: #166534; }
    .badge-red { background: #fee2e2; color: #991b1b; }
    .badge-gray { background: #f1f5f9; color: #334155; }
    .missing-list { margin: 1rem 0; padding-left: 1.25rem; color: #991b1b; font-size: 0.9rem; display: flex; flex-direction: column; gap: 0.35rem; }
    .actions-row { margin-top: 1.25rem; display: flex; gap: 0.75rem; }
    .btn-primary { background: #015C3A; color: #fff; border: none; padding: 0.7rem 1.25rem; border-radius: 10px; font-weight: 700; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; }
    .btn-primary:hover:not(:disabled) { background: #01472c; }
    .btn-primary:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-primary.full-width { width: 100%; }
    .btn-outline { background: #fff; color: #015C3A; border: 1px solid #015C3A; padding: 0.55rem 1rem; border-radius: 10px; font-weight: 700; cursor: pointer; text-decoration: none; }
    .selection-grid { display: grid; grid-template-columns: 1.35fr 1fr; gap: 1.25rem; align-items: start; }
    @media (max-width: 900px) { .selection-grid { grid-template-columns: 1fr; } }
    .col-title { margin: 0 0 0.75rem; font-size: 1rem; font-weight: 800; color: #0f172a; }
    .hostel-cards { display: flex; flex-direction: column; gap: 0.85rem; }
    .hostel-card { border: 1px solid #e2e8f0; border-radius: 12px; padding: 1rem; cursor: pointer; transition: border-color 0.2s, box-shadow 0.2s; background: #fff; }
    .hostel-card:hover { border-color: #015C3A; box-shadow: 0 4px 12px rgba(1,92,58,0.08); }
    .hostel-card.selected { border-color: #015C3A; background: #f4fbf7; }
    .hostel-card.blocked { background: #f8fafc; opacity: 0.72; cursor: not-allowed; border-color: #cbd5e1; }
    .hostel-card.blocked:hover { border-color: #cbd5e1; box-shadow: none; }
    .blocked-reason { margin-top: 0.45rem; font-size: 0.82rem; color: #991b1b; font-weight: 600; }
    .hostel-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.5rem; }
    .hostel-top h4 { margin: 0; font-size: 1rem; font-weight: 700; color: #014229; }
    .hostel-loc { font-size: 0.8rem; color: #64748b; }
    .vacant-pill { background: #dcfce7; color: #166534; font-size: 0.75rem; font-weight: 700; padding: 0.2rem 0.55rem; border-radius: 999px; white-space: nowrap; }
    .vacant-pill.low { background: #fee2e2; color: #991b1b; }
    .hostel-meta { display: flex; gap: 1rem; font-size: 0.82rem; color: #475569; margin: 0.55rem 0; flex-wrap: wrap; }
    .amenities-row { display: flex; gap: 0.4rem; flex-wrap: wrap; margin-bottom: 0.65rem; }
    .amenity-chip { background: #f1f5f9; color: #334155; font-size: 0.73rem; padding: 0.15rem 0.5rem; border-radius: 6px; }
    .hostel-footer { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; border-top: 1px solid #f1f5f9; padding-top: 0.6rem; }
    .elig-note { font-size: 0.76rem; color: #015C3A; font-weight: 600; }
    .btn-select { border: 1px solid #015C3A; background: #fff; color: #015C3A; padding: 0.35rem 0.75rem; border-radius: 8px; font-size: 0.8rem; font-weight: 700; cursor: pointer; }
    .btn-select.active { background: #015C3A; color: #fff; }
    .priority-column { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 1rem; }
    .empty-priority { padding: 1.5rem; text-align: center; color: #64748b; font-size: 0.88rem; border: 1px dashed #cbd5e1; border-radius: 10px; background: #fff; }
    .priority-list { display: flex; flex-direction: column; gap: 0.6rem; }
    .priority-item { display: flex; align-items: center; gap: 0.6rem; background: #fff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 0.65rem 0.75rem; cursor: grab; }
    .drag-handle { color: #94a3b8; font-weight: 700; user-select: none; }
    .order-num { background: #015C3A; color: #fff; font-weight: 800; font-size: 0.78rem; width: 26px; height: 26px; border-radius: 50%; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .priority-info { flex: 1; display: flex; flex-direction: column; min-width: 0; }
    .priority-info strong { font-size: 0.88rem; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .priority-info span { font-size: 0.76rem; color: #64748b; }
    .priority-controls { display: flex; gap: 0.25rem; }
    .icon-btn { border: 1px solid #e2e8f0; background: #fff; border-radius: 6px; width: 26px; height: 26px; cursor: pointer; font-weight: 700; color: #334155; }
    .icon-btn:disabled { opacity: 0.35; cursor: not-allowed; }
    .icon-btn.remove { color: #dc2626; }
    .submit-box { margin-top: 1rem; }
    .summary-top { display: flex; align-items: center; gap: 1rem; padding: 1rem; background: #f8fafc; border-radius: 12px; margin-bottom: 1rem; }
    .summary-top h3 { margin: 0; color: #014229; font-size: 1.15rem; }
    .summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 0.85rem; margin-bottom: 1.25rem; }
    .summary-field { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 0.7rem 0.9rem; display: flex; flex-direction: column; gap: 0.2rem; }
    .summary-field label { font-size: 0.73rem; font-weight: 700; color: #64748b; text-transform: uppercase; }
    .summary-field span { font-size: 0.92rem; font-weight: 700; color: #0f172a; }
    .chosen-hostels-box { border: 1px solid #e2e8f0; border-radius: 12px; padding: 1rem; background: #fff; }
    .chosen-hostels-box h4 { margin: 0 0 0.65rem; font-size: 0.95rem; color: #014229; }
    .pref-ordered-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 0.5rem; }
    .pref-ordered-list li { display: flex; align-items: center; gap: 0.65rem; padding: 0.5rem 0.75rem; background: #f4fbf7; border-radius: 8px; }
    .pref-order { font-weight: 800; color: #015C3A; }
    .pref-name { font-weight: 600; color: #0f172a; }
    .confirm-checkbox-row { margin-top: 1.1rem; padding: 0.9rem 1rem; background: #fefce8; border: 1px solid #fde047; border-radius: 10px; }
    .checkbox-label { display: flex; align-items: flex-start; gap: 0.6rem; font-size: 0.9rem; font-weight: 600; color: #713f12; cursor: pointer; }
    .inline-loading { padding: 1rem; color: #475569; }
  `],
})
export class ApplicationWizardComponent implements OnInit {
  private journeyService = inject(StudentJourneyService);
  private profileService = inject(StudentProfileService);
  private snackBar = inject(MatSnackBar);

  readonly journey = this.journeyService.journey;
  readonly profile = signal<StudentProfileDto | null>(null);
  readonly eligibleHostels = signal<EligibleHostelDto[]>([]);
  readonly blockedHostels = signal<EligibleHostelDto[]>([]);
  readonly allBlocked = signal<boolean>(false);
  readonly primaryBlockReason = signal<string | null>(null);
  readonly selectedHostels = signal<EligibleHostelDto[]>([]);

  readonly loading = signal<boolean>(true);
  readonly loadingHostels = signal<boolean>(false);
  readonly submitting = signal<boolean>(false);
  readonly confirming = signal<boolean>(false);
  readonly editingPreferences = signal<boolean>(false);
  readonly errorMessage = signal<string>('');
  confirmChecked = false;

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    this.loading.set(true);
    this.errorMessage.set('');
    this.journeyService
      .loadJourney()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (j: JourneyResponseDto) => {
          this.profileService.getProfile().subscribe({
            next: (p) => this.profile.set(p),
            error: () => {},
          });
          if (j.statusKey === 'ReadyToApply' && j.profile.complete) {
            this.loadEligibleHostels();
          }
        },
        error: (err) => {
          this.errorMessage.set(err?.error?.message || 'Failed to load application journey.');
        },
      });
  }

  loadEligibleHostels(preselectIds?: number[]): void {
    this.loadingHostels.set(true);
    this.journeyService
      .getEligibleHostels()
      .pipe(finalize(() => this.loadingHostels.set(false)))
      .subscribe({
        next: (res) => {
          const all = res.hostels || [];
          const elig = all.filter((h) => h.eligible ?? h.isEligible);
          const blocked = all.filter((h) => !(h.eligible ?? h.isEligible));
          this.eligibleHostels.set(elig);
          this.blockedHostels.set(blocked);
          this.allBlocked.set(Boolean(res.allBlocked));
          this.primaryBlockReason.set(res.primaryReason || null);

          if (preselectIds && preselectIds.length) {
            const ordered = preselectIds
              .map((id) => elig.find((h) => h.hostelId === id))
              .filter((h): h is EligibleHostelDto => !!h);
            this.selectedHostels.set(ordered);
          }
        },
        error: (err) => {
          this.snackBar.open(err?.error?.message || 'Failed to load eligible hostels.', 'Close', {
            duration: 4000,
          });
        },
      });
  }

  isSelected(hostelId: number): boolean {
    return this.selectedHostels().some((h) => h.hostelId === hostelId);
  }

  getOrder(hostelId: number): number {
    return this.selectedHostels().findIndex((h) => h.hostelId === hostelId) + 1;
  }

  toggleHostel(hostel: EligibleHostelDto): void {
    const current = this.selectedHostels();
    if (this.isSelected(hostel.hostelId)) {
      this.selectedHostels.set(current.filter((h) => h.hostelId !== hostel.hostelId));
    } else {
      this.selectedHostels.set([...current, hostel]);
    }
  }

  removeHostel(hostelId: number): void {
    this.selectedHostels.set(this.selectedHostels().filter((h) => h.hostelId !== hostelId));
  }

  moveItem(index: number, delta: number): void {
    const arr = [...this.selectedHostels()];
    const target = index + delta;
    if (target < 0 || target >= arr.length) return;
    moveItemInArray(arr, index, target);
    this.selectedHostels.set(arr);
  }

  onDrop(event: CdkDragDrop<EligibleHostelDto[]>): void {
    const arr = [...this.selectedHostels()];
    moveItemInArray(arr, event.previousIndex, event.currentIndex);
    this.selectedHostels.set(arr);
  }

  startEditPreferences(): void {
    const currentPrefs = this.journey()?.application?.preferences || [];
    const ids = currentPrefs
      .slice()
      .sort((a, b) => a.preferenceOrder - b.preferenceOrder)
      .map((p) => p.hostelId);
    this.editingPreferences.set(true);
    this.loadEligibleHostels(ids);
  }

  cancelEditPreferences(): void {
    this.editingPreferences.set(false);
  }

  submitPreferences(): void {
    const ids = this.selectedHostels().map((h) => h.hostelId);
    if (!ids.length) return;

    this.submitting.set(true);
    const req$ = this.editingPreferences()
      ? this.journeyService.updatePreferences(ids)
      : this.journeyService.submitApplication(ids);

    req$.pipe(finalize(() => this.submitting.set(false))).subscribe({
      next: () => {
        this.editingPreferences.set(false);
        this.confirmChecked = false;
        this.snackBar.open(
          this.editingPreferences()
            ? 'Preferences updated successfully.'
            : 'Application submitted. Please review and confirm your details.',
          'Close',
          { duration: 3500 }
        );
      },
      error: (err) => {
        this.snackBar.open(err?.error?.message || 'Failed to save hostel preferences.', 'Close', {
          duration: 4500,
        });
      },
    });
  }

  confirmDetails(): void {
    if (!this.confirmChecked) return;
    this.confirming.set(true);
    this.journeyService
      .confirmApplication()
      .pipe(finalize(() => this.confirming.set(false)))
      .subscribe({
        next: () => {
          this.snackBar.open('Details confirmed and locked for this admission cycle.', 'Close', {
            duration: 4000,
          });
        },
        error: (err) => {
          this.snackBar.open(err?.error?.message || 'Failed to confirm details.', 'Close', {
            duration: 4500,
          });
          this.loadAll();
        },
      });
  }
}
