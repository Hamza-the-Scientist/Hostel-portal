import { AppDataSource } from '../config/database';
import { Student } from '../entities/Student';
import { StudentProfile } from '../entities/StudentProfile';
import { Challan } from '../entities/Challan';
import { Resident } from '../entities/Resident';
import { AcademicYear } from '../entities/AcademicYear';
import { ProcessingFee } from '../entities/ProcessingFee';
import { Application } from '../entities/Application';

export class StudentService {
  private studentRepo = AppDataSource.getRepository(Student);
  private profileRepo = AppDataSource.getRepository(StudentProfile);

  async getProfile(userId: number) {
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

    const record = student.universityRecord;
    const profile = student.profile;

    return {
      studentId: student.studentId,
      verifiedInfo: {
        fullName: `${student.user.firstName} ${student.user.lastName}`.trim(),
        rollNumber: student.registrationNumber,
        cnic: student.cnic,
        department: record?.department?.name || 'Computer Science',
        program: record?.program?.name || 'BS Computer Science',
        semester: record?.semester || 1,
        cgpa: record?.cgpa || 0.0,
        academicYear: '2025-2026',
        district: student.district?.name || 'Jamshoro',
        gender: student.gender,
        dateOfBirth: student.dateOfBirth,
      },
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
    const residentRepo = AppDataSource.getRepository('Resident');
    const resident = await residentRepo.findOne({
      where: { isCurrentResident: true, studentId: userId },
      relations: ['allocation', 'allocation.student'],
    });
    if (!resident) {
      throw { status: 404, message: 'No active residency found.' };
    }
    return resident;
  }

  // New method: fetch latest application for a student
  async getApplication(userId: number) {
    const applicationRepo = AppDataSource.getRepository('Application');
    const application = await applicationRepo.findOne({
      where: { studentId: userId },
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
