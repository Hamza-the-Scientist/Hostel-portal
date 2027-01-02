import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { finalize, shareReplay, tap } from 'rxjs/operators';
import { environment } from '../environments/environment';

export interface PublicMeritSummaryResponse {
  hasPublished: boolean;
  lists: Array<{
    roundNumber: number;
    academicYear: string;
    version: number;
    publishedAt: string;
    feeDeadline: string | null;
    counts: { allocated: number; waitlisted: number; total: number };
  }>;
}

@Injectable({ providedIn: 'root' })
export class PublicMeritService {
  private readonly http = inject(HttpClient);

  private summaryCache: { data: PublicMeritSummaryResponse; fetchedAt: number } | null = null;
  private inFlightSummary$: Observable<PublicMeritSummaryResponse> | null = null;

  private listsCache: { data: any; fetchedAt: number } | null = null;
  private inFlightLists$: Observable<any> | null = null;

  private readonly cacheTtlMs = 30_000;

  getSummary(forceRefresh = false): Observable<PublicMeritSummaryResponse> {
    if (!forceRefresh && this.summaryCache && Date.now() - this.summaryCache.fetchedAt < this.cacheTtlMs) {
      return of(this.summaryCache.data);
    }
    if (!forceRefresh && this.inFlightSummary$) {
      return this.inFlightSummary$;
    }
    const req$ = this.http
      .get<PublicMeritSummaryResponse>(`${environment.apiBaseUrl}/public/merit-lists/summary`)
      .pipe(
        tap((res) => {
          this.summaryCache = { data: res, fetchedAt: Date.now() };
        }),
        finalize(() => {
          this.inFlightSummary$ = null;
        }),
        shareReplay(1)
      );
    this.inFlightSummary$ = req$;
    return req$;
  }

  getLists(forceRefresh = false): Observable<any> {
    if (!forceRefresh && this.listsCache && Date.now() - this.listsCache.fetchedAt < this.cacheTtlMs) {
      return of(this.listsCache.data);
    }
    if (!forceRefresh && this.inFlightLists$) {
      return this.inFlightLists$;
    }
    const req$ = this.http.get<any>(`${environment.apiBaseUrl}/public/merit-lists`).pipe(
      tap((res) => {
        this.listsCache = { data: res, fetchedAt: Date.now() };
      }),
      finalize(() => {
        this.inFlightLists$ = null;
      }),
      shareReplay(1)
    );
    this.inFlightLists$ = req$;
    return req$;
  }

  getRoundEntries(roundNumber: number, params: Record<string, string> = {}): Observable<any> {
    return this.http.get<any>(`${environment.apiBaseUrl}/public/merit-lists/${roundNumber}`, {
      params,
    });
  }
}
