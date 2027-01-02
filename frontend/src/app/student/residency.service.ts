// ============================================================
// student/residency.service.ts — Residency & Room Change API
// ============================================================
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface StudentResidencyDto {
  isExistingResident: boolean;
  residentId: number | null;
  residencyStatus: string;
  hostelName: string | null;
  blockName: string | null;
  roomNumber: string | null;
  bedLabel: string | null;
  checkInDate: string | null;
  annualFeeStatus: 'Paid' | 'Verification Pending' | 'Not Paid' | string;
  annualFeeAcademicYear?: string;
  annualFeeVerifiedAt?: string | null;
  canRequestRoomChange: boolean;
  allowFreshApplication: boolean;
}

export interface RoomChangeOptionRoom {
  roomId: number;
  roomNumber: string;
  floorNumber: number;
  vacantBeds: number;
}

export interface RoomChangeOptionBlock {
  blockId: number;
  blockName: string;
  rooms: RoomChangeOptionRoom[];
}

export interface RoomChangeOptionsDto {
  hostelId: number;
  hostelName: string;
  currentBlockId: number | null;
  currentBlockName: string | null;
  currentRoomId: number;
  currentRoomNumber: string;
  currentBedLabel: string | null;
  blocks: RoomChangeOptionBlock[];
}

export interface RoomChangeRequestDto {
  requestId: number;
  residentId: number;
  currentHostelRoom: string;
  preferredBlock?: string;
  preferredBlockId?: number | null;
  preferredBlockName?: string | null;
  preferredRoomId?: number | null;
  preferredRoomNumber?: string | null;
  reason: string;
  additionalDetails?: string;
  attachmentUrl?: string;
  status: string;
  adminRemarks?: string;
  adminNote?: string | null;
  createdAt: string;
}

@Injectable({ providedIn: 'root' })
export class ResidencyService {
  private http = inject(HttpClient);
  private apiBase = `${environment.apiBaseUrl}`;

  /** GET /api/students/residency — identifies if student is current resident */
  getResidencyStatus(): Observable<StudentResidencyDto> {
    return this.http.get<StudentResidencyDto>(`${this.apiBase}/students/residency`);
  }

  /** GET /api/students/room-change/options — blocks & vacant rooms in current hostel */
  getRoomChangeOptions(): Observable<RoomChangeOptionsDto> {
    return this.http.get<RoomChangeOptionsDto>(`${this.apiBase}/students/room-change/options`);
  }

  /** GET /api/students/room-changes — list room change requests for current resident */
  getRoomChangeRequests(): Observable<RoomChangeRequestDto[]> {
    return this.http.get<RoomChangeRequestDto[]>(`${this.apiBase}/students/room-changes`);
  }

  /** POST /api/students/room-changes — submit new room change request */
  createRoomChangeRequest(payload: {
    reason: string;
    preferredBlockId?: number | null;
    preferredRoomId?: number | null;
    additionalDetails?: string;
  }): Observable<RoomChangeRequestDto> {
    return this.http.post<RoomChangeRequestDto>(`${this.apiBase}/students/room-changes`, payload);
  }
}
