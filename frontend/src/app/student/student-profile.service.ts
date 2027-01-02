import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map, tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { StudentPhotoService } from '../core/student-photo.service';

export type AdmissionCategory = 'Merit' | 'SelfFinance' | 'Evening';
export type ApplicantType = 'Fresh' | 'ReAllotment';
export type StudentDocumentType =
  | 'Photo'
  | 'CnicFront'
  | 'CnicBack'
  | 'AdmissionChallan'
  | 'StudentIdCard';

export interface VerifiedUniversityInfo {
  fullName: string;
  rollNumber: string;
  cnic: string;
  department: string;
  academicProgram?: string;
  program: string;
  semester: number;
  currentSemester?: number;
  cgpa: number;
  cpn?: number | null;
  academicYear: string;
  district: string;
  gender: string;
  dateOfBirth: string;
  admissionCategory?: AdmissionCategory;
}

export interface PersonalInfo {
  email: string;
  phoneNumber: string;
  profilePictureUrl?: string;
  guardianName?: string;
  guardianPhone?: string;
  guardianRelation?: string;
  homeAddress?: string;
  permanentAddress?: string;
  city?: string;
  emergencyContact?: string;
  bloodGroup?: string;
  disabilities?: string;
}

export interface HostelFormDto {
  formId: number | null;
  studentId: number;
  applicantType: ApplicantType;
  fatherName: string;
  surname: string;
  passportNo: string;
  visaValidUpto: string;
  dateOfBirth: string;
  religion: string;
  nationality: string;
  candidateContactNo: string;
  guardianName: string;
  guardianProfession: string;
  guardianNicNo: string;
  permanentAddress: string;
  postalAddress: string;
  homeTelephoneNo: string;
  guardianMobileNo: string;
  declarationAccepted: boolean;
  declarationAcceptedAt: string | null;
  status: 'Draft' | 'Submitted';
  submittedAt: string | null;
  updatedAt: string | null;
  isNew?: boolean;
}

export interface StudentDocumentDto {
  type: StudentDocumentType;
  label: string;
  required: boolean;
  uploaded: boolean;
  originalName: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  hasThumbnail: boolean;
  uploadedAt: string | null;
  version: number | null;
}

export interface StudentProfileDto {
  studentId: number;
  verifiedInfo: VerifiedUniversityInfo;
  personalInfo: PersonalInfo;
  applicantType?: ApplicantType;
  hostelForm?: HostelFormDto;
  documents?: StudentDocumentDto[];
  photo?: {
    hasPhoto: boolean;
    photoVersion: number | null;
  };
  completeness?: {
    completed: number;
    total: number;
    missing: string[];
  };
  isLocked?: boolean;
}

export interface UpdateStudentProfileRequest {
  phoneNumber?: string;
  profilePictureUrl?: string;
  guardianName?: string;
  guardianPhone?: string;
  guardianRelation?: string;
  homeAddress?: string;
  city?: string;
  emergencyContact?: string;
  bloodGroup?: string;
  disabilities?: string;
}

@Injectable({
  providedIn: 'root',
})
export class StudentProfileService {
  private http = inject(HttpClient);
  private photoService = inject(StudentPhotoService);
  private base = `${environment.apiBaseUrl}/students`;

  private syncPhoto(profile: StudentProfileDto) {
    if (profile?.photo) {
      this.photoService.setMyPhoto(profile.photo.hasPhoto, profile.photo.photoVersion);
    }
  }

  getProfile(): Observable<StudentProfileDto> {
    return this.http.get<StudentProfileDto>(`${this.base}/profile`).pipe(
      tap((p) => this.syncPhoto(p))
    );
  }

  updateProfile(data: UpdateStudentProfileRequest): Observable<StudentProfileDto> {
    return this.http.put<StudentProfileDto>(`${this.base}/profile`, data).pipe(
      tap((p) => this.syncPhoto(p))
    );
  }

  saveHostelFormDraft(data: Partial<HostelFormDto>): Observable<StudentProfileDto> {
    return this.http.put<StudentProfileDto>(`${this.base}/hostel-form`, data).pipe(
      tap((p) => this.syncPhoto(p))
    );
  }

  submitHostelForm(data: Partial<HostelFormDto>): Observable<StudentProfileDto> {
    return this.http.post<StudentProfileDto>(`${this.base}/hostel-form/submit`, data).pipe(
      tap((p) => this.syncPhoto(p))
    );
  }

  uploadDocument(
    type: StudentDocumentType,
    file: File
  ): Observable<{ document: any; profile: StudentProfileDto }> {
    const fd = new FormData();
    fd.append('file', file, file.name);
    return this.http
      .post<{ document: any; profile: StudentProfileDto }>(`${this.base}/documents/${type}`, fd)
      .pipe(
        tap((res) => {
          if (type === 'Photo') {
            this.photoService.bumpMyPhoto(res?.document?.version);
          }
          if (res?.profile) {
            this.syncPhoto(res.profile);
          }
        })
      );
  }
}
