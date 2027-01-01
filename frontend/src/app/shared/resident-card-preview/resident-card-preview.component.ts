import { Component, Input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { StudentAvatarComponent } from '../student-avatar/student-avatar.component';

export interface ResidentCardPreviewData {
  cardNumber: string;
  cardToken?: string;
  qrDataUrl?: string | null;
  studentId?: number | null;
  hasPhoto?: boolean;
  photoVersion?: number | null;
  fullName: string;
  fatherName: string;
  surname: string;
  bloodGroup: string;
  permanentAddress: string;
  category: string;
  cnic: string;
  rollNumber: string;
  department: string;
  program: string;
  yearLabel: string;
  hostelName: string;
  blockName: string;
  roomNumber: string;
  bedLabel: string;
  session: string;
  validUpto: string;
  wardenName?: string | null;
  wardenPhone?: string | null;
}

@Component({
  selector: 'app-resident-card-preview',
  standalone: true,
  imports: [CommonModule, StudentAvatarComponent],
  template: `
    <div class="rcp-wrap" *ngIf="card">
      <div class="rcp-toggle" role="tablist" aria-label="Resident card side">
        <button
          type="button"
          role="tab"
          [attr.aria-selected]="side() === 'front'"
          [class.active]="side() === 'front'"
          (click)="side.set('front')"
        >
          Front Side
        </button>
        <button
          type="button"
          role="tab"
          [attr.aria-selected]="side() === 'back'"
          [class.active]="side() === 'back'"
          (click)="side.set('back')"
        >
          Back Side
        </button>
      </div>

      <!-- FRONT SIDE -->
      <div class="cr80-card" *ngIf="side() === 'front'">
        <div class="cr80-header">
          <div class="cr80-logo" aria-hidden="true">
            <svg viewBox="0 0 40 40" width="36" height="36">
              <circle cx="20" cy="20" r="18" fill="#013828" stroke="#C9A227" stroke-width="2" />
              <circle cx="20" cy="20" r="13" fill="none" stroke="#F5DC7A" stroke-width="1" stroke-dasharray="2 1.5" />
              <text x="20" y="23.5" text-anchor="middle" fill="#C9A227" font-size="11" font-weight="800" font-family="serif">US</text>
            </svg>
          </div>
          <div class="cr80-head-text">
            <div class="uni-title">UNIVERSITY OF SINDH</div>
            <div class="uni-sub">JAMSHORO, SINDH, PAKISTAN.</div>
            <div class="hostel-sub" [title]="card.hostelName">{{ card.hostelName }}</div>
          </div>
          <div class="cr80-head-badge">HOSTEL /<br />RESIDENT CARD</div>
        </div>
        <div class="gold-stripe"></div>

        <div class="cr80-body front-body">
          <div class="photo-box">
            <app-student-avatar
              [studentId]="card.studentId ?? null"
              [name]="card.fullName"
              [hasPhoto]="!!card.hasPhoto"
              [photoVersion]="card.photoVersion ?? null"
              [size]="74"
              [square]="true"
            ></app-student-avatar>
          </div>

          <div class="front-fields">
            <div class="top-row">
              <div class="field-block name-block">
                <span class="lbl">Name:</span>
                <span class="val upper" [title]="card.fullName">{{ card.fullName || '—' }}</span>
              </div>
              <div class="id-block">
                <span class="lbl">ID #</span>
                <span class="val id-val">{{ card.cardNumber }}</span>
              </div>
            </div>

            <div class="inline-field">
              <span class="lbl">Roll No:</span>
              <span class="val" [title]="card.rollNumber">{{ card.rollNumber || '—' }}</span>
            </div>

            <div class="field-block">
              <span class="lbl">Block / Room / Bed:</span>
              <span class="val" [title]="card.blockName + ' / R-' + card.roomNumber + ' / ' + card.bedLabel">
                {{ card.blockName || '—' }} / R-{{ card.roomNumber || '—' }} / {{ card.bedLabel || '—' }}
              </span>
            </div>

            <div class="bottom-body-row">
              <div class="inline-field">
                <span class="lbl">Valid Upto:</span>
                <span class="val red">{{ card.validUpto }}</span>
              </div>
              <div class="sig-box">
                <div class="sig-line"></div>
                <div class="sig-lbl">HOSTEL PROVOST</div>
              </div>
            </div>
          </div>
        </div>

        <div class="gold-stripe"></div>
        <div class="cr80-footer front-footer">
          <div class="prog-line" [title]="card.program + ' — ' + card.department">
            {{ card.program || 'Degree Program' }} &mdash; {{ card.department || 'Department' }}
          </div>
          <div class="sess-line">SESSION {{ card.session }} - {{ card.yearLabel }}</div>
        </div>
      </div>

      <!-- BACK SIDE -->
      <div class="cr80-card" *ngIf="side() === 'back'">
        <div class="cr80-header back-header">
          <div class="cr80-head-text">
            <div class="back-hostel" [title]="card.hostelName">{{ card.hostelName }}</div>
            <div class="back-sub">UNIVERSITY OF SINDH HOSTELS</div>
          </div>
          <div class="qr-tile">
            <img *ngIf="card.qrDataUrl" [src]="card.qrDataUrl" alt="Resident verification QR code" />
            <span *ngIf="!card.qrDataUrl" class="qr-fallback">QR</span>
          </div>
        </div>
        <div class="gold-stripe"></div>

        <div class="cr80-body back-body">
          <div class="watermark" aria-hidden="true">
            <svg viewBox="0 0 80 80" width="90" height="90">
              <circle cx="40" cy="40" r="36" fill="none" stroke="#015C3A" stroke-width="3" />
              <circle cx="40" cy="40" r="27" fill="none" stroke="#015C3A" stroke-width="1.5" stroke-dasharray="3 2" />
              <text x="40" y="46" text-anchor="middle" fill="#015C3A" font-size="18" font-weight="800" font-family="serif">US</text>
            </svg>
          </div>

          <div class="back-fields">
            <div class="inline-field">
              <span class="lbl">Father's Name:</span>
              <span class="val" [title]="card.fatherName">{{ card.fatherName || '—' }}</span>
            </div>
            <div class="two-col">
              <div class="inline-field">
                <span class="lbl">Surname:</span>
                <span class="val" [title]="card.surname">{{ card.surname || '—' }}</span>
              </div>
              <div class="inline-field">
                <span class="lbl">Blood Group:</span>
                <span class="val">{{ card.bloodGroup || '—' }}</span>
              </div>
            </div>
            <div class="addr-field">
              <span class="lbl">Address:</span>
              <span class="val addr-val" [title]="card.permanentAddress">{{ card.permanentAddress || '—' }}</span>
            </div>
            <div class="two-col">
              <div class="inline-field">
                <span class="lbl">Category:</span>
                <span class="val">{{ card.category || 'Merit' }}</span>
              </div>
              <div class="inline-field">
                <span class="lbl">Department:</span>
                <span class="val" [title]="card.department">{{ card.department || '—' }}</span>
              </div>
            </div>
            <div class="inline-field" *ngIf="card.wardenName && card.wardenName !== 'Not available'">
              <span class="lbl">Warden:</span>
              <span class="val">{{ card.wardenName }} <ng-container *ngIf="card.wardenPhone">&bull; {{ card.wardenPhone }}</ng-container></span>
            </div>
          </div>
        </div>

        <div class="gold-stripe"></div>
        <div class="cr80-footer back-footer">
          <div class="cnic-boxes" aria-label="CNIC digits">
            <ng-container *ngFor="let ch of cnicDigits(); let idx = index">
              <span class="cnic-box">{{ ch }}</span>
              <span class="cnic-dash" *ngIf="idx === 4 || idx === 11">-</span>
            </ng-container>
          </div>
          <div class="return-note">
            This card is the property of the University of Sindh. If found, please return it to the Hostel Office.
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .rcp-wrap { display: flex; flex-direction: column; gap: 0.65rem; max-width: 430px; width: 100%; }
    .rcp-toggle { display: inline-flex; background: #f1f5f9; border-radius: 8px; padding: 3px; align-self: flex-start; border: 1px solid #e2e8f0; }
    .rcp-toggle button { border: none; background: transparent; padding: 0.35rem 0.85rem; border-radius: 6px; font-size: 0.8rem; font-weight: 700; color: #475569; cursor: pointer; }
    .rcp-toggle button.active { background: #015C3A; color: #fff; }

    .cr80-card {
      aspect-ratio: 85.6 / 54;
      width: 100%;
      border-radius: 12px;
      overflow: hidden;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      box-shadow: 0 8px 22px rgba(1, 56, 40, 0.16);
      display: flex;
      flex-direction: column;
    }

    .cr80-header {
      background: #015C3A;
      padding: 0.55rem 0.75rem;
      display: flex;
      align-items: center;
      gap: 0.55rem;
      min-height: 54px;
      position: relative;
    }
    .cr80-logo { flex-shrink: 0; display: flex; align-items: center; }
    .cr80-head-text { flex: 1; min-width: 0; }
    .uni-title { color: #ffffff; font-weight: 800; font-size: 0.84rem; letter-spacing: 0.02em; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .uni-sub { color: #e2e8f0; font-size: 0.56rem; letter-spacing: 0.04em; margin-top: 1px; }
    .hostel-sub { color: #F5DC7A; font-size: 0.66rem; font-weight: 700; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .cr80-head-badge { color: #C9A227; font-size: 0.66rem; font-weight: 800; text-align: right; line-height: 1.15; flex-shrink: 0; }

    .gold-stripe { height: 3px; background: #C9A227; flex-shrink: 0; }

    .cr80-body { flex: 1; background: #ffffff; padding: 0.5rem 0.7rem; position: relative; min-height: 0; overflow: hidden; }
    .front-body { display: flex; gap: 0.65rem; align-items: stretch; }
    .photo-box {
      width: 66px;
      height: 78px;
      border: 1.5px solid #015C3A;
      background: #f8fafc;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }
    .front-fields { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: space-between; }
    .top-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.4rem; }
    .field-block { display: flex; flex-direction: column; min-width: 0; }
    .name-block { flex: 1; min-width: 0; }
    .id-block { display: flex; flex-direction: column; align-items: flex-end; flex-shrink: 0; }
    .id-val { font-size: 0.68rem !important; color: #013828 !important; }
    .inline-field { display: flex; align-items: baseline; gap: 0.3rem; min-width: 0; }
    .lbl { font-family: Helvetica, Arial, sans-serif; font-size: 0.6rem; color: #475569; flex-shrink: 0; }
    .val { font-family: 'Times New Roman', Times, serif; font-style: italic; font-weight: 700; font-size: 0.72rem; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .val.upper { text-transform: uppercase; font-size: 0.76rem; }
    .val.red { color: #b91c1c; }

    .bottom-body-row { display: flex; justify-content: space-between; align-items: flex-end; gap: 0.4rem; }
    .sig-box { display: flex; flex-direction: column; align-items: center; flex-shrink: 0; }
    .sig-line { width: 72px; border-top: 1px solid #334155; margin-bottom: 2px; }
    .sig-lbl { font-size: 0.52rem; font-weight: 800; color: #334155; letter-spacing: 0.03em; }

    .cr80-footer { background: #015C3A; padding: 0.35rem 0.7rem; flex-shrink: 0; }
    .front-footer .prog-line { color: #F5DC7A; font-size: 0.62rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .front-footer .sess-line { color: #ffffff; font-size: 0.62rem; font-weight: 700; margin-top: 1px; }

    .back-header { justify-content: space-between; }
    .back-hostel { color: #ffffff; font-size: 0.82rem; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .back-sub { color: #F5DC7A; font-size: 0.6rem; font-weight: 700; margin-top: 2px; }
    .qr-tile { width: 52px; height: 52px; background: #ffffff; border: 1.5px solid #C9A227; border-radius: 5px; padding: 2px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; }
    .qr-tile img { width: 100%; height: 100%; object-fit: contain; display: block; }
    .qr-fallback { font-size: 0.7rem; font-weight: 800; color: #013828; }

    .back-body { display: flex; flex-direction: column; justify-content: center; }
    .watermark { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; opacity: 0.08; pointer-events: none; }
    .back-fields { position: relative; z-index: 1; display: flex; flex-direction: column; gap: 0.2rem; }
    .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 0.45rem; }
    .addr-field { display: flex; align-items: flex-start; gap: 0.3rem; }
    .addr-val { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; line-height: 1.2; font-size: 0.66rem; }

    .back-footer { display: flex; flex-direction: column; align-items: center; gap: 0.22rem; padding: 0.35rem 0.5rem; }
    .cnic-boxes { display: flex; align-items: center; gap: 2px; }
    .cnic-box { width: 17px; height: 18px; background: #ffffff; color: #013828; font-weight: 800; font-size: 0.68rem; border-radius: 2px; display: inline-flex; align-items: center; justify-content: center; }
    .cnic-dash { color: #ffffff; font-weight: 800; font-size: 0.75rem; padding: 0 1px; }
    .return-note { color: #e2e8f0; font-size: 0.5rem; text-align: center; line-height: 1.15; }
  `],
})
export class ResidentCardPreviewComponent {
  @Input() card: ResidentCardPreviewData | null = null;
  readonly side = signal<'front' | 'back'>('front');

  cnicDigits(): string[] {
    const digits = String(this.card?.cnic || '').replace(/\D/g, '').padEnd(13, ' ').slice(0, 13);
    return digits.split('');
  }
}
