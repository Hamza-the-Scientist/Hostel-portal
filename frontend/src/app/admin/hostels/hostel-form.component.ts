// src/app/admin/hostels/hostel-form.component.ts
import { Component, inject, OnInit, Inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpEventType } from '@angular/common/http';
import { MatDialogRef, MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { ReactiveFormsModule, FormBuilder, Validators, FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ToastService } from '../../core/toast.service';
import { finalize } from 'rxjs/operators';
import { AdminService } from '../../core/admin/admin.service';
import { HostelDto, HostelImageItemDto } from '../../core/models/admin.model';
import { ModalShellComponent } from '../../shared/modal-shell/modal-shell.component';

interface FacilityTile {
  name: string;
  icon: string;
  selected: boolean;
}

interface PendingUploadItem {
  id: string;
  file: File;
  name: string;
  previewUrl: string;
  progress: number;
  status: 'queued' | 'uploading' | 'done' | 'error';
  error?: string;
}

@Component({
  selector: 'app-hostel-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, FormsModule, MatButtonModule, MatDialogModule, MatIconModule, ModalShellComponent],
  template: `
    <app-modal-shell
      [title]="data ? 'Edit Hostel Details' : 'Add a new Hostel'"
      [subtitle]="data ? 'Update existing hostel information & media' : 'Fill in complete details to register a new hostel'"
      size="detail"
      [overlay]="false"
      (closed)="onCancel()"
    >
      <form [formGroup]="form" (ngSubmit)="save()" id="hostel-edit-form">

          <!-- SECTION 1: BASIC INFORMATION -->
          <div class="section-title">
            <mat-icon class="section-icon">info</mat-icon>
            <span>Basic Information</span>
          </div>

          <div class="form-row grid-2">
            <div class="form-group">
              <label for="hostelName">Hostel Name <span class="required">*</span></label>
              <input id="hostelName" type="text" formControlName="name" placeholder="e.g. Allama Iqbal Hostel">
              <span class="error-hint" *ngIf="form.get('name')?.touched && form.get('name')?.invalid">Hostel name is required</span>
            </div>

            <div class="form-group">
              <label for="hostelGender">Gender <span class="required">*</span></label>
              <select id="hostelGender" formControlName="gender">
                <option value="Male">Male</option>
                <option value="Female">Female</option>
              </select>
            </div>
          </div>

          <div class="form-row grid-2">
            <div class="form-group">
              <label for="hostelAddress">Location / Address <span class="required">*</span></label>
              <input id="hostelAddress" type="text" formControlName="address" placeholder="e.g. Main Campus, University of Sindh, Jamshoro">
              <span class="error-hint" *ngIf="form.get('address')?.touched && form.get('address')?.invalid">Location address is required</span>
            </div>

            <div class="form-group">
              <label for="totalRooms">Total Number of Rooms <span class="required">*</span></label>
              <input id="totalRooms" type="number" formControlName="totalRooms" min="1" placeholder="e.g. 50">
              <span class="error-hint" *ngIf="form.get('totalRooms')?.touched && form.get('totalRooms')?.invalid">Please enter a valid number of rooms</span>
            </div>
          </div>

          <div class="form-group">
            <label for="allocationOrder">Allocation Order <span class="required">*</span></label>
            <input id="allocationOrder" type="number" formControlName="allocationOrder" min="1" placeholder="e.g. 1">
            <span class="muted-helper" style="font-size:0.78rem; color:#64748b;">Lower number = assigned first during automatic merit-based room allocation.</span>
            <span class="error-hint" *ngIf="form.get('allocationOrder')?.touched && form.get('allocationOrder')?.invalid">Allocation order must be at least 1</span>
          </div>

          <div class="form-group">
            <label for="hostelDescription">Description</label>
            <textarea id="hostelDescription" formControlName="description" rows="3" placeholder="Brief overview of hostel facilities, history, environment..."></textarea>
          </div>

          <div class="form-row grid-3">
            <div class="form-group">
              <label for="wardenName">Warden Name</label>
              <input id="wardenName" type="text" formControlName="wardenName" placeholder="e.g. Dr. Tariq Ali">
            </div>
            <div class="form-group">
              <label for="wardenPhone">Warden Phone</label>
              <input id="wardenPhone" type="text" formControlName="wardenPhone" placeholder="e.g. 03001234567">
            </div>
            <div class="form-group">
              <label for="wardenEmail">Warden Email</label>
              <input id="wardenEmail" type="email" formControlName="wardenEmail" placeholder="e.g. warden@usindh.edu.pk">
              <span class="error-hint" *ngIf="form.get('wardenEmail')?.touched && form.get('wardenEmail')?.invalid">Enter a valid email address</span>
            </div>
          </div>

          <div class="form-group status-toggle-row">
            <label class="toggle-label">
              <input type="checkbox" formControlName="isActive">
              <span>Hostel is Active &amp; Available on Public Portal</span>
            </label>
          </div>

          <!-- SECTION 2: FACILITIES / AMENITIES TILES -->
          <div class="section-title">
            <mat-icon class="section-icon">star</mat-icon>
            <span>Hostel Facilities (Click to Select Tiles)</span>
          </div>

          <div class="facility-grid">
            <div 
              *ngFor="let tile of facilityTiles; let i = index" 
              class="facility-tile" 
              [class.active]="tile.selected"
              (click)="toggleFacility(tile)">
              <mat-icon class="tile-icon">{{ tile.icon }}</mat-icon>
              <span class="tile-label">{{ tile.name }}</span>
              <mat-icon class="check-mark" *ngIf="tile.selected">check_circle</mat-icon>
            </div>
          </div>

          <!-- Add Custom Facility Tile -->
          <div class="custom-facility-row">
            <input 
              type="text" 
              [(ngModel)]="customFacilityInput" 
              [ngModelOptions]="{standalone: true}"
              (keyup.enter)="addCustomFacility()"
              placeholder="Add custom facility (e.g. Solar Power)...">
            <button type="button" class="btn-add-tile" (click)="addCustomFacility()">
              <mat-icon>add</mat-icon> Add Tile
            </button>
          </div>

          <!-- SECTION 3: ELIGIBILITY REQUIREMENTS -->
          <div class="section-title">
            <mat-icon class="section-icon">verified_user</mat-icon>
            <span>Eligibility Requirements</span>
          </div>

          <div class="form-group">
            <label for="eligibility">Eligibility Criteria</label>
            <textarea 
              id="eligibility" 
              formControlName="eligibilityRequirement" 
              rows="3" 
              placeholder="e.g. Enrolled BS/Master student. Minimum 2.5 CGPA required. Priority for students domiciled in rural Sindh districts."></textarea>
          </div>

          <!-- SECTION 4: HOSTEL IMAGE ATTACHMENT -->
          <div class="section-title">
            <mat-icon class="section-icon">image</mat-icon>
            <span>Hostel Photos & Gallery</span>
          </div>

          <!-- Drag & Drop Upload Zone -->
          <div
            class="upload-dropzone"
            [class.drag-over]="isDraggingFile()"
            (click)="fileInput.click()"
            (dragover)="onDragOver($event)"
            (dragleave)="onDragLeave($event)"
            (drop)="onFileDrop($event)"
          >
            <input #fileInput type="file" accept="image/png,image/jpeg,image/webp" multiple (change)="onFileSelected($event)" style="display: none">
            <mat-icon class="dropzone-icon">cloud_upload</mat-icon>
            <div class="dropzone-text">
              <strong>Click to upload photo(s)</strong> or drag &amp; drop image files
            </div>
            <div class="dropzone-hint">PNG, JPG, WEBP up to 25 MB (auto-resized &amp; compressed via multipart)</div>
          </div>

          <!-- Upload Queue with Per-File Progress & Retry -->
          <div class="upload-queue" *ngIf="uploadQueue().length > 0" style="display:flex; flex-direction:column; gap:8px; margin:10px 0;">
            <div
              *ngFor="let item of uploadQueue()"
              style="display:flex; align-items:center; gap:10px; padding:8px 10px; border:1px solid #e2e8f0; border-radius:10px; background:#f8fafc;"
            >
              <img [src]="item.previewUrl" alt="Preview" style="width:44px; height:44px; object-fit:cover; border-radius:6px; flex-shrink:0;" />
              <div style="flex:1; min-width:0;">
                <div style="font-size:0.82rem; font-weight:600; color:#0f172a; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">{{ item.name }}</div>
                <div style="height:6px; background:#e2e8f0; border-radius:999px; overflow:hidden; margin-top:4px;">
                  <div
                    [style.width.%]="item.progress"
                    [style.background]="item.status === 'error' ? '#dc2626' : '#015C3A'"
                    style="height:100%; transition:width 150ms linear;"
                  ></div>
                </div>
                <div *ngIf="item.status === 'error'" style="font-size:0.75rem; color:#dc2626; margin-top:3px;">{{ item.error }}</div>
                <div *ngIf="item.status === 'queued'" style="font-size:0.75rem; color:#64748b; margin-top:3px;">Queued (uploads when hostel is saved)</div>
                <div *ngIf="item.status === 'uploading'" style="font-size:0.75rem; color:#015C3A; margin-top:3px;">Uploading {{ item.progress }}%...</div>
              </div>
              <button
                *ngIf="item.status === 'error' && data?.hostelId"
                type="button"
                class="btn-add-tile"
                (click)="retryUpload(item)"
                style="padding:4px 10px; font-size:0.76rem;"
              >
                Retry
              </button>
              <button
                *ngIf="item.status !== 'uploading'"
                type="button"
                class="btn-remove-img"
                style="position:static;"
                (click)="removeQueuedUpload(item.id)"
                title="Dismiss"
              >
                <mat-icon>close</mat-icon>
              </button>
            </div>
          </div>

          <!-- Image URL Input Fallback -->
          <div class="url-input-row">
            <input 
              type="text" 
              [(ngModel)]="imageUrlInput" 
              [ngModelOptions]="{standalone: true}"
              (keyup.enter)="addImageUrl()"
              placeholder="Or paste image URL (e.g. /images/hostel-1.svg)...">
            <button type="button" class="btn-add-url" (click)="addImageUrl()">
              <mat-icon>link</mat-icon> Add Link
            </button>
          </div>

          <!-- Preset Hostel Photos for Quick Selection -->
          <div class="preset-images-label">Quick Sample Photos:</div>
          <div class="preset-images-row">
            <button 
              type="button" 
              *ngFor="let sample of sampleImages" 
              class="preset-img-btn"
              (click)="addSampleImage(sample.url)">
              <img [src]="sample.url" [alt]="sample.label">
              <span>{{ sample.label }}</span>
            </button>
          </div>

          <!-- Attached Image Thumbnails -->
          <div class="image-gallery-grid" *ngIf="serverImages().length > 0 || attachedImages.length > 0">
            <div class="img-preview-card" *ngFor="let img of serverImages(); let i = index">
              <img [src]="img.thumbUrl || img.imageUrl" alt="Hostel Preview">
              <span
                *ngIf="img.isPrimary"
                style="position:absolute; bottom:6px; left:6px; background:#015C3A; color:#fff; font-size:0.68rem; font-weight:700; padding:2px 6px; border-radius:4px;"
              >Primary</span>
              <button type="button" class="btn-remove-img" (click)="removeServerImage(img)" title="Delete Image">
                <mat-icon>close</mat-icon>
              </button>
            </div>
            <div class="img-preview-card" *ngFor="let img of attachedImages; let i = index">
              <img [src]="img" alt="Hostel Preview">
              <button type="button" class="btn-remove-img" (click)="removeImage(i)" title="Remove Image">
                <mat-icon>close</mat-icon>
              </button>
            </div>
          </div>

          <!-- Server / Validation Error Banner -->
          <div class="server-error-banner" *ngIf="errorMsg()">
            <mat-icon>error_outline</mat-icon>
            <span>{{ errorMsg() }}</span>
          </div>
      </form>

      <div modal-footer style="display:flex; gap:10px; justify-content:flex-end;">
        <button type="button" class="btn-cancel" (click)="onCancel()" [disabled]="saving()">Cancel</button>
        <button type="submit" form="hostel-edit-form" class="btn-save" [disabled]="form.invalid || saving()">
          <span *ngIf="saving()" class="spinner"></span>
          <mat-icon *ngIf="!saving()">save</mat-icon>
          {{ saving() ? 'Saving...' : (data ? 'Update Hostel' : 'Add Hostel') }}
        </button>
      </div>
    </app-modal-shell>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
      max-height: 85vh;
      overflow-y: auto;
      overflow-x: hidden !important;
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    .hostel-dialog {
      font-family: 'Inter', 'Segoe UI', sans-serif;
      position: relative;
      background: #ffffff;
      overflow-x: hidden !important;
      width: 100%;
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    /* ── Sticky Header with Generous Padding ── */
    .dialog-header {
      position: sticky;
      top: 0;
      z-index: 10;
      background: linear-gradient(135deg, #013828 0%, #015C3A 60%, #017A4A 100%);
      padding: 2.25rem 2.25rem 1.4rem 2.25rem;
      text-align: center;
      box-shadow: 0 2px 12px rgba(0, 0, 0, 0.18);
    }

    .header-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 46px;
      height: 46px;
      border-radius: 12px;
      background: rgba(212, 175, 55, 0.2);
      color: #D4AF37;
      margin-bottom: 0.5rem;
    }

    .header-icon mat-icon {
      font-size: 26px;
      width: 26px;
      height: 26px;
    }

    .dialog-header h2 {
      margin: 0;
      color: #FFFFFF;
      font-size: 1.35rem;
      font-weight: 700;
      letter-spacing: 0.2px;
    }

    .header-subtitle {
      margin: 0.35rem 0 0;
      color: rgba(255, 255, 255, 0.8);
      font-size: 0.85rem;
    }

    /* ── Body with Spacious Side Padding ── */
    .dialog-body {
      padding: 1.75rem 2.25rem 1.25rem 2.25rem;
      overflow-x: hidden;
      box-sizing: border-box;
    }

    .section-title {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      font-size: 0.92rem;
      font-weight: 700;
      color: #013828;
      margin: 1.5rem 0 0.85rem;
      padding-bottom: 0.4rem;
      border-bottom: 2px solid #e2e8f0;
    }

    .section-icon {
      font-size: 20px;
      width: 20px;
      height: 20px;
      color: #D4AF37;
    }

    .grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 1rem;
    }

    .form-group {
      margin-bottom: 1rem;
    }

    .form-group label {
      display: block;
      font-size: 0.85rem;
      font-weight: 600;
      color: #2d3748;
      margin-bottom: 0.35rem;
    }

    .required {
      color: #e53e3e;
    }

    .form-group input,
    .form-group select,
    .form-group textarea {
      width: 100%;
      padding: 0.65rem 0.9rem;
      font-size: 0.9rem;
      color: #1a202c;
      background: #f8fafc;
      border: 1.5px solid #cbd5e0;
      border-radius: 8px;
      outline: none;
      transition: all 0.2s ease;
      box-sizing: border-box;
      font-family: inherit;
    }

    .form-group input:focus,
    .form-group select:focus,
    .form-group textarea:focus {
      border-color: #015C3A;
      background: #ffffff;
      box-shadow: 0 0 0 3px rgba(1, 92, 58, 0.12);
    }

    .form-group select {
      cursor: pointer;
    }

    .form-group textarea {
      resize: vertical;
    }

    .error-hint {
      display: block;
      margin-top: 0.25rem;
      font-size: 0.78rem;
      color: #e53e3e;
    }

    /* ── Facilities Tile Grid ── */
    .facility-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
      gap: 0.65rem;
      margin-bottom: 0.85rem;
      overflow-x: hidden;
    }

    .facility-tile {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      padding: 0.6rem 0.75rem;
      background: #f7fafc;
      border: 1.5px solid #cbd5e0;
      border-radius: 8px;
      cursor: pointer;
      user-select: none;
      transition: all 0.2s ease;
      position: relative;
      box-sizing: border-box;
    }

    .facility-tile:hover {
      border-color: #015C3A;
      background: #f0faf4;
    }

    .facility-tile.active {
      background: linear-gradient(135deg, #013828 0%, #015C3A 100%);
      border-color: #013828;
      color: #ffffff;
      box-shadow: 0 2px 6px rgba(1, 56, 40, 0.25);
    }

    .tile-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
      color: #718096;
    }

    .facility-tile.active .tile-icon {
      color: #D4AF37;
    }

    .tile-label {
      font-size: 0.8rem;
      font-weight: 600;
      line-height: 1.1;
      flex: 1;
    }

    .check-mark {
      font-size: 16px;
      width: 16px;
      height: 16px;
      color: #D4AF37;
    }

    .custom-facility-row {
      display: flex;
      gap: 0.5rem;
      margin-bottom: 1.25rem;
      box-sizing: border-box;
    }

    .custom-facility-row input {
      flex: 1;
      padding: 0.55rem 0.85rem;
      font-size: 0.88rem;
      border: 1.5px solid #cbd5e0;
      border-radius: 8px;
      outline: none;
      box-sizing: border-box;
    }

    .custom-facility-row input:focus {
      border-color: #015C3A;
    }

    .btn-add-tile {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      padding: 0.55rem 1rem;
      font-size: 0.82rem;
      font-weight: 600;
      background: #e2e8f0;
      border: none;
      border-radius: 8px;
      color: #2d3748;
      cursor: pointer;
      transition: all 0.2s ease;
      white-space: nowrap;
    }

    .btn-add-tile:hover {
      background: #015C3A;
      color: #ffffff;
    }

    .btn-add-tile mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
    }

    /* ── Dropzone & Upload ── */
    .upload-dropzone {
      border: 2px dashed #cbd5e0;
      background: #f7fafc;
      border-radius: 10px;
      padding: 1.35rem 1rem;
      text-align: center;
      cursor: pointer;
      transition: all 0.2s ease;
      margin-bottom: 0.75rem;
    }

    .upload-dropzone:hover {
      border-color: #015C3A;
      background: #f0faf4;
    }

    .dropzone-icon {
      font-size: 32px;
      width: 32px;
      height: 32px;
      color: #015C3A;
      margin-bottom: 0.25rem;
    }

    .dropzone-text {
      font-size: 0.85rem;
      color: #4a5568;
    }

    .dropzone-hint {
      font-size: 0.75rem;
      color: #a0aec0;
      margin-top: 0.2rem;
    }

    .url-input-row {
      display: flex;
      gap: 0.5rem;
      margin-bottom: 0.85rem;
    }

    .url-input-row input {
      flex: 1;
      padding: 0.55rem 0.85rem;
      font-size: 0.88rem;
      border: 1.5px solid #cbd5e0;
      border-radius: 8px;
      outline: none;
      box-sizing: border-box;
    }

    .btn-add-url {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      padding: 0.55rem 1rem;
      font-size: 0.82rem;
      font-weight: 600;
      background: #013828;
      border: none;
      border-radius: 8px;
      color: #ffffff;
      cursor: pointer;
      white-space: nowrap;
    }

    .btn-add-url mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
    }

    .preset-images-label {
      font-size: 0.8rem;
      font-weight: 600;
      color: #718096;
      margin-bottom: 0.45rem;
    }

    .preset-images-row {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin-bottom: 0.85rem;
    }

    .preset-img-btn {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      padding: 0.35rem 0.75rem 0.35rem 0.35rem;
      background: #edf2f7;
      border: 1px solid #cbd5e0;
      border-radius: 6px;
      cursor: pointer;
      font-size: 0.78rem;
      font-weight: 600;
      color: #2d3748;
      white-space: nowrap;
      transition: all 0.2s ease;
    }

    .preset-img-btn:hover {
      border-color: #015C3A;
      background: #e6ffed;
    }

    .preset-img-btn img {
      width: 24px;
      height: 24px;
      border-radius: 4px;
      object-fit: cover;
    }

    /* ── Gallery Preview Grid ── */
    .image-gallery-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(95px, 1fr));
      gap: 0.6rem;
      margin-top: 0.6rem;
    }

    .img-preview-card {
      position: relative;
      width: 100%;
      height: 75px;
      border-radius: 8px;
      overflow: hidden;
      border: 1.5px solid #015C3A;
      box-shadow: 0 2px 4px rgba(0,0,0,0.1);
    }

    .img-preview-card img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .btn-remove-img {
      position: absolute;
      top: 2px;
      right: 2px;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      background: rgba(229, 62, 62, 0.9);
      color: #ffffff;
      border: none;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .btn-remove-img mat-icon {
      font-size: 14px;
      width: 14px;
      height: 14px;
    }

    /* ── Sticky Footer with Balanced Side Padding ── */
    .dialog-footer {
      position: sticky;
      bottom: 0;
      z-index: 10;
      background: #ffffff;
      display: flex;
      justify-content: flex-end;
      gap: 0.85rem;
      padding: 1rem 2.25rem 1.25rem 2.25rem;
      border-top: 1px solid #e2e8f0;
      box-shadow: 0 -2px 10px rgba(0,0,0,0.05);
    }

    .btn-cancel {
      padding: 0.6rem 1.4rem;
      font-size: 0.88rem;
      font-weight: 600;
      border: 1.5px solid #cbd5e0;
      border-radius: 8px;
      background: #ffffff;
      color: #4a5568;
      cursor: pointer;
      transition: all 0.2s ease;
    }

    .btn-cancel:hover {
      background: #f7fafc;
      color: #2d3748;
    }

    .btn-save {
      padding: 0.6rem 1.65rem;
      font-size: 0.88rem;
      font-weight: 600;
      border: none;
      border-radius: 8px;
      background: linear-gradient(135deg, #013828 0%, #015C3A 100%);
      color: #ffffff;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      transition: all 0.2s ease;
    }

    .btn-save:hover:not(:disabled) {
      background: linear-gradient(135deg, #015C3A 0%, #017A4A 100%);
      box-shadow: 0 4px 12px rgba(1, 92, 58, 0.3);
    }

    .btn-save:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    .spinner {
      width: 14px;
      height: 14px;
      border: 2px solid rgba(255,255,255,0.3);
      border-top-color: #ffffff;
      border-radius: 50%;
      animation: spin 0.6s linear infinite;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    .status-toggle-row {
      margin-top: 0.75rem;
      padding: 0.65rem 0.9rem;
      background: #f0faf4;
      border: 1px solid #b7d8c4;
      border-radius: 8px;
    }

    .toggle-label {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      font-size: 0.88rem;
      font-weight: 600;
      color: #013828;
      cursor: pointer;
      margin: 0;
    }

    .toggle-label input[type="checkbox"] {
      width: 17px;
      height: 17px;
      accent-color: #015C3A;
      cursor: pointer;
    }

    .server-error-banner {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin-top: 1rem;
      padding: 0.75rem 1rem;
      background: #fff5f5;
      border: 1.5px solid #feb2b2;
      border-radius: 8px;
      color: #9b2c2c;
      font-size: 0.88rem;
      font-weight: 600;
    }

    .server-error-banner mat-icon {
      color: #c53030;
      font-size: 20px;
      width: 20px;
      height: 20px;
      flex-shrink: 0;
    }
  `]
})
export class HostelFormComponent implements OnInit {
  private fb = inject(FormBuilder);
  private admin = inject(AdminService);
  private snack = inject(ToastService);
  private dialogRef = inject(MatDialogRef<HostelFormComponent>);

  saving = signal(false);
  errorMsg = signal<string | null>(null);
  isDraggingFile = signal(false);
  uploadQueue = signal<PendingUploadItem[]>([]);
  serverImages = signal<HostelImageItemDto[]>([]);
  data: HostelDto | null;

  customFacilityInput = '';
  imageUrlInput = '';
  attachedImages: string[] = [];

  private readonly allowedImageTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
  private readonly maxImageBytes = 25 * 1024 * 1024; // 25 MB

  facilityTiles: FacilityTile[] = [
    { name: 'Attached Bathroom', icon: 'bathtub', selected: true },
    { name: 'Common Bathroom', icon: 'shower', selected: false },
    { name: 'Wi-Fi Internet', icon: 'wifi', selected: true },
    { name: 'Mess / Dining', icon: 'restaurant', selected: true },
    { name: 'Reading Room', icon: 'menu_book', selected: false },
    { name: 'Generator Backup', icon: 'bolt', selected: true },
    { name: 'Laundry Service', icon: 'local_laundry_service', selected: false },
    { name: 'CCTV Security', icon: 'videocam', selected: true },
    { name: 'Sports Ground', icon: 'sports_soccer', selected: false },
    { name: 'Water Cooler', icon: 'water_drop', selected: true },
    { name: 'Mosque / Prayer', icon: 'place', selected: false },
    { name: 'Gym / Fitness', icon: 'fitness_center', selected: false },
    { name: 'Study Lounge', icon: 'weekend', selected: false },
    { name: 'Medical First-Aid', icon: 'medical_services', selected: true }
  ];

  sampleImages = [
    { label: 'Boys Hostel A', url: '/images/hostel-1.svg' },
    { label: 'Girls Hostel B', url: '/images/hostel-2.svg' },
    { label: 'Modern Block', url: '/images/hostel-3.svg' }
  ];

  form = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    gender: ['Male', Validators.required],
    address: ['', Validators.required],
    totalRooms: [50, [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)]],
    allocationOrder: [1, [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)]],
    description: [''],
    eligibilityRequirement: [''],
    wardenName: [''],
    wardenPhone: [''],
    wardenEmail: ['', [Validators.email]],
    isActive: [true]
  });

  constructor(@Inject(MAT_DIALOG_DATA) data: HostelDto | null) {
    this.data = data;
  }

  ngOnInit() {
    if (this.data) {
      this.form.patchValue({
        name: this.data.name,
        gender: this.data.gender,
        address: this.data.address,
        totalRooms: this.data.totalRooms && this.data.totalRooms > 0 ? this.data.totalRooms : 1,
        allocationOrder: (this.data as any).allocationOrder ?? this.data.hostelId ?? 1,
        description: this.data.description || '',
        eligibilityRequirement: this.data.eligibilityRequirement || '',
        wardenName: this.data.wardenName || '',
        wardenPhone: this.data.wardenPhone || '',
        wardenEmail: this.data.wardenEmail || '',
        isActive: this.data.isActive !== false
      });

      // Restore facilities
      if (this.data.amenities && this.data.amenities.length > 0) {
        this.facilityTiles.forEach(tile => {
          tile.selected = this.data!.amenities!.some(a => a.toLowerCase() === tile.name.toLowerCase());
        });
        this.data.amenities.forEach(am => {
          if (!this.facilityTiles.some(t => t.name.toLowerCase() === am.toLowerCase())) {
            this.facilityTiles.push({ name: am, icon: 'star', selected: true });
          }
        });
      }

      // Restore images
      if (this.data.imageItems && this.data.imageItems.length > 0) {
        this.serverImages.set(this.data.imageItems);
        const serverUrls = new Set(this.data.imageItems.map((i) => i.imageUrl));
        this.attachedImages = (this.data.images || []).filter((u) => !serverUrls.has(u));
      } else if (this.data.images && this.data.images.length > 0) {
        this.attachedImages = [...this.data.images];
      }
    }
  }

  toggleFacility(tile: FacilityTile) {
    tile.selected = !tile.selected;
  }

  addCustomFacility() {
    const name = this.customFacilityInput.trim();
    if (!name) return;
    const existing = this.facilityTiles.find(t => t.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      existing.selected = true;
    } else {
      this.facilityTiles.push({ name, icon: 'star', selected: true });
    }
    this.customFacilityInput = '';
  }

  onDragOver(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDraggingFile.set(true);
  }

  onDragLeave(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDraggingFile.set(false);
  }

  onFileDrop(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDraggingFile.set(false);
    const files = event.dataTransfer?.files;
    if (files && files.length > 0) {
      void this.handleFiles(files);
    }
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;
    void this.handleFiles(input.files);
    input.value = '';
  }

  private async shrinkImageInBrowser(file: File): Promise<File> {
    try {
      if (typeof createImageBitmap !== 'function') return file;
      const bitmap = await createImageBitmap(file);
      const maxDim = 2000;
      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
      const targetW = Math.max(1, Math.round(bitmap.width * scale));
      const targetH = Math.max(1, Math.round(bitmap.height * scale));
      if (scale >= 1 && file.size <= 1.5 * 1024 * 1024) {
        bitmap.close();
        return file;
      }
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        bitmap.close();
        return file;
      }
      ctx.drawImage(bitmap, 0, 0, targetW, targetH);
      bitmap.close();

      const outType = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, outType, 0.85));
      if (!blob || blob.size >= file.size) return file;
      const ext = outType === 'image/webp' ? '.webp' : '.jpg';
      const cleanBase = file.name.replace(/\.[^.]+$/, '');
      return new File([blob], `${cleanBase}${ext}`, { type: outType });
    } catch {
      return file;
    }
  }

  private async handleFiles(fileList: FileList) {
    this.errorMsg.set(null);
    const itemsToProcess: PendingUploadItem[] = [];
    for (let i = 0; i < fileList.length; i++) {
      const raw = fileList[i];
      if (!this.allowedImageTypes.includes(raw.type)) {
        const msg = `Unsupported file "${raw.name}". Allowed types: PNG, JPG, WEBP.`;
        this.errorMsg.set(msg);
        this.snack.error(msg);
        continue;
      }
      if (raw.size > this.maxImageBytes) {
        const msg = `Image "${raw.name}" exceeds the 25 MB limit.`;
        this.errorMsg.set(msg);
        this.snack.error(msg);
        continue;
      }
      const processed = await this.shrinkImageInBrowser(raw);
      itemsToProcess.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        file: processed,
        name: raw.name,
        previewUrl: URL.createObjectURL(processed),
        progress: 0,
        status: 'queued',
      });
    }
    if (itemsToProcess.length === 0) return;
    this.uploadQueue.update((q) => [...q, ...itemsToProcess]);

    if (this.data?.hostelId) {
      for (const item of itemsToProcess) {
        await this.uploadSingleItem(this.data.hostelId, item);
      }
    }
  }

  private async uploadSingleItem(hostelId: number, item: PendingUploadItem): Promise<boolean> {
    this.patchQueueItem(item.id, { status: 'uploading', progress: 5, error: undefined });
    try {
      let latestImages: HostelImageItemDto[] | null = null;
      await new Promise<void>((resolve, reject) => {
        this.admin.uploadHostelImages(hostelId, [item.file]).subscribe({
          next: (ev) => {
            if (ev.type === HttpEventType.UploadProgress && ev.total) {
              const pct = Math.min(99, Math.round((100 * ev.loaded) / ev.total));
              this.patchQueueItem(item.id, { progress: pct });
            } else if (ev.type === HttpEventType.Response) {
              latestImages = ev.body?.images || null;
              resolve();
            }
          },
          error: (err) => reject(err),
        });
      });
      if (latestImages) {
        this.serverImages.set(latestImages);
      }
      this.patchQueueItem(item.id, { status: 'done', progress: 100 });
      this.uploadQueue.update((q) => q.filter((x) => x.id !== item.id));
      URL.revokeObjectURL(item.previewUrl);
      this.snack.success(`Uploaded ${item.name}`);
      return true;
    } catch (err: any) {
      const msg = err?.error?.message || err?.message || 'Upload failed.';
      this.patchQueueItem(item.id, { status: 'error', error: msg });
      this.snack.error(msg);
      return false;
    }
  }

  retryUpload(item: PendingUploadItem) {
    if (this.data?.hostelId) {
      void this.uploadSingleItem(this.data.hostelId, item);
    }
  }

  removeQueuedUpload(id: string) {
    const found = this.uploadQueue().find((x) => x.id === id);
    if (found) URL.revokeObjectURL(found.previewUrl);
    this.uploadQueue.update((q) => q.filter((x) => x.id !== id));
  }

  private patchQueueItem(id: string, patch: Partial<PendingUploadItem>) {
    this.uploadQueue.update((q) => q.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  }

  removeServerImage(img: HostelImageItemDto) {
    if (!this.data?.hostelId) return;
    this.admin.deleteHostelImage(this.data.hostelId, img.imageId).subscribe({
      next: (res) => {
        this.serverImages.set(res?.images || []);
        this.snack.success('Image deleted.');
      },
      error: (err) => this.snack.error(err?.error?.message || 'Failed to delete image.'),
    });
  }

  addImageUrl() {
    const url = this.imageUrlInput.trim();
    if (!url) return;
    if (!/^https?:\/\/.+/i.test(url) && !/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(url)) {
      const msg = 'Please enter a valid http(s):// image URL.';
      this.errorMsg.set(msg);
      this.snack.error(msg);
      return;
    }
    this.errorMsg.set(null);
    if (!this.attachedImages.includes(url)) {
      this.attachedImages.push(url);
    }
    this.imageUrlInput = '';
  }

  addSampleImage(url: string) {
    if (!this.attachedImages.includes(url)) {
      this.attachedImages.push(url);
    }
  }

  removeImage(index: number) {
    this.attachedImages.splice(index, 1);
  }

  save() {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;

    this.saving.set(true);
    this.errorMsg.set(null);

    const selectedAmenities = this.facilityTiles
      .filter(t => t.selected)
      .map(t => t.name);

    const payload: HostelDto = {
      ...(this.data?.hostelId ? { hostelId: this.data.hostelId } : {}),
      name: this.form.value.name!.trim(),
      gender: this.form.value.gender as 'Male' | 'Female',
      address: this.form.value.address!.trim(),
      totalRooms: Number(this.form.value.totalRooms || 0),
      allocationOrder: Number(this.form.value.allocationOrder || 1),
      description: (this.form.value.description || '').trim(),
      eligibilityRequirement: (this.form.value.eligibilityRequirement || '').trim(),
      wardenName: (this.form.value.wardenName || '').trim(),
      wardenPhone: (this.form.value.wardenPhone || '').trim(),
      wardenEmail: (this.form.value.wardenEmail || '').trim(),
      isActive: this.form.value.isActive !== false,
      amenities: selectedAmenities,
      images: this.attachedImages.filter((u) => !/^data:image\//i.test(u))
    };

    const req = this.data
      ? this.admin.updateHostel(this.data.hostelId!, payload)
      : this.admin.createHostel(payload);

    req.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: async (saved) => {
        const targetId = saved?.hostelId || this.data?.hostelId;
        const queued = this.uploadQueue().filter((q) => q.status === 'queued' || q.status === 'error');
        if (targetId && queued.length > 0) {
          for (const item of queued) {
            await this.uploadSingleItem(targetId, item);
          }
        }
        this.dialogRef.close(true);
      },
      error: (err) => {
        const msg = err?.error?.message || err?.message || 'Failed to save hostel.';
        this.errorMsg.set(msg);
        this.snack.error(msg);
      }
    });
  }

  onCancel() {
    this.dialogRef.close(false);
  }
}
