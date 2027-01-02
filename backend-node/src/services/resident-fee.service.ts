import { AppDataSource } from '../config/database';
import { AcademicYear } from '../entities/AcademicYear';
import { Challan } from '../entities/Challan';
import { PaymentSubmission } from '../entities/PaymentSubmission';
import { Resident } from '../entities/Resident';

export interface ResidentFeeStatusResult {
  status: 'Paid' | 'Verification Pending' | 'Not Paid';
  academicYear: string;
  verifiedAt: string | null;
}

/**
 * Single source of truth for a resident's annual hostel fee status for a given academic year.
 * Used by Student Dashboard, My Hostel, and Admin Resident Details.
 */
export async function getResidentFeeStatus(
  studentId: number,
  academicYear: string
): Promise<ResidentFeeStatusResult> {
  const challanRepo = AppDataSource.getRepository(Challan);
  const resRepo = AppDataSource.getRepository(Resident);
  const subRepo = AppDataSource.getRepository(PaymentSubmission);

  const residents = await resRepo
    .createQueryBuilder('r')
    .innerJoin('r.allocation', 'alloc')
    .where('alloc.studentId = :studentId', { studentId })
    .select(['r.residentId'])
    .getMany();
  const residentIds = residents.map((r) => r.residentId);

  const qb = challanRepo
    .createQueryBuilder('c')
    .leftJoin(AcademicYear, 'ay', 'ay.academicYearId = c.academicYearId')
    .where('c.type = :type', { type: 'AnnualResidentFee' })
    .andWhere('(c.academicYear = :ayLabel OR ay.label = :ayLabel)', { ayLabel: academicYear });

  if (residentIds.length > 0) {
    qb.andWhere('(c.studentId = :studentId OR c.residentId IN (:...residentIds))', {
      studentId,
      residentIds,
    });
  } else {
    qb.andWhere('c.studentId = :studentId', { studentId });
  }

  const challan = await qb
    .orderBy('c.createdAt', 'DESC')
    .addOrderBy('c.challanId', 'DESC')
    .getOne();

  if (!challan) {
    return { status: 'Not Paid', academicYear, verifiedAt: null };
  }

  const latestSub = await subRepo.findOne({
    where: { challanId: challan.challanId },
    order: { submittedAt: 'DESC', submissionId: 'DESC' },
  });

  if (challan.status === 'Verified' || latestSub?.status === 'Verified') {
    const vDate = challan.verifiedAt || latestSub?.verifiedAt || challan.updatedAt || null;
    return {
      status: 'Paid',
      academicYear,
      verifiedAt: vDate ? new Date(vDate).toISOString() : null,
    };
  }

  if (
    challan.status === 'SlipSubmitted' ||
    challan.status === 'Paid' ||
    latestSub?.status === 'Submitted'
  ) {
    return { status: 'Verification Pending', academicYear, verifiedAt: null };
  }

  return { status: 'Not Paid', academicYear, verifiedAt: null };
}
