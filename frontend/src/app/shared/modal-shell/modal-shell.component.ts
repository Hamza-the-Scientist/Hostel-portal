import {
  Component,
  EventEmitter,
  HostListener,
  Input,
  Output,
} from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-modal-shell',
  standalone: true,
  imports: [CommonModule],
  template: `
    <!-- Overlay mode (when used inline with *ngIf) vs Dialog-content mode (when inside MatDialog) -->
    <ng-container *ngIf="overlay; else shellContent">
      <div class="sd-modal-backdrop" (click)="onBackdropClick()">
        <div
          class="sd-modal-dialog"
          [class.sd-modal-dialog--confirm]="size === 'confirm'"
          [class.sd-modal-dialog--detail]="size === 'detail'"
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="title"
          (click)="$event.stopPropagation()"
        >
          <ng-container *ngTemplateOutlet="innerTpl"></ng-container>
        </div>
      </div>
    </ng-container>

    <ng-template #shellContent>
      <div
        class="sd-modal-dialog sd-modal-dialog--embedded"
        [class.sd-modal-dialog--confirm]="size === 'confirm'"
        [class.sd-modal-dialog--detail]="size === 'detail'"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="title"
      >
        <ng-container *ngTemplateOutlet="innerTpl"></ng-container>
      </div>
    </ng-template>

    <ng-template #innerTpl>
      <header class="sd-modal-header">
        <div class="sd-modal-title-wrap">
          <ng-content select="[modal-header-extra]"></ng-content>
          <div *ngIf="icon" class="sd-modal-icon" aria-hidden="true">{{ icon }}</div>
          <div class="sd-modal-titles">
            <h3 class="sd-modal-title">{{ title }}</h3>
            <p *ngIf="subtitle" class="sd-modal-subtitle">{{ subtitle }}</p>
          </div>
        </div>
        <button
          *ngIf="showClose"
          type="button"
          class="sd-modal-close"
          aria-label="Close modal"
          (click)="closed.emit()"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </header>

      <div class="sd-modal-body">
        <ng-content></ng-content>
      </div>

      <footer class="sd-modal-footer" *ngIf="hasFooter">
        <ng-content select="[modal-footer]"></ng-content>
      </footer>
    </ng-template>
  `,
  styles: [`
    .sd-modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.56);
      backdrop-filter: blur(2px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1200;
      padding: 16px;
      box-sizing: border-box;
    }

    .sd-modal-dialog {
      background: #ffffff;
      border-radius: 16px;
      box-shadow: 0 24px 48px rgba(15, 23, 42, 0.24);
      display: flex;
      flex-direction: column;
      max-height: 90vh;
      width: 100%;
      overflow: hidden;
      box-sizing: border-box;
      font-family: 'Inter', 'Segoe UI', sans-serif;
    }

    .sd-modal-dialog--detail {
      width: min(920px, 94vw);
    }

    .sd-modal-dialog--confirm {
      width: min(480px, 94vw);
    }

    .sd-modal-dialog--embedded {
      width: 100%;
      box-shadow: none;
    }

    .sd-modal-header {
      padding: 20px 24px;
      border-bottom: 1px solid #e2e8f0;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      flex-shrink: 0;
      background: #ffffff;
    }

    .sd-modal-title-wrap {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      min-width: 0;
    }

    .sd-modal-icon {
      width: 40px;
      height: 40px;
      border-radius: 10px;
      background: #f4fbf7;
      color: #015C3A;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 1.15rem;
      flex-shrink: 0;
    }

    .sd-modal-titles {
      min-width: 0;
    }

    .sd-modal-title {
      margin: 0;
      font-size: 1.18rem;
      font-weight: 800;
      color: #013828;
      line-height: 1.3;
    }

    .sd-modal-subtitle {
      margin: 4px 0 0;
      font-size: 0.86rem;
      color: #64748b;
      line-height: 1.4;
    }

    .sd-modal-close {
      min-width: 40px;
      min-height: 40px;
      width: 40px;
      height: 40px;
      border-radius: 10px;
      border: 1px solid #e2e8f0;
      background: #f8fafc;
      color: #334155;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      transition: background 0.15s ease, color 0.15s ease;
    }

    .sd-modal-close:hover {
      background: #e2e8f0;
      color: #0f172a;
    }

    .sd-modal-body {
      padding: 24px;
      overflow-y: auto;
      overflow-x: hidden;
      flex: 1 1 auto;
      display: flex;
      flex-direction: column;
      gap: 20px;
      box-sizing: border-box;
    }

    .sd-modal-body :is(table) {
      display: block;
      max-width: 100%;
      overflow-x: auto;
    }

    .sd-modal-footer {
      padding: 16px 24px;
      border-top: 1px solid #e2e8f0;
      background: #f8fafc;
      display: flex;
      justify-content: flex-end;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      flex-shrink: 0;
    }

    @media (max-width: 600px) {
      .sd-modal-backdrop {
        padding: 8px;
      }

      .sd-modal-dialog--detail,
      .sd-modal-dialog--confirm {
        width: 96vw;
      }

      .sd-modal-header {
        padding: 16px;
      }

      .sd-modal-body {
        padding: 16px;
        gap: 16px;
      }

      .sd-modal-footer {
        padding: 16px;
      }
    }
  `],
})
export class ModalShellComponent {
  @Input() title = '';
  @Input() subtitle?: string;
  @Input() icon?: string;
  @Input() size: 'detail' | 'confirm' = 'detail';
  @Input() overlay = true;
  @Input() showClose = true;
  @Input() hasFooter = true;
  @Input() closeOnBackdrop = true;
  @Input() closeOnEsc = true;

  @Output() closed = new EventEmitter<void>();

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.overlay && this.closeOnEsc) {
      this.closed.emit();
    }
  }

  onBackdropClick(): void {
    if (this.closeOnBackdrop) {
      this.closed.emit();
    }
  }
}
