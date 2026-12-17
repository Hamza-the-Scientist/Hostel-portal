import { Response } from 'express';
import { AppDataSource } from '../config/database';
import { Student } from '../entities/Student';
import { StudentProfile } from '../entities/StudentProfile';
import { Challan } from '../entities/Challan';
import { Resident } from '../entities/Resident';
import { AcademicYear } from '../entities/AcademicYear';
import { ProcessingFee } from '../entities/ProcessingFee';
import { Application } from '../entities/Application';
import { StudentHostelForm, ApplicantType } from '../entities/StudentHostelForm';
import { StudentDocument, StudentDocumentType } from '../entities/StudentDocument';
import { universityVerificationService } from './university-verification.service';
import {
  StudentDocumentsService,
  deriveApplicantType,
  formatCnic,
  getRequiredDocumentTypes,
  isValidPastDate,
  normalizePakMobile,
} from './student-documents.service';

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

  /** PUT /api/students/hostel-form — save draft (or keep submitted form complete). */
  async saveHostelFormDraft(userId: number, body: any) {
    const { student, applicantType } = await this.loadStudentContext(userId);
    const existing = await this.formRepo.findOne({ where: { studentId: student.studentId } });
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
    const { student, applicantType } = await this.loadStudentContext(userId);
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
    const { student, applicantType } = await this.loadStudentContext(userId);
    const uploaded = await this.docsService.uploadDocument(student.studentId, docType, applicantType, file);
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
  async getResidency(userId: number) {
    const student = await this.studentRepo.findOne({ where: { userId } });
    if (!student) {
      throw { status: 404, message: 'Student not found.' };
    }
    const residentRepo = AppDataSource.getRepository(Resident);
    const resident = await residentRepo
      .createQueryBuilder('r')
      .leftJoinAndSelect('r.allocation', 'alloc')
      .leftJoinAndSelect('alloc.student', 'student')
      .where('alloc.studentId = :studentId AND r.isCurrentResident = :cur', {
        studentId: student.studentId,
        cur: true,
      })
      .getOne();
    if (!resident) {
      throw { status: 404, message: 'No active residency found.' };
    }
    return resident;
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

  // New method: compute merit result (CGPA & semester)
  async getMeritResult(userId: number) {
    const student = await this.studentRepo.findOne({
      where: { userId },
      relations: ['universityRecord'],
    });
    if (!student) {
      throw { status: 404, message: 'Student not found.' };
    }
    const record = student.universityRecord;
    return {
      cgpa: record?.cgpa ?? 0.0,
      semester: record?.semester ?? 1,
    };
  }

  /** GET /api/students/challans — returns the student's resident annual challans & processing fee challans */
  async getChallans(userId: number) {
    const student = await this.studentRepo.findOne({ where: { userId } });
    if (!student) {
      throw { status: 404, message: 'Student not found.' };
    }

    const residentRepo = AppDataSource.getRepository(Resident);
    const challanRepo = AppDataSource.getRepository(Challan);
    const feeRepo = AppDataSource.getRepository(ProcessingFee);
    const appRepo = AppDataSource.getRepository(Application);

    const residents = await residentRepo
      .createQueryBuilder('r')
      .leftJoin('r.allocation', 'alloc')
      .where('alloc.studentId = :studentId', { studentId: student.studentId })
      .getMany();

    const residentIds = residents.map((r) => r.residentId);
    let annualChallans: any[] = [];
    if (residentIds.length > 0) {
      const rows = await challanRepo
        .createQueryBuilder('c')
        .leftJoinAndMapOne('c.academicYear', AcademicYear, 'ay', 'ay.academicYearId = c.academicYearId')
        .where('c.residentId IN (:...residentIds)', { residentIds })
        .orderBy('c.createdAt', 'DESC')
        .getMany();

      annualChallans = rows.map((c: any) => ({
        challanId: c.challanId,
        challanNumber: c.challanNumber,
        academicYear: c.academicYear?.label || '',
        amount: c.amount !== null && c.amount !== undefined ? Number(c.amount) : 0,
        status: c.status,
        dueDate: c.dueDate,
        paymentMethod: c.paymentMethod,
        transactionReference: c.transactionReference,
        verifiedAt: c.verifiedAt,
        createdAt: c.createdAt,
      }));
    }

    const latestApp = await appRepo.findOne({
      where: { studentId: student.studentId },
      order: { createdAt: 'DESC' },
    });

    let processingFee: any = null;
    if (latestApp) {
      const fee = await feeRepo.findOne({ where: { applicationId: latestApp.applicationId } });
      if (fee) {
        processingFee = {
          feeId: fee.feeId,
          amount: Number(fee.amount),
          status: fee.status,
          dueDate: fee.dueDate,
        };
      }
    }

    return {
      annualChallans,
      finalHostelChallan: annualChallans[0] || null,
      processingFeeChallan: processingFee,
    };
  }
}
