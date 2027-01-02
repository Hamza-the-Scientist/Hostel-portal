import { Component, HostListener, OnInit, computed, effect, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators, AbstractControl, ValidationErrors } from '@angular/forms';
import { ToastService } from '../../core/toast.service';
import { finalize } from 'rxjs/operators';
import {
  HostelFormDto,
  StudentDocumentDto,
  StudentDocumentType,
  StudentProfileDto,
  StudentProfileService,
} from '../student-profile.service';
import { StudentPhotoService } from '../../core/student-photo.service';
import { StudentJourneyService } from '../student-journey.service';
import { StudentAvatarComponent } from '../../shared/student-avatar/student-avatar.component';
import { AllocationStateService } from '../../core/allocation-state.service';
import { ModalShellComponent } from '../../shared/modal-shell/modal-shell.component';

function pakMobileValidator(ctrl: AbstractControl): ValidationErrors | null {
  const raw = (ctrl.value || '').toString().trim();
  if (!raw) return null;
  let d = raw.replace(/[\s\-()]/g, '');
  if (d.startsWith('+92')) d = '0' + d.slice(3);
  else if (d.startsWith('0092')) d = '0' + d.slice(4);
  else if (d.startsWith('92') && d.length === 12) d = '0' + d.slice(2);
  return /^03\d{9}$/.test(d) ? null : { pakMobile: true };
}

function cnicValidator(ctrl: AbstractControl): ValidationErrors | null {
  const raw = (ctrl.value || '').toString().trim();
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  return digits.length === 13 ? null : { cnicFormat: true };
}

function pastDateValidator(ctrl: AbstractControl): ValidationErrors | null {
  const raw = (ctrl.value || '').toString().trim();
  if (!raw) return null;
  const d = new Date(raw);
  if (isNaN(d.getTime())) return { pastDate: true };
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return d < today && d.getFullYear() >= 1940 ? null : { pastDate: true };
}

@Component({
  selector: 'app-student-profile',
  standalone: true,
  imports: [CommonModule, DatePipe, ReactiveFormsModule, StudentAvatarComponent, ModalShellComponent],
  templateUrl: './profile.component.html',
  styleUrls: ['./profile.component.css'],
})
export class ProfileComponent implements OnInit {
  private profileService = inject(StudentProfileService);
  private photoService = inject(StudentPhotoService);
  private journeyService = inject(StudentJourneyService);
  readonly allocationState = inject(AllocationStateService);
  private fb = inject(FormBuilder);
  private snack = inject(ToastService);

  readonly isAllocationLocked = computed(() => !this.allocationState.accepting());
  private wasLocked = false;

  constructor() {
    effect(() => {
      const locked = this.isAllocationLocked();
      if (locked) {
        this.wasLocked = true;
        this.form.disable({ emitEvent: false });
      } else if (this.wasLocked) {
        this.wasLocked = false;
        this.form.enable({ emitEvent: false });
        this.loadProfile();
      }
    });
  }

  canUploadDoc(doc: StudentDocumentDto): boolean {
    if (!this.allocationState.accepting()) {
      return (doc as any).reviewStatus === 'Rejected';
    }
    if (this.profile()?.isLocked) {
      return doc.type === 'Photo' || (doc as any).reviewStatus === 'Rejected';
    }
    return true;
  }

  photoCropPreview = signal<{ file: File; dataUrl: string } | null>(null);

  profile = signal<StudentProfileDto | null>(null);
  loading = signal<boolean>(true);
  loadError = signal<string | null>(null);

  savingDraft = signal<boolean>(false);
  submitting = signal<boolean>(false);
  uploadingType = signal<StudentDocumentType | null>(null);

  sameAsPermanent = signal<boolean>(false);
  photoBgWarning = signal<string | null>(null);
  submitMissingList = signal<string[]>([]);
  formErrorBanner = signal<string | null>(null);

  /** Local blob previews for uploaded documents (keyed by document type + version) */
  docPreviews = signal<Record<string, string>>({});
  previewModal = signal<{ label: string; url: string; isPdf: boolean } | null>(null);

  form = this.fb.group({
    fatherName: ['', Validators.required],
    surname: ['', Validators.required],
    passportNo: [''],
    visaValidUpto: [''],
    dateOfBirth: ['', [Validators.required, pastDateValidator]],
    religion: ['', Validators.required],
    nationality: ['Pakistani', Validators.required],
    candidateContactNo: ['', [Validators.required, pakMobileValidator]],
    guardianName: ['', Validators.required],
    guardianProfession: ['', Validators.required],
    guardianNicNo: ['', [Validators.required, cnicValidator]],
    permanentAddress: ['', Validators.required],
    postalAddress: ['', Validators.required],
    homeTelephoneNo: [''],
    guardianMobileNo: ['', [Validators.required, pakMobileValidator]],
    declarationAccepted: [false, Validators.requiredTrue],
  });

  isForeigner = computed(() => {
    const p = this.profile();
    const nat = (this.form.get('nationality')?.value || p?.hostelForm?.nationality || '').trim().toLowerCase();
    return !!nat && nat !== 'pakistani';
  });

  admissionCategory = computed(() => this.profile()?.verifiedInfo?.admissionCategory || 'Merit');
  applicantType = computed(() => this.profile()?.applicantType || 'Fresh');
  documents = computed<StudentDocumentDto[]>(() => this.profile()?.documents || []);
  completeness = computed(() => this.profile()?.completeness || { completed: 0, total: 17, missing: [] });
  isProfileComplete = computed(() => {
    const p = this.profile();
    return !!p && p.hostelForm?.status === 'Submitted' && (p.completeness?.missing?.length ?? 1) === 0;
  });

  scrollToMissingItem(label: string) {
    const idMap: Record<string, string> = {
      "Father's Name": 'fatherName',
      'Surname': 'surname',
      'Date of Birth': 'dateOfBirth',
      'Religion': 'religion',
      'Nationality': 'nationality',
      "Candidate's Contact No.": 'candidateContactNo',
      "Father's / Guardian's Name": 'guardianName',
      "Father's / Guardian's Profession": 'guardianProfession',
      "Father's / Guardian's NIC No.": 'guardianNicNo',
      'Permanent Address': 'permanentAddress',
      'Postal Address': 'postalAddress',
      "Guardian's Mobile No.": 'guardianMobileNo',
      'Passport No. (foreigner)': 'passportNo',
      'Visa Valid upto (foreigner)': 'visaValidUpto',
      'Declaration Accepted': 'declarationBox',
      'Applicant Photograph (white background)': 'docsSection',
      'Applicant CNIC - Front': 'docsSection',
      'Applicant CNIC - Back': 'docsSection',
      'Admission Challan': 'docsSection',
      'Student Identity Card': 'docsSection',
    };
    const targetId = idMap[label] || 'suhFormSection';
    const el = document.getElementById(targetId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        el.focus();
      }
    }
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent) {
    if (this.form.dirty) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  ngOnInit(): void {
    this.loadProfile();
  }

  loadProfile() {
    this.loading.set(true);
    this.loadError.set(null);
    this.profileService
      .getProfile()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (data) => this.applyProfile(data),
        error: (err) => {
          const msg = err?.error?.message || 'Failed to load profile from server.';
          this.loadError.set(msg);
          this.snack.error(msg);
        },
      });
  }

  private applyProfile(data: StudentProfileDto) {
    this.profile.set(data);
    if (data.hostelForm) {
      this.form.patchValue({
        fatherName: data.hostelForm.fatherName || '',
        surname: data.hostelForm.surname || '',
        passportNo: data.hostelForm.passportNo || '',
        visaValidUpto: data.hostelForm.visaValidUpto || '',
        dateOfBirth: data.hostelForm.dateOfBirth || '',
        religion: data.hostelForm.religion || '',
        nationality: data.hostelForm.nationality || 'Pakistani',
        candidateContactNo: data.hostelForm.candidateContactNo || '',
        guardianName: data.hostelForm.guardianName || '',
        guardianProfession: data.hostelForm.guardianProfession || '',
        guardianNicNo: data.hostelForm.guardianNicNo || '',
        permanentAddress: data.hostelForm.permanentAddress || '',
        postalAddress: data.hostelForm.postalAddress || '',
        homeTelephoneNo: data.hostelForm.homeTelephoneNo || '',
        guardianMobileNo: data.hostelForm.guardianMobileNo || '',
        declarationAccepted: !!data.hostelForm.declarationAccepted,
      });
      this.form.markAsPristine();
    }

    if (this.isAllocationLocked()) {
      this.form.disable({ emitEvent: false });
    } else if (data.isLocked) {
      this.form.disable({ emitEvent: false });
      this.form.get('candidateContactNo')?.enable({ emitEvent: false });
      this.form.get('guardianMobileNo')?.enable({ emitEvent: false });
    } else {
      this.form.enable({ emitEvent: false });
    }

    this.photoService.setMyPhoto(Boolean(data.photo?.hasPhoto), data.photo?.photoVersion ?? null);
    this.loadDocumentPreviews(data.documents || []);
  }

  private loadDocumentPreviews(docs: StudentDocumentDto[]) {
    for (const d of docs) {
      if (!d.uploaded || d.mimeType === 'application/pdf') continue;
      const size = d.type === 'Photo' ? 'thumb' : undefined;
      this.photoService.fetchOwnDocumentBlob(d.type, d.version, size).subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          this.docPreviews.update((cur) => ({ ...cur, [d.type]: url }));
        },
        error: () => {},
      });
    }
  }

  toggleSameAsPermanent(event: Event) {
    const checked = (event.target as HTMLInputElement).checked;
    this.sameAsPermanent.set(checked);
    if (checked) {
      const perm = this.form.get('permanentAddress')?.value || '';
      this.form.patchValue({ postalAddress: perm });
      this.form.get('postalAddress')?.markAsDirty();
    }
  }

  onPermanentAddressInput() {
    if (this.sameAsPermanent()) {
      const perm = this.form.get('permanentAddress')?.value || '';
      this.form.patchValue({ postalAddress: perm });
    }
  }

  onPhotoBoxFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      this.snack.error('Profile photo must be a JPG or PNG image.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      this.snack.error('Profile photo must be 2 MB or smaller.');
      return;
    }

    this.checkWhiteBackground(file);
    const reader = new FileReader();
    reader.onload = () => {
      this.photoCropPreview.set({ file, dataUrl: String(reader.result || '') });
    };
    reader.readAsDataURL(file);
  }

  cancelPhotoCrop() {
    this.photoCropPreview.set(null);
  }

  confirmPhotoCropUpload() {
    const crop = this.photoCropPreview();
    if (!crop) return;

    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const sx = Math.floor((img.width - side) / 2);
      const sy = Math.floor((img.height - side) / 2);
      const outSize = Math.min(600, side);
      const canvas = document.createElement('canvas');
      canvas.width = outSize;
      canvas.height = outSize;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, sx, sy, side, side, 0, 0, outSize, outSize);
        const outType = crop.file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        canvas.toBlob(
          (blob) => {
            const finalFile =
              blob && blob.size <= 2 * 1024 * 1024
                ? new File([blob], crop.file.name, { type: outType })
                : crop.file;
            this.uploadPhotoFile(finalFile);
          },
          outType,
          0.9
        );
      } else {
        this.uploadPhotoFile(crop.file);
      }
    };
    img.onerror = () => this.uploadPhotoFile(crop.file);
    img.src = crop.dataUrl;
  }

  private uploadPhotoFile(file: File) {
    this.uploadingType.set('Photo');
    this.formErrorBanner.set(null);
    this.profileService
      .uploadDocument('Photo', file)
      .pipe(finalize(() => this.uploadingType.set(null)))
      .subscribe({
        next: (res) => {
          this.photoCropPreview.set(null);
          this.applyProfile(res.profile);
          this.photoService.bumpMyPhoto(res.profile.photo?.photoVersion);
          this.journeyService.loadJourney().subscribe({ error: () => {} });
          this.snack.success('Profile photo updated successfully');
        },
        error: (err) => {
          const msg = err?.error?.message || 'Failed to upload photo.';
          this.formErrorBanner.set(msg);
          this.snack.error(msg);
        },
      });
  }

  onDocumentSelected(type: StudentDocumentType, event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    const maxBytes = type === 'AdmissionChallan' ? 5 * 1024 * 1024 : 2 * 1024 * 1024;
    if (file.size > maxBytes) {
      const msg = type === 'AdmissionChallan'
        ? 'Admission Challan must be 5 MB or smaller.'
        : `${type} must be 2 MB or smaller.`;
      this.snack.error(msg);
      return;
    }

    if (type === 'Photo') {
      this.checkWhiteBackground(file);
    }

    this.uploadingType.set(type);
    this.formErrorBanner.set(null);
    this.profileService
      .uploadDocument(type, file)
      .pipe(finalize(() => this.uploadingType.set(null)))
      .subscribe({
        next: (res) => {
          this.applyProfile(res.profile);
          if (type === 'Photo') {
            this.photoService.bumpMyPhoto(res.profile.photo?.photoVersion);
          }
          this.journeyService.loadJourney().subscribe({ error: () => {} });
          this.snack.success('Document uploaded successfully');
        },
        error: (err) => {
          const msg = err?.error?.message || 'Failed to upload document.';
          this.formErrorBanner.set(msg);
          this.snack.error(msg);
        },
      });
  }

  /** Non-blocking client-side check of edge pixels for white background hint */
  private checkWhiteBackground(file: File) {
    this.photoBgWarning.set(null);
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const w = 40;
          const h = 40;
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, w, h);
          const data = ctx.getImageData(0, 0, w, h).data;
          let nearWhite = 0;
          let totalEdge = 0;
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              if (x < 3 || x >= w - 3 || y < 3 || y >= h - 3) {
                const idx = (y * w + x) * 4;
                const r = data[idx];
                const g = data[idx + 1];
                const b = data[idx + 2];
                totalEdge++;
                if (r >= 210 && g >= 210 && b >= 210) nearWhite++;
              }
            }
          }
          if (totalEdge > 0 && nearWhite / totalEdge < 0.65) {
            this.photoBgWarning.set(
              'Background does not appear plain white. A plain white background is recommended for your attested photograph.'
            );
          }
        } catch {
          // ignore canvas errors
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  viewDocument(doc: StudentDocumentDto) {
    if (!doc.uploaded) return;
    this.photoService.fetchOwnDocumentBlob(doc.type, doc.version).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        this.previewModal.set({
          label: doc.label,
          url,
          isPdf: doc.mimeType === 'application/pdf',
        });
      },
      error: () => this.snack.error('Unable to open document preview.'),
    });
  }

  closePreviewModal() {
    const cur = this.previewModal();
    if (cur?.url) URL.revokeObjectURL(cur.url);
    this.previewModal.set(null);
  }

  saveDraft() {
    this.formErrorBanner.set(null);
    this.submitMissingList.set([]);
    this.savingDraft.set(true);

    this.profileService
      .saveHostelFormDraft(this.form.value as Partial<HostelFormDto>)
      .pipe(finalize(() => this.savingDraft.set(false)))
      .subscribe({
        next: (updated) => {
          this.applyProfile(updated);
          this.journeyService.loadJourney().subscribe({ error: () => {} });
          this.snack.success('Draft saved successfully');
        },
        error: (err) => {
          const msg = err?.error?.message || 'Failed to save draft.';
          this.formErrorBanner.set(msg);
          this.snack.error(msg);
        },
      });
  }

  submitForm() {
    this.form.markAllAsTouched();
    this.formErrorBanner.set(null);
    this.submitMissingList.set([]);

    // Check foreigner conditional requirements on client
    const nat = (this.form.get('nationality')?.value || '').trim().toLowerCase();
    const clientMissing: string[] = [];
    if (this.form.get('fatherName')?.invalid) clientMissing.push("Father's Name");
    if (this.form.get('surname')?.invalid) clientMissing.push('Surname');
    if (this.form.get('dateOfBirth')?.invalid) clientMissing.push('Date of Birth');
    if (this.form.get('religion')?.invalid) clientMissing.push('Religion');
    if (this.form.get('nationality')?.invalid) clientMissing.push('Nationality');
    if (nat && nat !== 'pakistani') {
      if (!(this.form.get('passportNo')?.value || '').trim()) clientMissing.push('Passport No.');
      if (!(this.form.get('visaValidUpto')?.value || '').trim()) clientMissing.push('Visa Valid upto');
    }
    if (this.form.get('candidateContactNo')?.invalid) clientMissing.push("Candidate's Contact No. (03XXXXXXXXX)");
    if (this.form.get('guardianName')?.invalid) clientMissing.push("Father's / Guardian's Name");
    if (this.form.get('guardianProfession')?.invalid) clientMissing.push("Father's / Guardian's Profession");
    if (this.form.get('guardianNicNo')?.invalid) clientMissing.push("Father's / Guardian's NIC No. (13 digits)");
    if (this.form.get('permanentAddress')?.invalid) clientMissing.push('Permanent Address');
    if (this.form.get('postalAddress')?.invalid) clientMissing.push('Postal Address');
    if (this.form.get('guardianMobileNo')?.invalid) clientMissing.push("Guardian's Mobile No. (03XXXXXXXXX)");
    if (!this.form.get('declarationAccepted')?.value) clientMissing.push('Declaration acceptance');

    for (const d of this.documents()) {
      if (d.required && !d.uploaded) clientMissing.push(d.label);
    }

    if (clientMissing.length > 0) {
      this.submitMissingList.set(clientMissing);
      this.formErrorBanner.set('Please complete all missing required items before submitting.');
      this.snack.error('Form is incomplete. Please review missing items.');
      return;
    }

    this.submitting.set(true);
    this.profileService
      .submitHostelForm(this.form.value as Partial<HostelFormDto>)
      .pipe(finalize(() => this.submitting.set(false)))
      .subscribe({
        next: (updated) => {
          this.applyProfile(updated);
          this.submitMissingList.set([]);
          this.journeyService.loadJourney().subscribe({ error: () => {} });
          this.snack.success('Hostel Application Form (SUH-1) submitted successfully!');
        },
        error: (err) => {
          const msg = err?.error?.message || 'Failed to submit form.';
          const missing = err?.error?.missing;
          if (Array.isArray(missing)) this.submitMissingList.set(missing);
          this.formErrorBanner.set(msg);
          this.snack.error(msg);
        },
      });
  }

  formatBytes(bytes: number | null): string {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
}
