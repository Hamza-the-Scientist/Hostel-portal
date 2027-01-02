// student/room-change/room-change.component.ts
import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs/operators';
import {
  ResidencyService,
  StudentResidencyDto,
  RoomChangeRequestDto,
  RoomChangeOptionBlock,
  RoomChangeOptionRoom,
} from '../residency.service';

@Component({
  selector: 'app-room-change',
  standalone: true,
  imports: [RouterLink, FormsModule],
  templateUrl: './room-change.component.html',
  styleUrl: './room-change.component.css',
})
export class RoomChangeComponent implements OnInit {
  private residencyService = inject(ResidencyService);
  private router = inject(Router);

  // Residency state
  readonly residency = signal<StudentResidencyDto | null>(null);
  readonly isResident = signal(false);

  // Request history
  readonly requests = signal<RoomChangeRequestDto[]>([]);
  readonly requestsLoading = signal(true);

  // Room change options
  readonly optionBlocks = signal<RoomChangeOptionBlock[]>([]);
  readonly optionsLoading = signal(false);
  readonly selectedBlockId = signal<number | null>(null);
  readonly selectedRoomId = signal<number | null>(null);
  readonly availableRoomsForBlock = computed<RoomChangeOptionRoom[]>(() => {
    const bId = this.selectedBlockId();
    if (!bId) return [];
    const block = this.optionBlocks().find((b) => b.blockId === Number(bId));
    return block ? block.rooms : [];
  });

  // Form state
  form = { reason: '', additionalDetails: '' };
  readonly reasonError = signal<string | null>(null);
  readonly submitting = signal(false);
  readonly submitError = signal<string | null>(null);
  readonly submitSuccess = signal(false);

  // File upload state
  readonly selectedFile = signal<File | null>(null);
  readonly filePreviewUrl = signal<string | null>(null);
  readonly fileError = signal<string | null>(null);

  private readonly allowedExtensions = ['.jpg', '.jpeg', '.png', '.pdf', '.doc', '.docx'];
  private readonly maxFileSizeBytes = 5 * 1024 * 1024; // 5 MB

  ngOnInit(): void {
    // Load residency status first to gate the page
    this.residencyService.getResidencyStatus().subscribe({
      next: (r) => {
        this.residency.set(r);
        this.isResident.set(r.isExistingResident);
        if (!r.isExistingResident) {
          // Guard: redirect non-residents to dashboard
          this.router.navigate(['/student/dashboard']);
        } else {
          this.loadOptions();
          this.loadRequests();
        }
      },
      error: () => this.router.navigate(['/student/dashboard']),
    });
  }

  private loadOptions(): void {
    this.optionsLoading.set(true);
    this.residencyService
      .getRoomChangeOptions()
      .pipe(finalize(() => this.optionsLoading.set(false)))
      .subscribe({
        next: (opts) => this.optionBlocks.set(opts?.blocks || []),
        error: () => this.optionBlocks.set([]),
      });
  }

  onBlockChange(val: number | null): void {
    this.selectedBlockId.set(val ? Number(val) : null);
    this.selectedRoomId.set(null);
  }

  onRoomChange(val: number | null): void {
    this.selectedRoomId.set(val ? Number(val) : null);
  }

  private loadRequests(): void {
    this.requestsLoading.set(true);
    this.residencyService.getRoomChangeRequests().subscribe({
      next: (reqs) => {
        this.requests.set(reqs);
        this.requestsLoading.set(false);
      },
      error: () => this.requestsLoading.set(false),
    });
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.fileError.set(null);
    this.filePreviewUrl.set(null);

    if (!file) { this.selectedFile.set(null); return; }

    // Validate extension
    const ext = '.' + file.name.split('.').pop()?.toLowerCase();
    if (!this.allowedExtensions.includes(ext)) {
      this.fileError.set(`Invalid file type. Allowed: ${this.allowedExtensions.join(', ')}`);
      input.value = '';
      return;
    }

    // Validate size
    if (file.size > this.maxFileSizeBytes) {
      this.fileError.set('File size exceeds 5 MB limit.');
      input.value = '';
      return;
    }

    this.selectedFile.set(file);

    // Generate preview for images
    if (['image/jpeg', 'image/png'].includes(file.type)) {
      const reader = new FileReader();
      reader.onload = (e) => this.filePreviewUrl.set(e.target?.result as string);
      reader.readAsDataURL(file);
    }
  }

  clearFile(): void {
    this.selectedFile.set(null);
    this.filePreviewUrl.set(null);
    this.fileError.set(null);
  }

  submitRequest(): void {
    // Validate
    this.reasonError.set(null);
    this.submitError.set(null);
    this.submitSuccess.set(false);

    if (this.form.reason.trim().length < 10) {
      this.reasonError.set('Reason must be at least 10 characters.');
      return;
    }
    if (this.form.reason.trim().length > 500) {
      this.reasonError.set('Reason cannot exceed 500 characters.');
      return;
    }

    this.submitting.set(true);
    this.residencyService
      .createRoomChangeRequest({
        reason: this.form.reason.trim(),
        preferredBlockId: this.selectedBlockId(),
        preferredRoomId: this.selectedRoomId(),
        additionalDetails: this.form.additionalDetails.trim() || undefined,
      })
      .pipe(finalize(() => this.submitting.set(false)))
      .subscribe({
        next: () => {
          this.resetForm();
          this.submitSuccess.set(true);
          this.loadRequests();
          this.loadOptions();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        },
        error: (err) => {
          this.submitError.set(err?.error?.message ?? 'Submission failed. Please try again.');
          if (err?.status === 409) {
            this.loadOptions();
          }
        },
      });
  }

  resetForm(): void {
    this.form = { reason: '', additionalDetails: '' };
    this.selectedBlockId.set(null);
    this.selectedRoomId.set(null);
    this.clearFile();
    this.reasonError.set(null);
    this.submitError.set(null);
  }

  getStatusClass(status: string): string {
    switch (status?.toLowerCase().replace(' ', '-')) {
      case 'submitted': return 'submitted';
      case 'under-review': return 'under-review';
      case 'in-progress': return 'in-progress';
      case 'approved': return 'approved';
      case 'rejected': return 'rejected';
      case 'cancelled': return 'cancelled';
      default: return 'default';
    }
  }

  formatDate(dateStr: string): string {
    return new Date(dateStr).toLocaleDateString('en-PK', {
      year: 'numeric', month: 'short', day: 'numeric',
    });
  }

  formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
}
