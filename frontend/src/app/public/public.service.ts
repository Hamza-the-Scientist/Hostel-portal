import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { environment } from '../environments/environment';
import { HostelSummary, HostelDetail, NewsBarItemDto } from './public.model';

@Injectable({ providedIn: 'root' })
export class PublicService {
  private readonly http = inject(HttpClient);

  getHostels(): Observable<HostelSummary[]> {
    return this.http.get<HostelSummary[]>(`${environment.apiUrl}/api/hostels`);
  }

  getHostelById(id: number): Observable<HostelDetail | null> {
    return this.http.get<HostelDetail>(`${environment.apiUrl}/api/hostels/${id}`);
  }

  getNewsBar(): Observable<{ enabled: boolean; items: NewsBarItemDto[] }> {
    return this.http
      .get<{ enabled: boolean; items: NewsBarItemDto[] }>(`${environment.apiBaseUrl}/public/news-bar`)
      .pipe(catchError(() => of({ enabled: false, items: [] })));
  }

  getPublishedMeritLists(): Observable<any> {
    return this.http.get<any>(`${environment.apiBaseUrl}/public/merit-lists`, {
      params: { _t: String(Date.now()) },
    });
  }

  getPublishedMeritRound(roundNumber: number, params: Record<string, string> = {}): Observable<any> {
    return this.http.get<any>(`${environment.apiBaseUrl}/public/merit-lists/${roundNumber}`, {
      params: { ...params, _t: String(Date.now()) },
    });
  }
}
