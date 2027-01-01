import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Subscription, interval } from 'rxjs';
import { filter } from 'rxjs/operators';
import { AdminService } from '../../core/admin/admin.service';
import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-admin-layout',
  standalone: true,
  imports: [CommonModule, RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './admin-layout.component.html',
  styleUrl: './admin-layout.component.css'
})
export class AdminLayoutComponent implements OnInit, OnDestroy {
  private admin = inject(AdminService);
  private auth = inject(AuthService);
  private router = inject(Router);

  mobileMenuOpen = signal(false);
  readonly pendingPayments = signal(0);
  readonly pendingRoomChanges = signal(0);
  readonly pendingComplaints = signal(0);
  readonly unreadFeedback = signal(0);

  private subs = new Subscription();
  private consecutiveFailures = 0;
  private pollingStopped = false;

  ngOnInit(): void {
    this.refreshBadges();
    this.subs.add(
      this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
        this.consecutiveFailures = 0;
        this.pollingStopped = false;
        this.refreshBadges();
      })
    );
    this.subs.add(
      interval(60_000).subscribe(() => {
        if (this.pollingStopped || (typeof document !== 'undefined' && document.hidden)) {
          return;
        }
        this.refreshBadges();
      })
    );
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  refreshBadges(): void {
    if (this.pollingStopped) return;
    this.admin.getDashboardStats(true).subscribe({
      next: (s) => {
        this.consecutiveFailures = 0;
        this.pendingPayments.set(Number(s?.pendingPayments || 0));
        this.pendingRoomChanges.set(Number(s?.roomChangeRequests || 0));
        this.pendingComplaints.set(Number(s?.openComplaints || 0));
        this.unreadFeedback.set(Number((s as any)?.unreadFeedback || 0));
      },
      error: () => {
        this.consecutiveFailures++;
        if (this.consecutiveFailures >= 3) {
          this.pollingStopped = true;
        }
      },
    });
  }

  formatBadge(count: number): string {
    if (count <= 0) return '';
    return count > 99 ? '99+' : String(count);
  }

  toggleMobileMenu(): void {
    this.mobileMenuOpen.update(v => !v);
  }

  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  logout(): void {
    this.auth.logout();
  }
}
