import { Component, Inject, Input, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { finalize } from 'rxjs/operators';
import { AdminService } from '../../../core/admin/admin.service';
import { StudentDetailDto } from '../../../core/models/admin.model';
import { StudentPhotoService } from '../../../core/student-photo.service';
import { StudentAvatarComponent } from '../../../shared/student-avatar/student-avatar.component';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';

@Component({
  selector: 'app-student-details',
  standalone: true,
  imports: [CommonModule, DatePipe, DecimalPipe, MatIconModule, MatButtonModule, StudentAvatarComponent, ModalShellComponent],
  template: `
    <div class="sd-shell">
      <div class="loading-bar" *ngIf="loading()">
        <div class="loading-bar-inner"></div>
      </div>

      <div class="error-banner" *ngIf="!loading() && error()">
        {{ error() }}
      </div>

      <ng-container *ngIf="detail() as d">
        <!-- Header -->
        <div class="sd-header">
          <div class="sd-header__main">
            <app-student-avatar
              [studentId]="d.studentId"
              [name]="d.fullName || d.name"
              [hasPhoto]="d.hasPhoto"
              [photoVersion]="d.photoVersion"
              [size]="84"
              [square]="true"
            ></app-student-avatar>
            <div class="sd-header__info">
              <h2>{{ d.fullName || d.name }}</h2>
              <div class="sd-sub">{{ d.rollNumber }} • {{ d.department || '—' }}</div>
              <div class="sd-badges">
                <span class="badge" [class.badge-green]="d.formStatus === 'Submitted'" [class.badge-amber]="d.formStatus !== 'Submitted'">
                  Form: {{ d.formStatus || 'Not Started' }}
                </span>
                <span class="badge" [class.badge-green]="d.documentsUploaded === d.documentsRequired" [class.badge-amber]="d.documentsUploaded !== d.documentsRequired">
                  Documents: {{ d.documentsUploaded ?? 0 }}/{{ d.documentsRequired ?? 4 }}
                </span>
                <span class="badge badge-info">{{ d.residencyStatus }}</span>
              </div>
            </div>
          </div>
          <button type="button" class="btn-print no-print" (click)="printForm()">
            <mat-icon>print</mat-icon>
            Print SUH-1
          </button>
        </div>

        <!-- Tabs -->
        <div class="sd-tabs no-print">
          <button type="button" [class.active]="activeTab() === 'overview'" (click)="activeTab.set('overview')">Overview</button>
          <button type="button" [class.active]="activeTab() === 'form'" (click)="activeTab.set('form')">Hostel Form (SUH-1)</button>
          <button type="button" [class.active]="activeTab() === 'documents'" (click)="activeTab.set('documents')">Documents</button>
          <button type="button" [class.active]="activeTab() === 'residency'" (click)="activeTab.set('residency')">Hostel &amp; Residency</button>
        </div>

        <!-- TAB 1: OVERVIEW -->
        <div class="sd-body" *ngIf="activeTab() === 'overview'">
          <div class="section-title">Verified University Information</div>
          <div class="grid-2">
            <div class="kv"><span class="k">Full Name</span><span class="v">{{ d.fullName || d.name }}</span></div>
            <div class="kv"><span class="k">Roll Number / Registration</span><span class="v mono">{{ d.rollNumber }}</span></div>
            <div class="kv"><span class="k">CNIC Number</span><span class="v mono">{{ d.cnic }}</span></div>
            <div class="kv"><span class="k">Department</span><span class="v">{{ d.department || '—' }}</span></div>
            <div class="kv"><span class="k">Academic Program</span><span class="v">{{ d.academicProgram || d.program || '—' }}</span></div>
            <div class="kv"><span class="k">Academic Year</span><span class="v">{{ d.academicYear || '—' }}</span></div>
            <div class="kv"><span class="k">Current Semester</span><span class="v">Semester {{ d.currentSemester || d.semester || '—' }}</span></div>
            <div class="kv"><span class="k">Home District</span><span class="v">{{ d.district || '—' }}</span></div>
            <div class="kv"><span class="k">CPN</span><span class="v">{{ d.cpn !== null && d.cpn !== undefined ? (d.cpn | number:'1.2-2') : '—' }}</span></div>
            <div class="kv"><span class="k">Gender</span><span class="v">{{ d.gender || '—' }}</span></div>
            <div class="kv"><span class="k">Admission Category</span><span class="v">{{ d.admissionCategory === 'SelfFinance' ? 'Self Finance' : (d.admissionCategory || 'Merit') }}</span></div>
            <div class="kv"><span class="k">Email</span><span class="v">{{ d.email || '—' }}</span></div>
            <div class="kv"><span class="k">Phone Number</span><span class="v">{{ d.phoneNumber || '—' }}</span></div>
            <div class="kv"><span class="k">Registration Date</span><span class="v">{{ d.registrationDate ? (d.registrationDate | date:'mediumDate') : '—' }}</span></div>
            <div class="kv"><span class="k">Account Status</span><span class="v">{{ d.accountStatus || 'Active' }}</span></div>
          </div>
        </div>

        <!-- TAB 2: HOSTEL FORM (SUH-1) -->
        <div class="sd-body print-target" *ngIf="activeTab() === 'form'">
          <div class="suh-meta-strip">
            <span><strong>Applicant Type:</strong> {{ d.applicantType === 'Fresh' ? 'Fresh Admission' : 'Re-Allotment' }}</span>
            <span><strong>Form Status:</strong> {{ d.formStatus || 'Not Started' }}</span>
            <span *ngIf="d.hostelForm?.submittedAt"><strong>Submitted:</strong> {{ d.hostelForm.submittedAt | date:'medium' }}</span>
          </div>

          <div class="empty-note" *ngIf="!d.hostelForm">
            The student has not saved or submitted Form SUH-1 yet.
          </div>

          <ng-container *ngIf="d.hostelForm as f">
            <div class="section-title">Applicant Particulars</div>
            <div class="grid-2">
              <div class="kv"><span class="k">Academic Year</span><span class="v">{{ d.academicYear || '—' }}</span></div>
              <div class="kv"><span class="k">Class</span><span class="v">{{ d.academicProgram || d.program || '—' }}</span></div>
              <div class="kv"><span class="k">Semester</span><span class="v">Semester {{ d.currentSemester || d.semester || '—' }}</span></div>
              <div class="kv"><span class="k">Name (In Block Letters)</span><span class="v">{{ (d.fullName || d.name).toUpperCase() }}</span></div>
              <div class="kv"><span class="k">Father's Name</span><span class="v">{{ f.fatherName || '—' }}</span></div>
              <div class="kv"><span class="k">Surname</span><span class="v">{{ f.surname || '—' }}</span></div>
              <div class="kv"><span class="k">CNIC No.</span><span class="v mono">{{ d.cnic }}</span></div>
              <div class="kv"><span class="k">Passport No. (if foreigner)</span><span class="v">{{ f.passportNo || '—' }}</span></div>
              <div class="kv"><span class="k">Visa Valid upto</span><span class="v">{{ f.visaValidUpto ? (f.visaValidUpto | date:'mediumDate') : '—' }}</span></div>
              <div class="kv"><span class="k">Date of Birth</span><span class="v">{{ f.dateOfBirth ? (f.dateOfBirth | date:'mediumDate') : '—' }}</span></div>
              <div class="kv"><span class="k">Religion</span><span class="v">{{ f.religion || '—' }}</span></div>
              <div class="kv"><span class="k">Nationality</span><span class="v">{{ f.nationality || '—' }}</span></div>
              <div class="kv"><span class="k">Department / Institute / Centre</span><span class="v">{{ d.department || '—' }}</span></div>
              <div class="kv"><span class="k">Class Roll No.</span><span class="v mono">{{ d.rollNumber }}</span></div>
              <div class="kv"><span class="k">Candidate's Contact No.</span><span class="v">{{ f.candidateContactNo || '—' }}</span></div>
            </div>

            <div class="section-title">Father's / Guardian's Particulars</div>
            <div class="grid-2">
              <div class="kv"><span class="k">Father's / Guardian's Name</span><span class="v">{{ f.guardianName || '—' }}</span></div>
              <div class="kv"><span class="k">Profession</span><span class="v">{{ f.guardianProfession || '—' }}</span></div>
              <div class="kv"><span class="k">NIC No.</span><span class="v mono">{{ f.guardianNicNo || '—' }}</span></div>
              <div class="kv"><span class="k">Mobile No. (Father / Guardian's)</span><span class="v">{{ f.guardianMobileNo || '—' }}</span></div>
              <div class="kv"><span class="k">Telephone Contact No. (Home)</span><span class="v">{{ f.homeTelephoneNo || '—' }}</span></div>
              <div class="kv kv--full"><span class="k">Permanent Address</span><span class="v">{{ f.permanentAddress || '—' }}</span></div>
              <div class="kv kv--full"><span class="k">Postal Address</span><span class="v">{{ f.postalAddress || '—' }}</span></div>
            </div>

            <div class="section-title">Declaration by Applicant</div>
            <div class="decl-strip">
              <span><strong>Accepted:</strong> {{ f.declarationAccepted ? 'Yes' : 'No' }}</span>
              <span *ngIf="f.declarationAcceptedAt"><strong>Date:</strong> {{ f.declarationAcceptedAt | date:'medium' }}</span>
            </div>
          </ng-container>
        </div>

        <!-- TAB 3: DOCUMENTS -->
        <div class="sd-body" *ngIf="activeTab() === 'documents'">
          <div class="docs-grid">
            <div class="doc-card" *ngFor="let doc of d.documents || []" [class.doc-card--missing]="!doc.uploaded">
              <div class="doc-card__head">
                <strong>{{ doc.label }}</strong>
                <span class="doc-status-ok" *ngIf="doc.uploaded">Uploaded</span>
                <span class="doc-status-miss" *ngIf="!doc.uploaded">Not uploaded</span>
              </div>

              <ng-container *ngIf="doc.uploaded">
                <div class="doc-thumb-row">
                  <img
                    *ngIf="docThumbs()[doc.type]"
                    [src]="docThumbs()[doc.type]"
                    [alt]="doc.label"
                    (click)="openLightbox(d.studentId, doc)"
                  />
                  <div class="pdf-badge" *ngIf="doc.mimeType === 'application/pdf'">
                    <mat-icon>picture_as_pdf</mat-icon>
                    PDF
                  </div>
                  <div class="doc-meta">
                    <div class="doc-name">{{ doc.originalName }}</div>
                    <div class="doc-sub">{{ formatBytes(doc.sizeBytes) }} • {{ doc.uploadedAt | date:'mediumDate' }}</div>
                  </div>
                </div>
                <div class="doc-btns">
                  <button type="button" class="btn-doc" (click)="openLightbox(d.studentId, doc)">View full size</button>
                  <button type="button" class="btn-doc btn-doc--outline" (click)="downloadDoc(d.studentId, doc)">Download</button>
                </div>
              </ng-container>
            </div>
          </div>
        </div>

        <!-- TAB 4: HOSTEL & RESIDENCY -->
        <div class="sd-body" *ngIf="activeTab() === 'residency'">
          <div class="section-title">Current Residency</div>
          <div class="grid-2" *ngIf="d.residency as r; else notResidentTpl">
            <div class="kv"><span class="k">Hostel</span><span class="v">{{ r.hostel || '—' }}</span></div>
            <div class="kv"><span class="k">Block</span><span class="v">{{ r.block || '—' }}</span></div>
            <div class="kv"><span class="k">Room</span><span class="v">Room {{ r.room || '—' }}</span></div>
            <div class="kv"><span class="k">Bed</span><span class="v">{{ r.bed || '—' }}</span></div>
            <div class="kv"><span class="k">Check-in Date</span><span class="v">{{ r.checkInDate ? (r.checkInDate | date:'mediumDate') : '—' }}</span></div>
            <div class="kv"><span class="k">Residency Status</span><span class="v">{{ d.residencyStatus }}</span></div>
          </div>
          <ng-template #notResidentTpl>
            <div class="empty-note">Student is not currently allocated a hostel bed ({{ d.residencyStatus }}).</div>
          </ng-template>

          <div class="section-title">Annual Challan Status</div>
          <div class="grid-2" *ngIf="d.annualChallanStatus as ch; else noChallanTpl">
            <div class="kv"><span class="k">Challan Number</span><span class="v mono">{{ ch.challanNumber }}</span></div>
            <div class="kv"><span class="k">Academic Year</span><span class="v">{{ ch.academicYear }}</span></div>
            <div class="kv"><span class="k">Amount</span><span class="v">PKR {{ ch.amount | number:'1.0-0' }}</span></div>
            <div class="kv"><span class="k">Status</span><span class="v">{{ ch.status }}</span></div>
          </div>
          <ng-template #noChallanTpl>
            <div class="empty-note">No annual challan assigned for the current academic year.</div>
          </ng-template>

          <div class="section-title">Past Applications</div>
          <div class="empty-note" *ngIf="!d.applications || d.applications.length === 0">No applications found.</div>
          <div class="apps-list" *ngIf="d.applications && d.applications.length > 0">
            <div class="app-row" *ngFor="let a of d.applications">
              <div>
                <strong>Application #{{ a.applicationId }}</strong>
                <div class="doc-sub" *ngIf="a.preferences.length">Preferences: {{ a.preferences.join(' → ') }}</div>
              </div>
              <div class="app-row__right">
                <span class="badge badge-info">{{ a.status }}</span>
                <span class="doc-sub">{{ a.createdAt | date:'mediumDate' }}</span>
              </div>
            </div>
          </div>
        </div>
      </ng-container>

      <!-- Lightbox -->
      <app-modal-shell
        *ngIf="lightbox() as lb"
        [title]="lb.label"
        subtitle="Document Preview"
        size="detail"
        [hasFooter]="true"
        (closed)="closeLightbox()"
      >
        <div class="lightbox-body">
          <img *ngIf="!lb.isPdf" [src]="lb.url" [alt]="lb.label" />
          <iframe *ngIf="lb.isPdf" [src]="lb.url" title="PDF Viewer"></iframe>
        </div>
        <div modal-footer>
          <button type="button" class="btn-close-modal" (click)="closeLightbox()">Close</button>
        </div>
      </app-modal-shell>
    </div>
  `,
  styles: [`
    .sd-shell { font-family: 'Inter', 'Segoe UI', sans-serif; }
    .loading-bar { width: 100%; height: 3px; background: #e2e8f0; overflow: hidden; }
    .loading-bar-inner { width: 40%; height: 100%; background: linear-gradient(90deg, #015C3A, #D4AF37); animation: loadSlide 1.2s infinite; }
    @keyframes loadSlide { 0% { transform: translateX(-100%); } 100% { transform: translateX(350%); } }
    .error-banner { padding: 1rem; background: #fff5f5; color: #9b2c2c; border-radius: 8px; margin: 1rem; font-weight: 600; }

    .sd-header {
      background: linear-gradient(135deg, #013828 0%, #015C3A 70%, #017A4A 100%);
      color: #ffffff; padding: 1.35rem 1.5rem; border-radius: 12px; display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap;
    }
    .sd-header__main { display: flex; align-items: center; gap: 1.1rem; }
    .sd-header__info h2 { margin: 0; font-size: 1.3rem; font-weight: 700; }
    .sd-sub { font-size: 0.85rem; color: rgba(255,255,255,0.82); margin-top: 0.2rem; }
    .sd-badges { display: flex; gap: 0.45rem; flex-wrap: wrap; margin-top: 0.55rem; }
    .badge { padding: 0.2rem 0.65rem; border-radius: 999px; font-size: 0.74rem; font-weight: 700; background: rgba(255,255,255,0.18); color: #fff; }
    .badge-green { background: #dcfce7; color: #166534; }
    .badge-amber { background: #fef3c7; color: #92400e; }
    .badge-info { background: #ebf8ff; color: #1e40af; }

    .btn-print {
      display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.48rem 0.95rem;
      border-radius: 8px; border: 1px solid rgba(255,255,255,0.4); background: rgba(255,255,255,0.14);
      color: #fff; font-weight: 600; font-size: 0.82rem; cursor: pointer;
    }
    .btn-print mat-icon { font-size: 17px; width: 17px; height: 17px; }

    .sd-tabs { display: flex; border-bottom: 1.5px solid #e2e8f0; background: #f7fafc; padding: 0 1rem; overflow-x: auto; }
    .sd-tabs button {
      padding: 0.75rem 1.05rem; border: none; background: transparent; font-weight: 600; font-size: 0.85rem;
      color: #4a5568; cursor: pointer; border-bottom: 2.5px solid transparent; white-space: nowrap;
    }
    .sd-tabs button.active { color: #015C3A; border-bottom-color: #015C3A; background: #ffffff; }

    .sd-body { padding: 1.25rem 1.5rem; max-height: 58vh; overflow-y: auto; }
    .section-title { font-size: 0.78rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; color: #015C3A; margin: 1rem 0 0.55rem; padding-bottom: 0.3rem; border-bottom: 1.5px solid #e2e8f0; }
    .section-title:first-child { margin-top: 0; }
    .grid-2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.55rem; }
    .kv { background: #f7fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 0.55rem 0.8rem; display: flex; flex-direction: column; gap: 0.15rem; }
    .kv--full { grid-column: 1 / -1; }
    .k { font-size: 0.72rem; font-weight: 600; color: #718096; }
    .v { font-size: 0.85rem; font-weight: 600; color: #1a202c; word-break: break-word; }
    .mono { font-family: monospace; }

    .suh-meta-strip, .decl-strip {
      display: flex; gap: 1.25rem; flex-wrap: wrap; background: #f0faf4; border: 1px solid #b7d8c4;
      border-radius: 8px; padding: 0.65rem 0.9rem; font-size: 0.83rem; color: #013828; margin-bottom: 0.9rem;
    }
    .empty-note { padding: 1rem; text-align: center; background: #f7fafc; border-radius: 8px; color: #718096; font-size: 0.86rem; }

    .docs-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.9rem; }
    .doc-card { border: 1.5px solid #b7d8c4; border-radius: 10px; padding: 0.85rem; background: #f4fbf7; display: flex; flex-direction: column; gap: 0.6rem; }
    .doc-card--missing { border-color: #feb2b2; background: #fff5f5; }
    .doc-card__head { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; font-size: 0.85rem; }
    .doc-status-ok { background: #dcfce7; color: #166534; padding: 0.15rem 0.55rem; border-radius: 999px; font-size: 0.72rem; font-weight: 700; }
    .doc-status-miss { background: #fee2e2; color: #b91c1c; padding: 0.15rem 0.55rem; border-radius: 999px; font-size: 0.72rem; font-weight: 700; }
    .doc-thumb-row { display: flex; align-items: center; gap: 0.7rem; background: #fff; padding: 0.45rem; border-radius: 8px; border: 1px solid #e2e8f0; }
    .doc-thumb-row img { width: 54px; height: 54px; object-fit: cover; border-radius: 6px; cursor: pointer; }
    .pdf-badge { display: inline-flex; align-items: center; gap: 0.25rem; padding: 0.45rem 0.65rem; background: #fee2e2; color: #991b1b; border-radius: 6px; font-weight: 700; font-size: 0.78rem; }
    .doc-meta { min-width: 0; flex: 1; }
    .doc-name { font-size: 0.8rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .doc-sub { font-size: 0.72rem; color: #718096; }
    .doc-btns { display: flex; gap: 0.45rem; }
    .btn-doc { padding: 0.35rem 0.75rem; border-radius: 6px; border: none; background: #015C3A; color: #fff; font-size: 0.76rem; font-weight: 600; cursor: pointer; }
    .btn-doc--outline { background: #fff; color: #015C3A; border: 1px solid #015C3A; }

    .apps-list { display: flex; flex-direction: column; gap: 0.5rem; }
    .app-row { display: flex; justify-content: space-between; align-items: center; gap: 1rem; padding: 0.65rem 0.85rem; background: #f7fafc; border: 1px solid #e2e8f0; border-radius: 8px; }
    .app-row__right { display: flex; flex-direction: column; align-items: flex-end; gap: 0.2rem; }

    .lightbox-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.75); display: flex; align-items: center; justify-content: center; padding: 1.5rem; z-index: 1500; }
    .lightbox-box { background: #fff; border-radius: 12px; width: 100%; max-width: 780px; max-height: 90vh; display: flex; flex-direction: column; overflow: hidden; }
    .lightbox-head { background: #013828; color: #fff; padding: 0.85rem 1.25rem; display: flex; justify-content: space-between; align-items: center; }
    .btn-close-x { background: transparent; border: none; color: #fff; font-size: 1.5rem; cursor: pointer; }
    .lightbox-body { padding: 1rem; text-align: center; overflow: auto; }
    .lightbox-body img { max-width: 100%; max-height: 75vh; border-radius: 8px; }
    .lightbox-body iframe { width: 100%; height: 75vh; border: none; }

    @media print {
      .no-print { display: none !important; }
      .sd-body { max-height: none; overflow: visible; }
    }
    @media (max-width: 640px) {
      .grid-2, .docs-grid { grid-template-columns: 1fr; }
    }
  `],
})
export class StudentDetailsComponent implements OnInit, OnDestroy {
  private admin = inject(AdminService);
  private photoService = inject(StudentPhotoService);

  @Input({ required: true }) studentId!: number;

  detail = signal<StudentDetailDto | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);
  activeTab = signal<'overview' | 'form' | 'documents' | 'residency'>('overview');
  docThumbs = signal<Record<string, string>>({});
  lightbox = signal<{ label: string; url: string; isPdf: boolean } | null>(null);

  private createdUrls: string[] = [];

  ngOnInit(): void {
    if (!this.studentId) return;
    this.loading.set(true);
    this.admin
      .getStudentDetails(this.studentId)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (d) => {
          this.detail.set(d);
          this.loadThumbnails(d);
        },
        error: (err) => this.error.set(err?.error?.message || 'Failed to load student details.'),
      });
  }

  private loadThumbnails(d: StudentDetailDto) {
    for (const doc of d.documents || []) {
      if (!doc.uploaded || doc.mimeType === 'application/pdf') continue;
      const size = doc.type === 'Photo' ? 'thumb' : undefined;
      this.photoService.fetchAdminDocumentBlob(d.studentId, doc.type, doc.version, size).subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          this.createdUrls.push(url);
          this.docThumbs.update((m) => ({ ...m, [doc.type]: url }));
        },
        error: () => {},
      });
    }
  }

  openLightbox(studentId: number, doc: { type: string; label: string; mimeType: string | null; version: number | null }) {
    this.photoService.fetchAdminDocumentBlob(studentId, doc.type, doc.version).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        this.createdUrls.push(url);
        this.lightbox.set({ label: doc.label, url, isPdf: doc.mimeType === 'application/pdf' });
      },
      error: () => {},
    });
  }

  closeLightbox() {
    this.lightbox.set(null);
  }

  downloadDoc(studentId: number, doc: { type: string; originalName: string | null; version: number | null }) {
    this.photoService.fetchAdminDocumentBlob(studentId, doc.type, doc.version).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = doc.originalName || `${doc.type}`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: () => {},
    });
  }

  printForm() {
    this.activeTab.set('form');
    setTimeout(() => window.print(), 100);
  }

  formatBytes(bytes: number | null): string {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  ngOnDestroy(): void {
    for (const u of this.createdUrls) {
      URL.revokeObjectURL(u);
    }
  }
}

/** Modal wrapper around <app-student-details> for reuse across Students, Residents, Applications, Rooms */
@Component({
  selector: 'app-student-details-dialog',
  standalone: true,
  imports: [CommonModule, MatDialogModule, StudentDetailsComponent, ModalShellComponent],
  template: `
    <app-modal-shell
      title="Student Profile"
      subtitle="SUH-1 Form, Verified University Record &amp; Documents"
      size="detail"
      [overlay]="false"
      (closed)="dialogRef.close()"
    >
      <app-student-details [studentId]="data.studentId"></app-student-details>
      <div modal-footer class="no-print">
        <button type="button" class="btn-close-modal" (click)="dialogRef.close()">Close</button>
      </div>
    </app-modal-shell>
  `,
  styles: [`
    .btn-close-modal {
      padding: 0.55rem 1.4rem; border-radius: 8px; border: 1.5px solid #015C3A;
      background: #ffffff; color: #015C3A; font-weight: 700; cursor: pointer;
    }
    .btn-close-modal:hover { background: #015C3A; color: #ffffff; }
    @media print { .no-print { display: none !important; } }
  `],
})
export class StudentDetailsDialogComponent {
  dialogRef = inject(MatDialogRef<StudentDetailsDialogComponent>);
  constructor(@Inject(MAT_DIALOG_DATA) public data: { studentId: number }) {}
}
