import { Component, inject, Inject, OnInit, signal, computed } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { ReactiveFormsModule, FormsModule, FormControl } from '@angular/forms';
import { MatTableModule } from '@angular/material/table';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialog, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { ToastService } from '../../core/toast.service';
import { finalize } from 'rxjs/operators';
import { AdminService } from '../../core/admin/admin.service';
import { ApplicationDetailDto } from '../../core/models/admin.model';
import {
  ApplicationStatus,
  STORED_STATUS_OPTIONS,
  getStatusMeta,
} from '../../core/models/application-status';
import { StudentAvatarComponent } from '../../shared/student-avatar/student-avatar.component';
import { ModalShellComponent } from '../../shared/modal-shell/modal-shell.component';
import { StudentDetailsDialogComponent } from '../shared/student-details/student-details.component';

interface ApplicationViewDto {
  id: number;
  studentId?: number;
  cnic: string;
  name: string;
  rollNo: string;
  department: string;
  province: string;
  district: string;
  batch: string;
  status: string;
  statusLabel: string;
  hasPhoto?: boolean;
  photoVersion?: number | null;
}

function mapBadgeColorToClass(status: string): string {
  const color = getStatusMeta(status).badgeColor;
  switch (color) {
    case 'yellow':
      return 'badge-warning';
    case 'blue':
      return 'badge-info';
    case 'green':
      return 'badge-success';
    case 'red':
      return 'badge-danger';
    default:
      return 'badge-neutral';
  }
}

@Component({
  selector: 'app-admin-application-detail-dialog',
  standalone: true,
  imports: [CommonModule, DatePipe, FormsModule, MatIconModule, MatButtonModule, MatDialogModule, StudentAvatarComponent, ModalShellComponent],
  template: `
    <app-modal-shell
      [title]="'Application #' + data.id + ' Details'"
      [subtitle]="(detail()?.student?.name || data.name) + ' • ' + (detail()?.student?.rollNumber || data.rollNo)"
      size="detail"
      [overlay]="false"
      (closed)="close()"
    >
      <app-student-avatar
        modal-header-extra
        [studentId]="detail()?.student?.studentId || data.studentId"
        [name]="detail()?.student?.name || data.name"
        [hasPhoto]="data.hasPhoto"
        [photoVersion]="data.photoVersion"
        [size]="46"
      ></app-student-avatar>
      <div class="loading-bar" *ngIf="loading()">
        <div class="loading-bar-inner"></div>
      </div>

      <ng-container *ngIf="detail() as d">
          <!-- Status & Eligibility Strip -->
          <div class="top-strip">
            <div class="strip-item">
              <span class="strip-label">Current Status</span>
              <span class="status-badge" [ngClass]="getBadgeClass(d.status)">{{ getStatusLabel(d.status) }}</span>
            </div>
            <div class="strip-item">
              <span class="strip-label">Processing Fee</span>
              <span class="status-badge"
                [class.badge-success]="d.processingFee.status === 'Verified'"
                [class.badge-warning]="d.processingFee.status === 'Pending' || d.processingFee.status === 'Paid'"
                [class.badge-neutral]="d.processingFee.status === 'Not Paid'">
                {{ d.processingFee.status }} (PKR {{ d.processingFee.amount }})
              </span>
            </div>
            <div class="strip-item">
              <span class="strip-label">Eligibility</span>
              <span class="status-badge"
                [class.badge-success]="d.eligibilityResult === 'Eligible'"
                [class.badge-danger]="d.eligibilityResult === 'Ineligible'"
                [class.badge-neutral]="d.eligibilityResult === 'Pending Review'">
                {{ d.eligibilityResult }}
              </span>
            </div>
          </div>

          <!-- Student Summary -->
          <div class="section-title">Student Summary</div>
          <div class="detail-grid">
            <div class="detail-item"><span class="label">Full Name</span><span class="value">{{ d.student.name }}</span></div>
            <div class="detail-item"><span class="label">CNIC</span><span class="value mono">{{ d.student.cnic }}</span></div>
            <div class="detail-item"><span class="label">Roll Number</span><span class="value">{{ d.student.rollNumber }}</span></div>
            <div class="detail-item"><span class="label">Department / Program</span><span class="value">{{ d.student.department }} ({{ d.student.program }})</span></div>
            <div class="detail-item"><span class="label">Semester / CGPA / CPN</span><span class="value">Sem {{ d.student.semester ?? '—' }} • CGPA {{ d.student.cgpa ?? '—' }} • CPN {{ d.student.cpn !== null && d.student.cpn !== undefined ? (d.student.cpn | number:'1.2-2') : '—' }}</span></div>
            <div class="detail-item"><span class="label">District / Province</span><span class="value">{{ d.student.district }}, {{ d.student.province }}</span></div>
            <div class="detail-item"><span class="label">Contact</span><span class="value">{{ d.student.phoneNumber || '—' }} • {{ d.student.email || '—' }}</span></div>
            <div class="detail-item"><span class="label">Confirmed At</span><span class="value">{{ d.confirmedAt ? (d.confirmedAt | date:'medium') : 'Not yet confirmed' }}</span></div>
          </div>

          <!-- Hostels this student is eligible for -->
          <div class="section-title">Hostels this student is eligible for</div>
          <div class="prefs-list" *ngIf="(d.eligibleHostels?.length || 0) > 0; else noEligHostelsTpl">
            <div class="pref-chip" *ngFor="let eh of d.eligibleHostels">
              <span class="status-badge" [class.badge-success]="eh.eligible" [class.badge-danger]="!eh.eligible">
                {{ eh.eligible ? 'Eligible' : 'Blocked' }}
              </span>
              <strong>{{ eh.hostelName }}</strong>
              <span *ngIf="!eh.eligible" style="color:#991b1b; font-size:0.78rem;">({{ eh.reason }})</span>
            </div>
          </div>
          <ng-template #noEligHostelsTpl>
            <div class="muted-note">No same-gender hostels found.</div>
          </ng-template>

          <!-- Document Review (UnderProcess / DocumentRejected) -->
          <ng-container *ngIf="d.documents && d.documents.length > 0">
            <div class="section-title">Submitted Documents</div>
            <div class="doc-review-list">
              <div class="doc-review-row" *ngFor="let doc of d.documents">
                <div>
                  <strong>{{ doc.type }}</strong>
                  <span class="doc-file-sub">{{ doc.originalName }}</span>
                  <div class="doc-note" *ngIf="doc.reviewNote">Note: {{ doc.reviewNote }}</div>
                </div>
                <div class="doc-review-right">
                  <span class="status-badge"
                    [class.badge-success]="doc.reviewStatus === 'Accepted'"
                    [class.badge-danger]="doc.reviewStatus === 'Rejected'"
                    [class.badge-neutral]="doc.reviewStatus === 'Pending'">
                    {{ doc.reviewStatus }}
                  </span>
                  <ng-container *ngIf="canReviewDocs(d)">
                    <button type="button" class="btn-doc-accept" [disabled]="acting()" (click)="reviewDoc(doc.type, 'Accepted')">Accept</button>
                    <button type="button" class="btn-doc-reject" [disabled]="acting()" (click)="promptDocReject(doc.type)">Reject</button>
                  </ng-container>
                </div>
              </div>
            </div>

            <div class="reason-panel" *ngIf="rejectDocType() as dt">
              <div class="reason-panel__title">Reject Document "{{ dt }}" — Reason Required</div>
              <textarea rows="2" [(ngModel)]="docRejectReason" placeholder="Enter reason for document rejection..."></textarea>
              <div class="reason-panel__btns">
                <button type="button" class="btn-cancel-sm" (click)="rejectDocType.set(null)" [disabled]="acting()">Cancel</button>
                <button type="button" class="btn-confirm-sm" (click)="confirmDocReject()" [disabled]="acting() || !docRejectReason.trim()">
                  {{ acting() ? 'Rejecting...' : 'Confirm Reject Document' }}
                </button>
              </div>
            </div>
          </ng-container>

          <!-- Admin Actions -->
          <div class="section-title">Admin Actions</div>
          <div class="actions-box">
            <div class="action-buttons">
              <button
                type="button"
                class="btn-act btn-verify"
                *ngIf="canVerifyFee(d)"
                [disabled]="acting()"
                (click)="verifyFee()"
              >
                <mat-icon>verified</mat-icon>
                {{ acting() ? 'Working...' : 'Verify Processing Fee' }}
              </button>

              <button
                type="button"
                class="btn-act btn-eligible"
                *ngIf="canMoveToUnderProcess(d)"
                [disabled]="acting()"
                (click)="setStatus(AppStatus.UnderProcess, 'Moved to Under Process by Admin.')"
              >
                <mat-icon>check_circle</mat-icon>
                Move to Under Process
              </button>

              <button
                type="button"
                class="btn-act btn-ineligible"
                *ngIf="canWaitlist(d)"
                [disabled]="acting()"
                (click)="openReasonPrompt(AppStatus.Waitlisted, 'Waitlist Application')"
              >
                <mat-icon>hourglass_empty</mat-icon>
                Move to Waitlist
              </button>

              <button
                type="button"
                class="btn-act btn-reject"
                *ngIf="canRejectDocs(d)"
                [disabled]="acting()"
                (click)="openReasonPrompt(AppStatus.DocumentRejected, 'Reject Documents')"
              >
                <mat-icon>block</mat-icon>
                Document Rejected
              </button>

              <button
                type="button"
                class="btn-act btn-reject"
                *ngIf="canExpire(d)"
                [disabled]="acting()"
                (click)="openReasonPrompt(AppStatus.AllocationExpired, 'Mark Allocation Expired')"
              >
                <mat-icon>event_busy</mat-icon>
                Expire Application
              </button>

              <button
                type="button"
                class="btn-act btn-eligible"
                *ngIf="d.status === AppStatus.AllocationExpired || d.status === AppStatus.RoomAllocatedFeePending"
                [disabled]="acting()"
                (click)="showExtendPanel.set(true)"
              >
                <mat-icon>schedule</mat-icon>
                Extend Deadline
              </button>

              <button
                type="button"
                class="btn-act btn-eligible"
                *ngIf="(d.status === AppStatus.UnderProcess || d.status === AppStatus.Waitlisted) && d.processingFee?.status === 'Verified'"
                [disabled]="acting()"
                (click)="openAssignRoomPanel()"
              >
                <mat-icon>meeting_room</mat-icon>
                Assign Room
              </button>

              <button
                type="button"
                class="btn-act btn-ineligible"
                *ngIf="$any(d).allocation?.canRemoveAssignment"
                [disabled]="acting()"
                (click)="showRemoveAssignPanel.set(true)"
              >
                <mat-icon>link_off</mat-icon>
                Remove Assignment
              </button>

              <button
                type="button"
                class="btn-act btn-ineligible"
                *ngIf="d.status === AppStatus.AllocationExpired"
                [disabled]="acting()"
                (click)="showRequeuePanel.set(true)"
              >
                <mat-icon>replay</mat-icon>
                Re-queue to Waitlist
              </button>
            </div>

            <!-- Assign Room Manually Panel -->
            <div class="reason-panel" *ngIf="showAssignRoomPanel()">
              <div class="reason-panel__title">Assign Room Manually</div>
              <div *ngIf="assignOptionsLoading()" style="font-size:0.84rem; color:#64748b; padding:6px 0;">Loading available hostels &amp; rooms...</div>
              <ng-container *ngIf="!assignOptionsLoading() && assignOptions() as opts">
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:8px;">
                  <div>
                    <label style="display:block; font-size:0.78rem; font-weight:700; color:#334155;">Hostel ({{ opts.gender }})</label>
                    <select [ngModel]="selHostelId()" (ngModelChange)="onAssignHostelChange($event)" style="width:100%; padding:6px; border:1px solid #cbd5e0; border-radius:6px;">
                      <option [ngValue]="null">-- Select hostel --</option>
                      <option *ngFor="let h of opts.hostels" [ngValue]="h.hostelId">
                        {{ h.name }} {{ h.eligible ? '' : '(Not Eligible)' }}
                      </option>
                    </select>
                  </div>
                  <div>
                    <label style="display:block; font-size:0.78rem; font-weight:700; color:#334155;">Block</label>
                    <select [ngModel]="selBlockId()" (ngModelChange)="onAssignBlockChange($event)" [disabled]="!selectedAssignHostel()?.eligible" style="width:100%; padding:6px; border:1px solid #cbd5e0; border-radius:6px;">
                      <option [ngValue]="null">-- Select block --</option>
                      <option *ngFor="let b of selectedAssignHostel()?.blocks || []" [ngValue]="b.blockId">{{ b.blockName }}</option>
                    </select>
                  </div>
                  <div>
                    <label style="display:block; font-size:0.78rem; font-weight:700; color:#334155;">Room</label>
                    <select [ngModel]="selRoomId()" (ngModelChange)="onAssignRoomChange($event)" [disabled]="!selBlockId()" style="width:100%; padding:6px; border:1px solid #cbd5e0; border-radius:6px;">
                      <option [ngValue]="null">-- Select room --</option>
                      <option *ngFor="let rm of selectedAssignBlock()?.rooms || []" [ngValue]="rm.roomId">
                        Room {{ rm.roomNumber }} ({{ rm.vacantBeds }} vacant)
                      </option>
                    </select>
                  </div>
                  <div>
                    <label style="display:block; font-size:0.78rem; font-weight:700; color:#334155;">Bed</label>
                    <select [ngModel]="selBedId()" (ngModelChange)="selBedId.set($event)" [disabled]="!selRoomId()" style="width:100%; padding:6px; border:1px solid #cbd5e0; border-radius:6px;">
                      <option [ngValue]="null">-- Select bed --</option>
                      <option *ngFor="let bd of selectedAssignRoom()?.beds || []" [ngValue]="bd.bedId">{{ bd.bedLabel }}</option>
                    </select>
                  </div>
                </div>

                <div *ngIf="selectedAssignHostel() as sh" style="margin-bottom:8px;">
                  <div *ngIf="!sh.eligible" style="background:#fef2f2; border:1px solid #fecaca; color:#991b1b; padding:7px 10px; border-radius:6px; font-size:0.82rem; font-weight:600;">
                    Not Eligible: {{ sh.reasons[0] || 'Ineligible for this hostel' }}
                  </div>
                  <div *ngIf="sh.eligible" style="background:#f0fdf4; border:1px solid #bbf7d0; color:#166534; padding:5px 10px; border-radius:6px; font-size:0.8rem; font-weight:600;">
                    Eligible for {{ sh.name }}
                  </div>
                </div>

                <textarea rows="2" [(ngModel)]="assignReason" placeholder="Reason for manual room assignment (required)..."></textarea>
                <div *ngIf="selBedId()" style="font-size:0.82rem; color:#013828; font-weight:600; margin-bottom:6px;">
                  Confirm: Assign {{ selectedAssignHostel()?.name }} &bull; {{ selectedAssignBlock()?.blockName }} &bull; Room {{ selectedAssignRoom()?.roomNumber }} &bull; {{ selectedAssignBedLabel() }}
                </div>
                <div class="reason-panel__btns">
                  <button type="button" class="btn-cancel-sm" (click)="showAssignRoomPanel.set(false)" [disabled]="acting()">Cancel</button>
                  <button
                    type="button"
                    class="btn-confirm-sm"
                    style="background:#015C3A;"
                    (click)="confirmManualAssign()"
                    [disabled]="acting() || !selBedId() || !assignReason.trim() || !selectedAssignHostel()?.eligible"
                  >
                    {{ acting() ? 'Assigning...' : 'Confirm Assignment' }}
                  </button>
                </div>
              </ng-container>
            </div>

            <!-- Remove Assignment Panel -->
            <div class="reason-panel" *ngIf="showRemoveAssignPanel()">
              <div class="reason-panel__title">Remove Room Assignment</div>
              <textarea rows="2" [(ngModel)]="removeAssignReason" placeholder="Reason for removing assignment (optional)..."></textarea>
              <div class="reason-panel__btns">
                <button type="button" class="btn-cancel-sm" (click)="showRemoveAssignPanel.set(false)" [disabled]="acting()">Cancel</button>
                <button type="button" class="btn-confirm-sm" (click)="confirmRemoveAssignment()" [disabled]="acting()">
                  {{ acting() ? 'Removing...' : 'Confirm Remove' }}
                </button>
              </div>
            </div>

            <div class="reason-panel" *ngIf="showExtendPanel()">
              <div class="reason-panel__title">Extend Payment Deadline</div>
              <div style="display:flex; gap:0.5rem; margin-bottom:0.45rem;">
                <input type="number" min="1" [(ngModel)]="extendDays" placeholder="Days" style="width:90px; padding:0.4rem; border:1px solid #cbd5e0; border-radius:6px;" />
                <input type="text" [(ngModel)]="extendReason" placeholder="Reason for extension..." style="flex:1; padding:0.4rem; border:1px solid #cbd5e0; border-radius:6px;" />
              </div>
              <div class="reason-panel__btns">
                <button type="button" class="btn-cancel-sm" (click)="showExtendPanel.set(false)" [disabled]="acting()">Cancel</button>
                <button type="button" class="btn-confirm-sm" style="background:#015C3A;" (click)="confirmExtend()" [disabled]="acting() || !extendReason.trim()">
                  Confirm Extension
                </button>
              </div>
            </div>

            <div class="reason-panel" *ngIf="showRequeuePanel()">
              <div class="reason-panel__title">Re-queue Expired Application to Waitlist</div>
              <textarea rows="2" [(ngModel)]="requeueReason" placeholder="Reason for re-queueing..."></textarea>
              <div class="reason-panel__btns">
                <button type="button" class="btn-cancel-sm" (click)="showRequeuePanel.set(false)" [disabled]="acting()">Cancel</button>
                <button type="button" class="btn-confirm-sm" (click)="confirmRequeue()" [disabled]="acting() || !requeueReason.trim()">
                  Confirm Re-queue
                </button>
              </div>
            </div>

            <!-- Inline Reason / Confirmation Panel -->
            <div class="reason-panel" *ngIf="pendingAction() as pa">
              <div class="reason-panel__title">
                Confirm "{{ pa.label }}" — Reason Required
              </div>
              <textarea
                rows="2"
                [(ngModel)]="actionReason"
                placeholder="Enter reason for this decision..."
              ></textarea>
              <div class="reason-panel__btns">
                <button type="button" class="btn-cancel-sm" (click)="pendingAction.set(null)" [disabled]="acting()">Cancel</button>
                <button type="button" class="btn-confirm-sm" (click)="confirmReasonAction()" [disabled]="acting()">
                  {{ acting() ? 'Submitting...' : ('Confirm ' + pa.label) }}
                </button>
              </div>
            </div>

            <!-- Admin Remarks -->
            <div class="remark-row">
              <input
                type="text"
                [(ngModel)]="remarkText"
                placeholder="Add an admin remark..."
                (keyup.enter)="saveRemark()"
              />
              <button
                type="button"
                class="btn-remark"
                [disabled]="acting() || !remarkText.trim()"
                (click)="saveRemark()"
              >
                Save Remark
              </button>
            </div>

            <pre class="remarks-box" *ngIf="d.adminRemarks">{{ d.adminRemarks }}</pre>
          </div>

          <!-- Status History Timeline -->
          <div class="section-title">Status History</div>
          <div class="timeline" *ngIf="d.history && d.history.length > 0; else noHistTpl">
            <div class="timeline-item" *ngFor="let h of d.history">
              <div class="timeline-dot"></div>
              <div class="timeline-content">
                <div class="timeline-head">
                  <strong>{{ h.oldStatus ? (getStatusLabel(h.oldStatus) + ' → ') : '' }}{{ getStatusLabel(h.newStatus) }}</strong>
                  <span class="timeline-date">{{ h.createdAt | date:'medium' }}</span>
                </div>
                <div class="timeline-meta">By {{ h.adminName }}</div>
                <div class="timeline-reason" *ngIf="h.reason">{{ h.reason }}</div>
              </div>
            </div>
          </div>
          <ng-template #noHistTpl>
            <div class="muted-note">No status transitions recorded yet.</div>
          </ng-template>
        </ng-container>

      <div modal-footer style="display:flex; width:100%; justify-content:space-between; align-items:center; gap:10px;">
        <button
          type="button"
          class="btn-close"
          *ngIf="detail()?.student?.studentId || data.studentId"
          (click)="openFullProfile()"
        >
          Full Student Details
        </button>
        <button class="btn-close" style="margin-left:auto;" (click)="close()">Close</button>
      </div>
    </app-modal-shell>
  `,
  styles: [`
    .app-dialog { font-family: 'Inter', 'Segoe UI', sans-serif; }
    .dialog-header {
      background: linear-gradient(135deg, #013828 0%, #015C3A 60%, #017A4A 100%);
      padding: 1.75rem 1.5rem 1.15rem; margin: -24px 0 0; border-radius: 4px 4px 0 0; text-align: center;
    }
    .dialog-header h2 { margin: 0; color: #FFFFFF; font-size: 1.2rem; font-weight: 700; }
    .header-subtitle { margin: 0.25rem 0 0; color: rgba(255, 255, 255, 0.8); font-size: 0.82rem; }
    .dialog-body { padding: 1.25rem 1.4rem 0.75rem; max-height: 68vh; overflow-y: auto; }
    .loading-bar { width: 100%; height: 3px; background: #e2e8f0; border-radius: 2px; overflow: hidden; margin-bottom: 1rem; }
    .loading-bar-inner { width: 40%; height: 100%; background: linear-gradient(90deg, #015C3A, #D4AF37); animation: loadSlide 1.2s ease-in-out infinite; }
    @keyframes loadSlide { 0% { transform: translateX(-100%); } 100% { transform: translateX(350%); } }
    .top-strip {
      display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.65rem;
      background: #f7fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 0.75rem; margin-bottom: 1rem;
    }
    .strip-item { display: flex; flex-direction: column; gap: 0.25rem; align-items: flex-start; }
    .strip-label { font-size: 0.72rem; font-weight: 600; color: #718096; text-transform: uppercase; }
    .section-title {
      font-size: 0.78rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px;
      color: #015C3A; margin: 1rem 0 0.5rem; padding-bottom: 0.3rem; border-bottom: 1.5px solid #e2e8f0;
    }
    .detail-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.45rem; }
    .detail-item {
      display: flex; flex-direction: column; gap: 0.15rem;
      padding: 0.5rem 0.75rem; background: #f7fafc; border-radius: 8px; border: 1px solid #e2e8f0;
    }
    .label { font-weight: 600; color: #718096; font-size: 0.75rem; }
    .value { color: #1a202c; font-weight: 600; font-size: 0.84rem; word-break: break-word; }
    .mono { font-family: monospace; }
    .prefs-list { display: flex; flex-wrap: wrap; gap: 0.5rem; }
    .pref-chip {
      display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.35rem 0.75rem;
      background: #f0faf4; border: 1px solid #b7d8c4; border-radius: 999px; font-size: 0.82rem; font-weight: 600; color: #013828;
    }
    .pref-order { background: #015C3A; color: #D4AF37; padding: 0.1rem 0.45rem; border-radius: 999px; font-size: 0.72rem; }
    .actions-box { background: #f7fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 0.85rem; }
    .action-buttons { display: flex; flex-wrap: wrap; gap: 0.5rem; }
    .btn-act {
      display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.48rem 0.9rem;
      border-radius: 8px; border: none; font-size: 0.82rem; font-weight: 600; cursor: pointer; color: #fff;
    }
    .btn-act mat-icon { font-size: 16px; width: 16px; height: 16px; }
    .btn-act:disabled { opacity: 0.6; cursor: not-allowed; }
    .btn-verify { background: #015C3A; }
    .btn-eligible { background: #15803d; }
    .btn-ineligible { background: #b45309; }
    .btn-reject { background: #c53030; }
    .reason-panel { margin-top: 0.75rem; padding: 0.75rem; background: #fff; border: 1.5px solid #cbd5e0; border-radius: 8px; }
    .reason-panel__title { font-size: 0.84rem; font-weight: 700; color: #9b2c2c; margin-bottom: 0.4rem; }
    .reason-panel textarea { width: 100%; padding: 0.5rem; border: 1px solid #cbd5e0; border-radius: 6px; font-family: inherit; box-sizing: border-box; }
    .reason-panel__btns { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 0.5rem; }
    .btn-cancel-sm { padding: 0.4rem 0.85rem; border: 1px solid #cbd5e0; border-radius: 6px; background: #fff; cursor: pointer; font-weight: 600; }
    .btn-confirm-sm { padding: 0.4rem 0.9rem; border: none; border-radius: 6px; background: #c53030; color: #fff; cursor: pointer; font-weight: 600; }
    .remark-row { display: flex; gap: 0.5rem; margin-top: 0.75rem; }
    .remark-row input { flex: 1; padding: 0.48rem 0.75rem; border: 1px solid #cbd5e0; border-radius: 8px; font-size: 0.85rem; }
    .btn-remark { padding: 0.48rem 0.95rem; border: 1.5px solid #015C3A; border-radius: 8px; background: #fff; color: #015C3A; font-weight: 700; cursor: pointer; }
    .btn-remark:hover:not(:disabled) { background: #015C3A; color: #fff; }
    .btn-remark:disabled { opacity: 0.5; cursor: not-allowed; }
    .remarks-box { margin: 0.65rem 0 0; padding: 0.65rem; background: #fff; border: 1px solid #e2e8f0; border-radius: 6px; font-size: 0.8rem; white-space: pre-wrap; font-family: inherit; color: #2d3748; }
    .timeline { display: flex; flex-direction: column; gap: 0.55rem; }
    .timeline-item { display: flex; gap: 0.65rem; align-items: flex-start; padding: 0.55rem 0.75rem; background: #f7fafc; border-radius: 8px; border: 1px solid #e2e8f0; }
    .timeline-dot { width: 10px; height: 10px; border-radius: 50%; background: #015C3A; margin-top: 0.35rem; flex-shrink: 0; }
    .timeline-content { flex: 1; }
    .timeline-head { display: flex; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap; font-size: 0.84rem; color: #013828; }
    .timeline-date { font-size: 0.75rem; color: #718096; }
    .timeline-meta { font-size: 0.76rem; color: #4a5568; margin-top: 0.1rem; }
    .timeline-reason { font-size: 0.82rem; color: #1a202c; margin-top: 0.25rem; }
    .muted-note { color: #718096; font-size: 0.84rem; }
    .dialog-footer { display: flex; justify-content: flex-end; padding: 0.9rem 1.4rem 0.25rem; border-top: 1px solid #e2e8f0; margin-top: 0.25rem; margin-bottom: 0.5rem; }
    .btn-close {
      padding: 0.55rem 1.35rem; font-size: 0.88rem; font-weight: 600;
      border: 1.5px solid #015C3A; border-radius: 8px; background: #ffffff; color: #015C3A; cursor: pointer;
    }
    .btn-close:hover { background: #015C3A; color: #ffffff; }
    .status-badge { display: inline-block; padding: 0.22rem 0.7rem; border-radius: 20px; font-size: 0.76rem; font-weight: 600; white-space: nowrap; }
    .badge-neutral { background: #edf2f7; color: #4a5568; }
    .badge-info { background: #ebf8ff; color: #2b6cb0; }
    .badge-warning { background: #fef3c7; color: #b45309; }
    .badge-success { background: #e6ffed; color: #22543d; }
    .badge-danger { background: #fff5f5; color: #c53030; }
    .doc-review-list { display: flex; flex-direction: column; gap: 0.45rem; }
    .doc-review-row { display: flex; justify-content: space-between; align-items: center; gap: 0.6rem; padding: 0.55rem 0.75rem; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; flex-wrap: wrap; }
    .doc-file-sub { margin-left: 0.4rem; font-size: 0.78rem; color: #64748b; }
    .doc-note { font-size: 0.78rem; color: #9b2c2c; margin-top: 0.15rem; }
    .doc-review-right { display: flex; align-items: center; gap: 0.4rem; }
    .btn-doc-accept { border: none; background: #15803d; color: #fff; padding: 0.28rem 0.6rem; border-radius: 6px; font-size: 0.76rem; font-weight: 700; cursor: pointer; }
    .btn-doc-reject { border: none; background: #c53030; color: #fff; padding: 0.28rem 0.6rem; border-radius: 6px; font-size: 0.76rem; font-weight: 700; cursor: pointer; }
  `]
})
export class AdminApplicationDetailDialogComponent implements OnInit {
  private admin = inject(AdminService);
  private snack = inject(ToastService);
  private dialog = inject(MatDialog);
  private dialogRef = inject(MatDialogRef<AdminApplicationDetailDialogComponent>);

  readonly AppStatus = ApplicationStatus;
  detail = signal<ApplicationDetailDto | null>(null);
  loading = signal(false);
  acting = signal(false);
  pendingAction = signal<{ target: ApplicationStatus; label: string } | null>(null);
  rejectDocType = signal<string | null>(null);
  docRejectReason = '';
  showExtendPanel = signal(false);
  extendDays = 3;
  extendReason = '';
  showRequeuePanel = signal(false);
  requeueReason = '';
  showAssignRoomPanel = signal(false);
  assignOptionsLoading = signal(false);
  assignOptions = signal<any | null>(null);
  selHostelId = signal<number | null>(null);
  selBlockId = signal<number | null>(null);
  selRoomId = signal<number | null>(null);
  selBedId = signal<number | null>(null);
  assignReason = '';
  showRemoveAssignPanel = signal(false);
  removeAssignReason = '';
  actionReason = '';
  remarkText = '';
  private changed = false;

  constructor(@Inject(MAT_DIALOG_DATA) public data: ApplicationViewDto) { }

  ngOnInit() {
    this.loadDetails();
  }

  loadDetails() {
    this.loading.set(true);
    this.admin.getApplicationDetails(this.data.id)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (d) => this.detail.set(d),
        error: (err) => this.snack.error(err?.error?.message || 'Failed to load application details')
      });
  }

  private isTerminal(d: ApplicationDetailDto): boolean {
    return d.status === ApplicationStatus.ResidentActive || d.status === ApplicationStatus.AllocationExpired;
  }

  canVerifyFee(d: ApplicationDetailDto): boolean {
    return (
      !this.isTerminal(d) &&
      d.processingFee.status !== 'Verified' &&
      (d.status === ApplicationStatus.DetailsConfirmed ||
        d.status === ApplicationStatus.ProcessingFeePending ||
        d.status === ApplicationStatus.PaymentVerificationPending)
    );
  }

  canMoveToUnderProcess(d: ApplicationDetailDto): boolean {
    return (
      d.status === ApplicationStatus.DetailsConfirmed ||
      d.status === ApplicationStatus.DocumentRejected ||
      d.status === ApplicationStatus.Waitlisted
    );
  }

  canWaitlist(d: ApplicationDetailDto): boolean {
    return d.status === ApplicationStatus.UnderProcess;
  }

  canRejectDocs(d: ApplicationDetailDto): boolean {
    return (
      d.status === ApplicationStatus.DetailsConfirmed ||
      d.status === ApplicationStatus.PaymentVerificationPending ||
      d.status === ApplicationStatus.UnderProcess
    );
  }

  canReviewDocs(d: ApplicationDetailDto): boolean {
    return (
      d.status === ApplicationStatus.UnderProcess ||
      d.status === ApplicationStatus.DocumentRejected
    );
  }

  reviewDoc(docType: string, decision: 'Accepted' | 'Rejected', reason?: string) {
    this.acting.set(true);
    this.admin
      .reviewApplicationDocument(this.data.id, docType, decision, reason)
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: (updated) => {
          this.detail.set(updated);
          this.rejectDocType.set(null);
          this.docRejectReason = '';
          this.changed = true;
          this.snack.success(`Document ${docType} ${decision.toLowerCase()}.`);
        },
        error: (err) => this.snack.error(err?.error?.message || 'Failed to review document'),
      });
  }

  promptDocReject(docType: string) {
    this.docRejectReason = '';
    this.rejectDocType.set(docType);
  }

  confirmDocReject() {
    const dt = this.rejectDocType();
    if (!dt || !this.docRejectReason.trim()) return;
    this.reviewDoc(dt, 'Rejected', this.docRejectReason.trim());
  }

  confirmExtend() {
    if (!this.extendReason.trim()) return;
    this.acting.set(true);
    this.admin
      .extendAllocationDeadline(this.data.id, Number(this.extendDays || 3), this.extendReason.trim())
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: () => {
          this.showExtendPanel.set(false);
          this.extendReason = '';
          this.changed = true;
          this.snack.success('Deadline extended.');
          this.loadDetails();
        },
        error: (err) => this.snack.error(err?.error?.message || 'Failed to extend deadline'),
      });
  }

  confirmRequeue() {
    if (!this.requeueReason.trim()) return;
    this.acting.set(true);
    this.admin
      .requeueExpiredToWaitlist(this.data.id, this.requeueReason.trim())
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: () => {
          this.showRequeuePanel.set(false);
          this.requeueReason = '';
          this.changed = true;
          this.snack.success('Application re-queued to waitlist.');
          this.loadDetails();
        },
        error: (err) => this.snack.error(err?.error?.message || 'Failed to re-queue application'),
      });
  }

  openAssignRoomPanel() {
    this.showAssignRoomPanel.set(true);
    this.selHostelId.set(null);
    this.selBlockId.set(null);
    this.selRoomId.set(null);
    this.selBedId.set(null);
    this.assignReason = '';
    this.assignOptionsLoading.set(true);
    this.admin
      .getAssignRoomOptions(this.data.id)
      .pipe(finalize(() => this.assignOptionsLoading.set(false)))
      .subscribe({
        next: (res) => this.assignOptions.set(res),
        error: (err) => this.snack.error(err?.error?.message || 'Failed to load room options.'),
      });
  }

  selectedAssignHostel(): any {
    const id = this.selHostelId();
    return (this.assignOptions()?.hostels || []).find((h: any) => h.hostelId === id) || null;
  }

  selectedAssignBlock(): any {
    const id = this.selBlockId();
    return (this.selectedAssignHostel()?.blocks || []).find((b: any) => b.blockId === id) || null;
  }

  selectedAssignRoom(): any {
    const id = this.selRoomId();
    return (this.selectedAssignBlock()?.rooms || []).find((r: any) => r.roomId === id) || null;
  }

  selectedAssignBedLabel(): string {
    const id = this.selBedId();
    return (this.selectedAssignRoom()?.beds || []).find((b: any) => b.bedId === id)?.bedLabel || '';
  }

  onAssignHostelChange(val: number | null) {
    this.selHostelId.set(val);
    this.selBlockId.set(null);
    this.selRoomId.set(null);
    this.selBedId.set(null);
  }

  onAssignBlockChange(val: number | null) {
    this.selBlockId.set(val);
    this.selRoomId.set(null);
    this.selBedId.set(null);
  }

  onAssignRoomChange(val: number | null) {
    this.selRoomId.set(val);
    this.selBedId.set(null);
  }

  confirmManualAssign() {
    const bedId = this.selBedId();
    if (!bedId || !this.assignReason.trim()) return;
    this.acting.set(true);
    this.admin
      .assignRoomManually(this.data.id, { bedId, reason: this.assignReason.trim() })
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: (res) => {
          this.showAssignRoomPanel.set(false);
          this.changed = true;
          this.snack.success(res?.message || 'Room assigned manually.');
          this.loadDetails();
        },
        error: (err) => this.snack.error(err?.error?.message || 'Failed to assign room.'),
      });
  }

  confirmRemoveAssignment() {
    this.acting.set(true);
    this.admin
      .removeManualAssignment(this.data.id, this.removeAssignReason.trim())
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: (res) => {
          this.showRemoveAssignPanel.set(false);
          this.removeAssignReason = '';
          this.changed = true;
          this.snack.success(res?.message || 'Assignment removed.');
          this.loadDetails();
        },
        error: (err) => this.snack.error(err?.error?.message || 'Failed to remove assignment.'),
      });
  }

  canExpire(d: ApplicationDetailDto): boolean {
    return (
      d.status === ApplicationStatus.UnderProcess ||
      d.status === ApplicationStatus.Waitlisted ||
      d.status === ApplicationStatus.DocumentRejected ||
      d.status === ApplicationStatus.RoomAllocatedFeePending ||
      d.status === ApplicationStatus.FinalFeeVerificationPending
    );
  }

  verifyFee() {
    this.acting.set(true);
    this.admin.verifyApplicationFee(this.data.id)
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: (updated) => {
          this.detail.set(updated);
          this.changed = true;
          this.snack.success('Processing fee verified & moved to Under Process');
        },
        error: (err) => this.snack.error(err?.error?.message || 'Failed to verify fee')
      });
  }

  openReasonPrompt(target: ApplicationStatus, label: string) {
    this.actionReason = '';
    this.pendingAction.set({ target, label });
  }

  confirmReasonAction() {
    const pa = this.pendingAction();
    if (!pa) return;
    if (!this.actionReason.trim()) {
      this.snack.error('Please enter a reason.');
      return;
    }
    this.setStatus(pa.target, this.actionReason.trim());
  }

  setStatus(status: ApplicationStatus, reason?: string) {
    this.acting.set(true);
    this.admin.updateApplicationStatus(this.data.id, status, reason)
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: (updated) => {
          this.detail.set(updated);
          this.pendingAction.set(null);
          this.actionReason = '';
          this.changed = true;
          this.snack.success(`Application updated to ${getStatusMeta(status).label}`);
        },
        error: (err) => this.snack.error(err?.error?.message || 'Failed to update status')
      });
  }

  saveRemark() {
    const text = this.remarkText.trim();
    if (!text) return;
    this.acting.set(true);
    this.admin.addApplicationRemark(this.data.id, text)
      .pipe(finalize(() => this.acting.set(false)))
      .subscribe({
        next: (updated) => {
          this.detail.set(updated);
          this.remarkText = '';
          this.changed = true;
          this.snack.success('Remark added');
        },
        error: (err) => this.snack.error(err?.error?.message || 'Failed to add remark')
      });
  }

  close() {
    this.dialogRef.close(this.changed);
  }

  openFullProfile() {
    const sid = this.detail()?.student?.studentId || this.data.studentId;
    if (!sid) return;
    this.dialog.open(StudentDetailsDialogComponent, {
      width: 'min(920px, 94vw)',
      maxHeight: '90vh',
      panelClass: 'sd-shell-dialog',
      data: { studentId: sid },
    });
  }

  getStatusLabel(status: string): string {
    return getStatusMeta(status).label;
  }

  getBadgeClass(status: string): string {
    return mapBadgeColorToClass(status);
  }
}

@Component({
  selector: 'app-admin-application-view',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatTableModule, MatIconModule, MatButtonModule, MatDialogModule, StudentAvatarComponent],
  template: `
    <div class="hostel-page">
      <div class="page-header">
        <div>
          <h2 class="page-title">Applications</h2>
          <p class="page-subtitle">Manage and process student hostel applications</p>
        </div>
      </div>

      <div class="controls-container">
        <div class="search-box">
          <mat-icon class="search-icon">search</mat-icon>
          <input type="text" [formControl]="searchControl" placeholder="Search by CNIC, Name, Roll No or Department..." />
        </div>
        <div class="filter-box">
          <select [formControl]="statusControl" class="status-select">
            <option value="All Statuses">All Statuses</option>
            <option value="pending">Pending (All Active)</option>
            <option *ngFor="let opt of statusOptions" [value]="opt.key">{{ opt.label }}</option>
          </select>
        </div>
      </div>

      <div class="table-wrapper">
        <table mat-table [dataSource]="filteredApplications()" class="hostel-table">
          <ng-container matColumnDef="cnic">
            <th mat-header-cell *matHeaderCellDef>Student CNIC</th>
            <td mat-cell *matCellDef="let app">
              <span class="cnic-text">{{ app.cnic }}</span>
            </td>
          </ng-container>

          <ng-container matColumnDef="name">
            <th mat-header-cell *matHeaderCellDef>Name</th>
            <td mat-cell *matCellDef="let app">
              <div class="hostel-name-cell">
                <app-student-avatar
                  [studentId]="app.studentId"
                  [name]="app.name"
                  [hasPhoto]="app.hasPhoto"
                  [photoVersion]="app.photoVersion"
                  [size]="32"
                ></app-student-avatar>
                <span>{{ app.name }}</span>
              </div>
            </td>
          </ng-container>

          <ng-container matColumnDef="rollNo">
            <th mat-header-cell *matHeaderCellDef>Roll No</th>
            <td mat-cell *matCellDef="let app">{{ app.rollNo }}</td>
          </ng-container>

          <ng-container matColumnDef="department">
            <th mat-header-cell *matHeaderCellDef>Department</th>
            <td mat-cell *matCellDef="let app">{{ app.department }}</td>
          </ng-container>

          <ng-container matColumnDef="status">
            <th mat-header-cell *matHeaderCellDef>Status</th>
            <td mat-cell *matCellDef="let app">
              <span class="status-badge" [ngClass]="getBadgeClass(app.status)">
                {{ app.statusLabel }}
              </span>
            </td>
          </ng-container>

          <ng-container matColumnDef="actions">
            <th mat-header-cell *matHeaderCellDef>Actions</th>
            <td mat-cell *matCellDef="let app">
              <button class="action-btn view-btn" title="View & Process" (click)="viewApplication(app)">
                <mat-icon>visibility</mat-icon>
              </button>
            </td>
          </ng-container>

          <tr mat-header-row *matHeaderRowDef="displayed"></tr>
          <tr mat-row *matRowDef="let row; columns: displayed;" class="data-row"></tr>
        </table>

        <div class="empty-state" *ngIf="filteredApplications().length === 0">
          <mat-icon class="empty-icon">search_off</mat-icon>
          <h3>No Applications Found</h3>
          <p>Try adjusting your search or filter to find what you're looking for.</p>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .hostel-page { font-family: 'Inter', 'Segoe UI', sans-serif; }
    .page-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 1.5rem; }
    .page-title { margin: 0; color: #013828; font-size: 1.5rem; font-weight: 700; }
    .page-subtitle { margin: 0.25rem 0 0; color: #013828; font-size: 0.88rem; }
    .controls-container { display: flex; gap: 1rem; margin-bottom: 1.5rem; align-items: center; flex-wrap: wrap; }
    .search-box { flex: 1; min-width: 300px; position: relative; display: flex; align-items: center; }
    .search-icon { position: absolute; left: 12px; color: #718096; font-size: 20px; width: 20px; height: 20px; }
    .search-box input {
      width: 100%; padding: 0.6rem 1rem 0.6rem 2.5rem; border: 1px solid #e2e8f0; border-radius: 8px;
      font-size: 0.9rem; font-family: inherit; color: #2d3748; background: #fff; transition: all 0.2s;
    }
    .search-box input:focus { outline: none; border-color: #015C3A; box-shadow: 0 0 0 3px rgba(1, 92, 58, 0.1); }
    .filter-box { min-width: 240px; }
    .status-select {
      width: 100%; padding: 0.6rem 2rem 0.6rem 1rem; border: 1px solid #e2e8f0; border-radius: 8px;
      font-size: 0.9rem; font-family: inherit; color: #2d3748; background: #fff; cursor: pointer;
    }
    .status-select:focus { outline: none; border-color: #015C3A; box-shadow: 0 0 0 3px rgba(1, 92, 58, 0.1); }
    .empty-state { text-align: center; padding: 3rem 1rem; background: #f7fafc; border-top: 1px solid #e2e8f0; }
    .empty-icon { font-size: 48px; width: 48px; height: 48px; color: #a0aec0; margin-bottom: 0.5rem; }
    .empty-state h3 { margin: 0.5rem 0 0.25rem; color: #2d3748; font-weight: 600; }
    .empty-state p { margin: 0; color: #718096; font-size: 0.9rem; }
    .table-wrapper { border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 1px 3px rgba(0,0,0,0.06); background: #fff; }
    .hostel-table { width: 100%; }
    :host ::ng-deep .mat-mdc-header-row { background: linear-gradient(135deg, #013828, #015C3A) !important; }
    :host ::ng-deep .mat-mdc-header-cell { color: #ddd22eff !important; font-weight: 700 !important; font-size: 0.85rem !important; border-bottom: 2px solid #b7d8c4 !important; }
    :host ::ng-deep .mat-mdc-cell { font-size: 0.88rem; color: #2d3748; padding-top: 0.6rem; padding-bottom: 0.6rem; }
    :host ::ng-deep .data-row:hover { background: #f0faf4 !important; }
    .hostel-name-cell { display: flex; align-items: center; gap: 0.6rem; }
    .cnic-text { font-family: monospace; color: #4a5568; background: #f1f5f9; padding: 0.2rem 0.4rem; border-radius: 4px; font-size: 0.85rem; }
    .status-badge { display: inline-block; padding: 0.25rem 0.75rem; border-radius: 20px; font-size: 0.78rem; font-weight: 600; white-space: nowrap; }
    .badge-neutral { background: #edf2f7; color: #4a5568; }
    .badge-info { background: #ebf8ff; color: #2b6cb0; }
    .badge-warning { background: #fef3c7; color: #b45309; }
    .badge-success { background: #e6ffed; color: #22543d; }
    .badge-danger { background: #fff5f5; color: #c53030; }
    .action-btn { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 8px; border: none; cursor: pointer; transition: all 0.2s ease; }
    .action-btn mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .view-btn { background: #ebf8ff; color: #2b6cb0; }
    .view-btn:hover { background: #bee3f8; color: #2c5282; }
  `]
})
export class AdminApplicationViewComponent implements OnInit {
  private admin = inject(AdminService);
  private dialog = inject(MatDialog);
  private route = inject(ActivatedRoute);

  readonly statusOptions = STORED_STATUS_OPTIONS;
  searchControl = new FormControl('');
  statusControl = new FormControl('All Statuses');

  searchQuery = signal('');
  statusQuery = signal('All Statuses');

  allApplications = signal<ApplicationViewDto[]>([]);
  displayed = ['cnic', 'name', 'rollNo', 'department', 'status', 'actions'];

  ngOnInit() {
    this.route.queryParams.subscribe(params => {
      const st = (params['status'] || '').trim();
      const targetStatus = st.toLowerCase() === 'pending' ? 'pending' : (st || 'All Statuses');
      this.statusControl.setValue(targetStatus, { emitEvent: false });
      this.statusQuery.set(targetStatus);
    });

    this.loadApplications();

    this.searchControl.valueChanges.subscribe(val => {
      this.searchQuery.set(val || '');
    });
    this.statusControl.valueChanges.subscribe(val => {
      this.statusQuery.set(val || 'All Statuses');
    });
  }

  loadApplications() {
    this.admin.getApplications().subscribe({
      next: (data) => {
        if (data && data.length > 0) {
          const mapped: ApplicationViewDto[] = data.map((app: any) => ({
            id: app.id || app.applicationId,
            studentId: app.studentId,
            cnic: app.cnic || 'N/A',
            name: app.name || 'Student',
            rollNo: app.rollNo || app.rollNumber || 'N/A',
            department: app.department || 'N/A',
            province: app.province || 'Sindh',
            district: app.district || 'N/A',
            batch: app.batch || '2021',
            status: app.status || ApplicationStatus.PendingConfirmation,
            statusLabel: app.statusLabel || getStatusMeta(app.status).label,
            hasPhoto: app.hasPhoto,
            photoVersion: app.photoVersion,
          }));
          this.allApplications.set(mapped);
        } else {
          this.allApplications.set([]);
        }
      },
      error: () => this.allApplications.set([])
    });
  }

  filteredApplications = computed(() => {
    let list = this.allApplications();
    const search = this.searchQuery().toLowerCase().trim();
    const status = this.statusQuery();

    if (status === 'pending') {
      list = list.filter(
        (app) =>
          app.status !== ApplicationStatus.ResidentActive &&
          app.status !== ApplicationStatus.AllocationExpired
      );
    } else if (status !== 'All Statuses') {
      list = list.filter(app => app.status === status);
    }

    if (search) {
      list = list.filter(app =>
        app.cnic.toLowerCase().includes(search) ||
        app.name.toLowerCase().includes(search) ||
        app.rollNo.toLowerCase().includes(search) ||
        app.department.toLowerCase().includes(search)
      );
    }

    return list;
  });

  getBadgeClass(status: string): string {
    return mapBadgeColorToClass(status);
  }

  viewApplication(app: ApplicationViewDto) {
    const ref = this.dialog.open(AdminApplicationDetailDialogComponent, {
      data: app,
      width: 'min(920px, 94vw)',
      maxHeight: '90vh',
      panelClass: 'sd-shell-dialog',
    });
    ref.afterClosed().subscribe(() => {
      this.loadApplications();
    });
  }
}
