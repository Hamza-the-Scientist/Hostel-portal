import { Component, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { CdkDragDrop, DragDropModule, moveItemInArray } from '@angular/cdk/drag-drop';
import { MatIconModule } from '@angular/material/icon';
import { Observable, Subject, of } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { AdminService } from '../../core/admin/admin.service';
import { AllocationStatusService } from '../../core/admin/allocation-status.service';
import { ToastService } from '../../core/toast.service';
import { AdminSettingsDto } from '../../core/models/admin.model';
import { ModalShellComponent } from '../../shared/modal-shell/modal-shell.component';

type SettingsSection = 'allocation' | 'fees' | 'bank' | 'session' | 'homepage';

interface HomeSlideItem {
  slideId?: number;
  headline: string;
  subtext: string;
  primaryButtonLabel: string;
  secondaryButtonLabel: string;
  isActive: boolean;
}

const DEFAULT_HOME_SLIDES: HomeSlideItem[] = [
  {
    headline: 'Your Hostel. Your Place. Your University.',
    subtext: 'Apply for hostel accommodation through a transparent, merit-based digital system. Experience comfortable living at the University of Sindh.',
    primaryButtonLabel: 'Apply for Hostel',
    secondaryButtonLabel: 'Explore Hostels',
    isActive: true,
  },
  {
    headline: 'Smart Living. Seamless Allotment. Campus Life.',
    subtext: 'Easily apply for on-campus housing through an automated, fair, and digital portal designed for students of the University of Sindh.',
    primaryButtonLabel: 'Apply for Hostel',
    secondaryButtonLabel: 'Explore Hostels',
    isActive: true,
  },
  {
    headline: 'Find Your Home Away From Home.',
    subtext: 'Secure your hostel accommodation with a fast, merit-driven online process and step into an engaging, supportive campus community.',
    primaryButtonLabel: 'Apply for Hostel',
    secondaryButtonLabel: 'Explore Hostels',
    isActive: true,
  },
  {
    headline: 'Effortless Allotment. Guaranteed Fairness.',
    subtext: 'A unified digital platform ensuring seamless, merit-based hostel reservations and safe, comfortable living across all university blocks.',
    primaryButtonLabel: 'Apply for Hostel',
    secondaryButtonLabel: 'Explore Hostels',
    isActive: true,
  },
  {
    headline: 'Your Room. Your Community. Simplified.',
    subtext: 'Eliminate paperwork with our automated allotment system connecting you to secure, modern student housing in just a few clicks.',
    primaryButtonLabel: 'Apply for Hostel',
    secondaryButtonLabel: 'Explore Hostels',
    isActive: true,
  },
];

@Component({
  selector: 'app-admin-settings',
  standalone: true,
  imports: [
    CommonModule,
    DatePipe,
    FormsModule,
    ReactiveFormsModule,
    DragDropModule,
    MatIconModule,
    ModalShellComponent,
  ],
  template: `
    <div class="settings-page">
      <div class="page-header">
        <h2>Settings</h2>
        <p class="subtitle">Manage hostel allocation windows, fee schedules, bank details, admission cycle, and homepage hero slides.</p>
      </div>

      <div class="settings-layout">
        <!-- Left White Settings Menu -->
        <nav class="settings-menu" aria-label="Settings sections">
          <button
            type="button"
            class="menu-item"
            [class.active]="activeSection() === 'allocation'"
            (click)="activeSection.set('allocation')"
          >
            <span class="menu-icon"><mat-icon>event_available</mat-icon></span>
            <span class="menu-text">
              <strong>Allocation</strong>
              <small>Open window &amp; deadline</small>
            </span>
          </button>

          <button
            type="button"
            class="menu-item"
            [class.active]="activeSection() === 'fees'"
            (click)="activeSection.set('fees')"
          >
            <span class="menu-icon"><mat-icon>payments</mat-icon></span>
            <span class="menu-text">
              <strong>Fees &amp; Deadlines</strong>
              <small>Challans &amp; payment days</small>
            </span>
            <span class="dirty-dot" *ngIf="feesForm.dirty" title="Unsaved changes"></span>
          </button>

          <button
            type="button"
            class="menu-item"
            [class.active]="activeSection() === 'bank'"
            (click)="activeSection.set('bank')"
          >
            <span class="menu-icon"><mat-icon>account_balance</mat-icon></span>
            <span class="menu-text">
              <strong>Bank Details</strong>
              <small>Challan header &amp; IBAN</small>
            </span>
            <span class="dirty-dot" *ngIf="bankForm.dirty" title="Unsaved changes"></span>
          </button>

          <button
            type="button"
            class="menu-item"
            [class.active]="activeSection() === 'session'"
            (click)="activeSection.set('session')"
          >
            <span class="menu-icon"><mat-icon>school</mat-icon></span>
            <span class="menu-text">
              <strong>Academic Session</strong>
              <small>Active admission cycle</small>
            </span>
            <span class="dirty-dot" *ngIf="sessionForm.dirty" title="Unsaved changes"></span>
          </button>

          <button
            type="button"
            class="menu-item"
            [class.active]="activeSection() === 'homepage'"
            (click)="activeSection.set('homepage')"
          >
            <span class="menu-icon"><mat-icon>web</mat-icon></span>
            <span class="menu-text">
              <strong>Homepage</strong>
              <small>Hero slider &amp; CTA text</small>
            </span>
            <span class="dirty-dot" *ngIf="homepageDirty()" title="Unsaved changes"></span>
          </button>
        </nav>

        <!-- Right Section Card -->
        <div class="settings-content">
          <div *ngIf="loading()" class="section-card muted">Loading settings...</div>

          <!-- 1. ALLOCATION -->
          <div *ngIf="!loading() && activeSection() === 'allocation'" class="section-card">
            <div class="card-head">
              <div class="card-head-left">
                <div class="head-icon"><mat-icon>event_available</mat-icon></div>
                <div>
                  <h3>Allocation</h3>
                  <p class="card-sub">Control whether students can submit new hostel applications.</p>
                </div>
              </div>
              <span class="status-badge" [class.open]="allocStatus()?.open" [class.closed]="!allocStatus()?.open">
                {{ allocStatus()?.open ? 'Allocation Open' : 'Allocation Closed' }}
              </span>
            </div>

            <div class="card-body">
              <div class="info-grid">
                <div class="info-box">
                  <span class="info-label">Application Deadline</span>
                  <strong class="info-value">
                    {{ allocStatus()?.deadline ? (allocStatus()?.deadline | date:'medium') : 'Not set' }}
                  </strong>
                </div>
                <div class="info-box">
                  <span class="info-label">Countdown</span>
                  <strong class="info-value countdown">{{ countdownText() }}</strong>
                </div>
              </div>
            </div>

            <div class="card-footer">
              <button
                type="button"
                [class]="allocStatus()?.open ? 'btn-danger' : 'btn-primary'"
                (click)="toggleAllocation()"
              >
                {{ allocStatus()?.open ? 'Close Allocation' : 'Open Allocation' }}
              </button>
            </div>
          </div>

          <!-- 2. FEES & DEADLINES -->
          <form
            *ngIf="!loading() && activeSection() === 'fees'"
            [formGroup]="feesForm"
            (ngSubmit)="saveFees()"
            class="section-card"
          >
            <div class="card-head">
              <div class="card-head-left">
                <div class="head-icon"><mat-icon>payments</mat-icon></div>
                <div>
                  <h3>Fees &amp; Deadlines</h3>
                  <p class="card-sub">Configure challan amounts and the payment window after room allocation.</p>
                </div>
              </div>
              <span class="unsaved-chip" *ngIf="feesForm.dirty">Unsaved changes</span>
            </div>

            <div class="card-body">
              <div class="helper-banner">
                Changing a fee affects only challans issued after saving.
              </div>

              <div class="grid-2">
                <div class="field">
                  <label for="processingFee">Processing Fee (Rs.) *</label>
                  <input id="processingFee" type="number" min="1" step="1" formControlName="processingFee" />
                  <span class="field-err" *ngIf="feesForm.get('processingFee')?.invalid && feesForm.get('processingFee')?.touched">
                    Enter a whole number of at least Rs. 1.
                  </span>
                </div>

                <div class="field">
                  <label for="finalAllocationFee">Final Allocation Fee (Rs.) *</label>
                  <input id="finalAllocationFee" type="number" min="1" step="1" formControlName="finalAllocationFee" />
                  <span class="field-err" *ngIf="feesForm.get('finalAllocationFee')?.invalid && feesForm.get('finalAllocationFee')?.touched">
                    Enter a whole number of at least Rs. 1.
                  </span>
                </div>

                <div class="field">
                  <label for="allocationPaymentDeadlineDays">Payment Deadline (Days, 1–30) *</label>
                  <input id="allocationPaymentDeadlineDays" type="number" min="1" max="30" step="1" formControlName="allocationPaymentDeadlineDays" />
                  <span class="field-err" *ngIf="feesForm.get('allocationPaymentDeadlineDays')?.invalid && feesForm.get('allocationPaymentDeadlineDays')?.touched">
                    Must be an integer between 1 and 30 days.
                  </span>
                </div>
              </div>
            </div>

            <div class="card-footer">
              <button type="button" class="btn-outline" [disabled]="!feesForm.dirty || savingFees()" (click)="discardFees()">Discard</button>
              <button type="submit" class="btn-primary" [disabled]="!feesForm.dirty || feesForm.invalid || savingFees()">
                {{ savingFees() ? 'Saving...' : 'Save Fees & Deadlines' }}
              </button>
            </div>
          </form>

          <!-- 3. BANK DETAILS -->
          <form
            *ngIf="!loading() && activeSection() === 'bank'"
            [formGroup]="bankForm"
            (ngSubmit)="saveBank()"
            class="section-card"
          >
            <div class="card-head">
              <div class="card-head-left">
                <div class="head-icon"><mat-icon>account_balance</mat-icon></div>
                <div>
                  <h3>Bank Details</h3>
                  <p class="card-sub">Printed on every generated student challan PDF.</p>
                </div>
              </div>
              <span class="unsaved-chip" *ngIf="bankForm.dirty">Unsaved changes</span>
            </div>

            <div class="card-body">
              <div class="grid-2">
                <div class="field">
                  <label for="bankName">Bank Name *</label>
                  <input id="bankName" type="text" formControlName="bankName" />
                  <span class="field-err" *ngIf="bankForm.get('bankName')?.invalid && bankForm.get('bankName')?.touched">
                    Bank name is required.
                  </span>
                </div>

                <div class="field">
                  <label for="branchName">Branch Name *</label>
                  <input id="branchName" type="text" formControlName="branchName" />
                  <span class="field-err" *ngIf="bankForm.get('branchName')?.invalid && bankForm.get('branchName')?.touched">
                    Branch name is required.
                  </span>
                </div>

                <div class="field">
                  <label for="accountTitle">Account Title *</label>
                  <input id="accountTitle" type="text" formControlName="accountTitle" />
                  <span class="field-err" *ngIf="bankForm.get('accountTitle')?.invalid && bankForm.get('accountTitle')?.touched">
                    Account title is required.
                  </span>
                </div>

                <div class="field">
                  <label for="accountNumberOrIban">Account Number / IBAN *</label>
                  <input id="accountNumberOrIban" type="text" formControlName="accountNumberOrIban" />
                  <span class="field-err" *ngIf="bankForm.get('accountNumberOrIban')?.invalid && bankForm.get('accountNumberOrIban')?.touched">
                    Account number or IBAN is required.
                  </span>
                </div>
              </div>

              <div class="field">
                <label for="paymentInstructions">Payment Instructions</label>
                <textarea id="paymentInstructions" rows="3" formControlName="paymentInstructions" placeholder="e.g. Deposit fee at any HBL branch and upload the stamped slip."></textarea>
              </div>

              <div class="challan-preview">
                <div class="preview-label">Challan Header Preview</div>
                <div class="preview-box">
                  <div class="preview-univ">UNIVERSITY OF SINDH &mdash; DIRECTORATE OF HOSTELS</div>
                  <div class="preview-bank">
                    <strong>{{ bankForm.get('bankName')?.value || 'Bank Name' }}</strong>
                    <span>({{ bankForm.get('branchName')?.value || 'Branch' }})</span>
                  </div>
                  <div class="preview-meta">
                    <span>Account Title: <strong>{{ bankForm.get('accountTitle')?.value || '—' }}</strong></span>
                    <span>A/C / IBAN: <strong>{{ bankForm.get('accountNumberOrIban')?.value || '—' }}</strong></span>
                  </div>
                  <div class="preview-inst" *ngIf="bankForm.get('paymentInstructions')?.value">
                    {{ bankForm.get('paymentInstructions')?.value }}
                  </div>
                </div>
              </div>
            </div>

            <div class="card-footer">
              <button type="button" class="btn-outline" [disabled]="!bankForm.dirty || savingBank()" (click)="discardBank()">Discard</button>
              <button type="submit" class="btn-primary" [disabled]="!bankForm.dirty || bankForm.invalid || savingBank()">
                {{ savingBank() ? 'Saving...' : 'Save Bank Details' }}
              </button>
            </div>
          </form>

          <!-- 4. ACADEMIC SESSION -->
          <form
            *ngIf="!loading() && activeSection() === 'session'"
            [formGroup]="sessionForm"
            (ngSubmit)="askSaveSession()"
            class="section-card"
          >
            <div class="card-head">
              <div class="card-head-left">
                <div class="head-icon"><mat-icon>school</mat-icon></div>
                <div>
                  <h3>Academic Session</h3>
                  <p class="card-sub">Defines the active admission cycle for applications, merit, and challans.</p>
                </div>
              </div>
              <span class="unsaved-chip" *ngIf="sessionForm.dirty">Unsaved changes</span>
            </div>

            <div class="card-body">
              <div class="field" style="max-width: 320px;">
                <label for="academicYear">Academic Year (YYYY-YYYY) *</label>
                <input id="academicYear" type="text" formControlName="academicYear" placeholder="2025-2026" />
                <span class="helper-txt">Format: YYYY-YYYY (e.g. 2026-2027).</span>
                <span class="field-err" *ngIf="sessionForm.get('academicYear')?.invalid && sessionForm.get('academicYear')?.touched">
                  Enter academic year in YYYY-YYYY format.
                </span>
              </div>
            </div>

            <div class="card-footer">
              <button type="button" class="btn-outline" [disabled]="!sessionForm.dirty || savingSession()" (click)="discardSession()">Discard</button>
              <button type="submit" class="btn-primary" [disabled]="!sessionForm.dirty || sessionForm.invalid || savingSession()">
                {{ savingSession() ? 'Saving...' : 'Save Academic Session' }}
              </button>
            </div>
          </form>

          <!-- 5. HOMEPAGE HERO SLIDES -->
          <div *ngIf="!loading() && activeSection() === 'homepage'" class="section-card">
            <div class="card-head">
              <div class="card-head-left">
                <div class="head-icon"><mat-icon>web</mat-icon></div>
                <div>
                  <h3>Homepage</h3>
                  <p class="card-sub">Edit the auto-moving hero headlines, subtexts, button labels, and slide interval.</p>
                </div>
              </div>
              <span class="unsaved-chip" *ngIf="homepageDirty()">Unsaved changes</span>
            </div>

            <div class="card-body">
              <div class="hp-top-bar">
                <div class="field" style="max-width: 220px;">
                  <label for="slideInterval">Slide Interval (3–15 sec)</label>
                  <input
                    id="slideInterval"
                    type="number"
                    min="3"
                    max="15"
                    [ngModel]="slideIntervalSeconds()"
                    (ngModelChange)="onIntervalChange($event)"
                  />
                </div>
                <div class="hp-top-btns">
                  <button type="button" class="btn-outline" (click)="confirmRestoreModal.set(true)">
                    Restore default texts
                  </button>
                  <button
                    type="button"
                    class="btn-outline"
                    [disabled]="slides().length >= 6"
                    (click)="addSlide()"
                  >
                    + Add Slide ({{ slides().length }}/6)
                  </button>
                </div>
              </div>

              <!-- Live Hero Preview -->
              <div class="hero-live-preview" *ngIf="previewSlide() as ps">
                <div class="preview-badge">LIVE HERO PREVIEW (Active Slide #{{ previewIndex() + 1 }})</div>
                <div class="hero-mock">
                  <h4>{{ ps.headline || 'Headline preview...' }}</h4>
                  <p>{{ ps.subtext || 'Subtext preview...' }}</p>
                  <div class="hero-mock-btns">
                    <span class="mock-cta">{{ ps.primaryButtonLabel || 'Apply for Hostel' }}</span>
                    <span class="mock-cta">{{ ps.secondaryButtonLabel || 'Explore Hostels' }}</span>
                  </div>
                </div>
              </div>

              <!-- Draggable Slide Cards -->
              <div cdkDropList (cdkDropListDropped)="dropSlide($event)" class="slides-list">
                <div
                  *ngFor="let s of slides(); let i = index"
                  cdkDrag
                  class="slide-card"
                  (click)="previewIndex.set(i)"
                >
                  <div class="slide-card-head">
                    <span class="drag-handle" cdkDragHandle title="Drag to reorder">
                      <mat-icon>drag_indicator</mat-icon>
                    </span>
                    <strong>Slide #{{ i + 1 }}</strong>
                    <label class="active-toggle">
                      <input
                        type="checkbox"
                        [checked]="s.isActive"
                        (change)="toggleSlideActive(i, $any($event.target).checked)"
                      />
                      Active
                    </label>
                    <button
                      type="button"
                      class="btn-del-slide"
                      [disabled]="slides().length <= 1"
                      (click)="removeSlide(i); $event.stopPropagation()"
                    >
                      Delete
                    </button>
                  </div>

                  <div class="field">
                    <label>Headline ({{ s.headline.length }}/80) *</label>
                    <input
                      type="text"
                      maxlength="80"
                      [ngModel]="s.headline"
                      (ngModelChange)="updateSlideField(i, 'headline', $event)"
                    />
                  </div>

                  <div class="field">
                    <label>Subtext ({{ s.subtext.length }}/220) *</label>
                    <textarea
                      rows="2"
                      maxlength="220"
                      [ngModel]="s.subtext"
                      (ngModelChange)="updateSlideField(i, 'subtext', $event)"
                    ></textarea>
                  </div>

                  <div class="grid-2">
                    <div class="field">
                      <label>Primary Button Label ({{ s.primaryButtonLabel.length }}/30)</label>
                      <input
                        type="text"
                        maxlength="30"
                        [ngModel]="s.primaryButtonLabel"
                        (ngModelChange)="updateSlideField(i, 'primaryButtonLabel', $event)"
                      />
                    </div>
                    <div class="field">
                      <label>Secondary Button Label ({{ s.secondaryButtonLabel.length }}/30)</label>
                      <input
                        type="text"
                        maxlength="30"
                        [ngModel]="s.secondaryButtonLabel"
                        (ngModelChange)="updateSlideField(i, 'secondaryButtonLabel', $event)"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div class="card-footer">
              <button type="button" class="btn-outline" [disabled]="!homepageDirty() || savingHomepage()" (click)="discardHomepage()">Discard</button>
              <button type="button" class="btn-primary" [disabled]="!homepageDirty() || savingHomepage()" (click)="saveHomepage()">
                {{ savingHomepage() ? 'Saving...' : 'Save Homepage' }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Academic Session Change Confirmation Modal -->
      <app-modal-shell
        *ngIf="confirmSessionModal()"
        title="Start a new admission cycle?"
        size="confirm"
        [closeOnBackdrop]="!savingSession()"
        [closeOnEsc]="!savingSession()"
        (closed)="confirmSessionModal.set(false)"
      >
        <p style="margin:0; line-height:1.5; color:#334155;">
          Changing the academic session to <strong>{{ sessionForm.get('academicYear')?.value }}</strong>
          starts a new admission cycle. Existing applications from previous cycles remain archived under their own cycle.
        </p>
        <div modal-footer style="display:flex; gap:10px; justify-content:flex-end;">
          <button type="button" class="btn-outline" [disabled]="savingSession()" (click)="confirmSessionModal.set(false)">Cancel</button>
          <button type="button" class="btn-primary" [disabled]="savingSession()" (click)="confirmSaveSession()">
            {{ savingSession() ? 'Saving...' : 'Confirm Session Change' }}
          </button>
        </div>
      </app-modal-shell>

      <!-- Restore Default Texts Confirmation Modal -->
      <app-modal-shell
        *ngIf="confirmRestoreModal()"
        title="Restore default homepage texts?"
        size="confirm"
        (closed)="confirmRestoreModal.set(false)"
      >
        <p style="margin:0; line-height:1.5; color:#334155;">
          This will replace your current hero slides with the 5 built-in University of Sindh defaults. Click Save Homepage to publish the restored texts.
        </p>
        <div modal-footer style="display:flex; gap:10px; justify-content:flex-end;">
          <button type="button" class="btn-outline" (click)="confirmRestoreModal.set(false)">Cancel</button>
          <button type="button" class="btn-primary" (click)="restoreDefaultSlides()">Restore Defaults</button>
        </div>
      </app-modal-shell>

      <!-- Unsaved Changes Modal -->
      <app-modal-shell
        *ngIf="leaveConfirmModal()"
        title="Discard unsaved changes?"
        size="confirm"
        (closed)="resolveLeave(false)"
      >
        <p style="margin:0; line-height:1.5; color:#334155;">
          You have unsaved changes in Settings. Leaving this page will discard them.
        </p>
        <div modal-footer style="display:flex; gap:10px; justify-content:flex-end;">
          <button type="button" class="btn-outline" (click)="resolveLeave(false)">Stay</button>
          <button type="button" class="btn-danger" (click)="resolveLeave(true)">Discard &amp; Leave</button>
        </div>
      </app-modal-shell>
    </div>
  `,
  styles: [`
    .settings-page { max-width: 1120px; font-family: 'Inter', 'Segoe UI', sans-serif; }
    .page-header h2 { margin: 0; color: #013828; font-size: 1.55rem; font-weight: 800; }
    .subtitle { color: #64748b; font-size: 0.9rem; margin: 0.25rem 0 1.35rem; }

    .settings-layout { display: grid; grid-template-columns: 260px 1fr; gap: 24px; align-items: start; }

    /* Left White Settings Menu */
    .settings-menu {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      box-shadow: 0 4px 14px rgba(15, 23, 42, 0.05);
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 4px;
      position: sticky;
      top: 20px;
    }

    .menu-item {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 11px 12px;
      border: none;
      border-left: 4px solid transparent;
      background: transparent;
      border-radius: 10px;
      cursor: pointer;
      text-align: left;
      transition: background 0.15s ease;
    }

    .menu-item:hover { background: #f8fafc; }
    .menu-item.active {
      background: #f4fbf7;
      border-left-color: #D4AF37;
    }
    .menu-item.active .menu-icon { background: #015C3A; color: #ffffff; }
    .menu-item.active .menu-text strong { color: #015C3A; }

    .menu-icon {
      width: 36px;
      height: 36px;
      border-radius: 9px;
      background: #f1f5f9;
      color: #475569;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .menu-icon mat-icon { font-size: 20px; width: 20px; height: 20px; }
    .menu-text { display: flex; flex-direction: column; min-width: 0; }
    .menu-text strong { font-size: 0.9rem; color: #0f172a; }
    .menu-text small { font-size: 0.75rem; color: #64748b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .dirty-dot { width: 8px; height: 8px; border-radius: 50%; background: #d97706; margin-left: auto; flex-shrink: 0; }

    @media (max-width: 900px) {
      .settings-layout { grid-template-columns: 1fr; }
      .settings-menu {
        position: static;
        flex-direction: row;
        overflow-x: auto;
        white-space: nowrap;
      }
      .menu-item { flex-shrink: 0; border-left: none; border-bottom: 3px solid transparent; }
      .menu-item.active { border-bottom-color: #D4AF37; }
    }

    /* Right Section Card */
    .section-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      box-shadow: 0 4px 14px rgba(15, 23, 42, 0.05);
      overflow: hidden;
    }

    .card-head {
      padding: 20px 24px;
      border-bottom: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      flex-wrap: wrap;
    }

    .card-head-left { display: flex; align-items: flex-start; gap: 12px; }
    .head-icon {
      width: 40px; height: 40px; border-radius: 10px; background: #f4fbf7; color: #015C3A;
      display: flex; align-items: center; justify-content: center; flex-shrink: 0;
    }
    .card-head h3 { margin: 0; color: #013828; font-size: 1.15rem; font-weight: 800; }
    .card-sub { margin: 3px 0 0; color: #64748b; font-size: 0.85rem; }

    .card-body { padding: 24px; display: flex; flex-direction: column; gap: 1.15rem; }
    .card-footer {
      padding: 16px 24px;
      border-top: 1px solid #e2e8f0;
      background: #f8fafc;
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      flex-wrap: wrap;
    }

    .unsaved-chip {
      background: #fef3c7; color: #92400e; border: 1px solid #fde68a;
      border-radius: 999px; padding: 4px 10px; font-size: 0.76rem; font-weight: 700;
    }

    .status-badge { padding: 0.3rem 0.85rem; border-radius: 999px; font-size: 0.8rem; font-weight: 700; }
    .status-badge.open { background: #dcfce7; color: #166534; }
    .status-badge.closed { background: #fee2e2; color: #991b1b; }

    .info-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 1rem; }
    @media (max-width: 600px) { .info-grid { grid-template-columns: 1fr; } }
    .info-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 0.9rem 1rem; display: flex; flex-direction: column; gap: 0.25rem; }
    .info-label { font-size: 0.76rem; font-weight: 700; color: #64748b; text-transform: uppercase; }
    .info-value { font-size: 0.98rem; color: #0f172a; }
    .countdown { color: #015C3A; }

    .helper-banner { background: #fefce8; border: 1px solid #fde047; color: #713f12; border-radius: 8px; padding: 0.65rem 0.9rem; font-size: 0.85rem; font-weight: 600; }
    .grid-2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: 1rem; }
    @media (max-width: 640px) { .grid-2 { grid-template-columns: 1fr; } }
    .field { display: flex; flex-direction: column; gap: 0.35rem; }
    .field label { font-size: 0.84rem; font-weight: 700; color: #334155; }
    .field input, .field textarea { padding: 0.6rem 0.75rem; border: 1.5px solid #cbd5e1; border-radius: 8px; font-size: 0.92rem; font-family: inherit; }
    .field input:focus, .field textarea:focus { outline: none; border-color: #015C3A; }
    .helper-txt { font-size: 0.78rem; color: #64748b; }
    .field-err { font-size: 0.78rem; color: #b91c1c; font-weight: 600; }

    .challan-preview { background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 10px; padding: 0.9rem 1rem; }
    .preview-label { font-size: 0.74rem; font-weight: 800; color: #64748b; text-transform: uppercase; margin-bottom: 0.5rem; }
    .preview-box { background: #fff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 0.85rem 1rem; font-size: 0.84rem; display: flex; flex-direction: column; gap: 0.3rem; }
    .preview-univ { font-weight: 800; color: #013828; font-size: 0.88rem; }
    .preview-bank { display: flex; gap: 0.4rem; color: #0f172a; }
    .preview-meta { display: flex; gap: 1.25rem; flex-wrap: wrap; color: #334155; }
    .preview-inst { color: #475569; font-style: italic; margin-top: 0.15rem; }

    /* Homepage Editor */
    .hp-top-bar { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap; }
    .hp-top-btns { display: flex; gap: 8px; flex-wrap: wrap; }
    .hero-live-preview { border-radius: 12px; overflow: hidden; border: 1px solid #015C3A; }
    .preview-badge { background: #013828; color: #D4AF37; font-size: 0.72rem; font-weight: 800; padding: 6px 12px; letter-spacing: 0.04em; }
    .hero-mock { background: linear-gradient(135deg, #013828, #015C3A); color: #fff; padding: 20px; text-align: center; }
    .hero-mock h4 { margin: 0 0 6px; font-size: 1.25rem; font-weight: 800; }
    .hero-mock p { margin: 0 0 12px; font-size: 0.86rem; color: rgba(255,255,255,0.9); }
    .hero-mock-btns { display: flex; justify-content: center; gap: 10px; flex-wrap: wrap; }
    .mock-cta { background: #D4AF37; color: #013828; padding: 6px 14px; border-radius: 8px; font-size: 0.8rem; font-weight: 700; }

    .slides-list { display: flex; flex-direction: column; gap: 12px; }
    .slide-card { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 12px; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
    .slide-card-head { display: flex; align-items: center; gap: 10px; }
    .drag-handle { cursor: grab; color: #64748b; display: inline-flex; align-items: center; }
    .active-toggle { margin-left: auto; display: flex; align-items: center; gap: 5px; font-size: 0.84rem; font-weight: 600; }
    .btn-del-slide { background: #fee2e2; color: #991b1b; border: none; border-radius: 6px; padding: 4px 10px; font-size: 0.78rem; font-weight: 700; cursor: pointer; }

    .btn-primary { background: #015C3A; color: #fff; border: none; border-radius: 8px; padding: 0.6rem 1.25rem; font-weight: 700; cursor: pointer; font-size: 0.9rem; }
    .btn-danger { background: #c53030; color: #fff; border: none; border-radius: 8px; padding: 0.6rem 1.25rem; font-weight: 700; cursor: pointer; font-size: 0.9rem; }
    .btn-outline { background: #fff; color: #334155; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 0.55rem 1.1rem; font-weight: 700; cursor: pointer; }
    button:disabled { opacity: 0.55; cursor: not-allowed; }
    .muted { padding: 24px; color: #64748b; }
  `],
})
export class AdminSettingsComponent implements OnInit, OnDestroy {
  private admin = inject(AdminService);
  private allocStatusSvc = inject(AllocationStatusService);
  private fb = inject(FormBuilder);
  private toast = inject(ToastService);

  readonly activeSection = signal<SettingsSection>('allocation');
  readonly loading = signal(true);
  readonly savingFees = signal(false);
  readonly savingBank = signal(false);
  readonly savingSession = signal(false);
  readonly savingHomepage = signal(false);
  readonly confirmSessionModal = signal(false);
  readonly confirmRestoreModal = signal(false);
  readonly leaveConfirmModal = signal(false);
  readonly nowMs = signal(Date.now());

  readonly slides = signal<HomeSlideItem[]>([]);
  readonly slideIntervalSeconds = signal<number>(6);
  readonly homepageDirty = signal<boolean>(false);
  readonly previewIndex = signal<number>(0);

  readonly previewSlide = computed(() => {
    const arr = this.slides();
    if (arr.length === 0) return null;
    const idx = Math.min(this.previewIndex(), arr.length - 1);
    return arr[idx];
  });

  readonly allocStatus = this.allocStatusSvc.status;
  private timer: any = null;
  private leaveSubject: Subject<boolean> | null = null;
  private initialAcademicYear = '';
  private initialFees: any = null;
  private initialBank: any = null;
  private initialHomepageJson = '';

  feesForm = this.fb.group({
    processingFee: this.fb.control<number>(100, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)],
    }),
    finalAllocationFee: this.fb.control<number>(12000, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)],
    }),
    allocationPaymentDeadlineDays: this.fb.control<number>(7, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(1), Validators.max(30), Validators.pattern(/^\d+$/)],
    }),
  });

  bankForm = this.fb.group({
    bankName: this.fb.control<string>('', { nonNullable: true, validators: Validators.required }),
    branchName: this.fb.control<string>('', { nonNullable: true, validators: Validators.required }),
    accountTitle: this.fb.control<string>('', { nonNullable: true, validators: Validators.required }),
    accountNumberOrIban: this.fb.control<string>('', { nonNullable: true, validators: Validators.required }),
    paymentInstructions: this.fb.control<string>('', { nonNullable: true }),
  });

  sessionForm = this.fb.group({
    academicYear: this.fb.control<string>('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/^\d{4}-\d{4}$/)],
    }),
  });

  readonly countdownText = computed(() => {
    const dl = this.allocStatus()?.deadline;
    if (!dl) return 'No deadline configured';
    const diff = new Date(dl).getTime() - this.nowMs();
    if (diff <= 0) return 'Deadline passed';
    const d = Math.floor(diff / 86_400_000);
    const h = Math.floor((diff % 86_400_000) / 3_600_000);
    const m = Math.floor((diff % 3_600_000) / 60_000);
    const s = Math.floor((diff % 60_000) / 1000);
    return `${d}d ${h}h ${m}m ${s}s remaining`;
  });

  ngOnInit() {
    this.timer = setInterval(() => this.nowMs.set(Date.now()), 1000);
    this.allocStatusSvc.refresh().subscribe({ error: () => {} });
    this.loadSettings();
    this.loadHomepage();
  }

  ngOnDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  hasUnsavedChanges(): boolean {
    return this.feesForm.dirty || this.bankForm.dirty || this.sessionForm.dirty || this.homepageDirty();
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent) {
    if (this.hasUnsavedChanges()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  canDeactivate(): Observable<boolean> {
    if (!this.hasUnsavedChanges()) return of(true);
    this.leaveSubject = new Subject<boolean>();
    this.leaveConfirmModal.set(true);
    return this.leaveSubject.asObservable();
  }

  resolveLeave(leave: boolean) {
    this.leaveConfirmModal.set(false);
    if (this.leaveSubject) {
      this.leaveSubject.next(leave);
      this.leaveSubject.complete();
      this.leaveSubject = null;
    }
  }

  loadSettings() {
    this.loading.set(true);
    this.admin
      .getSettings()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (data: AdminSettingsDto) => {
          this.initialFees = {
            processingFee: Math.round(data.processingFee ?? 100),
            finalAllocationFee: Math.round(data.finalAllocationFee ?? data.hostelFee ?? 12000),
            allocationPaymentDeadlineDays: data.allocationPaymentDeadlineDays ?? 7,
          };
          this.feesForm.reset(this.initialFees);

          this.initialBank = {
            bankName: data.bankName || '',
            branchName: data.branchName || '',
            accountTitle: data.accountTitle || '',
            accountNumberOrIban: data.accountNumberOrIban || '',
            paymentInstructions: data.paymentInstructions || '',
          };
          this.bankForm.reset(this.initialBank);

          this.initialAcademicYear = data.academicYear || '';
          this.sessionForm.reset({ academicYear: this.initialAcademicYear });
        },
        error: (err) => this.toast.error(err?.error?.message || 'Failed to load settings.'),
      });
  }

  loadHomepage() {
    this.admin.getAdminHomepage().subscribe({
      next: (res) => {
        const mapped: HomeSlideItem[] = (res?.slides || []).map((s: any) => ({
          slideId: s.slideId,
          headline: s.headline || '',
          subtext: s.subtext || '',
          primaryButtonLabel: s.primaryButtonLabel || 'Apply for Hostel',
          secondaryButtonLabel: s.secondaryButtonLabel || 'Explore Hostels',
          isActive: s.isActive !== false,
        }));
        const intervalSec = Number(res?.slideIntervalSeconds ?? 6);
        this.slides.set(mapped);
        this.slideIntervalSeconds.set(intervalSec);
        this.initialHomepageJson = JSON.stringify({ intervalSec, slides: mapped });
        this.homepageDirty.set(false);
      },
      error: () => {},
    });
  }

  private recomputeHomepageDirty() {
    const cur = JSON.stringify({ intervalSec: this.slideIntervalSeconds(), slides: this.slides() });
    this.homepageDirty.set(cur !== this.initialHomepageJson);
  }

  onIntervalChange(val: number) {
    this.slideIntervalSeconds.set(Number(val));
    this.recomputeHomepageDirty();
  }

  dropSlide(event: CdkDragDrop<HomeSlideItem[]>) {
    const copy = [...this.slides()];
    moveItemInArray(copy, event.previousIndex, event.currentIndex);
    this.slides.set(copy);
    this.previewIndex.set(event.currentIndex);
    this.recomputeHomepageDirty();
  }

  addSlide() {
    if (this.slides().length >= 6) return;
    const next = [
      ...this.slides(),
      {
        headline: 'New Hostel Announcement',
        subtext: 'Describe your campus living experience here.',
        primaryButtonLabel: 'Apply for Hostel',
        secondaryButtonLabel: 'Explore Hostels',
        isActive: true,
      },
    ];
    this.slides.set(next);
    this.previewIndex.set(next.length - 1);
    this.recomputeHomepageDirty();
  }

  removeSlide(index: number) {
    const cur = this.slides();
    if (cur.length <= 1) return;
    const next = cur.filter((_, idx) => idx !== index);
    if (!next.some((s) => s.isActive)) {
      this.toast.warning('At least 1 active slide must remain.');
      return;
    }
    this.slides.set(next);
    this.previewIndex.set(0);
    this.recomputeHomepageDirty();
  }

  toggleSlideActive(index: number, checked: boolean) {
    const cur = [...this.slides()];
    cur[index] = { ...cur[index], isActive: checked };
    if (!cur.some((s) => s.isActive)) {
      this.toast.warning('At least 1 active slide must remain.');
      return;
    }
    this.slides.set(cur);
    this.recomputeHomepageDirty();
  }

  updateSlideField(index: number, field: keyof HomeSlideItem, val: string) {
    const cur = [...this.slides()];
    cur[index] = { ...cur[index], [field]: val };
    this.slides.set(cur);
    this.recomputeHomepageDirty();
  }

  restoreDefaultSlides() {
    this.confirmRestoreModal.set(false);
    this.slides.set(DEFAULT_HOME_SLIDES.map((s) => ({ ...s })));
    this.slideIntervalSeconds.set(6);
    this.previewIndex.set(0);
    this.recomputeHomepageDirty();
    this.toast.info('Default texts restored. Click Save Homepage to apply.');
  }

  discardHomepage() {
    if (!this.initialHomepageJson) return;
    const parsed = JSON.parse(this.initialHomepageJson);
    this.slides.set(parsed.slides);
    this.slideIntervalSeconds.set(parsed.intervalSec);
    this.homepageDirty.set(false);
  }

  saveHomepage() {
    this.savingHomepage.set(true);
    this.admin
      .updateAdminHomepage({
        slideIntervalSeconds: this.slideIntervalSeconds(),
        slides: this.slides(),
      })
      .pipe(finalize(() => this.savingHomepage.set(false)))
      .subscribe({
        next: (res) => {
          const mapped: HomeSlideItem[] = (res?.slides || []).map((s: any) => ({
            slideId: s.slideId,
            headline: s.headline || '',
            subtext: s.subtext || '',
            primaryButtonLabel: s.primaryButtonLabel || 'Apply for Hostel',
            secondaryButtonLabel: s.secondaryButtonLabel || 'Explore Hostels',
            isActive: s.isActive !== false,
          }));
          const intervalSec = Number(res?.slideIntervalSeconds ?? 6);
          this.slides.set(mapped);
          this.slideIntervalSeconds.set(intervalSec);
          this.initialHomepageJson = JSON.stringify({ intervalSec, slides: mapped });
          this.homepageDirty.set(false);
          this.toast.success('Homepage slides saved.');
        },
        error: (err) => this.toast.error(err?.error?.message || 'Failed to save homepage slides.'),
      });
  }

  toggleAllocation() {
    const curOpen = Boolean(this.allocStatus()?.open);
    this.allocStatusSvc.openConfirmDialog(!curOpen).subscribe();
  }

  discardFees() {
    if (this.initialFees) this.feesForm.reset(this.initialFees);
  }

  saveFees() {
    if (this.feesForm.invalid || !this.feesForm.dirty) return;
    const raw = this.feesForm.getRawValue();
    this.savingFees.set(true);
    this.admin
      .updateSettings({
        processingFee: Number(raw.processingFee),
        finalAllocationFee: Number(raw.finalAllocationFee),
        hostelFee: Number(raw.finalAllocationFee),
        allocationPaymentDeadlineDays: Number(raw.allocationPaymentDeadlineDays),
      })
      .pipe(finalize(() => this.savingFees.set(false)))
      .subscribe({
        next: (updated) => {
          this.initialFees = {
            processingFee: Number(updated.processingFee),
            finalAllocationFee: Number(updated.finalAllocationFee),
            allocationPaymentDeadlineDays: Number(updated.allocationPaymentDeadlineDays),
          };
          this.feesForm.reset(this.initialFees);
          this.toast.success('Fees & deadlines saved.');
        },
        error: (err) => this.toast.error(err?.error?.message || 'Failed to save fees.'),
      });
  }

  discardBank() {
    if (this.initialBank) this.bankForm.reset(this.initialBank);
  }

  saveBank() {
    if (this.bankForm.invalid || !this.bankForm.dirty) return;
    const raw = this.bankForm.getRawValue();
    this.savingBank.set(true);
    this.admin
      .updateSettings({
        bankName: raw.bankName.trim(),
        branchName: raw.branchName.trim(),
        accountTitle: raw.accountTitle.trim(),
        accountNumberOrIban: raw.accountNumberOrIban.trim(),
        paymentInstructions: raw.paymentInstructions.trim(),
      })
      .pipe(finalize(() => this.savingBank.set(false)))
      .subscribe({
        next: (updated) => {
          this.initialBank = {
            bankName: updated.bankName || '',
            branchName: updated.branchName || '',
            accountTitle: updated.accountTitle || '',
            accountNumberOrIban: updated.accountNumberOrIban || '',
            paymentInstructions: updated.paymentInstructions || '',
          };
          this.bankForm.reset(this.initialBank);
          this.toast.success('Bank details saved.');
        },
        error: (err) => this.toast.error(err?.error?.message || 'Failed to save bank details.'),
      });
  }

  discardSession() {
    this.sessionForm.reset({ academicYear: this.initialAcademicYear });
  }

  askSaveSession() {
    if (this.sessionForm.invalid || !this.sessionForm.dirty) return;
    const nextVal = this.sessionForm.getRawValue().academicYear.trim();
    if (nextVal !== this.initialAcademicYear) {
      this.confirmSessionModal.set(true);
    }
  }

  confirmSaveSession() {
    const nextVal = this.sessionForm.getRawValue().academicYear.trim();
    this.savingSession.set(true);
    this.admin
      .updateSettings({ academicYear: nextVal })
      .pipe(finalize(() => this.savingSession.set(false)))
      .subscribe({
        next: (updated) => {
          this.confirmSessionModal.set(false);
          this.initialAcademicYear = updated.academicYear;
          this.sessionForm.reset({ academicYear: updated.academicYear });
          this.toast.success(`Academic session updated to ${updated.academicYear}.`);
        },
        error: (err) => this.toast.error(err?.error?.message || 'Failed to update academic session.'),
      });
  }
}
