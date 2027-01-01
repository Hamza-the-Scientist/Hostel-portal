import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { map, tap } from 'rxjs/operators';
import { environment } from '../environments/environment';
import { AuthService } from './auth.service';
import { SILENT_HTTP_ERROR } from '../interceptors/error.interceptor';

@Injectable({ providedIn: 'root' })
export class StudentPhotoService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private cache = new Map<string, string>();
  private refCounts = new Map<string, number>();

  /** Reactive state for the logged-in student's own photo */
  readonly myHasPhoto = signal<boolean>(false);
  readonly myPhotoVersion = signal<number>(0);

  setMyPhoto(hasPhoto: boolean, version: number | null) {
    const v = version || 0;
    this.myHasPhoto.set(hasPhoto);
    if (v !== this.myPhotoVersion()) {
      this.myPhotoVersion.set(v);
    }
  }

  bumpMyPhoto(version?: number | null) {
    const next = version || Date.now();
    this.myHasPhoto.set(true);
    this.myPhotoVersion.set(next);
  }

  getObjectUrl(
    studentId: number | null | undefined,
    photoVersion: number | string | null | undefined,
    size: 'thumb' | 'full'
  ): Observable<string> {
    const idKey = studentId ? String(studentId) : 'me';
    const ver = photoVersion ?? 0;
    const cacheKey = `${idKey}:${ver}:${size}`;

    const cached = this.cache.get(cacheKey);
    if (cached) {
      this.refCounts.set(cacheKey, (this.refCounts.get(cacheKey) || 0) + 1);
      return of(cached);
    }

    const role = this.auth.userRole();
    const isAdmin = role === 'Admin' || role === 'SuperAdmin';
    const url = isAdmin && studentId
      ? `${environment.apiBaseUrl}/admin/students/${studentId}/documents/Photo/file?size=${size}&v=${ver}`
      : studentId
        ? `${environment.apiBaseUrl}/students/roommates/${studentId}/photo?size=${size}&v=${ver}`
        : `${environment.apiBaseUrl}/students/documents/Photo/file?size=${size}&v=${ver}`;

    return this.http.get(url, {
      responseType: 'blob',
      context: new HttpContext().set(SILENT_HTTP_ERROR, true),
    }).pipe(
      map((blob) => URL.createObjectURL(blob)),
      tap((objUrl) => {
        this.cache.set(cacheKey, objUrl);
        this.refCounts.set(cacheKey, (this.refCounts.get(cacheKey) || 0) + 1);
      })
    );
  }

  /** Fetches a non-cached blob URL for any student document (used in Admin Documents tab / lightbox). */
  fetchAdminDocumentBlob(
    studentId: number,
    docType: string,
    version: number | string | null | undefined,
    size?: 'thumb'
  ): Observable<Blob> {
    const sizeParam = size ? `size=${size}&` : '';
    const url = `${environment.apiBaseUrl}/admin/students/${studentId}/documents/${docType}/file?${sizeParam}v=${version || 0}`;
    return this.http.get(url, { responseType: 'blob' });
  }

  /** Fetches a non-cached blob URL for the logged-in student's own document. */
  fetchOwnDocumentBlob(
    docType: string,
    version: number | string | null | undefined,
    size?: 'thumb'
  ): Observable<Blob> {
    const sizeParam = size ? `size=${size}&` : '';
    const url = `${environment.apiBaseUrl}/students/documents/${docType}/file?${sizeParam}v=${version || 0}`;
    return this.http.get(url, { responseType: 'blob' });
  }

  releaseKey(
    studentId: number | null | undefined,
    photoVersion: number | string | null | undefined,
    size: 'thumb' | 'full'
  ) {
    const idKey = studentId ? String(studentId) : 'me';
    const ver = photoVersion ?? 0;
    const cacheKey = `${idKey}:${ver}:${size}`;
    const count = (this.refCounts.get(cacheKey) || 0) - 1;
    if (count <= 0) {
      this.refCounts.delete(cacheKey);
      const objUrl = this.cache.get(cacheKey);
      if (objUrl) {
        URL.revokeObjectURL(objUrl);
        this.cache.delete(cacheKey);
      }
    } else {
      this.refCounts.set(cacheKey, count);
    }
  }
}
