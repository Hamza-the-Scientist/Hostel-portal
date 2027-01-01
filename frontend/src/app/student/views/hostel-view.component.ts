import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { ToastService } from '../../core/toast.service';
import { finalize } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/auth.service';
import { StudentJourneyService } from '../student-journey.service';
import { StudentAvatarComponent } from '../../shared/student-avatar/student-avatar.component';
import { ResidentCardPreviewComponent } from '../../shared/resident-card-preview/resident-card-preview.component';

@Component({
  selector: 'app-hostel-view',
  standalone: true,
  imports: [CommonModule, DatePipe, DecimalPipe, RouterLink, StudentAvatarComponent, ResidentCardPreviewComponent],
  template: `
    <div class="view-container">
      <div class="view-header">
        <div>
          <h2>My Hostel &amp; Residency</h2>
          <p class="subtitle">Your allotted room, resident card, roommates, warden contact, and fee history.</p>
        </div>
        <a
          *ngIf="data()?.locked === false"
          routerLink="/student/room-change"
          class="btn-outline"
        >
          Request Room Change
        </a>
      </div>

      <div *ngIf="loading()" class="state-card">Loading your hostel information...</div>

      <div *ngIf="!loading() && errorMessage()" class="error-banner">
        <span>{{ errorMessage() }}</span>
        <button type="button" class="btn-outline" (click)="loadMyHostel()">Retry</button>
      </div>

      <!-- Locked State -->
      <div *ngIf="!loading() && data()?.locked" class="locked-card">
        <span class="status-pill">{{ data()?.statusLabel }}</span>
        <h3>My Hostel is Locked Until Residency Activation</h3>
        <p class="muted">
          Complete all admission and fee verification steps to unlock your room details, roommates, and official Resident Card.
        </p>
        <a *ngIf="data()?.nextAction as act" [routerLink]="act.route" class="btn-primary">
          {{ act.label }} &rarr;
        </a>
      </div>

      <!-- Active Residency State -->
      <ng-container *ngIf="!loading() && data()?.locked === false && data()?.residency as r">
        <!-- Hero + Resident Card Preview -->
        <div class="top-grid">
          <div class="hostel-card">
            <div class="hostel-hero">
              <div>
                <span class="active-badge">Active Resident</span>
                <h3>{{ r.hostelName }}</h3>
                <p class="muted">{{ r.location }}</p>
              </div>
              <div class="session-chip">Session {{ r.session }}</div>
            </div>

            <div class="details-grid">
              <div class="kv"><span class="k">Block</span><span class="v">{{ r.blockName }}</span></div>
              <div class="kv"><span class="k">Floor</span><span class="v">Floor {{ r.floorNumber }}</span></div>
              <div class="kv"><span class="k">Room</span><span class="v">Room {{ r.roomNumber }}</span></div>
              <div class="kv"><span class="k">Bed</span><span class="v">{{ r.bedLabel }}</span></div>
              <div class="kv"><span class="k">Check-In Date</span><span class="v">{{ r.checkInDate | date:'mediumDate' }}</span></div>
              <div class="kv"><span class="k">Card Number</span><span class="v mono">{{ r.cardNumber }}</span></div>
            </div>

            <div class="amenities-row" *ngIf="r.amenities?.length">
              <span class="amenity-chip" *ngFor="let am of r.amenities">{{ am }}</span>
            </div>
          </div>

          <!-- On-Screen CR80 Resident Card Preview (Front & Back) -->
          <div class="card-preview-box">
            <app-resident-card-preview *ngIf="r.cardPreview" [card]="r.cardPreview"></app-resident-card-preview>
            <div class="card-actions">
              <button type="button" class="btn-primary full" [disabled]="downloadingCard()" (click)="downloadResidentCard()">
                {{ downloadingCard() ? 'Generating PDF...' : 'Download Resident Card (PDF)' }}
              </button>
              <a [routerLink]="['/verify', r.cardToken]" target="_blank" class="verify-link">
                Open Public QR Verification Page &rarr;
              </a>
            </div>
          </div>
        </div>

        <!-- Roommates & Warden -->
        <div class="mid-grid">
          <div class="section-card">
            <h4>Roommates (Room {{ r.roomNumber }})</h4>
            <div *ngIf="!r.roommates || r.roommates.length === 0" class="muted">No other roommates currently assigned to this room.</div>
            <div class="roommate-list" *ngIf="r.roommates?.length">
              <div class="roommate-row" *ngFor="let rm of r.roommates">
                <app-student-avatar
                  [studentId]="rm.studentId"
                  [name]="rm.name"
                  [hasPhoto]="rm.hasPhoto"
                  [photoVersion]="rm.photoVersion"
                  [size]="40"
                ></app-student-avatar>
                <div>
                  <strong>{{ rm.name }}</strong>
                  <div class="muted small">{{ rm.department }} &bull; Semester {{ rm.semester }}</div>
                </div>
              </div>
            </div>
          </div>

          <div class="section-card">
            <h4>Hostel Warden Contact</h4>
            <div class="warden-box">
              <div class="kv-line"><span>Name:</span> <strong>{{ r.warden?.name || 'Not available' }}</strong></div>
              <div class="kv-line">
                <span>Phone:</span>
                <a *ngIf="r.warden?.phone" [href]="'tel:' + r.warden.phone" class="contact-link">{{ r.warden.phone }}</a>
                <span *ngIf="!r.warden?.phone" class="muted">Not available</span>
              </div>
              <div class="kv-line">
                <span>Email:</span>
                <a *ngIf="r.warden?.email" [href]="'mailto:' + r.warden.email" class="contact-link">{{ r.warden.email }}</a>
                <span *ngIf="!r.warden?.email" class="muted">Not available</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Challan History -->
        <div class="section-card">
          <h4>Challan &amp; Payment History</h4>
          <div *ngIf="!r.challans || r.challans.length === 0" class="muted">No challans recorded.</div>
          <div class="table-scroll" *ngIf="r.challans?.length">
            <table class="challan-table">
              <thead>
                <tr>
                  <th>Challan #</th>
                  <th>Type</th>
                  <th>Amount</th>
                  <th>Date</th>
                  <th>Transaction ID</th>
                  <th>Status</th>
                  <th>Receipt</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let c of r.challans">
                  <td class="mono">{{ c.challanNumber }}</td>
                  <td>{{ formatType(c.type) }}</td>
                  <td>PKR {{ c.amount | number:'1.0-0' }}</td>
                  <td>{{ (c.verifiedAt || c.issuedAt) | date:'mediumDate' }}</td>
                  <td class="mono">{{ c.transactionReference || c.latestSubmission?.transactionRef || '—' }}</td>
                  <td>
                    <span class="status-pill" [class.pill-green]="c.status === 'Verified'">{{ c.status }}</span>
                  </td>
                  <td>
                    <button
                      *ngIf="c.status === 'Verified'"
                      type="button"
                      class="btn-sm"
                      (click)="downloadReceipt(c)"
                    >
                      Receipt PDF
                    </button>
                    <span *ngIf="c.status !== 'Verified'" class="muted">—</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </ng-container>
    </div>
  `,
  styles: [`
    .view-container { max-width: 1050px; margin: 0 auto; display: flex; flex-direction: column; gap: 1.25rem; }
    .view-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap; }
    .view-header h2 { font-size: 1.5rem; font-weight: 800; color: var(--color-primary-deep); margin: 0 0 0.25rem; }
    .subtitle, .muted { color: #64748b; font-size: 0.88rem; margin: 0; }
    .muted.small { font-size: 0.78rem; }
    .state-card, .locked-card, .hostel-card, .section-card, .card-preview-box { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 1.35rem; box-shadow: 0 2px 8px rgba(0,0,0,0.04); }
    .locked-card { text-align: center; padding: 2.5rem 1.5rem; display: flex; flex-direction: column; align-items: center; gap: 0.85rem; }
    .error-banner { background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; border-radius: 12px; padding: 1rem; display: flex; justify-content: space-between; align-items: center; }
    .top-grid { display: grid; grid-template-columns: 1.35fr 1fr; gap: 1.25rem; }
    .mid-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 1.25rem; }
    @media (max-width: 900px) { .top-grid, .mid-grid { grid-template-columns: 1fr; } }
    .hostel-hero { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; margin-bottom: 1rem; }
    .hostel-hero h3 { margin: 0.35rem 0 0.2rem; font-size: 1.25rem; color: #013828; }
    .active-badge { background: #dcfce7; color: #166534; font-size: 0.74rem; font-weight: 700; padding: 0.2rem 0.65rem; border-radius: 999px; }
    .session-chip { background: #f4fbf7; border: 1px solid #b7d8c4; color: #015C3A; padding: 0.3rem 0.75rem; border-radius: 999px; font-size: 0.8rem; font-weight: 700; }
    .details-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.6rem; }
    @media (max-width: 600px) { .details-grid { grid-template-columns: repeat(2, 1fr); } }
    .kv { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 0.55rem 0.75rem; display: flex; flex-direction: column; gap: 0.15rem; }
    .k { font-size: 0.7rem; font-weight: 700; color: #64748b; text-transform: uppercase; }
    .v { font-size: 0.88rem; font-weight: 700; color: #0f172a; }
    .mono { font-family: monospace; }
    .amenities-row { display: flex; gap: 0.4rem; flex-wrap: wrap; margin-top: 0.9rem; }
    .amenity-chip { background: #f1f5f9; color: #334155; font-size: 0.74rem; padding: 0.2rem 0.55rem; border-radius: 6px; }
    .cr80-preview { background: linear-gradient(135deg, #013828, #015C3A); color: #fff; border-radius: 12px; padding: 1rem; border-bottom: 3px solid #D4AF37; }
    .cr80-head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid rgba(212,175,55,0.4); padding-bottom: 0.5rem; margin-bottom: 0.75rem; }
    .cr80-uni { font-weight: 800; font-size: 0.82rem; }
    .cr80-sub { font-size: 0.7rem; color: #D4AF37; font-weight: 700; }
    .cr80-session { background: #D4AF37; color: #013828; font-size: 0.7rem; font-weight: 800; padding: 0.15rem 0.5rem; border-radius: 6px; }
    .cr80-body { display: flex; align-items: center; gap: 0.85rem; }
    .cr80-meta { display: flex; flex-direction: column; gap: 0.15rem; font-size: 0.78rem; }
    .cr80-meta strong { font-size: 0.92rem; }
    .card-actions { margin-top: 1rem; display: flex; flex-direction: column; gap: 0.55rem; align-items: center; }
    .btn-primary { background: #015C3A; color: #fff; border: none; border-radius: 8px; padding: 0.65rem 1.15rem; font-weight: 700; cursor: pointer; text-decoration: none; }
    .btn-primary.full { width: 100%; }
    .btn-outline { background: #fff; color: #015C3A; border: 1.5px solid #015C3A; border-radius: 8px; padding: 0.5rem 1rem; font-weight: 700; cursor: pointer; text-decoration: none; }
    .verify-link { font-size: 0.8rem; color: #015C3A; font-weight: 700; text-decoration: none; }
    .section-card h4 { margin: 0 0 0.85rem; font-size: 1rem; font-weight: 800; color: #013828; }
    .roommate-list { display: flex; flex-direction: column; gap: 0.65rem; }
    .roommate-row { display: flex; align-items: center; gap: 0.75rem; padding: 0.55rem; background: #f8fafc; border-radius: 10px; }
    .warden-box { display: flex; flex-direction: column; gap: 0.55rem; font-size: 0.9rem; }
    .kv-line { display: flex; justify-content: space-between; border-bottom: 1px dashed #e2e8f0; padding-bottom: 0.4rem; }
    .contact-link { color: #015C3A; font-weight: 700; text-decoration: none; }
    .table-scroll { overflow-x: auto; }
    .challan-table { width: 100%; border-collapse: collapse; font-size: 0.86rem; }
    .challan-table th { text-align: left; padding: 0.6rem; background: #015C3A; color: #fff; font-weight: 700; }
    .challan-table td { padding: 0.6rem; border-bottom: 1px solid #e2e8f0; }
    .status-pill { background: #edf2f7; color: #334155; padding: 0.2rem 0.6rem; border-radius: 999px; font-size: 0.75rem; font-weight: 700; }
    .pill-green { background: #dcfce7; color: #166534; }
    .btn-sm { background: #015C3A; color: #fff; border: none; border-radius: 6px; padding: 0.3rem 0.65rem; font-size: 0.76rem; font-weight: 700; cursor: pointer; }
  `],
})
export class HostelViewComponent implements OnInit {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private journeyService = inject(StudentJourneyService);
  private snack = inject(ToastService);

  readonly loading = signal(true);
  readonly downloadingCard = signal(false);
  readonly errorMessage = signal('');
  readonly data = signal<any>(null);

  studentName() {
    const u = this.auth.currentUser();
    return u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() || 'Student' : 'Student';
  }

  ngOnInit() {
    this.loadMyHostel();
  }

  loadMyHostel() {
    this.loading.set(true);
    this.errorMessage.set('');
    this.journeyService
      .loadJourney()
      .subscribe({
        next: (j) => {
          if (j?.sidebarLocks?.myHostel?.locked) {
            this.data.set({
              locked: true,
              statusKey: j.statusKey,
              statusLabel: j.statusLabel,
              badgeColor: j.badgeColor,
              nextAction: j.nextAction,
              residency: null,
            });
            this.loading.set(false);
            return;
          }
          this.http
            .get<any>(`${environment.apiBaseUrl}/students/my-hostel`)
            .pipe(finalize(() => this.loading.set(false)))
            .subscribe({
              next: (res) => this.data.set(res),
              error: (err) => this.errorMessage.set(err?.error?.message || 'Failed to load My Hostel.'),
            });
        },
        error: (err) => {
          this.loading.set(false);
          this.errorMessage.set(err?.error?.message || 'Failed to load residency status.');
        },
      });
  }

  downloadResidentCard() {
    const fileName = `${this.data()?.residency?.cardNumber || 'ResidentCard'}.pdf`;
    this.downloadingCard.set(true);
    this.snack.info('Download started...');
    this.http
      .get(`${environment.apiBaseUrl}/students/resident-card/pdf`, { responseType: 'blob' })
      .pipe(finalize(() => this.downloadingCard.set(false)))
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = fileName;
          a.click();
          URL.revokeObjectURL(url);
          this.snack.success(`Downloaded ${fileName}`);
        },
        error: (err) => {
          this.snack.error(err?.error?.message || 'Resident Card is not available.');
        },
      });
  }

  downloadReceipt(c: any) {
    const fileName = `Receipt-${c.challanNumber}.pdf`;
    this.snack.info('Download started...');
    this.http
      .get(`${environment.apiBaseUrl}/students/challans/${c.challanId}/receipt`, { responseType: 'blob' })
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = fileName;
          a.click();
          URL.revokeObjectURL(url);
          this.snack.success(`Downloaded ${fileName}`);
        },
        error: (err) => this.snack.error(err?.error?.message || 'Failed to download receipt.'),
      });
  }

  formatType(t: string): string {
    if (t === 'ProcessingFee') return 'Processing Fee';
    if (t === 'FinalAllocationFee') return 'Final Allocation Fee';
    return 'Annual Resident Fee';
  }
}
