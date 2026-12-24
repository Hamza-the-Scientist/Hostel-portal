import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { BadgeColor } from '../core/models/application-status';

export interface JourneyStepDto {
  no: number;
  title: string;
  state: 'done' | 'current' | 'locked';
  detail: string;
}

export interface JourneyPreferenceDto {
  prefId: number;
  hostelId: number;
  hostelName: string;
  preferenceOrder: number;
}

export interface JourneyResponseDto {
  statusKey: string;
  statusLabel: string;
  badgeColor: BadgeColor;
  ineligibleReason?: string | null;
  profile: {
    complete: boolean;
    missing: string[];
  };
  application: {
    applicationId: number;
    academicYear: string;
    status: string;
    statusLabel: string;
    submittedAt: string | null;
    confirmedAt: string | null;
    allocation?: {
      allocationId: number;
      status: string;
      hostelName: string | null;
      blockName: string | null;
      roomNumber: string | null;
      bedLabel: string | null;
      deadlineAt: string | null;
      cardToken: string | null;
    } | null;
    preferences: JourneyPreferenceDto[];
  } | null;
  steps: JourneyStepDto[];
  nextAction: { label: string; route: string } | null;
  sidebarLocks: {
    hostelApplication: { locked: boolean; reason: string | null };
    myHostel: { locked: boolean; reason: string | null };
  };
  serverNow: string;
}

export interface EligibleHostelDto {
  hostelId: number;
  name: string;
  gender: string;
  location: string;
  totalCapacity: number;
  availableBeds: number;
  rating: number;
  keyAmenities: string[];
  isEligible: boolean;
  eligible?: boolean;
  reasons?: string[];
  eligibilityReason: string;
}

export interface EligibleHostelsResponseDto {
  allBlocked: boolean;
  primaryReason: string | null;
  hostels: EligibleHostelDto[];
}

@Injectable({ providedIn: 'root' })
export class StudentJourneyService {
  private http = inject(HttpClient);
  private base = `${environment.apiBaseUrl}/students`;

  readonly journey = signal<JourneyResponseDto | null>(null);

  loadJourney(): Observable<JourneyResponseDto> {
    return this.http.get<JourneyResponseDto>(`${this.base}/journey`).pipe(
      tap((j) => this.journey.set(j))
    );
  }

  getEligibleHostels(): Observable<EligibleHostelsResponseDto> {
    return this.http.get<EligibleHostelsResponseDto>(`${this.base}/eligible-hostels`);
  }

  submitApplication(hostelIds: number[]): Observable<JourneyResponseDto> {
    return this.http.post<JourneyResponseDto>(`${this.base}/application`, { hostelIds }).pipe(
      tap((j) => this.journey.set(j))
    );
  }

  updatePreferences(hostelIds: number[]): Observable<JourneyResponseDto> {
    return this.http.put<JourneyResponseDto>(`${this.base}/application/preferences`, { hostelIds }).pipe(
      tap((j) => this.journey.set(j))
    );
  }

  confirmApplication(): Observable<JourneyResponseDto> {
    return this.http.post<JourneyResponseDto>(`${this.base}/application/confirm`, { confirmed: true }).pipe(
      tap((j) => this.journey.set(j))
    );
  }
}
