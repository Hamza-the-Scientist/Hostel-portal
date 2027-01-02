// src/app/core/admin/admin.service.ts
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpEvent } from '@angular/common/http';
import { environment } from '../../environments/environment';
import { Observable } from 'rxjs';
import { SILENT_HTTP_ERROR } from '../../interceptors/error.interceptor';
import {
  DashboardStats,
  AllocationStatusDto,
  HostelDto,
  RoomDto,
  EligibilityRuleDto,
  StudentDto,
  ResidentDto,
  ResidentDetailDto,
  ApplicationDto,
  ApplicationDetailDto,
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
  getDashboardStats(silent = false): Observable<DashboardStats> {
    const options = silent ? { context: new HttpContext().set(SILENT_HTTP_ERROR, true) } : {};
    return this.http.get<DashboardStats>(`${this.base}/dashboard`, options);
  }

  // Allocation status
  getAllocationStatus(): Observable<AllocationStatusDto> {
    return this.http.get<AllocationStatusDto>(`${this.base}/allocation/status`);
  }
  setAllocationStatus(open: boolean, deadline?: string): Observable<AllocationStatusDto> {
    const body: { open: boolean; deadline?: string } = { open };
    if (deadline) body.deadline = deadline;
    return this.http.put<AllocationStatusDto>(`${this.base}/allocation/status`, body);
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
  uploadHostelImages(id: number, files: File[]): Observable<HttpEvent<{ images: any[] }>> {
    const fd = new FormData();
    for (const f of files) {
      fd.append('files', f, f.name);
    }
    return this.http.post<{ images: any[] }>(`${this.base}/hostels/${id}/images`, fd, {
      reportProgress: true,
      observe: 'events',
    });
  }
  deleteHostelImage(hostelId: number, imageId: number): Observable<{ images: any[] }> {
    return this.http.delete<{ images: any[] }>(`${this.base}/hostels/${hostelId}/images/${imageId}`);
  }
  reorderHostelImages(hostelId: number, imageIds: number[]): Observable<{ images: any[] }> {
    return this.http.put<{ images: any[] }>(`${this.base}/hostels/${hostelId}/images/order`, { imageIds });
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
  updateRoomById(
    roomId: number,
    dto: { roomNumber: string; capacity: number; status: 'Available' | 'Maintenance' }
  ): Observable<RoomDetailDto> {
    return this.http.put<RoomDetailDto>(`${this.base}/rooms/${roomId}`, dto);
  }
  deleteRoomById(roomId: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.base}/rooms/${roomId}`);
  }

  // Eligibility rules
  getEligibilityRules(hostelId: number): Observable<EligibilityRuleDto[]> {
    return this.http.get<EligibilityRuleDto[]>(`${this.base}/hostels/${hostelId}/eligibility`);
  }
  saveEligibilityRules(hostelId: number, rules: EligibilityRuleDto[]): Observable<void> {
    return this.http.put<void>(`${this.base}/hostels/${hostelId}/eligibility`, rules);
  }

  // Students
  searchStudents(rawParams: { name?: string | null; cnic?: string | null; rollNumber?: string | null } = {}): Observable<StudentDto[]> {
    const params: Record<string, string> = {};
    if (rawParams.name && rawParams.name.trim()) params['name'] = rawParams.name.trim();
    if (rawParams.cnic && rawParams.cnic.trim()) params['cnic'] = rawParams.cnic.trim();
    if (rawParams.rollNumber && rawParams.rollNumber.trim()) params['rollNumber'] = rawParams.rollNumber.trim();
    return this.http.get<StudentDto[]>(`${this.base}/students`, { params });
  }

  getStudentDetails(studentId: number): Observable<StudentDetailDto> {
    return this.http.get<StudentDetailDto>(`${this.base}/students/${studentId}/details`);
  }

  // Payments / Room changes / Complaints
  getPayments(status?: string | null, type?: string | null): Observable<PaymentRecordDto[]> {
    const params: Record<string, string> = {};
    if (status) params['status'] = status;
    if (type && type !== 'all') params['type'] = type;
    return this.http.get<PaymentRecordDto[]>(`${this.base}/payments`, { params });
  }
  getPaymentSlipBlob(submissionId: number): Observable<Blob> {
    return this.http.get(`${this.base}/payments/${submissionId}/slip`, { responseType: 'blob' });
  }
  verifyPaymentSubmission(submissionId: number): Observable<any> {
    return this.http.post<any>(`${this.base}/payments/${submissionId}/verify`, {});
  }
  rejectPaymentSubmission(submissionId: number, reason: string): Observable<any> {
    return this.http.post<any>(`${this.base}/payments/${submissionId}/reject`, { reason });
  }
  getRoomChangeRequests(status?: string | null): Observable<RoomChangeRecordDto[]> {
    const params: Record<string, string> = status ? { status } : {};
    return this.http.get<RoomChangeRecordDto[]>(`${this.base}/room-changes`, { params });
  }
  getComplaints(status?: string | null): Observable<ComplaintRecordDto[]> {
    const params: Record<string, string> = status ? { status } : {};
    return this.http.get<ComplaintRecordDto[]>(`${this.base}/complaints`, { params });
  }

  // Residents & Challans
  getResidents(filter: any = {}): Observable<ResidentDto[]> {
    return this.http.get<ResidentDto[]>(`${this.base}/residents`, { params: filter });
  }
  getResidentDetails(residentId: number): Observable<ResidentDetailDto> {
    return this.http.get<ResidentDetailDto>(`${this.base}/residents/${residentId}/details`);
  }
  assignChallan(residentId: number): Observable<any> {
    return this.http.post<any>(`${this.base}/residents/${residentId}/challan`, {});
  }
  getAssignRoomOptions(applicationId: number): Observable<any> {
    return this.http.get<any>(`${this.base}/applications/${applicationId}/assign-room/options`);
  }
  assignRoomManually(applicationId: number, payload: { bedId: number; reason: string }): Observable<any> {
    return this.http.post<any>(`${this.base}/applications/${applicationId}/assign-room`, payload);
  }
  removeManualAssignment(applicationId: number, reason: string): Observable<any> {
    return this.http.post<any>(`${this.base}/applications/${applicationId}/remove-assignment`, { reason });
  }
  getEligibleApplicantsForBed(bedId: number): Observable<any> {
    return this.http.get<any>(`${this.base}/beds/${bedId}/eligible-applicants`);
  }
  previewBulkResidentChallans(params: {
    scope: 'all' | 'filtered' | 'selected';
    hostelId?: number;
    residentIds?: number[];
  }): Observable<any> {
    const q: Record<string, string> = { scope: params.scope };
    if (params.hostelId) q['hostelId'] = String(params.hostelId);
    if (params.residentIds?.length) q['residentIds'] = params.residentIds.join(',');
    return this.http.get<any>(`${this.base}/residents/challans/bulk/preview`, { params: q });
  }
  assignBulkResidentChallans(payload: {
    scope: 'all' | 'filtered' | 'selected';
    hostelId?: number;
    residentIds?: number[];
    dueDate: string;
    notify: boolean;
  }): Observable<{ assigned: number; skipped: any[]; failed: any[] }> {
    return this.http.post<{ assigned: number; skipped: any[]; failed: any[] }>(
      `${this.base}/residents/challans/bulk`,
      payload
    );
  }
  regenerateResidentCard(residentId: number): Observable<{ message: string; cardToken: string }> {
    return this.http.post<{ message: string; cardToken: string }>(`${this.base}/residents/${residentId}/regenerate-card`, {});
  }
  getResidentCardPreview(residentId: number): Observable<any> {
    return this.http.get<any>(`${this.base}/residents/${residentId}/card/preview`);
  }
  downloadResidentCardPdf(residentId: number): Observable<Blob> {
    return this.http.get(`${this.base}/residents/${residentId}/card/pdf`, {
      responseType: 'blob',
    });
  }
  verifyChallan(
    challanId: number,
    dto: { transactionReference: string; paymentDate?: string; notes?: string }
  ): Observable<any> {
    return this.http.post<any>(`${this.base}/challans/${challanId}/verify`, dto);
  }
  rejectChallan(challanId: number, reason: string): Observable<any> {
    return this.http.post<any>(`${this.base}/challans/${challanId}/reject`, { reason });
  }

  // Applications
  getApplications(filter: any = {}): Observable<ApplicationDto[]> {
    return this.http.get<ApplicationDto[]>(`${this.base}/applications`, { params: filter });
  }
  getApplicationDetails(applicationId: number): Observable<ApplicationDetailDto> {
    return this.http.get<ApplicationDetailDto>(`${this.base}/applications/${applicationId}/details`);
  }
  verifyApplicationFee(applicationId: number): Observable<ApplicationDetailDto> {
    return this.http.post<ApplicationDetailDto>(`${this.base}/applications/${applicationId}/verify-fee`, {});
  }
  updateApplicationStatus(
    applicationId: number,
    status: string,
    reason?: string
  ): Observable<ApplicationDetailDto> {
    return this.http.put<ApplicationDetailDto>(`${this.base}/applications/${applicationId}/status`, {
      status,
      reason,
    });
  }
  addApplicationRemark(applicationId: number, remark: string): Observable<ApplicationDetailDto> {
    return this.http.post<ApplicationDetailDto>(`${this.base}/applications/${applicationId}/remarks`, { remark });
  }
  reviewApplicationDocument(
    applicationId: number,
    docType: string,
    decision: 'Accepted' | 'Rejected',
    reason?: string
  ): Observable<ApplicationDetailDto> {
    return this.http.post<ApplicationDetailDto>(
      `${this.base}/applications/${applicationId}/documents/${docType}/review`,
      { decision, reason }
    );
  }
  extendAllocationDeadline(applicationId: number, days: number, reason: string): Observable<any> {
    return this.http.post<any>(`${this.base}/applications/${applicationId}/extend-deadline`, { days, reason });
  }
  requeueExpiredToWaitlist(applicationId: number, reason: string): Observable<any> {
    return this.http.post<any>(`${this.base}/applications/${applicationId}/requeue-waitlist`, { reason });
  }

  // District Quotas
  getHostelQuotas(hostelId: number): Observable<any> {
    return this.http.get<any>(`${this.base}/hostels/${hostelId}/quotas`);
  }
  saveHostelQuotas(hostelId: number, quotas: Array<{ district: string; seats: number }>): Observable<any> {
    return this.http.put<any>(`${this.base}/hostels/${hostelId}/quotas`, { quotas });
  }

  // Merit & Allocation (Round-based)
  runEligibilityCheck(roundNumber?: number): Observable<any> {
    return this.http.post<any>(`${this.base}/merit/run-eligibility`, roundNumber ? { roundNumber } : {});
  }
  getMeritRoundReadiness(roundId: number): Observable<any> {
    return this.http.get<any>(`${this.base}/merit/rounds/${roundId}/readiness`);
  }
  previewStartNextRound(roundId: number): Observable<any> {
    return this.http.get<any>(`${this.base}/merit/rounds/${roundId}/start-next/preview`);
  }
  startNextRound(roundId: number): Observable<any> {
    return this.http.post<any>(`${this.base}/merit/rounds/${roundId}/start-next`, { confirm: true });
  }
  generateMerit(roundNumber?: number): Observable<any> {
    return this.http.post<any>(`${this.base}/merit/generate`, roundNumber ? { roundNumber } : {});
  }
  allocateRooms(roundNumber?: number): Observable<any> {
    return this.http.post<any>(`${this.base}/merit/allocate`, roundNumber ? { roundNumber } : {});
  }
  getMeritResults(filters: Record<string, string> = {}): Observable<any> {
    return this.http.get<any>(`${this.base}/merit/results`, { params: filters });
  }
  downloadMeritRoundPdf(roundId: number): Observable<Blob> {
    return this.http.get(`${this.base}/merit/rounds/${roundId}/pdf`, {
      responseType: 'blob',
    });
  }
  getPublishPreview(roundId: number, maskCnic = true): Observable<any> {
    return this.http.get<any>(`${this.base}/merit/rounds/${roundId}/publish-preview`, {
      params: { maskCnic: String(maskCnic) },
    });
  }
  publishMeritRound(roundId: number, maskCnic = true): Observable<any> {
    return this.http.post<any>(`${this.base}/merit/rounds/${roundId}/publish`, { maskCnic });
  }
  unpublishMeritRound(roundId: number): Observable<any> {
    return this.http.post<any>(`${this.base}/merit/rounds/${roundId}/unpublish`, {});
  }
  getAdminConfig(): Observable<{ demoResetEnabled: boolean }> {
    return this.http.get<{ demoResetEnabled: boolean }>(`${this.base}/config`);
  }
  previewCycleReset(mode: 'merit_only' | 'new_applicants_all'): Observable<any> {
    return this.http.get<any>(`${this.base}/merit/reset/preview`, { params: { mode } });
  }
  executeCycleReset(mode: 'merit_only' | 'new_applicants_all', confirmText: string): Observable<any> {
    return this.http.post<any>(`${this.base}/merit/reset`, { mode, confirmText });
  }
  runComplianceCheck(): Observable<any> {
    return this.http.get<any>(`${this.base}/allocation/compliance-check`);
  }

  // Seat Distribution
  getSeatDistributionSummary(academicYear?: string, roundNumber?: number): Observable<any> {
    const params: Record<string, string> = {};
    if (academicYear) params['academicYear'] = academicYear;
    if (roundNumber) params['roundNumber'] = String(roundNumber);
    return this.http.get<any>(`${this.base}/seat-distribution/summary`, { params });
  }
  getSeatDistributionPreview(hostelId: number, academicYear?: string, roundNumber?: number): Observable<any> {
    const params: Record<string, string> = { hostelId: String(hostelId) };
    if (academicYear) params['academicYear'] = academicYear;
    if (roundNumber) params['roundNumber'] = String(roundNumber);
    return this.http.get<any>(`${this.base}/seat-distribution/preview`, { params });
  }
  distributeSeats(payload: { hostelId?: number; all?: boolean; academicYear?: string; roundNumber?: number }): Observable<any> {
    return this.http.post<any>(`${this.base}/seat-distribution/distribute`, payload);
  }

  // Settings
  getSettings(): Observable<AdminSettingsDto> {
    return this.http.get<AdminSettingsDto>(`${this.base}/settings`);
  }
  updateSettings(dto: Partial<AdminSettingsDto>): Observable<AdminSettingsDto> {
    return this.http.put<AdminSettingsDto>(`${this.base}/settings`, dto);
  }

  // Room Change & Complaints actions
  getAvailableBedsForResident(residentId: number): Observable<Array<{ bedId: number; bedLabel: string; roomNumber: string; blockName: string; hostelName: string }>> {
    return this.http.get<any[]>(`${this.base}/room-changes/available-beds`, { params: { residentId: String(residentId) } });
  }
  updateRoomChangeStatus(requestId: number, payload: { status: string; note?: string; newBedId?: number }): Observable<any> {
    return this.http.put(`${this.base}/room-changes/${requestId}/status`, payload);
  }
  updateComplaintStatus(complaintId: number, payload: { status: string; note?: string }): Observable<any> {
    return this.http.put(`${this.base}/complaints/${complaintId}/status`, payload);
  }
  getComplaintAttachmentUrl(complaintId: number): string {
    return `${this.base}/complaints/${complaintId}/attachment`;
  }

  // News Bar
  getNewsBar(): Observable<{ enabled: boolean; speed?: number; items: any[] }> {
    return this.http.get<any>(`${this.base}/news-bar`);
  }
  updateNewsBar(payload: { enabled: boolean; speed?: number; items: any[] }): Observable<{ enabled: boolean; speed?: number; items: any[] }> {
    return this.http.put<any>(`${this.base}/news-bar`, payload);
  }

  // Feedback
  getFeedbackList(filters: Record<string, string> = {}): Observable<any> {
    return this.http.get<any>(`${this.base}/feedback`, { params: filters });
  }
  getFeedbackDetail(feedbackId: number): Observable<any> {
    return this.http.get<any>(`${this.base}/feedback/${feedbackId}`);
  }
  updateFeedbackStatus(feedbackId: number, status: 'New' | 'Read' | 'Archived'): Observable<any> {
    return this.http.put<any>(`${this.base}/feedback/${feedbackId}/status`, { status });
  }
}
