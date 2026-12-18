import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { finalize } from 'rxjs/operators';
import { environment } from '../../environments/environment';

interface PublicVerifyResponse {
  valid: boolean;
  fullName: string;
  rollNumber: string;
  department: string;
  hostel: string;
  room: string;
  bed: string;
  session: string;
  status: string;
  photoThumb: string | null;
}

@Component({
  selector: 'app-verify-resident',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="verify-page">
      <div class="verify-card">
        <div class="brand-header">
          <div class="uni-name">UNIVERSITY OF SINDH, JAMSHORO</div>
          <div class="sub-name">Directorate of Hostels &amp; Dormitories &bull; Resident Verification</div>
        </div>

        <div *ngIf="loading()" class="state-box">
          <div class="spinner"></div>
          <p>Verifying resident card...</p>
        </div>

        <div *ngIf="!loading() && notFound()" class="result-box">
          <div class="big-badge invalid">NOT VALID / CARD NOT FOUND</div>
          <p class="muted">This QR code does not match any active or issued resident card.</p>
          <a routerLink="/" class="btn-home">Return to Portal</a>
        </div>

        <ng-container *ngIf="!loading() && !notFound() && info() as r">
          <div class="result-box">
            <div class="big-badge" [class.valid]="r.valid" [class.invalid]="!r.valid">
              {{ r.valid ? 'VALID RESIDENT' : 'NOT VALID / NO LONGER ACTIVE' }}
            </div>

            <div class="profile-row">
              <img *ngIf="r.photoThumb" [src]="r.photoThumb" [alt]="r.fullName" class="avatar-img" />
              <div *ngIf="!r.photoThumb" class="avatar-fallback">{{ r.fullName.charAt(0) }}</div>
              <div class="profile-meta">
                <h2>{{ r.fullName }}</h2>
                <p>{{ r.rollNumber }}</p>
                <span class="status-pill" [class.pill-green]="r.valid" [class.pill-red]="!r.valid">{{ r.status }}</span>
              </div>
            </div>

            <div class="details-grid">
              <div class="kv"><span class="k">Department</span><span class="v">{{ r.department }}</span></div>
              <div class="kv"><span class="k">Hostel</span><span class="v">{{ r.hostel }}</span></div>
              <div class="kv"><span class="k">Room / Bed</span><span class="v">Room {{ r.room }} &bull; Bed {{ r.bed }}</span></div>
              <div class="kv"><span class="k">Session</span><span class="v">{{ r.session }}</span></div>
            </div>
          </div>
        </ng-container>
      </div>
    </div>
  `,
  styles: [`
    .verify-page { min-height: 100vh; background: linear-gradient(135deg, #f0faf4, #e2e8f0); display: flex; align-items: center; justify-content: center; padding: 1.5rem; font-family: 'Inter', 'Segoe UI', sans-serif; }
    .verify-card { background: #fff; border-radius: 18px; max-width: 540px; width: 100%; overflow: hidden; box-shadow: 0 12px 35px rgba(1,56,40,0.14); border: 1px solid #cbd5e1; }
    .brand-header { background: linear-gradient(135deg, #013828, #015C3A); color: #fff; padding: 1.35rem 1.5rem; text-align: center; border-bottom: 3px solid #D4AF37; }
    .uni-name { font-weight: 800; font-size: 1.05rem; letter-spacing: 0.4px; }
    .sub-name { font-size: 0.8rem; color: #D4AF37; margin-top: 0.25rem; font-weight: 600; }
    .state-box, .result-box { padding: 1.75rem 1.5rem; text-align: center; }
    .spinner { width: 32px; height: 32px; border: 3px solid #e2e8f0; border-top-color: #015C3A; border-radius: 50%; margin: 0 auto 0.75rem; animation: spin 0.8s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    .big-badge { font-size: 1.15rem; font-weight: 900; padding: 0.75rem 1rem; border-radius: 12px; letter-spacing: 0.5px; margin-bottom: 1.25rem; }
    .big-badge.valid { background: #dcfce7; color: #166534; border: 2px solid #16a34a; }
    .big-badge.invalid { background: #fee2e2; color: #991b1b; border: 2px solid #dc2626; }
    .profile-row { display: flex; align-items: center; gap: 1rem; text-align: left; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 1rem; margin-bottom: 1rem; }
    .avatar-img, .avatar-fallback { width: 68px; height: 68px; border-radius: 12px; object-fit: cover; flex-shrink: 0; }
    .avatar-fallback { background: #015C3A; color: #D4AF37; display: flex; align-items: center; justify-content: center; font-size: 1.6rem; font-weight: 800; }
    .profile-meta h2 { margin: 0; font-size: 1.15rem; color: #013828; font-weight: 800; }
    .profile-meta p { margin: 0.15rem 0 0.4rem; font-size: 0.86rem; color: #475569; font-family: monospace; }
    .status-pill { font-size: 0.74rem; font-weight: 700; padding: 0.18rem 0.6rem; border-radius: 999px; }
    .pill-green { background: #dcfce7; color: #166534; }
    .pill-red { background: #fee2e2; color: #991b1b; }
    .details-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.6rem; text-align: left; }
    .kv { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 0.6rem 0.8rem; display: flex; flex-direction: column; gap: 0.15rem; }
    .k { font-size: 0.72rem; font-weight: 700; color: #64748b; text-transform: uppercase; }
    .v { font-size: 0.9rem; font-weight: 700; color: #0f172a; }
    .muted { color: #64748b; font-size: 0.9rem; margin-bottom: 1.25rem; }
    .btn-home { display: inline-block; background: #015C3A; color: #fff; padding: 0.6rem 1.25rem; border-radius: 10px; text-decoration: none; font-weight: 700; }
  `],
})
export class VerifyResidentComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private http = inject(HttpClient);

  readonly loading = signal(true);
  readonly notFound = signal(false);
  readonly info = signal<PublicVerifyResponse | null>(null);

  ngOnInit() {
    const token = this.route.snapshot.paramMap.get('token') || '';
    this.http
      .get<PublicVerifyResponse>(`${environment.apiBaseUrl}/public/resident-verify/${encodeURIComponent(token)}`)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (res) => this.info.set(res),
        error: () => this.notFound.set(true),
      });
  }
}
