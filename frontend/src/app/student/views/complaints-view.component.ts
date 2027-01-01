// student/views/complaints-view.component.ts
import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { ToastService } from '../../core/toast.service';
import { finalize } from 'rxjs';
import { environment } from '../../../environments/environment';

interface ComplaintDto {
  complaintId: number;
  category: string;
  description: string;
  status: string;
  adminNote?: string | null;
  createdAt: string;
}

@Component({
  selector: 'app-complaints-view',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="view-container">
      <div class="view-header">
        <h2>Complaints &amp; Maintenance Support</h2>
        <p class="subtitle">Report issues and get prompt support.</p>
      </div>

      <div *ngIf="errorMessage()" class="error-banner" role="alert">
        {{ errorMessage() }}
      </div>

      <div class="complaint-form-card">
        <h3>Submit New Complaint</h3>
        <div class="form-group">
          <label for="complaint-category">Category</label>
          <select id="complaint-category" [(ngModel)]="category" class="form-control">
            <option value="Electrical">Electrical &amp; Lighting</option>
            <option value="Plumbing">Plumbing &amp; Water Supply</option>
            <option value="Furniture">Furniture &amp; Fittings</option>
            <option value="Cleanliness">Cleanliness &amp; Hygiene</option>
            <option value="Security">Security &amp; Safety</option>
          </select>
        </div>
        <div class="form-group">
          <label for="complaint-description">Description</label>
          <textarea id="complaint-description" [(ngModel)]="description" rows="4" class="form-control" placeholder="Describe the issue in detail..."></textarea>
        </div>
        <button class="btn btn-primary" [disabled]="submitting() || !description.trim()" (click)="submitComplaint()">
          {{ submitting() ? 'Submitting...' : 'Submit Complaint' }}
        </button>
      </div>

      <div class="complaint-form-card" style="margin-top: 1.25rem;">
        <h3>My Complaints</h3>
        <div *ngIf="loading()" class="muted">Loading complaints...</div>
        <div *ngIf="!loading() && complaints().length === 0" class="muted">No complaints submitted yet.</div>
        <div *ngFor="let c of complaints()" class="complaint-item">
          <div class="complaint-top">
            <span class="badge">{{ c.category }}</span>
            <span class="status-pill">{{ c.status }}</span>
            <span class="date">{{ c.createdAt | date:'mediumDate' }}</span>
          </div>
          <p class="complaint-desc">{{ c.description }}</p>
          <div *ngIf="c.adminNote" style="margin-top:8px;padding:8px 10px;border-radius:8px;background:#f0fdf4;border:1px solid #bbf7d0;font-size:0.85rem;color:#065f46;">
            <strong>Admin Note:</strong> {{ c.adminNote }}
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .view-container { max-width: 800px; margin: 0 auto; }
    .view-header h2 { font-size: 1.5rem; font-weight: 800; color: var(--color-primary-deep); margin-bottom: 0.25rem; }
    .subtitle { color: var(--color-text-muted); font-size: 0.9rem; margin-bottom: 1.5rem; }
    .error-banner { background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; border-radius: 8px; padding: 0.75rem 1rem; margin-bottom: 1rem; font-weight: 600; }
    .complaint-form-card { background: #FFFFFF; border: 1px solid var(--color-border); border-radius: var(--radius-card); padding: 1.75rem; box-shadow: var(--shadow-sm); }
    .complaint-form-card h3 { font-size: 1.1rem; font-weight: 700; color: var(--color-primary-deep); margin-top: 0; margin-bottom: 1.25rem; }
    .form-group { margin-bottom: 1.25rem; }
    .form-group label { display: block; font-size: 0.85rem; font-weight: 600; color: var(--color-text-muted); margin-bottom: 0.35rem; }
    .form-control { width: 100%; padding: 0.75rem; background: #F7F8FA; border: 1px solid var(--color-border); border-radius: 8px; font-size: 0.9rem; color: var(--color-text-main); box-sizing: border-box; outline: none; }
    .form-control:focus { border-color: var(--color-primary); background: #FFFFFF; }
    .form-control option { background: #FFFFFF; color: var(--color-text-main); }
    .btn-primary { background: var(--color-primary); border: none; color: #FFFFFF; padding: 0.75rem 1.5rem; border-radius: var(--radius-btn); font-weight: 600; cursor: pointer; transition: all 0.2s ease; }
    .btn-primary:hover:not(:disabled) { background: var(--color-primary-dark); box-shadow: var(--shadow-sm); }
    .btn-primary:disabled { background: #94A3B8; cursor: not-allowed; }
    .muted { color: var(--color-text-muted); font-size: 0.9rem; }
    .complaint-item { border-top: 1px solid var(--color-border); padding: 0.85rem 0; }
    .complaint-top { display: flex; align-items: center; gap: 0.6rem; margin-bottom: 0.35rem; }
    .badge { background: #ecfdf5; color: #065f46; padding: 0.2rem 0.6rem; border-radius: 999px; font-size: 0.78rem; font-weight: 700; }
    .status-pill { background: #eff6ff; color: #1d4ed8; padding: 0.2rem 0.6rem; border-radius: 999px; font-size: 0.78rem; font-weight: 600; }
    .date { margin-left: auto; font-size: 0.8rem; color: var(--color-text-muted); }
    .complaint-desc { margin: 0; font-size: 0.92rem; color: var(--color-text-main); }
  `]
})
export class ComplaintsViewComponent implements OnInit {
  private http = inject(HttpClient);
  private snack = inject(ToastService);

  category = 'Electrical';
  description = '';

  loading = signal(false);
  submitting = signal(false);
  errorMessage = signal('');
  complaints = signal<ComplaintDto[]>([]);

  ngOnInit(): void {
    this.loadComplaints();
  }

  loadComplaints(): void {
    this.loading.set(true);
    this.errorMessage.set('');
    this.http.get<ComplaintDto[]>(`${environment.apiBaseUrl}/students/complaints`)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (rows) => this.complaints.set(rows || []),
        error: (err) => this.errorMessage.set(err?.error?.message || 'Unable to load complaints.'),
      });
  }

  submitComplaint(): void {
    const desc = this.description.trim();
    if (!desc || this.submitting()) return;

    this.submitting.set(true);
    this.errorMessage.set('');
    this.http.post<ComplaintDto>(`${environment.apiBaseUrl}/students/complaints`, {
      category: this.category,
      description: desc,
    }).pipe(finalize(() => this.submitting.set(false)))
      .subscribe({
        next: () => {
          this.description = '';
          this.snack.success('Complaint submitted successfully.');
          this.loadComplaints();
        },
        error: (err) => {
          const msg = err?.error?.message || 'Failed to submit complaint.';
          this.errorMessage.set(msg);
          this.snack.error(msg);
        },
      });
  }
}
