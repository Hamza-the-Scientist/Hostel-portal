// src/app/core/admin/admin.service.ts
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';
import { Observable } from 'rxjs';
import {
  DashboardStats,
  AllocationStatusDto,
  HostelDto,
  RoomDto,
  EligibilityRuleDto,
  StudentDto,
  ResidentDto,
  ApplicationDto,
  MeritResultDto,
  AdminSettingsDto,
  RoomHostelSummaryDto,
  RoomOverviewDto,
  RoomDetailDto,
  StudentDetailDto,
  PaymentRecordDto,
  RoomChangeRecordDto,
  ComplaintRecordDto
} from '../models/admin.model';

@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl ? environment.apiBaseUrl + '/admin' : environment.apiUrl + '/api/admin'}`;

  // Dashboard
  getDashboardStats(): Observable<DashboardStats> {
    return this.http.get<DashboardStats>(`${this.base}/dashboard`);
  }

  // Allocation status
  getAllocationStatus(): Observable<AllocationStatusDto> {
    return this.http.get<AllocationStatusDto>(`${this.base}/allocation/status`);
  }
  setAllocationStatus(open: boolean): Observable<void> {
    return this.http.put<void>(`${this.base}/allocation/status`, { open });
  }

  // Hostels
  getHostels(): Observable<HostelDto[]> {
    return this.http.get<HostelDto[]>(`${this.base}/hostels`);
  }
  createHostel(dto: HostelDto): Observable<HostelDto> {
    return this.http.post<HostelDto>(`${this.base}/hostels`, dto);
  }
  updateHostel(id: number, dto: HostelDto): Observable<HostelDto> {
    return this.http.put<HostelDto>(`${this.base}/hostels/${id}`, dto);
  }
  deactivateHostel(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/hostels/${id}`);
  }

  // Rooms (nested under hostels)
  getRooms(hostelId: number): Observable<RoomDto[]> {
    return this.http.get<RoomDto[]>(`${this.base}/hostels/${hostelId}/rooms`);
  }
  createRoom(hostelId: number, dto: RoomDto): Observable<RoomDto> {
    return this.http.post<RoomDto>(`${this.base}/hostels/${hostelId}/rooms`, dto);
  }
  updateRoom(hostelId: number, roomId: number, dto: RoomDto): Observable<RoomDto> {
    return this.http.put<RoomDto>(`${this.base}/hostels/${hostelId}/rooms/${roomId}`, dto);
  }
  deactivateRoom(hostelId: number, roomId: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/hostels/${hostelId}/rooms/${roomId}`);
  }

  // Rooms drill-down (occupancy computed server-side from beds + allocations)
  getRoomHostelSummary(): Observable<RoomHostelSummaryDto[]> {
    return this.http.get<RoomHostelSummaryDto[]>(`${this.base}/rooms/hostels`);
  }
  getRoomsOverview(filter: { hostelId?: number | null; status?: string; block?: string; floor?: string; search?: string } = {}): Observable<RoomOverviewDto[]> {
    const params: Record<string, string> = {};
    if (filter.hostelId) params['hostelId'] = String(filter.hostelId);
    if (filter.status && filter.status !== 'all') params['status'] = filter.status;
    if (filter.block && filter.block !== 'all') params['block'] = filter.block;
    if (filter.floor && filter.floor !== 'all') params['floor'] = filter.floor;
    if (filter.search && filter.search.trim()) params['search'] = filter.search.trim();
    return this.http.get<RoomOverviewDto[]>(`${this.base}/rooms`, { params });
  }
  getRoomDetail(roomId: number): Observable<RoomDetailDto> {
    return this.http.get<RoomDetailDto>(`${this.base}/rooms/${roomId}`);
  }

  // Eligibility rules
  getEligibilityRules(hostelId: number): Observable<EligibilityRuleDto[]> {
    return this.http.get<EligibilityRuleDto[]>(`${this.base}/hostels/${hostelId}/eligibility`);
  }
  saveEligibilityRules(hostelId: number, rules: EligibilityRuleDto[]): Observable<void> {
    return this.http.put<void>(`${this.base}/hostels/${hostelId}/eligibility`, rules);
  }

  // Students
  searchStudents(params: any): Observable<StudentDto[]> {
    return this.http.get<StudentDto[]>(`${this.base}/students`, { params });
  }

  getStudentDetails(studentId: number): Observable<StudentDetailDto> {
    return this.http.get<StudentDetailDto>(`${this.base}/students/${studentId}/details`);
  }

  // Payments / Room changes / Complaints
  getPayments(status?: string | null): Observable<PaymentRecordDto[]> {
    const params: Record<string, string> = status ? { status } : {};
    return this.http.get<PaymentRecordDto[]>(`${this.base}/payments`, { params });
  }
  getRoomChangeRequests(status?: string | null): Observable<RoomChangeRecordDto[]> {
    const params: Record<string, string> = status ? { status } : {};
    return this.http.get<RoomChangeRecordDto[]>(`${this.base}/room-changes`, { params });
  }
  getComplaints(status?: string | null): Observable<ComplaintRecordDto[]> {
    const params: Record<string, string> = status ? { status } : {};
    return this.http.get<ComplaintRecordDto[]>(`${this.base}/complaints`, { params });
  }

  // Residents
  getResidents(filter: any = {}): Observable<ResidentDto[]> {
    return this.http.get<ResidentDto[]>(`${this.base}/residents`, { params: filter });
  }
  assignChallan(residentId: number, amount: number): Observable<void> {
    return this.http.post<void>(`${this.base}/residents/${residentId}/challan`, { amount });
  }

  // Applications
  getApplications(filter: any = {}): Observable<ApplicationDto[]> {
    return this.http.get<ApplicationDto[]>(`${this.base}/applications`, { params: filter });
  }

  // Merit & Allocation
  runEligibilityCheck(): Observable<void> {
    return this.http.post<void>(`${this.base}/merit/run-eligibility`, {});
  }
  generateMerit(): Observable<void> {
    return this.http.post<void>(`${this.base}/merit/generate`, {});
  }
  allocateRooms(): Observable<void> {
    return this.http.post<void>(`${this.base}/merit/allocate`, {});
  }
  startSecondRound(): Observable<void> {
    return this.http.post<void>(`${this.base}/merit/second-round`, {});
  }
  getMeritResults(): Observable<MeritResultDto[]> {
    return this.http.get<MeritResultDto[]>(`${this.base}/merit/results`);
  }

  // Settings
  getSettings(): Observable<AdminSettingsDto> {
    return this.http.get<AdminSettingsDto>(`${this.base}/settings`);
  }
  updateSettings(dto: AdminSettingsDto): Observable<AdminSettingsDto> {
    return this.http.put<AdminSettingsDto>(`${this.base}/settings`, dto);
  }
}
