import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Response } from 'express';
import { EntityManager } from 'typeorm';
import { AppDataSource } from '../config/database';
import { Student } from '../entities/Student';
import { StudentProfile } from '../entities/StudentProfile';
import { Challan } from '../entities/Challan';
import { PaymentSubmission } from '../entities/PaymentSubmission';
import { Resident } from '../entities/Resident';
import { AcademicYear } from '../entities/AcademicYear';
import { ProcessingFee } from '../entities/ProcessingFee';
import { Application } from '../entities/Application';
import { ApplicationHostelPreference } from '../entities/ApplicationHostelPreference';
import { ApplicationStatusHistory } from '../entities/ApplicationStatusHistory';
import { AdminSettings } from '../entities/AdminSettings';
import { Notification } from '../entities/Notification';
import { StudentHostelForm, ApplicantType } from '../entities/StudentHostelForm';
import { StudentDocument, StudentDocumentType } from '../entities/StudentDocument';
import { universityVerificationService } from './university-verification.service';
import { EligibilityService } from './eligibility.service';
import { ApplicationStatus, getStatusMeta } from '../domain/application-status';
import { transition } from './application-transition.service';
import { AllocationEngineService } from './allocation-engine.service';
import { Allocation } from '../entities/Allocation';
import { generateChallanPdfBuffer, generateReceiptPdfBuffer } from './challan-pdf.service';
import { isAllocationAccepting } from './hostel.service';
import { getResidentFeeStatus } from './resident-fee.service';
import {
  computeValidUptoLabel,
  formatCategoryDisplay,
  formatResidentCardNumber,
  generateQrDataUrl,
  generateResidentCardPdfBuffer,
} from './resident-card-pdf.service';
import { Hostel } from '../entities/Hostel';
import { MeritResult } from '../entities/MeritResult';
import { RoomChangeRequest } from '../entities/RoomChangeRequest';
import { Complaint } from '../entities/Complaint';
import { StudentFeedback } from '../entities/StudentFeedback';
import { UPLOAD_ROOT } from './student-documents.service';
import {
  StudentDocumentsService,
  deriveApplicantType,
  detectMagicMime,
  formatCnic,
  getRequiredDocumentTypes,
  isValidPastDate,
  normalizePakMobile,
} from './student-documents.service';

const SLIP_UPLOAD_ROOT = path.resolve(__dirname, '..', '..', 'uploads', 'payment-slips');

const DOC_LABELS: Record<StudentDocumentType, string> = {
  Photo: 'Applicant Photograph (white background)',
  CnicFront: 'Applicant CNIC - Front',
  CnicBack: 'Applicant CNIC - Back',
  AdmissionChallan: 'Admission Challan',
  StudentIdCard: 'Student Identity Card',
};

export class StudentService {
  private studentRepo = AppDataSource.getRepository(Student);
  private profileRepo = AppDataSource.getRepository(StudentProfile);
  private formRepo = AppDataSource.getRepository(StudentHostelForm);
  private docRepo = AppDataSource.getRepository(StudentDocument);
  private docsService = new StudentDocumentsService();

  private async loadStudentContext(userId: number) {
    const student = await this.studentRepo.findOne({
      where: { userId },
      relations: [
        'user',
        'profile',
        'district',
        'universityRecord',
        'universityRecord.department',
        'universityRecord.program',
      ],
    });

    if (!student) {
      throw { status: 404, message: 'Student profile not found.' };
    }

    const [verifiedRec, activeResident] = await Promise.all([
      universityVerificationService.findByCnicOrRoll(student.cnic, student.registrationNumber),
      AppDataSource.getRepository(Resident)
        .createQueryBuilder('r')
        .leftJoin('r.allocation', 'alloc')
        .where('alloc.studentId = :sid AND r.isCurrentResident = :cur', {
          sid: student.studentId,
          cur: true,
        })
        .getOne(),
    ]);

    const record = student.universityRecord;
    const fullName =
      verifiedRec?.fullName ||
      `${student.user?.firstName || ''} ${student.user?.lastName || ''}`.trim();
    const semester = verifiedRec?.currentSemester ?? record?.semester ?? 1;
    const academicYear = verifiedRec?.academicYear || '2025-2026';
    const applicantType: ApplicantType = deriveApplicantType(
      semester,
      academicYear,
      !!activeResident
    );

    const verifiedInfo = {
      fullName,
      rollNumber: verifiedRec?.rollNumber || student.registrationNumber,
      cnic: formatCnic(verifiedRec?.cnic || student.cnic) || student.cnic,
      department: verifiedRec?.department || record?.department?.name || '',
      academicProgram: verifiedRec?.academicProgram || record?.program?.name || '',
      program: verifiedRec?.academicProgram || record?.program?.name || '',
      academicYear,
      currentSemester: semester,
      semester,
      cgpa: verifiedRec?.cgpa ?? Number(record?.cgpa ?? 0),
      cpn: verifiedRec?.cpn ?? (record?.cpn !== null && record?.cpn !== undefined ? Number(record.cpn) : null),
      district: verifiedRec?.district || student.district?.name || '',
      gender: verifiedRec?.gender || student.gender || '',
      dateOfBirth: verifiedRec?.dateOfBirth || student.dateOfBirth || '',
      admissionCategory: verifiedRec?.admissionCategory || 'Merit',
    };

    return { student, verifiedRec, verifiedInfo, applicantType };
  }

  private computeCompleteness(
    formData: Partial<StudentHostelForm> | null,
    applicantType: ApplicantType,
    uploadedTypes: Set<StudentDocumentType>
  ) {
    const missing: string[] = [];
    const checks: Array<[string, boolean]> = [
      ["Father's Name", !!formData?.fatherName?.trim()],
      ['Surname', !!formData?.surname?.trim()],
      ['Date of Birth', !!formData?.dateOfBirth && isValidPastDate(formData.dateOfBirth)],
      ['Religion', !!formData?.religion?.trim()],
      ['Nationality', !!formData?.nationality?.trim()],
      ["Candidate's Contact No.", !!normalizePakMobile(formData?.candidateContactNo)],
      ["Father's / Guardian's Name", !!formData?.guardianName?.trim()],
      ["Father's / Guardian's Profession", !!formData?.guardianProfession?.trim()],
      ["Father's / Guardian's NIC No.", !!formatCnic(formData?.guardianNicNo)],
      ['Permanent Address', !!formData?.permanentAddress?.trim()],
      ['Postal Address', !!formData?.postalAddress?.trim()],
      ["Guardian's Mobile No.", !!normalizePakMobile(formData?.guardianMobileNo)],
      ['Declaration Accepted', formData?.declarationAccepted === true],
    ];

    const nat = (formData?.nationality || '').trim().toLowerCase();
    if (nat && nat !== 'pakistani') {
      checks.push(['Passport No. (foreigner)', !!formData?.passportNo?.trim()]);
      checks.push(['Visa Valid upto (foreigner)', !!formData?.visaValidUpto]);
    }

    for (const [label, ok] of checks) {
      if (!ok) missing.push(label);
    }

    const reqDocs = getRequiredDocumentTypes(applicantType);
    for (const docType of reqDocs) {
      if (!uploadedTypes.has(docType)) {
        missing.push(DOC_LABELS[docType]);
      }
    }

    const total = checks.length + reqDocs.length;
    const completed = total - missing.length;
    return { completed, total, missing };
  }

  async getProfile(userId: number) {
    const { student, verifiedRec, verifiedInfo, applicantType } = await this.loadStudentContext(userId);
    const profile = student.profile;

    const [formRow, docs] = await Promise.all([
      this.formRepo.findOne({ where: { studentId: student.studentId } }),
      this.docRepo.find({ where: { studentId: student.studentId } }),
    ]);

    const docMap = new Map<StudentDocumentType, StudentDocument>();
    for (const d of docs) docMap.set(d.type, d);

    const reqDocTypes = getRequiredDocumentTypes(applicantType);
    const documents = reqDocTypes.map((type) => {
      const doc = docMap.get(type);
      return {
        type,
        label: DOC_LABELS[type],
        required: true,
        uploaded: !!doc,
        originalName: doc?.originalName || null,
        mimeType: doc?.mimeType || null,
        sizeBytes: doc?.sizeBytes ?? null,
        hasThumbnail: doc?.hasThumbnail ?? false,
        uploadedAt: doc?.uploadedAt || null,
        version: doc ? new Date(doc.updatedAt).getTime() : null,
      };
    });

    const photoDoc = docMap.get('Photo');
    const photo = {
      hasPhoto: !!photoDoc,
      photoVersion: photoDoc ? new Date(photoDoc.updatedAt).getTime() : null,
    };

    // Prefill from old profile / verified record when student has not saved a form yet
    const prefilledForm = formRow
      ? {
          formId: formRow.formId,
          studentId: formRow.studentId,
          applicantType,
          fatherName: formRow.fatherName || '',
          surname: formRow.surname || '',
          passportNo: formRow.passportNo || '',
          visaValidUpto: formRow.visaValidUpto || '',
          dateOfBirth: formRow.dateOfBirth || '',
          religion: formRow.religion || '',
          nationality: formRow.nationality || '',
          candidateContactNo: formRow.candidateContactNo || '',
          guardianName: formRow.guardianName || '',
          guardianProfession: formRow.guardianProfession || '',
          guardianNicNo: formRow.guardianNicNo || '',
          permanentAddress: formRow.permanentAddress || '',
          postalAddress: formRow.postalAddress || '',
          homeTelephoneNo: formRow.homeTelephoneNo || '',
          guardianMobileNo: formRow.guardianMobileNo || '',
          declarationAccepted: formRow.declarationAccepted,
          declarationAcceptedAt: formRow.declarationAcceptedAt,
          status: formRow.status,
          submittedAt: formRow.submittedAt,
          updatedAt: formRow.updatedAt,
          isNew: false,
        }
      : {
          formId: null,
          studentId: student.studentId,
          applicantType,
          fatherName: verifiedRec?.fatherName || '',
          surname: '',
          passportNo: '',
          visaValidUpto: '',
          dateOfBirth: verifiedInfo.dateOfBirth || '',
          religion: '',
          nationality: 'Pakistani',
          candidateContactNo: normalizePakMobile(student.user?.phoneNumber) || student.user?.phoneNumber || '',
          guardianName: profile?.guardianName || verifiedRec?.fatherName || '',
          guardianProfession: '',
          guardianNicNo: '',
          permanentAddress: profile?.homeAddress || verifiedRec?.address || '',
          postalAddress: '',
          homeTelephoneNo: '',
          guardianMobileNo: normalizePakMobile(profile?.guardianPhone) || profile?.guardianPhone || '',
          declarationAccepted: false,
          declarationAcceptedAt: null,
          status: 'Draft' as const,
          submittedAt: null,
          updatedAt: null,
          isNew: true,
        };

    const uploadedSet = new Set<StudentDocumentType>(docs.map((d) => d.type));
    const completeness = this.computeCompleteness(prefilledForm as any, applicantType, uploadedSet);

    return {
      studentId: student.studentId,
      verifiedInfo,
      applicantType,
      hostelForm: prefilledForm,
      documents,
      photo,
      completeness,
      personalInfo: {
        email: student.user.email,
        phoneNumber: student.user.phoneNumber || '',
        profilePictureUrl: profile?.photoUrl || null,
        guardianName: profile?.guardianName || null,
        guardianPhone: profile?.guardianPhone || null,
        guardianRelation: profile?.guardianRelation || null,
        homeAddress: profile?.homeAddress || null,
        permanentAddress: profile?.homeAddress || null,
        city: profile?.city || null,
        emergencyContact: profile?.emergencyContact || null,
        bloodGroup: profile?.bloodGroup || null,
        disabilities: profile?.disabilities || null,
        specialAccommodation: profile?.disabilities || null,
      },
      isLocked: Boolean(await this.getLockedCycleApplication(student.studentId)),
    };
  }

  private sanitizeAndValidateFields(body: any, requireAll: boolean) {
    const str = (v: any) => (typeof v === 'string' ? v.trim() : v === null || v === undefined ? '' : String(v).trim());

    const fatherName = str(body.fatherName);
    const surname = str(body.surname);
    const passportNo = str(body.passportNo);
    const visaValidUpto = str(body.visaValidUpto);
    const dateOfBirth = str(body.dateOfBirth);
    const religion = str(body.religion);
    const nationality = str(body.nationality);
    const rawCandidateContact = str(body.candidateContactNo);
    const guardianName = str(body.guardianName);
    const guardianProfession = str(body.guardianProfession);
    const rawGuardianNic = str(body.guardianNicNo);
    const permanentAddress = str(body.permanentAddress);
    const postalAddress = str(body.postalAddress);
    const homeTelephoneNo = str(body.homeTelephoneNo);
    const rawGuardianMobile = str(body.guardianMobileNo);
    const declarationAccepted = body.declarationAccepted === true || body.declarationAccepted === 'true';

    let candidateContactNo: string | null = null;
    if (rawCandidateContact) {
      candidateContactNo = normalizePakMobile(rawCandidateContact);
      if (!candidateContactNo) {
        throw { status: 400, message: "Candidate's Contact No. must be a valid Pakistani mobile (03XXXXXXXXX)." };
      }
    }

    let guardianMobileNo: string | null = null;
    if (rawGuardianMobile) {
      guardianMobileNo = normalizePakMobile(rawGuardianMobile);
      if (!guardianMobileNo) {
        throw { status: 400, message: "Father's / Guardian's Mobile No. must be a valid Pakistani mobile (03XXXXXXXXX)." };
      }
    }

    let guardianNicNo: string | null = null;
    if (rawGuardianNic) {
      guardianNicNo = formatCnic(rawGuardianNic);
      if (!guardianNicNo) {
        throw { status: 400, message: "Father's / Guardian's NIC No. must be 13 digits (12345-1234567-1)." };
      }
    }

    if (dateOfBirth && !isValidPastDate(dateOfBirth)) {
      throw { status: 400, message: 'Date of Birth must be a valid date in the past.' };
    }

    if (requireAll) {
      const missing: string[] = [];
      if (!fatherName) missing.push("Father's Name");
      if (!surname) missing.push('Surname');
      if (!dateOfBirth) missing.push('Date of Birth');
      if (!religion) missing.push('Religion');
      if (!nationality) missing.push('Nationality');
      if (!candidateContactNo) missing.push("Candidate's Contact No.");
      if (!guardianName) missing.push("Father's / Guardian's Name");
      if (!guardianProfession) missing.push("Father's / Guardian's Profession");
      if (!guardianNicNo) missing.push("Father's / Guardian's NIC No.");
      if (!permanentAddress) missing.push('Permanent Address');
      if (!postalAddress) missing.push('Postal Address');
      if (!guardianMobileNo) missing.push("Father's / Guardian's Mobile No.");
      if (nationality && nationality.toLowerCase() !== 'pakistani') {
        if (!passportNo) missing.push('Passport No.');
        if (!visaValidUpto) missing.push('Visa Valid upto');
      }
      if (!declarationAccepted) missing.push('Declaration acceptance');

      if (missing.length > 0) {
        throw {
          status: 400,
          message: `Please complete all required fields: ${missing.join(', ')}.`,
          missing,
        };
      }
    }

    return {
      fatherName: fatherName || null,
      surname: surname || null,
      passportNo: passportNo || null,
      visaValidUpto: visaValidUpto || null,
      dateOfBirth: dateOfBirth || null,
      religion: religion || null,
      nationality: nationality || null,
      candidateContactNo,
      guardianName: guardianName || null,
      guardianProfession: guardianProfession || null,
      guardianNicNo,
      permanentAddress: permanentAddress || null,
      postalAddress: postalAddress || null,
      homeTelephoneNo: homeTelephoneNo || null,
      guardianMobileNo,
      declarationAccepted,
    };
  }

  /**
   * Single source of truth for profile completeness.
   * Complete means SUH-1 form is Submitted and every required field & document is present.
   */
  async isProfileComplete(studentId: number): Promise<{ complete: boolean; missing: string[] }> {
    const student = await this.studentRepo.findOne({
      where: { studentId },
      relations: ['universityRecord'],
    });
    if (!student) {
      return { complete: false, missing: ['Student profile not found'] };
    }

    const [formRow, docs, activeResident] = await Promise.all([
      this.formRepo.findOne({ where: { studentId } }),
      this.docRepo.find({ where: { studentId } }),
      AppDataSource.getRepository(Resident)
        .createQueryBuilder('r')
        .leftJoin('r.allocation', 'alloc')
        .where('alloc.studentId = :sid AND r.isCurrentResident = :cur', { sid: studentId, cur: true })
        .getOne(),
    ]);

    const semester = student.universityRecord?.semester ?? 1;
    const applicantType = deriveApplicantType(semester, '2025-2026', !!activeResident);
    const uploadedSet = new Set<StudentDocumentType>(docs.map((d) => d.type));
    const comp = this.computeCompleteness(formRow, applicantType, uploadedSet);
    const missing = [...comp.missing];
    if (!formRow || formRow.status !== 'Submitted') {
      if (!missing.includes('Submit Form SUH-1')) {
        missing.push('Submit Form SUH-1');
      }
    }
    return { complete: missing.length === 0, missing };
  }

  private async getCurrentCycleLabel(): Promise<{ academicYear: string; settings: AdminSettings; academicYearEntity: AcademicYear }> {
    const settingsRepo = AppDataSource.getRepository(AdminSettings);
    const ayRepo = AppDataSource.getRepository(AcademicYear);
    let [settings, ay] = await Promise.all([
      settingsRepo.findOne({ where: {} }),
      ayRepo.findOne({ where: { isActive: true }, order: { academicYearId: 'DESC' } }),
    ]);
    if (!ay) {
      ay = ayRepo.create({ label: '2025-2026', startDate: '2025-01-01', endDate: '2025-12-31', isActive: true });
      await ayRepo.save(ay);
    }
    if (!settings) {
      settings = settingsRepo.create({
        allocationOpen: true,
        effectiveFrom: new Date(),
      });
      await settingsRepo.save(settings);
    }
    return { academicYear: ay.label || '2025-2026', settings, academicYearEntity: ay };
  }

  private async getLockedCycleApplication(studentId: number): Promise<Application | null> {
    const { academicYear } = await this.getCurrentCycleLabel();
    const appRepo = AppDataSource.getRepository(Application);
    const app = await appRepo.findOne({
      where: { studentId, academicYear },
      relations: ['preferences', 'preferences.hostel'],
    });
    if (!app) return null;
    if (app.status !== ApplicationStatus.PendingConfirmation) {
      return app;
    }
    return null;
  }

  /** PUT /api/students/hostel-form — save draft (or keep submitted form complete). */
  async saveHostelFormDraft(userId: number, body: any) {
    const { settings } = await this.getCurrentCycleLabel();
    if (!isAllocationAccepting(settings)) {
      throw { status: 423, code: 'ALLOCATION_CLOSED', message: 'Hostel allocation is closed. Your profile is locked.' };
    }
    const { student, applicantType } = await this.loadStudentContext(userId);
    const existing = await this.formRepo.findOne({ where: { studentId: student.studentId } });
    const lockedApp = await this.getLockedCycleApplication(student.studentId);

    if (lockedApp && existing) {
      // After confirmation, only candidateContactNo and guardianMobileNo may be edited
      const normStr = (v: any) => (v ?? '').toString().trim();
      const lockedFieldChecks: Array<[string, any]> = [
        [existing.fatherName || '', body?.fatherName],
        [existing.surname || '', body?.surname],
        [existing.passportNo || '', body?.passportNo],
        [existing.visaValidUpto || '', body?.visaValidUpto],
        [existing.dateOfBirth || '', body?.dateOfBirth],
        [existing.religion || '', body?.religion],
        [existing.nationality || '', body?.nationality],
        [existing.guardianName || '', body?.guardianName],
        [existing.guardianProfession || '', body?.guardianProfession],
        [existing.guardianNicNo || '', body?.guardianNicNo],
        [existing.permanentAddress || '', body?.permanentAddress],
        [existing.postalAddress || '', body?.postalAddress],
        [existing.homeTelephoneNo || '', body?.homeTelephoneNo],
      ];
      for (const [oldVal, incomingVal] of lockedFieldChecks) {
        if (incomingVal !== undefined && normStr(incomingVal) !== normStr(oldVal)) {
          throw { status: 409, message: 'Your details are locked for this admission cycle.' };
        }
      }
      if (body?.declarationAccepted !== undefined && Boolean(body.declarationAccepted) !== existing.declarationAccepted) {
        throw { status: 409, message: 'Your details are locked for this admission cycle.' };
      }
    }

    const mustRemainComplete = existing?.status === 'Submitted';

    const cleaned = this.sanitizeAndValidateFields(body || {}, mustRemainComplete);

    const form = existing || this.formRepo.create({ studentId: student.studentId, status: 'Draft' });
    // Locked applicantType is always derived server-side; any client value is ignored.
    form.applicantType = applicantType;
    form.fatherName = cleaned.fatherName;
    form.surname = cleaned.surname;
    form.passportNo = cleaned.passportNo;
    form.visaValidUpto = cleaned.visaValidUpto;
    form.dateOfBirth = cleaned.dateOfBirth;
    form.religion = cleaned.religion;
    form.nationality = cleaned.nationality;
    form.candidateContactNo = cleaned.candidateContactNo;
    form.guardianName = cleaned.guardianName;
    form.guardianProfession = cleaned.guardianProfession;
    form.guardianNicNo = cleaned.guardianNicNo;
    form.permanentAddress = cleaned.permanentAddress;
    form.postalAddress = cleaned.postalAddress;
    form.homeTelephoneNo = cleaned.homeTelephoneNo;
    form.guardianMobileNo = cleaned.guardianMobileNo;

    if (cleaned.declarationAccepted && !form.declarationAccepted) {
      form.declarationAccepted = true;
      form.declarationAcceptedAt = new Date();
    } else if (!cleaned.declarationAccepted && !mustRemainComplete) {
      form.declarationAccepted = false;
      form.declarationAcceptedAt = null;
    }

    await this.formRepo.save(form);
    await this.syncLegacyProfile(student, cleaned);

    return this.getProfile(userId);
  }

  /** POST /api/students/hostel-form/submit — full validation + required documents. */
  async submitHostelForm(userId: number, body: any) {
    const { settings } = await this.getCurrentCycleLabel();
    if (!isAllocationAccepting(settings)) {
      throw { status: 423, code: 'ALLOCATION_CLOSED', message: 'Hostel allocation is closed. Your profile is locked.' };
    }
    const { student, applicantType } = await this.loadStudentContext(userId);
    const lockedApp = await this.getLockedCycleApplication(student.studentId);
    if (lockedApp) {
      // If details are confirmed, allow updating only candidateContactNo & guardianMobileNo via saveHostelFormDraft
      return this.saveHostelFormDraft(userId, body);
    }
    const cleaned = this.sanitizeAndValidateFields(body || {}, true);

    const docs = await this.docRepo.find({ where: { studentId: student.studentId } });
    const uploadedSet = new Set<StudentDocumentType>(docs.map((d) => d.type));
    const reqDocs = getRequiredDocumentTypes(applicantType);
    const missingDocs = reqDocs.filter((t) => !uploadedSet.has(t)).map((t) => DOC_LABELS[t]);

    if (missingDocs.length > 0) {
      throw {
        status: 400,
        message: `Please upload all required documents before submitting: ${missingDocs.join(', ')}.`,
        missing: missingDocs,
      };
    }

    const existing = await this.formRepo.findOne({ where: { studentId: student.studentId } });
    const form = existing || this.formRepo.create({ studentId: student.studentId });
    const now = new Date();

    form.applicantType = applicantType;
    form.fatherName = cleaned.fatherName;
    form.surname = cleaned.surname;
    form.passportNo = cleaned.passportNo;
    form.visaValidUpto = cleaned.visaValidUpto;
    form.dateOfBirth = cleaned.dateOfBirth;
    form.religion = cleaned.religion;
    form.nationality = cleaned.nationality;
    form.candidateContactNo = cleaned.candidateContactNo;
    form.guardianName = cleaned.guardianName;
    form.guardianProfession = cleaned.guardianProfession;
    form.guardianNicNo = cleaned.guardianNicNo;
    form.permanentAddress = cleaned.permanentAddress;
    form.postalAddress = cleaned.postalAddress;
    form.homeTelephoneNo = cleaned.homeTelephoneNo;
    form.guardianMobileNo = cleaned.guardianMobileNo;
    form.declarationAccepted = true;
    form.declarationAcceptedAt = form.declarationAcceptedAt || now;
    form.status = 'Submitted';
    form.submittedAt = form.submittedAt || now;

    await this.formRepo.save(form);
    await this.syncLegacyProfile(student, cleaned);

    return this.getProfile(userId);
  }

  private async syncLegacyProfile(student: Student, cleaned: any) {
    if (cleaned.candidateContactNo) {
      student.user.phoneNumber = cleaned.candidateContactNo;
      await AppDataSource.getRepository('User').save(student.user);
    }
    let profile = student.profile;
    if (!profile) {
      profile = this.profileRepo.create({ studentId: student.studentId });
    }
    if (cleaned.guardianName) profile.guardianName = cleaned.guardianName;
    if (cleaned.guardianMobileNo) profile.guardianPhone = cleaned.guardianMobileNo;
    if (cleaned.permanentAddress) profile.homeAddress = cleaned.permanentAddress;
    await this.profileRepo.save(profile);
  }

  async uploadDocument(userId: number, docType: StudentDocumentType, file: Express.Multer.File) {
    const { settings } = await this.getCurrentCycleLabel();
    const { student, applicantType } = await this.loadStudentContext(userId);
    const existingDoc = await this.docRepo.findOne({ where: { studentId: student.studentId, type: docType } });
    const isRejectedDoc = existingDoc?.reviewStatus === 'Rejected';

    if (!isAllocationAccepting(settings) && !isRejectedDoc) {
      throw { status: 423, code: 'ALLOCATION_CLOSED', message: 'Hostel allocation is closed. Document uploads are locked.' };
    }

    const lockedApp = await this.getLockedCycleApplication(student.studentId);
    const isPhotoWhileOpen = docType === 'Photo' && isAllocationAccepting(settings);
    if (lockedApp && !isPhotoWhileOpen) {
      if (!existingDoc || existingDoc.reviewStatus !== 'Rejected') {
        throw { status: 409, message: 'Your details are locked for this admission cycle.' };
      }
    }
    const uploaded = await this.docsService.uploadDocument(student.studentId, docType, applicantType, file);

    // Reset reviewStatus to Pending and auto-return DocumentRejected -> UnderProcess if all rejected docs are replaced
    const docRow = await this.docRepo.findOne({ where: { studentId: student.studentId, type: docType } });
    if (docRow) {
      docRow.reviewStatus = 'Pending';
      docRow.reviewNote = null;
      docRow.reviewedBy = null;
      docRow.reviewedAt = null;
      await this.docRepo.save(docRow);
    }

    const rejectedApp = await AppDataSource.getRepository(Application).findOne({
      where: { studentId: student.studentId, status: ApplicationStatus.DocumentRejected },
      order: { applicationId: 'DESC' },
    });
    if (rejectedApp) {
      const remainingRejected = await this.docRepo.count({
        where: { studentId: student.studentId, reviewStatus: 'Rejected' },
      });
      if (remainingRejected === 0) {
        const { verifiedInfo } = await this.loadStudentContext(userId);
        await transition(
          rejectedApp.applicationId,
          ApplicationStatus.UnderProcess,
          { userId, role: 'Student', name: verifiedInfo.fullName },
          'All rejected documents replaced by student; returned to Under Process.'
        );
      }
    }

    const profile = await this.getProfile(userId);
    return { document: uploaded, profile };
  }

  async streamOwnDocument(userId: number, docType: StudentDocumentType, size: string | undefined, res: Response) {
    const student = await this.studentRepo.findOne({ where: { userId } });
    if (!student) {
      throw { status: 404, message: 'Student profile not found.' };
    }
    await this.docsService.streamDocument(student.studentId, docType, size, res);
  }

  async streamDocumentChecked(
    requesterUserId: number,
    targetStudentId: number,
    docType: StudentDocumentType,
    size: string | undefined,
    res: Response
  ) {
    const ownStudent = await this.studentRepo.findOne({ where: { userId: requesterUserId } });
    if (!ownStudent || ownStudent.studentId !== targetStudentId) {
      throw { status: 403, message: 'Forbidden. You can only access your own documents.' };
    }
    await this.docsService.streamDocument(targetStudentId, docType, size, res);
  }

  async updateProfile(userId: number, body: any) {
    const { settings } = await this.getCurrentCycleLabel();
    if (!isAllocationAccepting(settings)) {
      throw { status: 423, code: 'ALLOCATION_CLOSED', message: 'Hostel allocation is closed. Your profile is locked.' };
    }

    const student = await this.studentRepo.findOne({
      where: { userId },
      relations: ['user', 'profile'],
    });

    if (!student) {
      throw { status: 404, message: 'Student profile not found.' };
    }

    if (body.phoneNumber !== undefined) {
      student.user.phoneNumber = body.phoneNumber;
      await AppDataSource.getRepository('User').save(student.user);
    }

    let profile = student.profile;
    if (!profile) {
      profile = this.profileRepo.create({ studentId: student.studentId });
    }

    if (body.guardianName !== undefined) profile.guardianName = body.guardianName;
    if (body.guardianPhone !== undefined) profile.guardianPhone = body.guardianPhone;
    if (body.guardianRelation !== undefined) profile.guardianRelation = body.guardianRelation;
    if (body.homeAddress !== undefined || body.permanentAddress !== undefined) {
      profile.homeAddress = body.permanentAddress || body.homeAddress;
    }
    if (body.city !== undefined) profile.city = body.city;
    if (body.emergencyContact !== undefined) profile.emergencyContact = body.emergencyContact;
    if (body.bloodGroup !== undefined) profile.bloodGroup = body.bloodGroup;
    if (body.disabilities !== undefined || body.specialAccommodation !== undefined) {
      profile.disabilities = body.specialAccommodation || body.disabilities;
    }
    if (body.profilePictureUrl !== undefined) profile.photoUrl = body.profilePictureUrl;

    await this.profileRepo.save(profile);

    return this.getProfile(userId);
  }

  // New method: fetch active residency for a student
  /** Single source of truth: true ONLY when Residents.isCurrentResident = 1 belongs to a Confirmed active Allocation */
  async isCurrentResident(studentId: number): Promise<Resident | null> {
    return AppDataSource.getRepository(Resident)
      .createQueryBuilder('r')
      .innerJoinAndSelect('r.allocation', 'alloc')
      .leftJoinAndSelect('alloc.bed', 'bed')
      .leftJoinAndSelect('bed.room', 'room')
      .leftJoinAndSelect('room.floor', 'floor')
      .leftJoinAndSelect('floor.block', 'block')
      .leftJoinAndSelect('block.hostel', 'hostel')
      .where('alloc.studentId = :sid', { sid: studentId })
      .andWhere('r.isCurrentResident = 1')
      .andWhere("alloc.status = 'Confirmed'")
      .andWhere('alloc.isActive = 1 AND alloc.isDeleted = 0')
      .orderBy('r.residentId', 'DESC')
      .getOne();
  }

  async getResidency(userId: number) {
    const student = await this.studentRepo.findOne({ where: { userId } });
    if (!student) {
      throw { status: 404, message: 'Student not found.' };
    }
    const resident = await this.isCurrentResident(student.studentId);
    if (!resident) {
      return {
        isExistingResident: false,
        residentId: null,
        residencyStatus: 'Not Assigned',
        hostelName: null,
        blockName: null,
        roomNumber: null,
        bedLabel: null,
        checkInDate: null,
        annualFeeStatus: 'N/A',
        canRequestRoomChange: false,
        allowFreshApplication: true,
      };
    }

    const bed = resident.allocation?.bed;
    const room = bed?.room;
    const floor = room?.floor;
    const block = floor?.block;
    const hostel = block?.hostel;

    const { academicYear } = await this.getCurrentCycleLabel();
    const feeStatus = await getResidentFeeStatus(student.studentId, academicYear);

    return {
      isExistingResident: true,
      residentId: resident.residentId,
      residencyStatus: 'Active',
      hostelName: hostel?.name || null,
      blockName: block?.blockName || null,
      roomNumber: room?.roomNumber || null,
      bedLabel: bed?.bedLabel || null,
      checkInDate: resident.checkInDate ? String(resident.checkInDate) : null,
      annualFeeStatus: feeStatus.status,
      annualFeeAcademicYear: feeStatus.academicYear,
      annualFeeVerifiedAt: feeStatus.verifiedAt,
      canRequestRoomChange: true,
      allowFreshApplication: false,
    };
  }

  /** GET /api/students/journey */
  async getJourney(userId: number) {
    const { student } = await this.loadStudentContext(userId);
    const [{ academicYear }, profileCheck, activeResident] = await Promise.all([
      this.getCurrentCycleLabel(),
      this.isProfileComplete(student.studentId),
      this.isCurrentResident(student.studentId),
    ]);

    const appRepo = AppDataSource.getRepository(Application);
    const app = await appRepo.findOne({
      where: { studentId: student.studentId, academicYear },
      relations: ['preferences', 'preferences.hostel'],
      order: { createdAt: 'DESC' },
    });

    const effectiveKey = app
      ? (app.status as ApplicationStatus)
      : profileCheck.complete
        ? ApplicationStatus.ReadyToApply
        : ApplicationStatus.ProfileIncomplete;
    const meta = getStatusMeta(effectiveKey);

    const statusOrder: ApplicationStatus[] = [
      ApplicationStatus.PendingConfirmation,
      ApplicationStatus.DetailsConfirmed,
      ApplicationStatus.ProcessingFeePending,
      ApplicationStatus.PaymentVerificationPending,
      ApplicationStatus.UnderProcess,
      ApplicationStatus.Waitlisted,
      ApplicationStatus.DocumentRejected,
      ApplicationStatus.RoomAllocatedFeePending,
      ApplicationStatus.FinalFeeVerificationPending,
      ApplicationStatus.ResidentActive,
    ];
    const idx = app ? statusOrder.indexOf(app.status as ApplicationStatus) : -1;

    const steps = [
      {
        no: 1,
        title: 'Profile',
        state: profileCheck.complete ? 'done' : 'current',
        detail: profileCheck.complete ? 'SUH-1 Profile Complete' : `${profileCheck.missing.length} item(s) missing`,
      },
      {
        no: 2,
        title: 'Application',
        state: app ? 'done' : profileCheck.complete ? 'current' : 'locked',
        detail: app ? `Applied (${(app.preferences || []).length} hostel(s))` : 'Select eligible hostels',
      },
      {
        no: 3,
        title: 'Confirm Details',
        state:
          !app
            ? 'locked'
            : app.status === ApplicationStatus.PendingConfirmation
              ? 'current'
              : 'done',
        detail:
          app && app.status !== ApplicationStatus.PendingConfirmation
            ? 'Details locked & confirmed'
            : 'Review & confirm snapshot',
      },
      {
        no: 4,
        title: 'Processing Fee',
        state:
          idx >= statusOrder.indexOf(ApplicationStatus.UnderProcess)
            ? 'done'
            : idx >= statusOrder.indexOf(ApplicationStatus.DetailsConfirmed)
              ? 'current'
              : 'locked',
        detail: 'Processing fee payment & verification',
      },
      {
        no: 5,
        title: 'Merit & Allocation',
        state:
          idx >= statusOrder.indexOf(ApplicationStatus.RoomAllocatedFeePending)
            ? 'done'
            : idx >= statusOrder.indexOf(ApplicationStatus.UnderProcess)
              ? 'current'
              : 'locked',
        detail: 'Merit list & room assignment',
      },
      {
        no: 6,
        title: 'Allocation Fee',
        state:
          app?.status === ApplicationStatus.ResidentActive
            ? 'done'
            : idx >= statusOrder.indexOf(ApplicationStatus.RoomAllocatedFeePending)
              ? 'current'
              : 'locked',
        detail: 'Annual hostel fee challan',
      },
      {
        no: 7,
        title: 'Resident Card',
        state: app?.status === ApplicationStatus.ResidentActive || activeResident ? 'done' : 'locked',
        detail: 'Resident allotment confirmation',
      },
      {
        no: 8,
        title: 'My Hostel',
        state: app?.status === ApplicationStatus.ResidentActive || activeResident ? 'done' : 'locked',
        detail: 'Active hostel residency',
      },
    ];

    let nextAction: { label: string; route: string } | null = null;
    if (!profileCheck.complete && !app) {
      nextAction = { label: 'Complete My Profile', route: '/student/profile' };
    } else if (profileCheck.complete && !app) {
      nextAction = { label: 'Apply for Hostel', route: '/student/apply' };
    } else if (app?.status === ApplicationStatus.PendingConfirmation) {
      nextAction = { label: 'Confirm Details', route: '/student/apply' };
    } else if (
      app?.status === ApplicationStatus.DetailsConfirmed ||
      app?.status === ApplicationStatus.ProcessingFeePending
    ) {
      nextAction = { label: 'Pay Processing Fee', route: '/student/challans' };
    } else if (app?.status === ApplicationStatus.RoomAllocatedFeePending) {
      nextAction = { label: 'Pay Allocation Fee', route: '/student/challans' };
    } else if (app?.status === ApplicationStatus.ResidentActive || activeResident) {
      nextAction = { label: 'View My Hostel', route: '/student/hostel' };
    }

    const sortedPrefs = (app?.preferences || [])
      .slice()
      .sort((a, b) => a.preferenceOrder - b.preferenceOrder)
      .map((p) => ({
        prefId: p.prefId,
        hostelId: p.hostelId,
        hostelName: p.hostel?.name || `Hostel #${p.hostelId}`,
        preferenceOrder: p.preferenceOrder,
      }));

    let activeAllocation: any = null;
    if (app) {
      const allocRow = await AppDataSource.getRepository(Allocation).findOne({
        where: { applicationId: app.applicationId, isDeleted: false },
        relations: ['bed', 'bed.room', 'bed.room.floor', 'bed.room.floor.block', 'bed.room.floor.block.hostel', 'resident'],
        order: { allocationId: 'DESC' },
      });
      if (allocRow && allocRow.bed) {
        activeAllocation = {
          allocationId: allocRow.allocationId,
          status: allocRow.status,
          hostelName: allocRow.bed.room?.floor?.block?.hostel?.name || null,
          blockName: allocRow.bed.room?.floor?.block?.blockName || null,
          roomNumber: allocRow.bed.room?.roomNumber || null,
          bedLabel: allocRow.bed.bedLabel || null,
          deadlineAt: allocRow.deadlineAt ? allocRow.deadlineAt.toISOString() : null,
          cardToken: allocRow.resident?.cardToken || null,
        };
      }
    }

    let ineligibleReason: string | null = null;
    if (app?.status === ApplicationStatus.Ineligible) {
      const latestInelig = await AppDataSource.getRepository(ApplicationStatusHistory).findOne({
        where: { applicationId: app.applicationId, newStatus: ApplicationStatus.Ineligible },
        order: { historyId: 'DESC' },
      });
      ineligibleReason = latestInelig?.reason || 'Your application does not meet current hostel eligibility rules.';
    }

    const cand = await EligibilityService.getCandidateHostelsDetailed(student.studentId);
    let waitlistRank: number | null = null;
    if (app && app.status === ApplicationStatus.Waitlisted) {
      const latestMr = await AppDataSource.getRepository(MeritResult).findOne({
        where: { applicationId: app.applicationId, academicYear },
        order: { meritResultId: 'DESC' },
      });
      waitlistRank = latestMr?.waitlistRank ?? null;
    }

    return {
      statusKey: meta.key,
      statusLabel: meta.label,
      badgeColor: meta.badgeColor,
      ineligibleReason,
      eligibility: {
        eligible: cand.candidates.length > 0,
        noHostelForGender: cand.sameGenderCount === 0,
        reasons: cand.candidates.length === 0 ? cand.reasons : [],
      },
      profile: profileCheck,
      application: app
        ? {
            applicationId: app.applicationId,
            academicYear: app.academicYear,
            status: app.status,
            statusLabel: getStatusMeta(app.status).label,
            submittedAt: app.submittedAt,
            confirmedAt: app.confirmedAt,
            waitlistRank,
            allocation: activeAllocation,
          }
        : null,
      steps,
      nextAction,
      sidebarLocks: {
        hostelApplication: {
          locked: !profileCheck.complete && !app,
          reason:
            !profileCheck.complete && !app
              ? `Complete your SUH-1 profile first (${profileCheck.missing.length} item(s) missing).`
              : null,
        },
        myHostel: {
          locked: !activeResident && app?.status !== ApplicationStatus.ResidentActive,
          reason:
            !activeResident && app?.status !== ApplicationStatus.ResidentActive
              ? 'Available once your hostel room allocation is active.'
              : null,
        },
        roomChange: {
          locked: !activeResident,
          reason: !activeResident ? 'Available after you become a hostel resident' : null,
        },
        complaints: {
          locked: !activeResident,
          reason: !activeResident ? 'Available after you become a hostel resident' : null,
        },
      },
      serverNow: new Date().toISOString(),
    };
  }

  /** GET /api/students/eligible-hostels */
  async getEligibleHostels(userId: number) {
    const { student } = await this.loadStudentContext(userId);
    return EligibilityService.getEligibleHostelsForStudent(student.studentId);
  }

  /** POST /api/students/application — Submit application without hostel preferences (system auto-allots by merit & quota) */
  async submitApplication(userId: number, _body: Record<string, any>) {
    const { student } = await this.loadStudentContext(userId);
    const profileCheck = await this.isProfileComplete(student.studentId);
    if (!profileCheck.complete) {
      throw {
        status: 400,
        message: 'Please complete your profile before applying for a hostel.',
        missing: profileCheck.missing,
      };
    }

    const { academicYear, settings, academicYearEntity } = await this.getCurrentCycleLabel();
    if (!isAllocationAccepting(settings)) {
      throw { status: 400, message: 'Hostel allocation is currently closed.' };
    }

    const activeResident = await AppDataSource.getRepository(Resident)
      .createQueryBuilder('r')
      .leftJoin('r.allocation', 'alloc')
      .where('alloc.studentId = :sid AND r.isCurrentResident = :cur', { sid: student.studentId, cur: true })
      .getOne();
    if (activeResident) {
      throw { status: 409, message: 'You are already an active resident.' };
    }

    const appRepo = AppDataSource.getRepository(Application);
    const existing = await appRepo.findOne({ where: { studentId: student.studentId, academicYear } });
    if (existing) {
      throw { status: 409, message: 'You already have an application for this admission cycle.' };
    }

    // Evaluate against ALL active hostels of the student's gender (ignore any preferences in body)
    const cand = await EligibilityService.getCandidateHostelsDetailed(student.studentId);
    if (cand.sameGenderCount === 0) {
      throw { status: 409, message: 'No active hostel is available for your gender.' };
    }
    if (cand.candidates.length === 0) {
      const uniqueReasons = Array.from(new Set(cand.reasons));
      throw {
        status: 403,
        code: 'NOT_ELIGIBLE',
        message: uniqueReasons[0] || 'You are not eligible for hostel accommodation.',
        reasons: uniqueReasons,
      };
    }

    await AppDataSource.transaction(async (manager) => {
      const aRepo = manager.getRepository(Application);
      const hRepo = manager.getRepository(ApplicationStatusHistory);
      const nRepo = manager.getRepository(Notification);
      const now = new Date();

      const app = aRepo.create({
        studentId: student.studentId,
        academicYearId: academicYearEntity.academicYearId,
        academicYear,
        status: ApplicationStatus.PendingConfirmation,
        submittedAt: now,
      });
      await aRepo.save(app);

      const label = getStatusMeta(ApplicationStatus.PendingConfirmation).label;
      await hRepo.save(
        hRepo.create({
          applicationId: app.applicationId,
          adminUserId: userId,
          adminName: `${student.user?.firstName || ''} ${student.user?.lastName || ''}`.trim() || 'Student',
          oldStatus: null,
          newStatus: ApplicationStatus.PendingConfirmation,
          reason: 'Application submitted; awaiting details confirmation.',
        })
      );

      await nRepo.save(
        nRepo.create({
          userId,
          title: `Application Status: ${label}`,
          message: `Your hostel application (#${app.applicationId}) has been created for ${academicYear}. Please review and confirm your details.`,
          isRead: false,
          link: '/student/apply',
          sentAt: now,
        })
      );
    });

    return this.getJourney(userId);
  }

  /** PUT /api/students/application/preferences — editable ONLY while PendingConfirmation */
  async updateApplicationPreferences(userId: number, body: { hostelIds?: number[] }) {
    const { student } = await this.loadStudentContext(userId);
    const { academicYear } = await this.getCurrentCycleLabel();
    const appRepo = AppDataSource.getRepository(Application);
    const app = await appRepo.findOne({ where: { studentId: student.studentId, academicYear } });

    if (!app) {
      throw { status: 404, message: 'No application found for this admission cycle.' };
    }
    if (app.status !== ApplicationStatus.PendingConfirmation) {
      throw { status: 409, message: 'Your details are locked for this admission cycle.' };
    }

    const rawIds = Array.isArray(body?.hostelIds) ? body.hostelIds : [];
    const hostelIds = Array.from(new Set(rawIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)));
    if (hostelIds.length === 0) {
      throw { status: 400, message: 'Please select at least one eligible hostel.' };
    }

    const allReasons: string[] = [];
    for (const hId of hostelIds) {
      const evalRes = await EligibilityService.evaluate(student.studentId, hId);
      if (!evalRes.eligible) {
        allReasons.push(...evalRes.reasons);
      }
    }
    if (allReasons.length > 0) {
      const uniqueReasons = Array.from(new Set(allReasons));
      throw {
        status: 403,
        code: 'NOT_ELIGIBLE',
        message: uniqueReasons[0],
        reasons: uniqueReasons,
      };
    }

    await AppDataSource.transaction(async (manager) => {
      const pRepo = manager.getRepository(ApplicationHostelPreference);
      await pRepo.delete({ applicationId: app.applicationId });
      const prefs = hostelIds.map((hId, idx) =>
        pRepo.create({
          applicationId: app.applicationId,
          hostelId: hId,
          preferenceOrder: idx + 1,
        })
      );
      await pRepo.save(prefs);
    });

    return this.getJourney(userId);
  }

  /** Hook called after details confirmation inside the confirmation transaction: issues ProcessingFee challan and transitions to ProcessingFeePending. */
  private async onDetailsConfirmed(
    application: Application,
    actor: { userId: number; name: string },
    manager: EntityManager
  ): Promise<void> {
    const challanRepo = manager.getRepository(Challan);
    const feeRepo = manager.getRepository(ProcessingFee);
    const settingsRepo = manager.getRepository(AdminSettings);

    const settings = await settingsRepo.findOne({ where: {} });
    const amount = Number(settings?.processingFee ?? 100);
    const now = new Date();
    const dueAt = settings?.allocationDeadline
      ? new Date(settings.allocationDeadline)
      : new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const dueDate = dueAt.toISOString().split('T')[0];

    let challan = await challanRepo.findOne({
      where: { applicationId: application.applicationId, type: 'ProcessingFee' },
    });

    if (!challan) {
      const yearPart = (application.academicYear || String(now.getFullYear())).slice(0, 4);
      const challanNumber = `PF-${yearPart}-${String(application.applicationId).padStart(6, '0')}`;
      challan = challanRepo.create({
        studentId: application.studentId,
        applicationId: application.applicationId,
        type: 'ProcessingFee',
        academicYear: application.academicYear,
        challanNumber,
        amount,
        status: 'Issued',
        issuedAt: now,
        dueDate,
        dueAt,
      });
      await challanRepo.save(challan);
    }

    let fee = await feeRepo.findOne({ where: { applicationId: application.applicationId } });
    if (!fee) {
      fee = feeRepo.create({
        applicationId: application.applicationId,
        amount,
        status: 'Pending',
        dueDate,
      });
      await feeRepo.save(fee);
    }

    await transition(
      application.applicationId,
      ApplicationStatus.ProcessingFeePending,
      {
        userId: actor.userId,
        role: 'Student',
        name: actor.name,
      },
      `Processing fee challan ${challan.challanNumber} issued (PKR ${amount}).`,
      manager
    );
  }

  /** POST /api/students/application/confirm — Step 3: snapshot + lock + PendingConfirmation -> DetailsConfirmed -> ProcessingFeePending */
  async confirmApplication(userId: number, body: { confirmed?: boolean }) {
    if (body?.confirmed !== true) {
      throw { status: 400, message: 'You must confirm that your details are correct.' };
    }

    const { student, verifiedInfo, applicantType } = await this.loadStudentContext(userId);
    const { academicYear } = await this.getCurrentCycleLabel();

    const appRepo = AppDataSource.getRepository(Application);
    const app = await appRepo.findOne({
      where: { studentId: student.studentId, academicYear },
      relations: ['preferences', 'preferences.hostel'],
    });
    if (!app) {
      throw { status: 404, message: 'No application found for this admission cycle.' };
    }

    if (
      app.status === ApplicationStatus.DetailsConfirmed ||
      app.status === ApplicationStatus.ProcessingFeePending
    ) {
      return this.getJourney(userId); // Idempotent
    }

    // Re-check eligibility against candidate hostels before issuing Rs. 100 challan
    const cand = await EligibilityService.getCandidateHostelsDetailed(student.studentId);
    if (cand.sameGenderCount === 0 || cand.candidates.length === 0) {
      const uniqueReasons = Array.from(new Set(cand.reasons));
      const reason = uniqueReasons[0] || 'You are not eligible for hostel accommodation.';
      await transition(
        app.applicationId,
        ApplicationStatus.Ineligible,
        { userId, role: 'System', name: 'Eligibility Check' },
        reason
      );
      throw {
        status: 403,
        code: 'NOT_ELIGIBLE',
        message: reason,
        reasons: uniqueReasons,
      };
    }

    const [formRow, docs] = await Promise.all([
      this.formRepo.findOne({ where: { studentId: student.studentId } }),
      this.docRepo.find({ where: { studentId: student.studentId } }),
    ]);

    const snapshot = {
      confirmedAt: new Date().toISOString(),
      applicantType,
      verifiedInfo,
      hostelForm: formRow,
      documents: docs.map((d) => ({ type: d.type, originalName: d.originalName, reviewStatus: d.reviewStatus })),
    };

    await AppDataSource.transaction(async (manager) => {
      const aRepo = manager.getRepository(Application);
      app.confirmedAt = new Date();
      app.confirmedSnapshot = snapshot;
      await aRepo.save(app);

      const updatedApp = await transition(
        app.applicationId,
        ApplicationStatus.DetailsConfirmed,
        {
          userId,
          role: 'Student',
          name: verifiedInfo.fullName,
        },
        'Student confirmed application details.',
        manager
      );

      await this.onDetailsConfirmed(updatedApp, { userId, name: verifiedInfo.fullName }, manager);
    });

    return this.getJourney(userId);
  }

  /** GET /api/students/notifications */
  async getNotifications(userId: number) {
    const notifRepo = AppDataSource.getRepository(Notification);
    return notifRepo.find({
      where: { userId },
      order: { sentAt: 'DESC' },
      take: 50,
    });
  }

  /** PUT /api/students/notifications/:id/read */
  async markNotificationRead(userId: number, notificationId: number) {
    const notifRepo = AppDataSource.getRepository(Notification);
    const notif = await notifRepo.findOne({ where: { notificationId, userId } });
    if (!notif) {
      throw { status: 404, message: 'Notification not found.' };
    }
    if (!notif.isRead) {
      notif.isRead = true;
      notif.readAt = new Date();
      await notifRepo.save(notif);
    }
    return notif;
  }

  // New method: fetch latest application for a student
  async getApplication(userId: number) {
    const student = await this.studentRepo.findOne({ where: { userId } });
    if (!student) {
      throw { status: 404, message: 'Student not found.' };
    }
    const applicationRepo = AppDataSource.getRepository(Application);
    const application = await applicationRepo.findOne({
      where: { studentId: student.studentId },
      order: { createdAt: 'DESC' },
      relations: ['preferences', 'allocations'],
    });
    if (!application) {
      throw { status: 404, message: 'Application not found.' };
    }
    return application;
  }

  /** Helper: verify challan belongs to student */
  private async getOwnedChallanOrThrow(userId: number, challanId: number) {
    const ctx = await this.loadStudentContext(userId);
    const challanRepo = AppDataSource.getRepository(Challan);
    const residentRepo = AppDataSource.getRepository(Resident);

    const challan = await challanRepo.findOne({ where: { challanId } });
    if (!challan) {
      throw { status: 404, message: 'Challan not found.' };
    }

    let isOwner = challan.studentId === ctx.student.studentId;
    if (!isOwner && challan.residentId) {
      const resRow = await residentRepo
        .createQueryBuilder('r')
        .leftJoin('r.allocation', 'alloc')
        .where('r.residentId = :rid AND alloc.studentId = :sid', {
          rid: challan.residentId,
          sid: ctx.student.studentId,
        })
        .getOne();
      isOwner = !!resRow;
    }

    if (!isOwner) {
      throw { status: 403, message: 'Forbidden: you do not own this challan.' };
    }

    return { challan, ...ctx };
  }

  /** GET /api/students/challans — returns all student challans (processing, final allocation, annual) + latest submission + bank details */
  async getChallans(userId: number) {
    const student = await this.studentRepo.findOne({ where: { userId } });
    if (!student) {
      throw { status: 404, message: 'Student not found.' };
    }

    const residentRepo = AppDataSource.getRepository(Resident);
    const challanRepo = AppDataSource.getRepository(Challan);
    const subRepo = AppDataSource.getRepository(PaymentSubmission);
    const settingsRepo = AppDataSource.getRepository(AdminSettings);

    const residents = await residentRepo
      .createQueryBuilder('r')
      .leftJoin('r.allocation', 'alloc')
      .where('alloc.studentId = :studentId', { studentId: student.studentId })
      .getMany();
    const residentIds = residents.map((r) => r.residentId);

    const qb = challanRepo
      .createQueryBuilder('c')
      .leftJoinAndMapOne('c.academicYearRef', AcademicYear, 'ay', 'ay.academicYearId = c.academicYearId')
      .where('c.studentId = :studentId', { studentId: student.studentId });

    if (residentIds.length > 0) {
      qb.orWhere('c.residentId IN (:...residentIds)', { residentIds });
    }

    const rows = await qb.orderBy('c.challanId', 'DESC').getMany();
    const challanIds = rows.map((r) => r.challanId);

    const latestByChallan = new Map<number, PaymentSubmission>();
    if (challanIds.length > 0) {
      const subs = await subRepo
        .createQueryBuilder('ps')
        .where('ps.challanId IN (:...challanIds)', { challanIds })
        .orderBy('ps.submissionId', 'DESC')
        .getMany();
      for (const s of subs) {
        if (!latestByChallan.has(s.challanId)) {
          latestByChallan.set(s.challanId, s);
        }
      }
    }

    const mapped = rows.map((c: any) => {
      const sub = latestByChallan.get(c.challanId) || null;
      return {
        challanId: c.challanId,
        challanNumber: c.challanNumber,
        type: c.type || 'AnnualResidentFee',
        academicYear: c.academicYear || c.academicYearRef?.label || '',
        amount: c.amount !== null && c.amount !== undefined ? Number(c.amount) : 0,
        status: c.status,
        issuedAt: c.issuedAt || c.createdAt,
        dueAt: c.dueAt || c.dueDate,
        dueDate: c.dueDate,
        rejectionReason: c.rejectionReason || sub?.rejectionReason || null,
        paymentMethod: c.paymentMethod,
        transactionReference: c.transactionReference || sub?.transactionRef || null,
        verifiedAt: c.verifiedAt,
        createdAt: c.createdAt,
        latestSubmission: sub
          ? {
              submissionId: sub.submissionId,
              transactionRef: sub.transactionRef,
              depositDate: sub.depositDate,
              originalName: sub.originalName,
              mimeType: sub.mimeType,
              status: sub.status,
              rejectionReason: sub.rejectionReason,
              submittedAt: sub.submittedAt,
              verifiedAt: sub.verifiedAt,
            }
          : null,
      };
    });

    const settings = await settingsRepo.findOne({ where: {} });
    const annualChallans = mapped.filter((c) => c.type === 'AnnualResidentFee');
    const processingFeeChallan = mapped.find((c) => c.type === 'ProcessingFee') || null;
    const finalHostelChallan =
      mapped.find((c) => c.type === 'FinalAllocationFee') || annualChallans[0] || null;

    return {
      challans: mapped,
      bankDetails: {
        bankName: settings?.bankName || 'HBL - University of Sindh Branch, Jamshoro',
        accountTitle: settings?.accountTitle || 'University of Sindh Hostel Account',
        accountNumberOrIban: settings?.accountNumberOrIban || 'PK00HABB0000000000000000',
        branchName: settings?.branchName || 'Jamshoro Campus Branch',
        paymentInstructions: settings?.paymentInstructions || '',
      },
      allocationOpen: settings ? isAllocationAccepting(settings) : true,
      applicationDeadline: settings?.allocationDeadline ? settings.allocationDeadline.toISOString() : null,
      annualChallans,
      finalHostelChallan,
      processingFeeChallan,
    };
  }

  /** GET /api/students/challans/:id/pdf */
  async streamChallanPdf(userId: number, challanId: number, res: Response) {
    const { challan, verifiedInfo } = await this.getOwnedChallanOrThrow(userId, challanId);
    const settings =
      (await AppDataSource.getRepository(AdminSettings).findOne({ where: {} })) ||
      new AdminSettings();

    const buffer = await generateChallanPdfBuffer(
      challan,
      {
        fullName: verifiedInfo.fullName,
        rollNumber: verifiedInfo.rollNumber,
        cnic: verifiedInfo.cnic,
        department: verifiedInfo.department,
      },
      settings
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${challan.challanNumber}.pdf"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(buffer);
  }

  /** GET /api/students/challans/:id/receipt */
  async streamChallanReceiptPdf(userId: number, challanId: number, res: Response) {
    const { challan, verifiedInfo } = await this.getOwnedChallanOrThrow(userId, challanId);
    if (challan.status !== 'Verified') {
      throw { status: 400, message: 'Official receipt is only available once payment is verified.' };
    }

    const sub = await AppDataSource.getRepository(PaymentSubmission).findOne({
      where: { challanId: challan.challanId, status: 'Verified' },
      order: { submissionId: 'DESC' },
    });
    const settings =
      (await AppDataSource.getRepository(AdminSettings).findOne({ where: {} })) ||
      new AdminSettings();

    const buffer = await generateReceiptPdfBuffer(
      challan,
      sub,
      {
        fullName: verifiedInfo.fullName,
        rollNumber: verifiedInfo.rollNumber,
        cnic: verifiedInfo.cnic,
        department: verifiedInfo.department,
      },
      settings
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="Receipt-${challan.challanNumber}.pdf"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(buffer);
  }

  /** POST /api/students/challans/:id/slip */
  async submitChallanSlip(
    userId: number,
    challanId: number,
    body: { transactionRef?: string; depositDate?: string },
    file: Express.Multer.File
  ) {
    const { challan, student, verifiedInfo } = await this.getOwnedChallanOrThrow(userId, challanId);

    if (challan.status === 'SlipSubmitted' || challan.status === 'Verified') {
      throw { status: 409, message: 'A deposit slip has already been submitted or verified for this challan.' };
    }
    if (challan.status === 'Expired') {
      throw { status: 400, message: 'This challan has expired because the payment deadline passed.' };
    }
    if (challan.status !== 'Issued') {
      throw { status: 400, message: `Cannot submit a slip when challan status is "${challan.status}".` };
    }

    const settings = await AppDataSource.getRepository(AdminSettings).findOne({ where: {} });
    const nowCheck = new Date();
    if (challan.type === 'ProcessingFee') {
      if (!isAllocationAccepting(settings, nowCheck)) {
        throw { status: 400, message: 'Hostel allocation is currently closed.' };
      }
    } else if (challan.type === 'FinalAllocationFee') {
      if (challan.dueAt && nowCheck > new Date(challan.dueAt)) {
        throw {
          status: 400,
          message: 'Payment window closed. Your allocation will be released when the round closes.',
        };
      }
    }

    // Re-check eligibility before accepting slip upload
    if (challan.applicationId) {
      const appForChallan = await AppDataSource.getRepository(Application).findOne({
        where: { applicationId: challan.applicationId },
        relations: ['preferences'],
      });
      if (appForChallan) {
        if (appForChallan.status === ApplicationStatus.Ineligible) {
          throw {
            status: 403,
            code: 'NOT_ELIGIBLE',
            message: 'Your application is marked Not Eligible.',
            reasons: ['Your application is marked Not Eligible.'],
          };
        }
        const reasons: string[] = [];
        for (const p of appForChallan.preferences || []) {
          const evalRes = await EligibilityService.evaluate(student.studentId, p.hostelId);
          if (!evalRes.eligible) reasons.push(...evalRes.reasons);
        }
        if (reasons.length > 0 && challan.type === 'ProcessingFee') {
          const uniqueReasons = Array.from(new Set(reasons));
          throw {
            status: 403,
            code: 'NOT_ELIGIBLE',
            message: uniqueReasons[0],
            reasons: uniqueReasons,
          };
        }
      }
    }

    const txRef = (body.transactionRef || '').trim();
    if (!/^[A-Za-z0-9]{6,30}$/.test(txRef)) {
      throw {
        status: 400,
        message: 'Transaction / Challan ID must be 6 to 30 alphanumeric characters.',
      };
    }

    const depositDateStr = (body.depositDate || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(depositDateStr)) {
      throw { status: 400, message: 'Deposit date must be a valid YYYY-MM-DD date.' };
    }
    const todayStr = new Date().toISOString().split('T')[0];
    const issuedDateStr = (challan.issuedAt || challan.createdAt).toISOString().split('T')[0];
    if (depositDateStr > todayStr) {
      throw { status: 400, message: 'Deposit date cannot be in the future.' };
    }
    if (depositDateStr < issuedDateStr) {
      throw { status: 400, message: 'Deposit date cannot be before the challan issue date.' };
    }

    if (!file || !file.buffer) {
      throw { status: 400, message: 'Deposit slip file is required.' };
    }
    if (file.size > 5 * 1024 * 1024) {
      throw { status: 400, message: 'Deposit slip file must not exceed 5 MB.' };
    }

    const mime = detectMagicMime(file.buffer);
    if (!mime) {
      throw { status: 400, message: 'Invalid file type. Only JPG, PNG, or PDF files are allowed.' };
    }

    const subRepo = AppDataSource.getRepository(PaymentSubmission);
    const dup = await subRepo
      .createQueryBuilder('ps')
      .where('LOWER(TRIM(ps.transactionRef)) = LOWER(:txRef)', { txRef })
      .andWhere('ps.status IN (:...usedStatuses)', { usedStatuses: ['Submitted', 'Verified'] })
      .getOne();
    if (dup) {
      throw { status: 400, message: 'This transaction ID has already been used.' };
    }

    const ext = mime === 'application/pdf' ? '.pdf' : mime === 'image/png' ? '.png' : '.jpg';
    const storedName = `${crypto.randomUUID()}${ext}`;
    const dir = path.join(SLIP_UPLOAD_ROOT, String(student.studentId));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, storedName), file.buffer);

    const now = new Date();
    await AppDataSource.transaction(async (manager) => {
      const sRepo = manager.getRepository(PaymentSubmission);
      const cRepo = manager.getRepository(Challan);
      const appRepo = manager.getRepository(Application);

      await sRepo.save(
        sRepo.create({
          challanId: challan.challanId,
          transactionRef: txRef,
          depositDate: depositDateStr,
          originalName: file.originalname || `slip${ext}`,
          storedName,
          mimeType: mime,
          sizeBytes: file.size,
          status: 'Submitted',
          submittedAt: now,
          paymentMethod: 'Manual',
        })
      );

      challan.status = 'SlipSubmitted';
      challan.rejectionReason = null;
      challan.transactionReference = txRef;
      challan.paymentDate = new Date(depositDateStr);
      await cRepo.save(challan);

      if (challan.type === 'ProcessingFee' && challan.applicationId) {
        const app = await appRepo.findOne({ where: { applicationId: challan.applicationId } });
        if (app && app.status === ApplicationStatus.ProcessingFeePending) {
          await transition(
            app.applicationId,
            ApplicationStatus.PaymentVerificationPending,
            {
              userId,
              role: 'Student',
              name: verifiedInfo.fullName,
            },
            `Deposit slip uploaded for challan ${challan.challanNumber} (Ref: ${txRef}).`,
            manager
          );
        }
      } else if (challan.type === 'FinalAllocationFee' && challan.applicationId) {
        const app = await appRepo.findOne({ where: { applicationId: challan.applicationId } });
        if (app && app.status === ApplicationStatus.RoomAllocatedFeePending) {
          await transition(
            app.applicationId,
            ApplicationStatus.FinalFeeVerificationPending,
            {
              userId,
              role: 'Student',
              name: verifiedInfo.fullName,
            },
            `Final allocation deposit slip uploaded for challan ${challan.challanNumber} (Ref: ${txRef}).`,
            manager
          );
        }
      }
    });

    return {
      message: 'Deposit slip submitted successfully for admin verification.',
      challan: (await this.getChallans(userId)).challans.find((c) => c.challanId === challanId),
    };
  }

  /** GET /api/students/challans/:id/slip/file */
  async streamOwnChallanSlipFile(userId: number, challanId: number, res: Response) {
    const { challan, student } = await this.getOwnedChallanOrThrow(userId, challanId);
    const sub = await AppDataSource.getRepository(PaymentSubmission).findOne({
      where: { challanId: challan.challanId },
      order: { submissionId: 'DESC' },
    });
    if (!sub) {
      throw { status: 404, message: 'No deposit slip found for this challan.' };
    }
    const filePath = path.join(SLIP_UPLOAD_ROOT, String(challan.studentId || student.studentId), sub.storedName);
    if (!fs.existsSync(filePath)) {
      throw { status: 404, message: 'Slip file missing on server.' };
    }
    res.setHeader('Content-Type', sub.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${sub.originalName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    fs.createReadStream(filePath).pipe(res);
  }

  /** GET /api/students/resident-card/pdf — CR80 landscape PDF (403 unless ResidentActive) */
  async streamResidentCardPdf(userId: number, res: Response) {
    const { student, verifiedInfo } = await this.loadStudentContext(userId);
    const { academicYear } = await this.getCurrentCycleLabel();

    const app = await AppDataSource.getRepository(Application).findOne({
      where: { studentId: student.studentId },
      order: { applicationId: 'DESC' },
    });

    const resRepo = AppDataSource.getRepository(Resident);
    const resident = await resRepo
      .createQueryBuilder('r')
      .innerJoinAndSelect('r.allocation', 'alloc')
      .innerJoinAndSelect('alloc.bed', 'bed')
      .innerJoinAndSelect('bed.room', 'room')
      .innerJoinAndSelect('room.floor', 'floor')
      .innerJoinAndSelect('floor.block', 'block')
      .innerJoinAndSelect('block.hostel', 'hostel')
      .where('alloc.studentId = :sid', { sid: student.studentId })
      .andWhere('r.isCurrentResident = 1')
      .andWhere('alloc.isActive = 1 AND alloc.isDeleted = 0')
      .orderBy('r.residentId', 'DESC')
      .getOne();

    if (!resident || app?.status !== ApplicationStatus.ResidentActive) {
      throw {
        status: 403,
        code: 'NOT_RESIDENT',
        message: 'Resident Card is only available once your residency is active.',
      };
    }

    if (!resident.cardToken) {
      resident.cardToken = crypto.randomBytes(32).toString('hex');
      await resRepo.save(resident);
    }

    const [formRow, profileRow, photoDoc, settingsRow] = await Promise.all([
      this.formRepo.findOne({ where: { studentId: student.studentId } }),
      this.profileRepo.findOne({ where: { studentId: student.studentId } }),
      this.docRepo.findOne({ where: { studentId: student.studentId, type: 'Photo' } }),
      AppDataSource.getRepository(AdminSettings).findOne({ where: {} }),
    ]);
    let photoPath: string | null = null;
    if (photoDoc && (photoDoc.mimeType === 'image/jpeg' || photoDoc.mimeType === 'image/png')) {
      const p = path.join(UPLOAD_ROOT, String(student.studentId), photoDoc.storedName);
      if (fs.existsSync(p)) photoPath = p;
    }

    const settingsYear = (settingsRow as any)?.academicYear || (settingsRow as any)?.academicYearLabel;
    const session = app?.academicYear || settingsYear || academicYear;
    const cardNumber = formatResidentCardNumber(session, resident.residentId);
    const validUpto = computeValidUptoLabel(settingsYear || session);
    const hostel = resident.allocation.bed?.room?.floor?.block?.hostel;
    const yearLabel = verifiedInfo.academicYear ? `YEAR ${verifiedInfo.academicYear}` : `SEM ${verifiedInfo.currentSemester || 1}`;
    const simRec = await universityVerificationService.findByCnicOrRoll(student.cnic, student.registrationNumber);

    const pdfBuf = await generateResidentCardPdfBuffer({
      cardNumber,
      cardToken: resident.cardToken,
      fullName: verifiedInfo.fullName,
      fatherName: formRow?.fatherName || '—',
      surname: formRow?.surname || '—',
      bloodGroup: simRec?.bloodGroup || profileRow?.bloodGroup || '—',
      permanentAddress: formRow?.permanentAddress || (profileRow as any)?.address || (profileRow as any)?.permanentAddress || '—',
      category: formatCategoryDisplay(verifiedInfo.admissionCategory),
      cnic: student.cnic || verifiedInfo.cnic || '',
      rollNumber: verifiedInfo.rollNumber,
      department: verifiedInfo.department,
      program: verifiedInfo.academicProgram || '—',
      yearLabel,
      hostelName: hostel?.name || 'Hostel',
      blockName: resident.allocation.bed?.room?.floor?.block?.blockName || '—',
      roomNumber: resident.allocation.bed?.room?.roomNumber || '—',
      bedLabel: resident.allocation.bed?.bedLabel || '—',
      session,
      validUpto,
      wardenName: hostel?.warden || null,
      wardenPhone: hostel?.wardenPhone || null,
      photoPath,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${cardNumber}.pdf"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(pdfBuf);
  }

  /** GET /api/students/my-hostel — Full residency portal (locked until ResidentActive) */
  async getMyHostel(userId: number) {
    const journey = await this.getJourney(userId);
    const { student } = await this.loadStudentContext(userId);

    const resRepo = AppDataSource.getRepository(Resident);
    const resident = await resRepo
      .createQueryBuilder('r')
      .innerJoinAndSelect('r.allocation', 'alloc')
      .innerJoinAndSelect('alloc.bed', 'bed')
      .innerJoinAndSelect('bed.room', 'room')
      .innerJoinAndSelect('room.floor', 'floor')
      .innerJoinAndSelect('floor.block', 'block')
      .innerJoinAndSelect('block.hostel', 'hostel')
      .leftJoinAndSelect('hostel.amenities', 'amenities')
      .where('alloc.studentId = :sid', { sid: student.studentId })
      .andWhere('r.isCurrentResident = 1')
      .andWhere('alloc.isActive = 1 AND alloc.isDeleted = 0')
      .orderBy('r.residentId', 'DESC')
      .getOne();

    if (!resident || journey.statusKey !== ApplicationStatus.ResidentActive) {
      return {
        locked: true,
        statusKey: journey.statusKey,
        statusLabel: journey.statusLabel,
        badgeColor: journey.badgeColor,
        nextAction: journey.nextAction,
        residency: null,
      };
    }

    if (!resident.cardToken) {
      resident.cardToken = crypto.randomBytes(32).toString('hex');
      await resRepo.save(resident);
    }

    const bed = resident.allocation.bed;
    const room = bed.room;
    const floor = room.floor;
    const block = floor.block;
    const hostel = block.hostel as Hostel;

    // Roommates in the same room (NO phone or CNIC)
    const roommateRows = await resRepo
      .createQueryBuilder('r')
      .innerJoinAndSelect('r.allocation', 'alloc')
      .innerJoinAndSelect('alloc.student', 'st')
      .innerJoinAndSelect('st.user', 'u')
      .leftJoinAndSelect('st.universityRecord', 'ur')
      .leftJoinAndSelect('ur.department', 'dept')
      .innerJoin('alloc.bed', 'b')
      .where('b.roomId = :roomId', { roomId: room.roomId })
      .andWhere('r.isCurrentResident = 1')
      .andWhere('alloc.isActive = 1 AND alloc.isDeleted = 0')
      .andWhere('st.studentId != :mySid', { mySid: student.studentId })
      .getMany();

    const rmStudentIds = roommateRows.map((rm) => rm.allocation.student.studentId);
    const photoDocs = rmStudentIds.length
      ? await this.docRepo
          .createQueryBuilder('d')
          .where('d.studentId IN (:...ids)', { ids: rmStudentIds })
          .andWhere("d.type = 'Photo'")
          .getMany()
      : [];
    const photoMap = new Map<number, number>(
      photoDocs.map((d) => [d.studentId, d.updatedAt ? d.updatedAt.getTime() : Date.now()])
    );

    const roommates = roommateRows.map((rm) => {
      const st = rm.allocation.student;
      return {
        studentId: st.studentId,
        name: `${st.user?.firstName || ''} ${st.user?.lastName || ''}`.trim() || 'Student',
        department: st.universityRecord?.department?.name || '—',
        semester: st.universityRecord?.semester ?? 1,
        hasPhoto: photoMap.has(st.studentId),
        photoVersion: photoMap.get(st.studentId) ?? null,
      };
    });

    const [challansRes, formRow, profileRow, myPhotoDoc, settingsRow, verifiedInfo, qrDataUrl] = await Promise.all([
      this.getChallans(userId),
      this.formRepo.findOne({ where: { studentId: student.studentId } }),
      this.profileRepo.findOne({ where: { studentId: student.studentId } }),
      this.docRepo.findOne({ where: { studentId: student.studentId, type: 'Photo' } }),
      AppDataSource.getRepository(AdminSettings).findOne({ where: {} }),
      universityVerificationService.findByCnicOrRoll(student.cnic, student.registrationNumber),
      generateQrDataUrl(resident.cardToken),
    ]);
    const settingsYear = (settingsRow as any)?.academicYear || (settingsRow as any)?.academicYearLabel;
    const session = journey.application?.academicYear || settingsYear || '2025-2026';
    const feeStatus = await getResidentFeeStatus(student.studentId, session);
    const cardNumber = formatResidentCardNumber(session, resident.residentId);
    const validUpto = computeValidUptoLabel(settingsYear || session);
    const yearLabel = verifiedInfo?.academicYear
      ? `YEAR ${verifiedInfo.academicYear}`
      : `SEM ${verifiedInfo?.currentSemester || 1}`;

    return {
      locked: false,
      statusKey: journey.statusKey,
      statusLabel: journey.statusLabel,
      badgeColor: journey.badgeColor,
      nextAction: null,
      residency: {
        residentId: resident.residentId,
        studentId: student.studentId,
        cardNumber,
        cardToken: resident.cardToken,
        session,
        checkInDate: resident.checkInDate,
        hostelName: hostel.name,
        location: hostel.address || 'Main Campus, Jamshoro',
        amenities: (hostel.amenities || []).map((a) => a.amenityName),
        blockName: block.blockName,
        floorNumber: floor.floorNumber,
        roomNumber: room.roomNumber,
        bedLabel: bed.bedLabel,
        warden: {
          name: hostel.warden || 'Not available',
          phone: hostel.wardenPhone || null,
          email: hostel.wardenEmail || null,
        },
        roommates,
        feeStatus,
        challans: challansRes.challans,
        cardPreview: {
          cardNumber,
          cardToken: resident.cardToken,
          qrDataUrl,
          studentId: student.studentId,
          hasPhoto: Boolean(myPhotoDoc),
          photoVersion: myPhotoDoc?.updatedAt ? myPhotoDoc.updatedAt.getTime() : null,
          fullName: verifiedInfo?.fullName || `${student.user?.firstName || ''} ${student.user?.lastName || ''}`.trim() || 'Student',
          fatherName: formRow?.fatherName || '—',
          surname: formRow?.surname || '—',
          bloodGroup: verifiedInfo?.bloodGroup || profileRow?.bloodGroup || '—',
          permanentAddress: formRow?.permanentAddress || (profileRow as any)?.address || (profileRow as any)?.permanentAddress || '—',
          category: formatCategoryDisplay(verifiedInfo?.admissionCategory),
          cnic: student.cnic || verifiedInfo?.cnic || '',
          rollNumber: verifiedInfo?.rollNumber || student.registrationNumber || '—',
          department: verifiedInfo?.department || '—',
          program: verifiedInfo?.academicProgram || '—',
          yearLabel,
          hostelName: hostel.name,
          blockName: block.blockName,
          roomNumber: room.roomNumber,
          bedLabel: bed.bedLabel,
          session,
          validUpto,
          wardenName: hostel.warden || null,
          wardenPhone: hostel.wardenPhone || null,
        },
      },
    };
  }

  /** GET /api/students/roommates/:studentId/photo — Stream photo of a roommate in the same room */
  async getRoommatePhoto(userId: number, roommateStudentId: number, res: Response) {
    const myResident = await this.requireCurrentResident(userId);
    const myRoomId = myResident.allocation?.bed?.roomId;
    if (!myRoomId) {
      throw { status: 403, code: 'NOT_ROOMMATE', message: 'Roommate photo unavailable.' };
    }

    const resRepo = AppDataSource.getRepository(Resident);
    const match = await resRepo
      .createQueryBuilder('r')
      .innerJoin('r.allocation', 'alloc')
      .innerJoin('alloc.bed', 'b')
      .where('alloc.studentId = :sid', { sid: roommateStudentId })
      .andWhere('b.roomId = :roomId', { roomId: myRoomId })
      .andWhere('r.isCurrentResident = 1')
      .andWhere('alloc.isActive = 1 AND alloc.isDeleted = 0')
      .getOne();

    if (!match) {
      throw { status: 403, code: 'NOT_ROOMMATE', message: 'Not a roommate in your room.' };
    }

    const photoDoc = await this.docRepo.findOne({ where: { studentId: roommateStudentId, type: 'Photo' } });
    if (!photoDoc) {
      throw { status: 404, message: 'Photo not found.' };
    }

    const filePath = path.join(UPLOAD_ROOT, String(roommateStudentId), photoDoc.storedName);
    if (!fs.existsSync(filePath)) {
      throw { status: 404, message: 'Photo file missing.' };
    }

    res.setHeader('Content-Type', photoDoc.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.sendFile(filePath);
  }

  // ── Room Change Requests (Resident-only) ──────────────────────────────────
  private async requireCurrentResident(userId: number): Promise<Resident> {
    const student = await this.studentRepo.findOne({ where: { userId } });
    if (!student) {
      throw { status: 404, message: 'Student not found.' };
    }
    const resident = await this.isCurrentResident(student.studentId);
    if (!resident) {
      throw {
        status: 403,
        code: 'NOT_RESIDENT',
        message: 'Room change and complaints are available only to hostel residents.',
      };
    }
    return resident;
  }

  async getRoomChangeOptions(userId: number) {
    const resident = await this.requireCurrentResident(userId);
    const curBed = resident.allocation?.bed;
    const curRoom = curBed?.room;
    const curFloor = curRoom?.floor;
    const curBlock = curFloor?.block;
    const curHostel = curBlock?.hostel;

    if (!curHostel || !curRoom) {
      throw { status: 404, message: 'Current hostel or room assignment not found.' };
    }

    const rows: Array<{
      blockId: number;
      blockName: string;
      roomId: number;
      roomNumber: string;
      floorNumber: number;
      vacantBeds: string | number;
    }> = await AppDataSource.query(
      `SELECT bl.BlockId AS blockId,
              bl.BlockName AS blockName,
              r.RoomId AS roomId,
              r.RoomNumber AS roomNumber,
              f.FloorNumber AS floorNumber,
              COUNT(b.BedId) AS vacantBeds
       FROM Beds b
       INNER JOIN Rooms r ON r.RoomId = b.RoomId AND r.IsActive = 1 AND r.IsDeleted = 0
       INNER JOIN Floors f ON f.FloorId = r.FloorId
       INNER JOIN Blocks bl ON bl.BlockId = f.BlockId
       WHERE bl.HostelId = ?
         AND r.RoomId != ?
         AND b.Status = 'Available'
         AND b.IsActive = 1
         AND b.IsDeleted = 0
       GROUP BY bl.BlockId, bl.BlockName, r.RoomId, r.RoomNumber, f.FloorNumber
       HAVING COUNT(b.BedId) > 0
       ORDER BY bl.BlockName ASC, r.RoomNumber ASC`,
      [curHostel.hostelId, curRoom.roomId]
    );

    const blockMap = new Map<
      number,
      {
        blockId: number;
        blockName: string;
        rooms: Array<{ roomId: number; roomNumber: string; floorNumber: number; vacantBeds: number }>;
      }
    >();

    for (const row of rows) {
      const bId = Number(row.blockId);
      if (!blockMap.has(bId)) {
        blockMap.set(bId, { blockId: bId, blockName: row.blockName, rooms: [] });
      }
      blockMap.get(bId)!.rooms.push({
        roomId: Number(row.roomId),
        roomNumber: row.roomNumber,
        floorNumber: Number(row.floorNumber),
        vacantBeds: Number(row.vacantBeds),
      });
    }

    return {
      hostelId: curHostel.hostelId,
      hostelName: curHostel.name,
      currentBlockId: curBlock?.blockId ?? null,
      currentBlockName: curBlock?.blockName ?? null,
      currentRoomId: curRoom.roomId,
      currentRoomNumber: curRoom.roomNumber,
      currentBedLabel: curBed?.bedLabel ?? null,
      blocks: Array.from(blockMap.values()),
    };
  }

  async getRoomChangeRequests(userId: number) {
    const resident = await this.requireCurrentResident(userId);
    const repo = AppDataSource.getRepository(RoomChangeRequest);
    const rows = await repo.find({
      where: { residentId: resident.residentId },
      order: { createdAt: 'DESC' },
    });
    const bed = resident.allocation?.bed;
    const room = bed?.room;
    const block = room?.floor?.block;
    const hostel = block?.hostel;
    const currentLocation = [hostel?.name, block?.blockName, room?.roomNumber ? `Room ${room.roomNumber}` : null]
      .filter(Boolean)
      .join(' — ');

    const blockIds = Array.from(new Set(rows.map((r) => r.preferredBlockId).filter((x): x is number => Boolean(x))));
    const roomIds = Array.from(new Set(rows.map((r) => r.preferredRoomId || r.requestedRoomId).filter((x): x is number => Boolean(x))));

    const blockNames = new Map<number, string>();
    if (blockIds.length > 0) {
      const bRows: Array<{ BlockId: number; BlockName: string }> = await AppDataSource.query(
        `SELECT BlockId, BlockName FROM Blocks WHERE BlockId IN (?)`,
        [blockIds]
      );
      for (const b of bRows) blockNames.set(Number(b.BlockId), b.BlockName);
    }

    const roomNames = new Map<number, string>();
    if (roomIds.length > 0) {
      const rRows: Array<{ RoomId: number; RoomNumber: string }> = await AppDataSource.query(
        `SELECT RoomId, RoomNumber FROM Rooms WHERE RoomId IN (?)`,
        [roomIds]
      );
      for (const rm of rRows) roomNames.set(Number(rm.RoomId), rm.RoomNumber);
    }

    return rows.map((r) => {
      const pRoomId = r.preferredRoomId ?? r.requestedRoomId ?? null;
      return {
        requestId: r.requestId,
        residentId: r.residentId,
        currentHostelRoom: currentLocation || 'Current Room',
        requestedRoomId: r.requestedRoomId,
        preferredBlockId: r.preferredBlockId ?? null,
        preferredBlockName: r.preferredBlockId ? blockNames.get(r.preferredBlockId) ?? null : null,
        preferredRoomId: pRoomId,
        preferredRoomNumber: pRoomId ? roomNames.get(pRoomId) ?? null : null,
        reason: r.reason || '',
        status: r.status,
        adminNote: r.adminNote ?? null,
        adminRemarks: r.adminNote ?? null,
        createdAt: r.createdAt,
      };
    });
  }

  async createRoomChangeRequest(
    userId: number,
    body: {
      reason?: string;
      preferredBlock?: string;
      preferredBlockId?: number | null;
      preferredRoomId?: number | null;
      additionalDetails?: string;
      requestedRoomId?: number | null;
    }
  ) {
    const resident = await this.requireCurrentResident(userId);
    const curRoom = resident.allocation?.bed?.room;
    const curHostel = curRoom?.floor?.block?.hostel;
    if (!curHostel || !curRoom) {
      throw { status: 404, message: 'Current hostel or room assignment not found.' };
    }

    const reasonText = (body?.reason || '').trim();
    if (!reasonText) {
      throw { status: 400, code: 'VALIDATION_ERROR', message: 'Reason is required for a room change request.' };
    }

    const repo = AppDataSource.getRepository(RoomChangeRequest);
    const openExisting = await repo
      .createQueryBuilder('rcr')
      .where('rcr.residentId = :rid', { rid: resident.residentId })
      .andWhere('rcr.status IN (:...openStatuses)', {
        openStatuses: ['Submitted', 'Pending', 'Under Review', 'In Progress'],
      })
      .getOne();

    if (openExisting) {
      throw {
        status: 409,
        code: 'OPEN_REQUEST_EXISTS',
        message: 'You already have an open room change request.',
      };
    }

    let preferredBlockId = body?.preferredBlockId ? Number(body.preferredBlockId) : null;
    const preferredRoomId = body?.preferredRoomId
      ? Number(body.preferredRoomId)
      : body?.requestedRoomId
        ? Number(body.requestedRoomId)
        : null;

    if (preferredBlockId) {
      const bRows: Array<{ BlockId: number; HostelId: number }> = await AppDataSource.query(
        `SELECT BlockId, HostelId FROM Blocks WHERE BlockId = ?`,
        [preferredBlockId]
      );
      if (!bRows.length || Number(bRows[0].HostelId) !== curHostel.hostelId) {
        throw { status: 400, message: 'Selected preferred block does not belong to your current hostel.' };
      }
    }

    if (preferredRoomId) {
      if (preferredRoomId === curRoom.roomId) {
        throw { status: 400, message: 'Preferred room must be different from your current room.' };
      }
      const rRows: Array<{ RoomId: number; BlockId: number; HostelId: number; vacantBeds: number }> =
        await AppDataSource.query(
          `SELECT r.RoomId AS RoomId,
                  bl.BlockId AS BlockId,
                  bl.HostelId AS HostelId,
                  SUM(CASE WHEN b.Status = 'Available' AND b.IsActive = 1 AND b.IsDeleted = 0 THEN 1 ELSE 0 END) AS vacantBeds
           FROM Rooms r
           INNER JOIN Floors f ON f.FloorId = r.FloorId
           INNER JOIN Blocks bl ON bl.BlockId = f.BlockId
           LEFT JOIN Beds b ON b.RoomId = r.RoomId
           WHERE r.RoomId = ? AND r.IsActive = 1 AND r.IsDeleted = 0
           GROUP BY r.RoomId, bl.BlockId, bl.HostelId`,
          [preferredRoomId]
        );
      if (!rRows.length || Number(rRows[0].HostelId) !== curHostel.hostelId) {
        throw { status: 400, message: 'Selected preferred room does not belong to your current hostel.' };
      }
      if (preferredBlockId && Number(rRows[0].BlockId) !== preferredBlockId) {
        throw { status: 400, message: 'Selected preferred room does not belong to the selected block.' };
      }
      if (!preferredBlockId) {
        preferredBlockId = Number(rRows[0].BlockId);
      }
      if (Number(rRows[0].vacantBeds || 0) <= 0) {
        throw {
          status: 409,
          code: 'ROOM_NOT_VACANT',
          message: 'That room no longer has a vacant bed. Please choose another.',
        };
      }
    }

    const extra = [
      body?.preferredBlock ? `Preferred Block: ${body.preferredBlock.trim()}` : '',
      body?.additionalDetails ? body.additionalDetails.trim() : '',
    ]
      .filter(Boolean)
      .join(' | ');
    const fullReason = extra ? `${reasonText} (${extra})` : reasonText;

    const entity = repo.create({
      residentId: resident.residentId,
      preferredBlockId,
      preferredRoomId,
      requestedRoomId: preferredRoomId,
      reason: fullReason.slice(0, 1000),
      status: 'Submitted',
      statusHistory: [{ from: null, to: 'Submitted', note: null, by: 'Student', at: new Date().toISOString() }],
    });
    const saved = await repo.save(entity);
    return {
      requestId: saved.requestId,
      residentId: saved.residentId,
      preferredBlockId: saved.preferredBlockId,
      preferredRoomId: saved.preferredRoomId,
      reason: saved.reason,
      status: saved.status,
      createdAt: saved.createdAt,
    };
  }

  // ── Complaints (Resident-only) ────────────────────────────────────────────
  async getComplaints(userId: number) {
    const resident = await this.requireCurrentResident(userId);
    const repo = AppDataSource.getRepository(Complaint);
    return repo.find({
      where: { residentId: resident.residentId, isDeleted: false },
      order: { createdAt: 'DESC' },
    });
  }

  async createComplaint(userId: number, body: { category?: string; description?: string }) {
    const resident = await this.requireCurrentResident(userId);
    const category = (body?.category || '').trim() || 'General';
    const description = (body?.description || '').trim();
    if (!description) {
      throw { status: 400, code: 'VALIDATION_ERROR', message: 'Complaint description is required.' };
    }
    const repo = AppDataSource.getRepository(Complaint);
    const entity = repo.create({
      residentId: resident.residentId,
      category: category.slice(0, 20),
      description: description.slice(0, 2000),
      status: 'Submitted',
      statusHistory: [{ from: null, to: 'Submitted', note: null, by: 'Student', at: new Date().toISOString() }],
      isDeleted: false,
    });
    return repo.save(entity);
  }

  // ── Student Feedback (private to student & admin) ──────────────────────────
  async getMyFeedback(userId: number) {
    const student = await this.studentRepo.findOne({ where: { userId } });
    if (!student) throw { status: 404, message: 'Student not found.' };

    const [rows, hostels] = await Promise.all([
      AppDataSource.getRepository(StudentFeedback)
        .createQueryBuilder('fb')
        .leftJoinAndSelect('fb.hostel', 'h')
        .where('fb.studentId = :sid', { sid: student.studentId })
        .orderBy('fb.createdAt', 'DESC')
        .getMany(),
      AppDataSource.getRepository(Hostel).find({
        where: { isActive: true, isDeleted: false },
        order: { name: 'ASC' },
      }),
    ]);

    return {
      hostels: hostels.map((h) => ({ hostelId: h.hostelId, name: h.name })),
      items: rows.map((r) => ({
        feedbackId: r.feedbackId,
        type: r.type,
        hostelId: r.hostelId,
        hostelName: r.hostel?.name || null,
        rating: r.rating,
        message: r.message,
        status: r.status,
        createdAt: r.createdAt,
      })),
    };
  }

  async submitFeedback(
    userId: number,
    body: { type?: string; hostelId?: number | null; rating?: number | null; message?: string }
  ) {
    const student = await this.studentRepo.findOne({ where: { userId } });
    if (!student) throw { status: 404, message: 'Student not found.' };

    const type = body?.type === 'Hostel' ? 'Hostel' : 'Portal';
    const message = (body?.message || '').replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
    if (!message || message.length > 2000) {
      throw { status: 400, message: 'Feedback message is required (max 2000 characters).' };
    }

    let hostelId: number | null = null;
    if (type === 'Hostel') {
      const hid = Number(body?.hostelId);
      if (!hid || isNaN(hid)) {
        throw { status: 400, message: 'Please select a hostel for hostel feedback.' };
      }
      const hostel = await AppDataSource.getRepository(Hostel).findOne({
        where: { hostelId: hid, isDeleted: false },
      });
      if (!hostel) throw { status: 404, message: 'Selected hostel not found.' };
      hostelId = hostel.hostelId;
    }

    let rating: number | null = null;
    if (body?.rating !== undefined && body?.rating !== null && String(body.rating) !== '') {
      const rNum = Number(body.rating);
      if (!Number.isInteger(rNum) || rNum < 1 || rNum > 5) {
        throw { status: 400, message: 'Rating must be between 1 and 5.' };
      }
      rating = rNum;
    }

    const repo = AppDataSource.getRepository(StudentFeedback);
    const saved = await repo.save(
      repo.create({
        studentId: student.studentId,
        type,
        hostelId,
        rating,
        message,
        status: 'New',
      })
    );

    return {
      feedbackId: saved.feedbackId,
      type: saved.type,
      hostelId: saved.hostelId,
      rating: saved.rating,
      message: saved.message,
      status: saved.status,
      createdAt: saved.createdAt,
    };
  }
}
