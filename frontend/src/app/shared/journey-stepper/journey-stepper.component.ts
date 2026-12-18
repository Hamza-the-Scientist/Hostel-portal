import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { JourneyResponseDto } from '../../student/student-journey.service';

@Component({
  selector: 'app-journey-stepper',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="stepper-card" *ngIf="journey as j">
      <div class="stepper-header">
        <div>
          <h3 class="stepper-title">Hostel Admission Journey</h3>
          <p class="stepper-sub">Track your 8-step application and allotment progress</p>
        </div>
        <div class="stepper-actions">
          <span class="status-pill" [ngClass]="'pill-' + j.badgeColor">
            {{ j.statusLabel }}
          </span>
          <a
            *ngIf="j.nextAction as act"
            [routerLink]="act.route"
            class="btn-next-action"
          >
            {{ act.label }} &rarr;
          </a>
        </div>
      </div>

      <div class="steps-track">
        <div
          class="step-item"
          *ngFor="let s of j.steps"
          [class.step-done]="s.state === 'done'"
          [class.step-current]="s.state === 'current'"
          [class.step-locked]="s.state === 'locked'"
        >
          <div class="step-circle">
            <span *ngIf="s.state === 'done'">&#10004;</span>
            <span *ngIf="s.state === 'current'">{{ s.no }}</span>
            <span *ngIf="s.state === 'locked'">&#128274;</span>
          </div>
          <div class="step-text">
            <div class="step-name">{{ s.no }}. {{ s.title }}</div>
            <div class="step-detail">{{ s.detail }}</div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .stepper-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 1.35rem 1.5rem;
      box-shadow: 0 2px 8px rgba(1, 56, 40, 0.06);
      font-family: 'Inter', 'Segoe UI', sans-serif;
    }
    .stepper-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
      flex-wrap: wrap;
      margin-bottom: 1.15rem;
      padding-bottom: 0.85rem;
      border-bottom: 1px solid #edf2f7;
    }
    .stepper-title { margin: 0; font-size: 1.1rem; font-weight: 700; color: #013828; }
    .stepper-sub { margin: 0.15rem 0 0; font-size: 0.82rem; color: #718096; }
    .stepper-actions { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; }
    .status-pill {
      padding: 0.32rem 0.85rem; border-radius: 999px; font-size: 0.78rem; font-weight: 700;
    }
    .pill-yellow { background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; }
    .pill-blue { background: #ebf8ff; color: #1e40af; border: 1px solid #bfdbfe; }
    .pill-green { background: #dcfce7; color: #166534; border: 1px solid #86efac; }
    .pill-red { background: #fee2e2; color: #991b1b; border: 1px solid #fca5a5; }
    .pill-gray { background: #edf2f7; color: #4a5568; border: 1px solid #cbd5e0; }

    .btn-next-action {
      padding: 0.45rem 0.95rem; border-radius: 8px; text-decoration: none;
      background: linear-gradient(135deg, #013828, #015C3A); color: #ffffff;
      font-size: 0.82rem; font-weight: 700; transition: transform 0.15s ease;
    }
    .btn-next-action:hover { transform: translateY(-1px); }

    .steps-track {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 0.75rem;
    }
    .step-item {
      display: flex; align-items: flex-start; gap: 0.65rem;
      padding: 0.65rem 0.75rem; border-radius: 10px; border: 1px solid #e2e8f0; background: #f8fafc;
    }
    .step-done { border-color: #86efac; background: #f0fdf4; }
    .step-current { border-color: #D4AF37; background: #fffbeb; box-shadow: 0 2px 6px rgba(212, 175, 55, 0.18); }
    .step-locked { opacity: 0.68; }

    .step-circle {
      width: 28px; height: 28px; border-radius: 50%; display: flex; align-items: center;
      justify-content: center; font-size: 0.78rem; font-weight: 700; flex-shrink: 0;
      background: #e2e8f0; color: #4a5568;
    }
    .step-done .step-circle { background: #015C3A; color: #ffffff; }
    .step-current .step-circle { background: #D4AF37; color: #013828; }

    .step-text { min-width: 0; }
    .step-name { font-size: 0.8rem; font-weight: 700; color: #1a202c; }
    .step-detail { font-size: 0.72rem; color: #718096; margin-top: 0.1rem; }

    @media (max-width: 960px) {
      .steps-track { grid-template-columns: repeat(2, 1fr); }
    }
    @media (max-width: 520px) {
      .steps-track { grid-template-columns: 1fr; }
    }
  `],
})
export class JourneyStepperComponent {
  @Input() journey: JourneyResponseDto | null = null;
}
