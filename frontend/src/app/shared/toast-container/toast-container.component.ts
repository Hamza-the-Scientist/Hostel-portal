import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToastService, ToastType } from '../../core/toast.service';

@Component({
  selector: 'app-toast-container',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="toast-stack" aria-label="Notifications">
      <div
        *ngFor="let t of toastSvc.toasts()"
        class="toast-card"
        [class.toast--success]="t.type === 'success'"
        [class.toast--error]="t.type === 'error'"
        [class.toast--warning]="t.type === 'warning'"
        [class.toast--info]="t.type === 'info'"
        [attr.role]="t.type === 'error' || t.type === 'warning' ? 'alert' : 'status'"
        [attr.aria-live]="t.type === 'error' || t.type === 'warning' ? 'assertive' : 'polite'"
        tabindex="0"
        (mouseenter)="toastSvc.pause(t.id)"
        (mouseleave)="toastSvc.resume(t.id)"
        (focusin)="toastSvc.pause(t.id)"
        (focusout)="toastSvc.resume(t.id)"
      >
        <div class="toast-content">
          <div class="toast-icon" aria-hidden="true">{{ iconFor(t.type) }}</div>
          <div class="toast-text">
            <div *ngIf="t.title" class="toast-title">{{ t.title }}</div>
            <div class="toast-msg">{{ t.message }}</div>
          </div>
          <button
            type="button"
            class="toast-close"
            aria-label="Dismiss notification"
            (click)="toastSvc.dismiss(t.id)"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>
        <div
          class="toast-progress"
          [style.animation-duration.ms]="t.duration"
          [style.animation-play-state]="t.paused ? 'paused' : 'running'"
        ></div>
      </div>
    </div>
  `,
  styles: [`
    .toast-stack {
      position: fixed;
      right: 20px;
      bottom: 20px;
      z-index: 10000;
      display: flex;
      flex-direction: column;
      gap: 10px;
      width: 380px;
      max-width: calc(100vw - 24px);
      pointer-events: none;
    }

    .toast-card {
      pointer-events: auto;
      position: relative;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      box-shadow: 0 12px 30px rgba(15, 23, 42, 0.16);
      overflow: hidden;
      animation: toastSlideIn 200ms cubic-bezier(0.22, 1, 0.36, 1);
      outline: none;
    }

    .toast-card:focus-visible {
      box-shadow: 0 0 0 3px rgba(1, 92, 58, 0.28), 0 12px 30px rgba(15, 23, 42, 0.16);
    }

    .toast-content {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 13px 14px 15px;
    }

    .toast-icon {
      width: 32px;
      height: 32px;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: 0.95rem;
      flex-shrink: 0;
    }

    .toast-text {
      flex: 1;
      min-width: 0;
    }

    .toast-title {
      font-weight: 800;
      font-size: 0.9rem;
      color: #0f172a;
      margin-bottom: 2px;
    }

    .toast-msg {
      font-size: 0.86rem;
      color: #334155;
      line-height: 1.4;
      word-break: break-word;
    }

    .toast-close {
      min-width: 36px;
      min-height: 36px;
      width: 36px;
      height: 36px;
      border-radius: 8px;
      border: none;
      background: transparent;
      color: #64748b;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      transition: background 0.15s ease, color 0.15s ease;
    }

    .toast-close:hover,
    .toast-close:focus-visible {
      background: #f1f5f9;
      color: #0f172a;
      outline: none;
    }

    .toast-progress {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 4px;
      width: 100%;
      transform-origin: left;
      animation-name: toastShrink;
      animation-timing-function: linear;
      animation-fill-mode: forwards;
    }

    .toast--success .toast-icon { background: #ecfdf5; color: #015C3A; }
    .toast--success .toast-progress { background: #015C3A; }

    .toast--error .toast-icon { background: #fef2f2; color: #c53030; }
    .toast--error .toast-progress { background: #c53030; }

    .toast--warning .toast-icon { background: #fefce8; color: #b45309; }
    .toast--warning .toast-progress { background: #D4AF37; }

    .toast--info .toast-icon { background: #eff6ff; color: #1d4ed8; }
    .toast--info .toast-progress { background: #2563eb; }

    @keyframes toastSlideIn {
      from { opacity: 0; transform: translateX(24px); }
      to { opacity: 1; transform: translateX(0); }
    }

    @keyframes toastShrink {
      from { transform: scaleX(1); }
      to { transform: scaleX(0); }
    }

    @media (max-width: 600px) {
      .toast-stack {
        left: 12px;
        right: 12px;
        bottom: 12px;
        width: auto;
        max-width: none;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .toast-card { animation: none !important; }
      .toast-progress { animation: none !important; }
    }
  `],
})
export class ToastContainerComponent {
  readonly toastSvc = inject(ToastService);

  iconFor(type: ToastType): string {
    if (type === 'success') return '✓';
    if (type === 'error') return '!';
    if (type === 'warning') return '⚠';
    return 'i';
  }
}
