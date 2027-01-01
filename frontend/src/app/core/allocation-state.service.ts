import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { SILENT_HTTP_ERROR } from '../interceptors/error.interceptor';

export interface AllocationStateDto {
  open: boolean;
  deadline: string | null;
  accepting: boolean;
  serverNow: string;
}

@Injectable({ providedIn: 'root' })
export class AllocationStateService {
  private http = inject(HttpClient);
  private router = inject(Router);

  private readonly _state = signal<AllocationStateDto>({
    open: true,
    deadline: null,
    accepting: true,
    serverNow: new Date().toISOString(),
  });
  private readonly _nowMs = signal<number>(Date.now());
  private clockOffsetMs = 0;

  readonly state = this._state.asReadonly();
  readonly open = computed(() => this._state().open);
  readonly deadline = computed(() => this._state().deadline);
  readonly accepting = computed(() => {
    const s = this._state();
    if (!s.open) return false;
    if (s.deadline) {
      const dl = new Date(s.deadline).getTime();
      if (!isNaN(dl) && this._nowMs() >= dl) return false;
    }
    return true;
  });

  readonly countdownText = computed(() => {
    if (!this.accepting()) return '';
    const dlStr = this._state().deadline;
    if (!dlStr) return '';
    const diff = new Date(dlStr).getTime() - this._nowMs();
    if (diff <= 0) return '';
    const days = Math.floor(diff / 86400000);
    const hours = Math.floor((diff % 86400000) / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);
    const secs = Math.floor((diff % 60000) / 1000);
    return `${days}d ${hours}h ${mins}m ${secs}s`;
  });

  constructor() {
    this.refresh();

    if (typeof window !== 'undefined') {
      window.addEventListener('focus', () => this.refresh());
      setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) return;
        this.refresh();
      }, 30_000);
      setInterval(() => {
        this._nowMs.set(Date.now() + this.clockOffsetMs);
      }, 1000);
    }

    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      this.refresh();
    });
  }

  refresh(): void {
    this.http
      .get<AllocationStateDto>(`${environment.apiBaseUrl}/allocation/state`, {
        context: new HttpContext().set(SILENT_HTTP_ERROR, true),
      })
      .subscribe({
        next: (res) => this.applyState(res),
        error: () => {},
      });
  }

  refresh$(): Observable<AllocationStateDto> {
    return this.http
      .get<AllocationStateDto>(`${environment.apiBaseUrl}/allocation/state`, {
        context: new HttpContext().set(SILENT_HTTP_ERROR, true),
      })
      .pipe(tap((res) => this.applyState(res)));
  }

  applyState(res: Partial<AllocationStateDto>): void {
    const serverNowStr = res.serverNow || new Date().toISOString();
    const serverMs = new Date(serverNowStr).getTime();
    if (!isNaN(serverMs)) {
      this.clockOffsetMs = serverMs - Date.now();
      this._nowMs.set(Date.now() + this.clockOffsetMs);
    }
    const open = Boolean(res.open);
    const deadline = res.deadline ?? null;
    const accepting =
      typeof res.accepting === 'boolean'
        ? res.accepting
        : open && (!deadline || (Date.now() + this.clockOffsetMs) < new Date(deadline).getTime());
    this._state.set({ open, deadline, accepting, serverNow: serverNowStr });
  }
}
