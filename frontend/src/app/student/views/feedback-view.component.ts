// student/views/feedback-view.component.ts
import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { finalize } from 'rxjs/operators';
import { ToastService } from '../../core/toast.service';
import { environment } from '../../../environments/environment';

interface FeedbackItemDto {
  feedbackId: number;
  type: 'Hostel' | 'Portal';
  hostelId: number | null;
  hostelName: string | null;
  rating: number | null;
  message: string;
  status: 'New' | 'Read' | 'Archived';
  createdAt: string;
}

@Component({
  selector: 'app-feedback-view',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe],
  template: `
    <div class="view-container">
      <div class="view-header">
        <h2>Feedback &amp; Suggestions</h2>
        <p class="subtitle">Help us improve hostel facilities and portal experience.</p>
      </div>

      <div class="feedback-card">
        <h3>Share Your Feedback</h3>
        <div class="grid-2">
          <div class="form-group">
            <label for="fb-type">Feedback Type</label>
            <select id="fb-type" [(ngModel)]="type" class="form-control">
              <option value="Portal">Portal Suggestion</option>
              <option value="Hostel">Hostel Feedback</option>
            </select>
          </div>
          <div class="form-group" *ngIf="type === 'Hostel'">
            <label for="fb-hostel">Hostel</label>
            <select id="fb-hostel" [(ngModel)]="hostelId" class="form-control">
              <option [ngValue]="null">Select a hostel...</option>
              <option *ngFor="let h of hostels()" [ngValue]="h.hostelId">{{ h.name }}</option>
            </select>
          </div>
        </div>

        <div class="form-group" *ngIf="type === 'Hostel'">
          <label for="fb-rating">Rating (optional)</label>
          <select id="fb-rating" [(ngModel)]="rating" class="form-control" style="max-width: 220px;">
            <option [ngValue]="null">No rating</option>
            <option [ngValue]="5">5 - Excellent</option>
            <option [ngValue]="4">4 - Good</option>
            <option [ngValue]="3">3 - Average</option>
            <option [ngValue]="2">2 - Fair</option>
            <option [ngValue]="1">1 - Poor</option>
          </select>
        </div>

        <div class="form-group">
          <label for="fb-msg">Your Feedback ({{ message.length }}/2000)</label>
          <textarea
            id="fb-msg"
            [(ngModel)]="message"
            rows="4"
            maxlength="2000"
            class="form-control"
            placeholder="Write your thoughts here..."
          ></textarea>
        </div>

        <button
          type="button"
          class="btn-submit"
          [disabled]="submitting() || !message.trim() || (type === 'Hostel' && !hostelId)"
          (click)="submit()"
        >
          {{ submitting() ? 'Sending...' : 'Send Feedback' }}
        </button>
      </div>

      <div class="feedback-card" style="margin-top: 1.25rem;">
        <h3>My Past Submissions</h3>
        <div *ngIf="loading()" class="muted">Loading submissions...</div>
        <div *ngIf="!loading() && errorMessage()" class="err-box">
          <span>{{ errorMessage() }}</span>
          <button type="button" class="btn-retry" (click)="loadFeedback()">Retry</button>
        </div>
        <div *ngIf="!loading() && !errorMessage() && items().length === 0" class="muted">
          You have not submitted any feedback yet.
        </div>
        <div *ngFor="let item of items()" class="fb-row">
          <div class="fb-top">
            <span class="type-pill">{{ item.type }}</span>
            <span class="hostel-lbl" *ngIf="item.hostelName">{{ item.hostelName }}</span>
            <span class="rating-pill" *ngIf="item.rating">★ {{ item.rating }}/5</span>
            <span class="status-pill">{{ item.status }}</span>
            <span class="date">{{ item.createdAt | date:'mediumDate' }}</span>
          </div>
          <p class="fb-msg">{{ item.message }}</p>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .view-container { max-width: 800px; margin: 0 auto; }
    .view-header h2 { font-size: 1.5rem; font-weight: 800; color: var(--color-primary-deep); margin-bottom: 0.25rem; }
    .subtitle { color: var(--color-text-muted); font-size: 0.9rem; margin-bottom: 1.5rem; }
    .feedback-card { background: #FFFFFF; border: 1px solid var(--color-border); border-radius: var(--radius-card); padding: 1.75rem; box-shadow: var(--shadow-sm); }
    .feedback-card h3 { font-size: 1.1rem; font-weight: 700; color: var(--color-primary-deep); margin-top: 0; margin-bottom: 1rem; }
    .grid-2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: 1rem; }
    @media (max-width: 600px) { .grid-2 { grid-template-columns: 1fr; } }
    .form-group { margin-bottom: 1rem; }
    .form-group label { display: block; font-size: 0.85rem; font-weight: 600; color: var(--color-text-muted); margin-bottom: 0.35rem; }
    .form-control { width: 100%; padding: 0.7rem; background: #F7F8FA; border: 1px solid var(--color-border); border-radius: 8px; font-size: 0.92rem; color: var(--color-text-main); box-sizing: border-box; font-family: inherit; }
    .btn-submit { background: #015C3A; border: none; color: #FFFFFF; padding: 0.7rem 1.5rem; border-radius: 8px; font-weight: 700; cursor: pointer; }
    .btn-submit:disabled { opacity: 0.55; cursor: not-allowed; }
    .muted { color: var(--color-text-muted); font-size: 0.9rem; }
    .err-box { display: flex; justify-content: space-between; align-items: center; gap: 10px; background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; padding: 0.75rem 1rem; border-radius: 8px; }
    .btn-retry { background: #fff; border: 1px solid #991b1b; color: #991b1b; border-radius: 6px; padding: 0.3rem 0.75rem; font-weight: 700; cursor: pointer; }
    .fb-row { border-top: 1px solid var(--color-border); padding: 0.85rem 0; }
    .fb-top { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 0.35rem; }
    .type-pill { background: #ecfdf5; color: #065f46; padding: 0.18rem 0.55rem; border-radius: 999px; font-size: 0.76rem; font-weight: 700; }
    .hostel-lbl { font-weight: 700; font-size: 0.84rem; color: #013828; }
    .rating-pill { background: #fef3c7; color: #92400e; padding: 0.18rem 0.5rem; border-radius: 999px; font-size: 0.76rem; font-weight: 700; }
    .status-pill { background: #eff6ff; color: #1d4ed8; padding: 0.18rem 0.55rem; border-radius: 999px; font-size: 0.76rem; font-weight: 700; }
    .date { margin-left: auto; font-size: 0.8rem; color: var(--color-text-muted); }
    .fb-msg { margin: 0; font-size: 0.92rem; color: var(--color-text-main); white-space: pre-wrap; }
  `]
})
export class FeedbackViewComponent implements OnInit {
  private http = inject(HttpClient);
  private toast = inject(ToastService);

  type: 'Hostel' | 'Portal' = 'Portal';
  hostelId: number | null = null;
  rating: number | null = null;
  message = '';

  loading = signal(true);
  submitting = signal(false);
  errorMessage = signal('');
  hostels = signal<Array<{ hostelId: number; name: string }>>([]);
  items = signal<FeedbackItemDto[]>([]);

  ngOnInit(): void {
    this.loadFeedback();
  }

  loadFeedback(): void {
    this.loading.set(true);
    this.errorMessage.set('');
    this.http
      .get<{ hostels: any[]; items: FeedbackItemDto[] }>(`${environment.apiBaseUrl}/students/feedback`)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (res) => {
          this.hostels.set(res?.hostels || []);
          this.items.set(res?.items || []);
        },
        error: (err) => this.errorMessage.set(err?.error?.message || 'Unable to load feedback.'),
      });
  }

  submit(): void {
    const msg = this.message.trim();
    if (!msg || this.submitting()) return;
    if (this.type === 'Hostel' && !this.hostelId) {
      this.toast.warning('Please select a hostel.');
      return;
    }

    this.submitting.set(true);
    this.http
      .post(`${environment.apiBaseUrl}/students/feedback`, {
        type: this.type,
        hostelId: this.type === 'Hostel' ? this.hostelId : null,
        rating: this.type === 'Hostel' ? this.rating : null,
        message: msg,
      })
      .pipe(finalize(() => this.submitting.set(false)))
      .subscribe({
        next: () => {
          this.message = '';
          this.rating = null;
          this.toast.success('Thank you! Your feedback has been submitted.');
          this.loadFeedback();
        },
        error: (err) => this.toast.error(err?.error?.message || 'Failed to submit feedback.'),
      });
  }
}
