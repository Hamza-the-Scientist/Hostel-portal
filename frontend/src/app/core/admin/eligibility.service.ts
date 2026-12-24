import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';
import { Observable } from 'rxjs';

export interface EligibilityRule {
  ruleId?: number;
  hostelId: number;
  ruleType: 'District' | 'Campus' | 'Program' | 'AcademicYear' | 'MinCpn';
  mode: 'Include' | 'Exclude';
  values: string[];
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface DistrictRuleDto {
  ruleId?: number;
  scope: 'Global' | 'Hostel';
  hostelId: number | null;
  districtId: number | null;
  districtIds?: Array<number | null>;
  districtName?: string;
  effect: 'Allow' | 'Block';
  note?: string | null;
  isActive: boolean;
}

export interface CategoryRuleDto {
  ruleId?: number;
  scope: 'Global' | 'Hostel';
  hostelId: number | null;
  admissionCategory: 'Merit' | 'SelfFinance' | 'Evening';
  effect: 'Allow' | 'Block';
  note?: string | null;
  isActive: boolean;
}

@Injectable({ providedIn: 'root' })
export class EligibilityService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/api/eligibility`;
  private readonly adminBase = `${environment.apiUrl}/api/admin`;

  getHostels(): Observable<any[]> {
    return this.http.get<any[]>(`${this.adminBase}/hostels`);
  }

  getStudents(): Observable<any[]> {
    return this.http.get<any[]>(`${this.adminBase}/students`);
  }

  getDistrictObjects(): Observable<Array<{ districtId: number; name: string; province: string }>> {
    return this.http.get<Array<{ districtId: number; name: string; province: string }>>(`${this.base}/district-objects`);
  }

  getDistricts(): Observable<string[]> {
    return this.http.get<string[]>(`${this.base}/districts`);
  }

  getCampuses(): Observable<string[]> {
    return this.http.get<string[]>(`${this.base}/campuses`);
  }

  // District Rules
  getDistrictRules(scope?: 'Global' | 'Hostel', hostelId?: number | null): Observable<DistrictRuleDto[]> {
    const params: Record<string, string> = {};
    if (scope) params['scope'] = scope;
    if (hostelId) params['hostelId'] = String(hostelId);
    return this.http.get<DistrictRuleDto[]>(`${this.base}/district-rules`, { params });
  }

  createDistrictRules(payload: Partial<DistrictRuleDto>): Observable<DistrictRuleDto[]> {
    return this.http.post<DistrictRuleDto[]>(`${this.base}/district-rules`, payload);
  }

  updateDistrictRule(id: number, payload: Partial<DistrictRuleDto>): Observable<DistrictRuleDto> {
    return this.http.put<DistrictRuleDto>(`${this.base}/district-rules/${id}`, payload);
  }

  deleteDistrictRule(id: number): Observable<any> {
    return this.http.delete(`${this.base}/district-rules/${id}`);
  }

  getEffectiveDistrictRules(hostelId: number): Observable<any[]> {
    return this.http.get<any[]>(`${this.base}/hostel/${hostelId}/effective-district-rules`);
  }

  // Category Rules
  getCategoryRules(scope?: 'Global' | 'Hostel', hostelId?: number | null): Observable<CategoryRuleDto[]> {
    const params: Record<string, string> = {};
    if (scope) params['scope'] = scope;
    if (hostelId) params['hostelId'] = String(hostelId);
    return this.http.get<CategoryRuleDto[]>(`${this.base}/category-rules`, { params });
  }

  upsertCategoryRule(payload: Partial<CategoryRuleDto>): Observable<CategoryRuleDto> {
    return this.http.put<CategoryRuleDto>(`${this.base}/category-rules`, payload);
  }

  // Impact Preview, Check-a-Student & Run Eligibility Check
  impactPreview(payload: { type: 'district' | 'category'; action: 'save' | 'delete'; rule: any }): Observable<{
    totalAffected: number;
    notYetVerified: number;
    underProcess: number;
  }> {
    return this.http.post<any>(`${this.base}/impact-preview`, payload);
  }

  checkStudent(studentId: number): Observable<any> {
    return this.http.get<any>(`${this.base}/check-student/${studentId}`);
  }

  runEligibilityCheck(): Observable<{ academicYear: string; checked: number; movedToIneligible: number; stillEligible: number }> {
    return this.http.post<any>(`${this.base}/run-check`, {});
  }

  // Legacy Hostel Rules (AcademicYear, Program, MinCpn, Campus)
  getRulesByHostel(hostelId: number): Observable<EligibilityRule[]> {
    return this.http.get<EligibilityRule[]>(`${this.base}/hostel/${hostelId}`);
  }

  createRule(rule: EligibilityRule): Observable<EligibilityRule> {
    return this.http.post<EligibilityRule>(this.base, rule);
  }

  updateRule(id: number, rule: Partial<EligibilityRule>): Observable<EligibilityRule> {
    return this.http.put<EligibilityRule>(`${this.base}/${id}`, rule);
  }

  deleteRule(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/${id}`);
  }
}
