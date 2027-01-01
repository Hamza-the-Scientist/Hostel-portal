import { AppDataSource } from '../config/database';
import { SimulatedUniversityRecord } from '../entities/SimulatedUniversityRecord';

export type AdmissionCategory = 'Merit' | 'SelfFinance' | 'Evening';

export interface VerifiedUniversityStudent {
  fullName: string;
  rollNumber: string;
  cnic: string;
  fatherName: string;
  address: string;
  department: string;
  academicProgram: string;
  degreeType: string;
  academicYear: string;
  currentSemester: number;
  cgpa: number;
  cpn: number;
  district: string;
  province: string;
  gender: string;
  dateOfBirth: string;
  bloodGroup: string | null;
  admissionCategory: AdmissionCategory;
  profilePictureUrl: string | null;
}

export function normalizeCnic(cnic: string): string {
  return (cnic || '').replace(/\D/g, '');
}

export function normalizeRollNumber(roll: string): string {
  return (roll || '').trim().toUpperCase().replace(/\s+/g, ' ');
}

/**
 * UniversityVerificationService abstraction.
 * ALL access to official University of Sindh student records goes through this interface.
 *
 * Future real university API integration:
 *   Replace SimulatedUniversityVerificationService with ApiUniversityVerificationService
 *   that queries the University of Sindh ERP / Registrar API over HTTPS and maps the
 *   response into VerifiedUniversityStudent. Registration, profile, and admin views
 *   will work without any other changes.
 */
export interface UniversityVerificationService {
  findByCnicOrRoll(cnic: string, rollNumber?: string): Promise<VerifiedUniversityStudent | null>;
  findByCnicAndRoll(cnic: string, rollNumber: string): Promise<VerifiedUniversityStudent | null>;
  findManyByCnicsOrRolls(
    cnics: string[],
    rolls: string[]
  ): Promise<{ byCnic: Map<string, VerifiedUniversityStudent>; byRoll: Map<string, VerifiedUniversityStudent> }>;
}

function mapRecord(rec: SimulatedUniversityRecord): VerifiedUniversityStudent {
  const category: AdmissionCategory =
    rec.admissionCategory === 'SelfFinance' || rec.admissionCategory === 'Evening'
      ? rec.admissionCategory
      : 'Merit';

  return {
    fullName: rec.fullName,
    rollNumber: normalizeRollNumber(rec.rollNumber),
    cnic: normalizeCnic(rec.cnic),
    fatherName: rec.fatherName,
    address: rec.address,
    department: rec.departmentName,
    academicProgram: rec.programName,
    degreeType: rec.degreeType,
    academicYear: rec.academicYear || '2025-2026',
    currentSemester: Number(rec.semester) || 1,
    cgpa: Number(rec.cgpa) || 0,
    cpn: Number(rec.cpn) || 0,
    district: rec.districtName,
    province: rec.province || 'Sindh',
    gender: rec.gender,
    dateOfBirth: rec.dateOfBirth,
    bloodGroup: rec.bloodGroup || null,
    admissionCategory: category,
    profilePictureUrl: rec.profilePictureUrl || null,
  };
}

export class SimulatedUniversityVerificationService implements UniversityVerificationService {
  private simRepo = AppDataSource.getRepository(SimulatedUniversityRecord);

  async findByCnicAndRoll(cnic: string, rollNumber: string): Promise<VerifiedUniversityStudent | null> {
    const cleanCnic = normalizeCnic(cnic);
    const cleanRoll = normalizeRollNumber(rollNumber);
    if (!cleanCnic || !cleanRoll) return null;

    const rec = await this.simRepo
      .createQueryBuilder('sim')
      .where("REPLACE(REPLACE(sim.cnic, '-', ''), ' ', '') = :cnic", { cnic: cleanCnic })
      .andWhere('UPPER(TRIM(sim.rollNumber)) = :roll', { roll: cleanRoll })
      .getOne();

    return rec ? mapRecord(rec) : null;
  }

  async findByCnicOrRoll(cnic: string, rollNumber?: string): Promise<VerifiedUniversityStudent | null> {
    const cleanCnic = normalizeCnic(cnic);
    const cleanRoll = normalizeRollNumber(rollNumber || '');

    let rec: SimulatedUniversityRecord | null = null;
    if (cleanCnic && cleanRoll) {
      rec = await this.findByCnicAndRoll(cleanCnic, cleanRoll).then(async (exact) => {
        if (exact) {
          return this.simRepo
            .createQueryBuilder('sim')
            .where("REPLACE(REPLACE(sim.cnic, '-', ''), ' ', '') = :cnic", { cnic: cleanCnic })
            .andWhere('UPPER(TRIM(sim.rollNumber)) = :roll', { roll: cleanRoll })
            .getOne();
        }
        return this.simRepo.findOne({ where: [{ cnic: cleanCnic }, { rollNumber: cleanRoll }] });
      });
    } else if (cleanCnic) {
      rec = await this.simRepo.findOne({ where: { cnic: cleanCnic } });
    } else if (cleanRoll) {
      rec = await this.simRepo.findOne({ where: { rollNumber: cleanRoll } });
    }

    return rec ? mapRecord(rec) : null;
  }

  async findManyByCnicsOrRolls(
    cnics: string[],
    rolls: string[]
  ): Promise<{ byCnic: Map<string, VerifiedUniversityStudent>; byRoll: Map<string, VerifiedUniversityStudent> }> {
    const cleanCnics = Array.from(new Set(cnics.map(normalizeCnic).filter(Boolean)));
    const cleanRolls = Array.from(new Set(rolls.map(normalizeRollNumber).filter(Boolean)));
    const byCnic = new Map<string, VerifiedUniversityStudent>();
    const byRoll = new Map<string, VerifiedUniversityStudent>();
    if (cleanCnics.length === 0 && cleanRolls.length === 0) {
      return { byCnic, byRoll };
    }

    const qb = this.simRepo.createQueryBuilder('sim');
    if (cleanCnics.length > 0 && cleanRolls.length > 0) {
      qb.where("REPLACE(REPLACE(sim.cnic, '-', ''), ' ', '') IN (:...cnics)", { cnics: cleanCnics })
        .orWhere('UPPER(TRIM(sim.rollNumber)) IN (:...rolls)', { rolls: cleanRolls });
    } else if (cleanCnics.length > 0) {
      qb.where("REPLACE(REPLACE(sim.cnic, '-', ''), ' ', '') IN (:...cnics)", { cnics: cleanCnics });
    } else {
      qb.where('UPPER(TRIM(sim.rollNumber)) IN (:...rolls)', { rolls: cleanRolls });
    }

    const rows = await qb.getMany();
    for (const r of rows) {
      const mapped = mapRecord(r);
      if (mapped.cnic) byCnic.set(mapped.cnic, mapped);
      if (mapped.rollNumber) byRoll.set(mapped.rollNumber, mapped);
    }
    return { byCnic, byRoll };
  }
}

export const universityVerificationService: UniversityVerificationService =
  new SimulatedUniversityVerificationService();
