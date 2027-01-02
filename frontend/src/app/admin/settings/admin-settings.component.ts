import { Component, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { CdkDragDrop, DragDropModule, moveItemInArray } from '@angular/cdk/drag-drop';
import { MatIconModule } from '@angular/material/icon';
import { Observable, Subject, of } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { AdminService } from '../../core/admin/admin.service';
import { AllocationStatusService } from '../../core/admin/allocation-status.service';
import { AllocationStateService } from '../../core/allocation-state.service';
import { ToastService } from '../../core/toast.service';
import { AdminSettingsDto } from '../../core/models/admin.model';
import { ModalShellComponent } from '../../shared/modal-shell/modal-shell.component';

type SettingsSection = 'allocation' | 'fees' | 'bank' | 'session' | 'news-bar';

interface NewsBarEditItem {
  announcementId?: number;
  text: string;
  link: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
}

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
            [class.active]="activeSection() === 'news-bar'"
            (click)="activeSection.set('news-bar')"
          >
            <span class="menu-icon"><mat-icon>campaign</mat-icon></span>
            <span class="menu-text">
              <strong>News Bar</strong>
              <small>Top ticker notices</small>
            </span>
            <span class="dirty-dot" *ngIf="newsBarDirty()" title="Unsaved changes"></span>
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
              <span class="status-badge" [class.open]="allocationState.accepting()" [class.closed]="!allocationState.accepting()">
                {{ allocationState.accepting() ? 'Allocation Open' : 'Allocation Closed' }}
              </span>
            </div>

            <div class="card-body">
              <div class="info-grid">
                <div class="info-box">
                  <span class="info-label">Application Deadline</span>
                  <strong class="info-value">
                    {{ allocationState.deadline() ? (allocationState.deadline() | date:'medium') : 'Not set' }}
                  </strong>
                </div>
                <div class="info-box" *ngIf="allocationState.accepting() && allocationState.countdownText()">
                  <span class="info-label">Countdown</span>
                  <strong class="info-value countdown">{{ allocationState.countdownText() }} remaining</strong>
                </div>
              </div>
            </div>

            <div class="card-footer">
              <button
                type="button"
                [class]="allocationState.accepting() ? 'btn-danger' : 'btn-primary'"
                (click)="toggleAllocation()"
              >
                {{ allocationState.accepting() ? 'Close Allocation' : 'Open Allocation' }}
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

          <!-- 5. NEWS BAR -->
          <div *ngIf="!loading() && activeSection() === 'news-bar'" class="section-card">
            <div class="card-head">
              <div class="card-head-left">
                <div class="head-icon"><mat-icon>campaign</mat-icon></div>
                <div>
                  <h3>News Bar</h3>
                  <p class="card-sub">Manage the official top announcement ticker on the public website.</p>
                </div>
              </div>
              <span class="unsaved-chip" *ngIf="newsBarDirty()">Unsaved changes</span>
            </div>

            <div class="card-body">
              <div class="hp-top-bar">
                <label class="active-toggle" style="font-size: 0.92rem; font-weight: 700; color: #013828;">
                  <input
                    type="checkbox"
                    [checked]="newsBarEnabled()"
                    (change)="toggleNewsBarEnabled($any($event.target).checked)"
                  />
                  Show News Bar on Public Website
                </label>
                <div class="hp-top-btns" style="display:flex; align-items:center; gap:0.75rem; flex-wrap:wrap;">
                  <label style="display:inline-flex; align-items:center; gap:0.4rem; font-size:0.84rem; font-weight:600; color:#334155;">
                    <span>Scroll Speed:</span>
                    <select
                      [ngModel]="newsBarSpeed()"
                      (ngModelChange)="changeNewsBarSpeed($event)"
                      style="padding:0.35rem 0.55rem; border:1px solid #cbd5e1; border-radius:6px; font-size:0.84rem; background:#fff; color:#013828; font-weight:600;"
                    >
                      <option [ngValue]="30">Slow (30 px/s)</option>
                      <option [ngValue]="45">Normal (45 px/s)</option>
                      <option [ngValue]="70">Fast (70 px/s)</option>
                    </select>
                  </label>
                  <button
                    type="button"
                    class="btn-outline"
                    [disabled]="newsItems().length >= 20"
                    (click)="addNewsItem()"
                  >
                    + Add Item ({{ newsItems().length }}/20)
                  </button>
                </div>
              </div>

              <!-- Live News Bar Preview -->
              <div class="hero-live-preview">
                <div class="preview-badge">LIVE NEWS BAR PREVIEW ({{ newsBarEnabled() ? 'VISIBLE' : 'HIDDEN' }})</div>
                <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:0.55rem 0.85rem;font-size:0.86rem;color:#013828;display:flex;gap:1.5rem;overflow-x:auto;white-space:nowrap;">
                  <ng-container *ngIf="newsBarEnabled() && activePreviewNews().length > 0; else hiddenBarPreview">
                    <span *ngFor="let item of activePreviewNews()">
                      &#128276; {{ item.text }}
                    </span>
                  </ng-container>
                  <ng-template #hiddenBarPreview>
                    <span style="color:#64748b;">News bar is currently hidden (disabled or no active items).</span>
                  </ng-template>
                </div>
              </div>

              <!-- Draggable News Items -->
              <div cdkDropList (cdkDropListDropped)="dropNewsItem($event)" class="slides-list">
                <div
                  *ngFor="let n of newsItems(); let i = index"
                  cdkDrag
                  class="slide-card"
                >
                  <div class="slide-card-head">
                    <span class="drag-handle" cdkDragHandle title="Drag to reorder">
                      <mat-icon>drag_indicator</mat-icon>
                    </span>
                    <strong>Item #{{ i + 1 }}</strong>
                    <label class="active-toggle">
                      <input
                        type="checkbox"
                        [checked]="n.isActive"
                        (change)="toggleNewsActive(i, $any($event.target).checked)"
                      />
                      Active
                    </label>
                    <button
                      type="button"
                      class="btn-del-slide"
                      (click)="removeNewsItem(i)"
                    >
                      Delete
                    </button>
                  </div>

                  <div class="field">
                    <label>Text ({{ n.text.length }}/160) *</label>
                    <input
                      type="text"
                      maxlength="160"
                      [ngModel]="n.text"
                      (ngModelChange)="updateNewsField(i, 'text', $event)"
                      placeholder="Enter official announcement text..."
                    />
                  </div>

                  <div class="grid-3">
                    <div class="field">
                      <label>Optional Link (/path or external URL)</label>
                      <input
                        type="text"
                        maxlength="255"
                        [ngModel]="n.link"
                        (ngModelChange)="updateNewsField(i, 'link', $event)"
                        placeholder="/merit-list or external URL"
                      />
                    </div>
                    <div class="field">
                      <label>Start Date (optional)</label>
                      <input
                        type="date"
                        [ngModel]="n.startDate"
                        (ngModelChange)="updateNewsField(i, 'startDate', $event)"
                      />
                    </div>
                    <div class="field">
                      <label>End Date (optional)</label>
                      <input
                        type="date"
                        [ngModel]="n.endDate"
                        (ngModelChange)="updateNewsField(i, 'endDate', $event)"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div class="card-footer">
              <button type="button" class="btn-outline" [disabled]="!newsBarDirty() || savingNewsBar()" (click)="discardNewsBar()">Discard</button>
              <button type="button" class="btn-primary" [disabled]="!newsBarDirty() || savingNewsBar()" (click)="saveNewsBar()">
                {{ savingNewsBar() ? 'Saving...' : 'Save News Bar' }}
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
    .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1rem; }
    @media (max-width: 640px) { .grid-2, .grid-3 { grid-template-columns: 1fr; } }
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
  readonly allocationState = inject(AllocationStateService);
  private fb = inject(FormBuilder);
  private toast = inject(ToastService);

  readonly activeSection = signal<SettingsSection>('allocation');
  readonly loading = signal(true);
  readonly savingFees = signal(false);
  readonly savingBank = signal(false);
  readonly savingSession = signal(false);
  readonly savingNewsBar = signal(false);
  readonly confirmSessionModal = signal(false);
  readonly leaveConfirmModal = signal(false);

  readonly newsItems = signal<NewsBarEditItem[]>([]);
  readonly newsBarEnabled = signal<boolean>(true);
  readonly newsBarSpeed = signal<number>(45);
  readonly newsBarDirty = signal<boolean>(false);
  readonly activePreviewNews = computed(() => this.newsItems().filter((x) => x.isActive && x.text.trim()));

  readonly allocStatus = this.allocStatusSvc.status;
  private leaveSubject: Subject<boolean> | null = null;
  private initialAcademicYear = '';
  private initialFees: any = null;
  private initialBank: any = null;
  private initialNewsBarJson = '';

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

  ngOnInit() {
    this.allocationState.refresh();
    this.allocStatusSvc.refresh().subscribe({ error: () => {} });
    this.loadSettings();
    this.loadNewsBar();
  }

  ngOnDestroy() {}

  hasUnsavedChanges(): boolean {
    return this.feesForm.dirty || this.bankForm.dirty || this.sessionForm.dirty || this.newsBarDirty();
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

  loadNewsBar() {
    this.admin.getNewsBar().subscribe({
      next: (res) => {
        const mapped: NewsBarEditItem[] = (res?.items || []).map((n: any) => ({
          announcementId: n.announcementId,
          text: n.text || '',
          link: n.link || '',
          startDate: n.startDate || '',
          endDate: n.endDate || '',
          isActive: n.isActive !== false,
        }));
        const enabled = res?.enabled !== false;
        const speed = [30, 45, 70].includes(Number(res?.speed)) ? Number(res.speed) : 45;
        this.newsItems.set(mapped);
        this.newsBarEnabled.set(enabled);
        this.newsBarSpeed.set(speed);
        this.initialNewsBarJson = JSON.stringify({ enabled, speed, items: mapped });
        this.newsBarDirty.set(false);
      },
      error: () => {},
    });
  }

  private recomputeNewsBarDirty() {
    const cur = JSON.stringify({ enabled: this.newsBarEnabled(), speed: this.newsBarSpeed(), items: this.newsItems() });
    this.newsBarDirty.set(cur !== this.initialNewsBarJson);
  }

  toggleNewsBarEnabled(checked: boolean) {
    this.newsBarEnabled.set(checked);
    this.recomputeNewsBarDirty();
  }

  changeNewsBarSpeed(speed: number) {
    const valid = [30, 45, 70].includes(Number(speed)) ? Number(speed) : 45;
    this.newsBarSpeed.set(valid);
    this.recomputeNewsBarDirty();
  }

  dropNewsItem(event: CdkDragDrop<NewsBarEditItem[]>) {
    const copy = [...this.newsItems()];
    moveItemInArray(copy, event.previousIndex, event.currentIndex);
    this.newsItems.set(copy);
    this.recomputeNewsBarDirty();
  }

  addNewsItem() {
    if (this.newsItems().length >= 20) return;
    this.newsItems.set([
      ...this.newsItems(),
      { text: '', link: '', startDate: '', endDate: '', isActive: true },
    ]);
    this.recomputeNewsBarDirty();
  }

  removeNewsItem(index: number) {
    this.newsItems.set(this.newsItems().filter((_, idx) => idx !== index));
    this.recomputeNewsBarDirty();
  }

  toggleNewsActive(index: number, checked: boolean) {
    const cur = [...this.newsItems()];
    cur[index] = { ...cur[index], isActive: checked };
    this.newsItems.set(cur);
    this.recomputeNewsBarDirty();
  }

  updateNewsField(index: number, field: keyof NewsBarEditItem, val: string) {
    const cur = [...this.newsItems()];
    cur[index] = { ...cur[index], [field]: val };
    this.newsItems.set(cur);
    this.recomputeNewsBarDirty();
  }

  discardNewsBar() {
    if (!this.initialNewsBarJson) return;
    const parsed = JSON.parse(this.initialNewsBarJson);
    this.newsItems.set(parsed.items);
    this.newsBarEnabled.set(parsed.enabled);
    this.newsBarSpeed.set(parsed.speed ?? 45);
    this.newsBarDirty.set(false);
  }

  saveNewsBar() {
    this.savingNewsBar.set(true);
    this.admin
      .updateNewsBar({
        enabled: this.newsBarEnabled(),
        speed: this.newsBarSpeed(),
        items: this.newsItems().map((n) => ({
          text: n.text,
          link: n.link.trim() || null,
          startDate: n.startDate || null,
          endDate: n.endDate || null,
          isActive: n.isActive,
        })),
      })
      .pipe(finalize(() => this.savingNewsBar.set(false)))
      .subscribe({
        next: (res) => {
          const mapped: NewsBarEditItem[] = (res?.items || []).map((n: any) => ({
            announcementId: n.announcementId,
            text: n.text || '',
            link: n.link || '',
            startDate: n.startDate || '',
            endDate: n.endDate || '',
            isActive: n.isActive !== false,
          }));
          const enabled = res?.enabled !== false;
          const speed = [30, 45, 70].includes(Number(res?.speed)) ? Number(res.speed) : 45;
          this.newsItems.set(mapped);
          this.newsBarEnabled.set(enabled);
          this.newsBarSpeed.set(speed);
          this.initialNewsBarJson = JSON.stringify({ enabled, speed, items: mapped });
          this.newsBarDirty.set(false);
          this.toast.success('News bar updated.');
        },
        error: (err) => this.toast.error(err?.error?.message || 'Failed to save news bar.'),
      });
  }

  toggleAllocation() {
    const curOpen = Boolean(this.allocationState.accepting());
    this.allocStatusSvc.openConfirmDialog(!curOpen).subscribe((updated) => {
      if (updated) this.allocationState.applyState(updated as any);
    });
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
