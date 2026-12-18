import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

export interface StudentNotificationDto {
  notificationId: number;
  userId: number;
  title: string;
  message: string;
  isRead: boolean;
  link: string | null;
  sentAt: string;
  readAt: string | null;
}

@Component({
  selector: 'app-notifications-view',
  standalone: true,
  imports: [CommonModule, RouterLink, DatePipe],
  template: `
    <div class="view-container">
      <div class="view-header">
        <div>
          <h2>Notifications &amp; Alerts</h2>
          <p class="subtitle">Official updates about your hostel application, verification, and allotment.</p>
        </div>
        <button type="button" class="btn-refresh" (click)="loadNotifications()" [disabled]="loading()">
          {{ loading() ? 'Refreshing...' : 'Refresh' }}
        </button>
      </div>

      <div *ngIf="loading()" class="state-box">Loading notifications...</div>

      <div *ngIf="!loading() && errorMessage()" class="error-box">
        <span>{{ errorMessage() }}</span>
        <button type="button" class="btn-refresh" (click)="loadNotifications()">Retry</button>
      </div>

      <div *ngIf="!loading() && !errorMessage() && notifications().length === 0" class="state-box">
        No notifications yet.
      </div>

      <div class="notifications-list" *ngIf="!loading() && notifications().length > 0">
        <div
          class="notif-card"
          [class.unread]="!item.isRead"
          *ngFor="let item of notifications()"
          (click)="markRead(item)"
        >
          <div class="notif-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#015C3A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
              <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
            </svg>
          </div>
          <div class="notif-content">
            <div class="notif-header">
              <div class="title-wrap">
                <h4>{{ item.title }}</h4>
                <span *ngIf="!item.isRead" class="unread-dot">New</span>
              </div>
              <span class="time">{{ item.sentAt | date:'medium' }}</span>
            </div>
            <p>{{ item.message }}</p>
            <div class="notif-actions" *ngIf="item.link || !item.isRead">
              <a *ngIf="item.link" [routerLink]="item.link" class="notif-link" (click)="$event.stopPropagation()">
                Open &rarr;
              </a>
              <button
                *ngIf="!item.isRead"
                type="button"
                class="btn-mark"
                (click)="$event.stopPropagation(); markRead(item)"
              >
                Mark as read
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .view-container { max-width: 850px; margin: 0 auto; }
    .view-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; margin-bottom: 1.25rem; }
    .view-header h2 { font-size: 1.5rem; font-weight: 800; color: var(--color-primary-deep); margin: 0 0 0.25rem; }
    .subtitle { color: var(--color-text-muted); font-size: 0.9rem; margin: 0; }
    .btn-refresh { background: #fff; border: 1px solid #cbd5e1; color: #015C3A; font-weight: 700; padding: 0.45rem 0.9rem; border-radius: 8px; cursor: pointer; }
    .state-box, .error-box { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 2rem; text-align: center; color: #64748b; }
    .error-box { border-color: #fecaca; background: #fef2f2; color: #991b1b; display: flex; justify-content: space-between; align-items: center; }
    .notifications-list { display: flex; flex-direction: column; gap: 0.85rem; }
    .notif-card { display: flex; gap: 1rem; background: #FFFFFF; border: 1px solid var(--color-border); padding: 1.2rem; border-radius: 12px; transition: background 0.2s; box-shadow: var(--shadow-sm); cursor: pointer; }
    .notif-card.unread { border-left: 4px solid var(--color-primary); background: #F4FBF7; }
    .notif-icon { display: flex; align-items: flex-start; padding-top: 0.15rem; }
    .notif-content { flex: 1; }
    .notif-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.35rem; gap: 0.75rem; flex-wrap: wrap; }
    .title-wrap { display: flex; align-items: center; gap: 0.5rem; }
    .notif-header h4 { font-size: 0.95rem; font-weight: 700; color: var(--color-primary-deep); margin: 0; }
    .unread-dot { background: #015C3A; color: #fff; font-size: 0.68rem; font-weight: 700; padding: 0.1rem 0.45rem; border-radius: 999px; }
    .time { font-size: 0.78rem; color: var(--color-text-muted); }
    .notif-content p { font-size: 0.88rem; color: var(--color-text-main); margin: 0; line-height: 1.45; }
    .notif-actions { margin-top: 0.65rem; display: flex; gap: 0.85rem; align-items: center; }
    .notif-link { color: #015C3A; font-weight: 700; font-size: 0.82rem; text-decoration: none; }
    .btn-mark { background: transparent; border: none; color: #475569; font-size: 0.78rem; font-weight: 600; cursor: pointer; padding: 0; text-decoration: underline; }
  `],
})
export class NotificationsViewComponent implements OnInit {
  private http = inject(HttpClient);
  private base = `${environment.apiBaseUrl}/students/notifications`;

  readonly notifications = signal<StudentNotificationDto[]>([]);
  readonly loading = signal<boolean>(true);
  readonly errorMessage = signal<string>('');

  ngOnInit(): void {
    this.loadNotifications();
  }

  loadNotifications(): void {
    this.loading.set(true);
    this.errorMessage.set('');
    this.http
      .get<StudentNotificationDto[]>(this.base)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (list) => this.notifications.set(list),
        error: (err) => {
          this.errorMessage.set(err?.error?.message || 'Failed to load notifications.');
        },
      });
  }

  markRead(item: StudentNotificationDto): void {
    if (item.isRead) return;
    this.http.put(`${this.base}/${item.notificationId}/read`, {}).subscribe({
      next: () => {
        this.notifications.set(
          this.notifications().map((n) =>
            n.notificationId === item.notificationId
              ? { ...n, isRead: true, readAt: new Date().toISOString() }
              : n
          )
        );
      },
      error: () => {},
    });
  }
}
