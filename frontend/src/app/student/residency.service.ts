// ============================================================
// student/residency.service.ts — Residency & Room Change API
// ============================================================
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface ProcessingFeeChallan {
  feeId: number;
  challanNumber: string;
  amount: number;
  status: string;
  createdAt: string;
  dueDate: string;
}

export interface StudentResidencyDto {
  isExistingResident: boolean;
  residentId: number | null;
  residencyStatus: string;
  hostelName: string | null;
  blockName: string | null;
  roomNumber: string | null;
  bedLabel: string | null;
  checkInDate: string | null;
  annualFeeStatus: string;
  annualChallan?: ProcessingFeeChallan;
  canRequestRoomChange: boolean;
  allowFreshApplication: boolean;
}

export interface RoomChangeRequestDto {
  requestId: number;
  residentId: number;
  currentHostelRoom: string;
  preferredBlock?: string;
  reason: string;
  additionalDetails?: string;
  attachmentUrl?: string;
  status: string;
  adminRemarks?: string;
  createdAt: string;
}

export interface VerifyPaymentRequest {
  feeId: number;
  transactionReference: string;
  paymentMethod: string;
}

@Injectable({ providedIn: 'root' })
export class ResidencyService {
  private http = inject(HttpClient);
  private apiBase = `${environment.apiBaseUrl}`;

  /** GET /api/students/residency — identifies if student is current resident */
  getResidencyStatus(): Observable<StudentResidencyDto> {
    return this.http.get<StudentResidencyDto>(`${this.apiBase}/students/residency`);
  }

  /** POST /api/students/residency/annual-challan — generate annual fee challan */
  generateAnnualChallan(): Observable<ProcessingFeeChallan> {
    return this.http.post<ProcessingFeeChallan>(`${this.apiBase}/students/residency/annual-challan`, {});
  }

  /** POST /api/students/residency/verify-annual-fee — mark annual fee as paid */
  verifyAnnualFee(request: VerifyPaymentRequest): Observable<StudentResidencyDto> {
    return this.http.post<StudentResidencyDto>(`${this.apiBase}/students/residency/verify-annual-fee`, request);
  }

  /** GET /api/students/room-changes — list room change requests for current resident */
  getRoomChangeRequests(): Observable<RoomChangeRequestDto[]> {
    return this.http.get<RoomChangeRequestDto[]>(`${this.apiBase}/students/room-changes`);
  }

  /** POST /api/students/room-changes — submit new room change request */
  createRoomChangeRequest(formData: FormData): Observable<RoomChangeRequestDto> {
    const payload = {
      preferredBlock: formData.get('preferredBlock') as string | undefined,
      reason: formData.get('reason') as string | undefined,
      additionalDetails: formData.get('additionalDetails') as string | undefined,
    };
    return this.http.post<RoomChangeRequestDto>(`${this.apiBase}/students/room-changes`, payload);
  }
}
