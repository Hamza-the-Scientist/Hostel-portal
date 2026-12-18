import { AppDataSource } from '../config/database';
import { EligibilityRule } from '../entities/EligibilityRule';
import { Student } from '../entities/Student';
import { District } from '../entities/District';
import { Hostel } from '../entities/Hostel';
import { Room } from '../entities/Room';
import { universityVerificationService } from './university-verification.service';

export class EligibilityService {
  /**
   * Core eligibility evaluation: checks whether a student passes gender match
   * plus all active EligibilityRules for a hostel.
   * - Strict gender match is ALWAYS enforced (hostel.gender === student.gender).
   * - Rules of different types are evaluated as AND.
   * - Values within a single rule are OR.
   * - Exclude rules cause immediate failure if matched.
   * - If no active rules exist for a hostel, only gender applies.
   */
  static async checkEligibility(studentId: number, hostelId: number): Promise<boolean> {
    const studentRepo = AppDataSource.getRepository(Student);
    const hostelRepo = AppDataSource.getRepository(Hostel);
    const ruleRepo = AppDataSource.getRepository(EligibilityRule);

    const [student, hostel] = await Promise.all([
      studentRepo.findOne({
        where: { studentId },
        relations: ['district', 'universityRecord', 'universityRecord.program'],
      }),
      hostelRepo.findOne({ where: { hostelId, isActive: true, isDeleted: false } }),
    ]);

    if (!student || !hostel) return false;

    // Strict gender match
    if (
      (hostel.gender || '').trim().toLowerCase() !==
      (student.gender || '').trim().toLowerCase()
    ) {
      return false;
    }

    const rules = await ruleRepo.find({ where: { hostelId, isActive: true } });
    if (rules.length === 0) return true;

    const verifiedRec = await universityVerificationService.findByCnicOrRoll(
      student.cnic,
      student.registrationNumber
    );

    const studentDistrict = (verifiedRec?.district || student.district?.name || '').trim();
    const studentCampus = 'Main Campus';
    const studentProgram = (verifiedRec?.academicProgram || student.universityRecord?.program?.name || '').trim();
    const studentYear = String(verifiedRec?.academicYear || '').trim();
    const studentCpn = Number(verifiedRec?.cpn ?? student.universityRecord?.cpn ?? 0);

    // District rules
    const districtRules = rules.filter((r) => r.ruleType === 'District');
    if (districtRules.length > 0) {
      for (const rule of districtRules.filter((r) => r.mode === 'Exclude')) {
        if (rule.values && rule.values.includes(studentDistrict)) return false;
      }
      const includeRules = districtRules.filter((r) => r.mode === 'Include');
      if (includeRules.length > 0) {
        if (!includeRules.some((r) => r.values && r.values.includes(studentDistrict))) return false;
      }
    }

    // Campus rules
    const campusRules = rules.filter((r) => r.ruleType === 'Campus');
    if (campusRules.length > 0) {
      for (const rule of campusRules.filter((r) => r.mode === 'Exclude')) {
        if (rule.values && rule.values.includes(studentCampus)) return false;
      }
      const includeRules = campusRules.filter((r) => r.mode === 'Include');
      if (includeRules.length > 0) {
        if (!includeRules.some((r) => r.values && r.values.includes(studentCampus))) return false;
      }
    }

    // Program rules
    const programRules = rules.filter((r) => r.ruleType === 'Program');
    if (programRules.length > 0) {
      for (const rule of programRules.filter((r) => r.mode === 'Exclude')) {
        if (rule.values && rule.values.includes(studentProgram)) return false;
      }
      const includeRules = programRules.filter((r) => r.mode === 'Include');
      if (includeRules.length > 0) {
        if (!includeRules.some((r) => r.values && r.values.includes(studentProgram))) return false;
      }
    }

    // AcademicYear rules
    const yearRules = rules.filter((r) => r.ruleType === 'AcademicYear');
    if (yearRules.length > 0) {
      const includeRules = yearRules.filter((r) => r.mode === 'Include');
      if (includeRules.length > 0) {
        if (!includeRules.some((r) => r.values && r.values.includes(studentYear))) return false;
      }
    }

    // MinCpn rules
    const cpnRules = rules.filter((r) => r.ruleType === 'MinCpn' || r.ruleType === 'CPN');
    for (const rule of cpnRules) {
      const minVal = Number(rule.values?.[0] ?? 0);
      if (!isNaN(minVal) && studentCpn < minVal) return false;
    }

    return true;
  }

  /** Returns ONLY hostels the student is eligible for, with live vacant beds and amenities. */
  static async getEligibleHostelsForStudent(studentId: number) {
    const hostelRepo = AppDataSource.getRepository(Hostel);
    const roomRepo = AppDataSource.getRepository(Room);

    const hostels = await hostelRepo.find({
      where: { isActive: true, isDeleted: false },
      relations: ['amenities', 'reviews'],
      order: { name: 'ASC' },
    });

    const occRaw = await roomRepo
      .createQueryBuilder('room')
      .leftJoin('room.floor', 'floor')
      .leftJoin('floor.block', 'block')
      .leftJoin('room.beds', 'bed', 'bed.isDeleted = :bedDeleted', { bedDeleted: false })
      .leftJoin(
        'bed.allocations',
        'alloc',
        'alloc.isActive = :allocActive AND alloc.isDeleted = :allocDeleted',
        { allocActive: true, allocDeleted: false }
      )
      .select('block.hostelId', 'hostelId')
      .addSelect('COUNT(DISTINCT CASE WHEN bed.isActive = 1 AND room.isActive = 1 THEN bed.bedId END)', 'usableBeds')
      .addSelect('COUNT(DISTINCT CASE WHEN alloc.allocationId IS NOT NULL AND bed.isActive = 1 AND room.isActive = 1 THEN bed.bedId END)', 'occupiedBeds')
      .where('room.isDeleted = :roomDeleted', { roomDeleted: false })
      .groupBy('block.hostelId')
      .getRawMany();

    const occMap = new Map<number, { totalCapacity: number; availableBeds: number }>();
    for (const r of occRaw) {
      const cap = Number(r.usableBeds) || 0;
      const occ = Number(r.occupiedBeds) || 0;
      occMap.set(Number(r.hostelId), {
        totalCapacity: cap,
        availableBeds: Math.max(0, cap - occ),
      });
    }

    const eligible: any[] = [];
    for (const h of hostels) {
      const ok = await this.checkEligibility(studentId, h.hostelId);
      if (!ok) continue;

      let rating = 4.3;
      if (h.reviews && h.reviews.length > 0) {
        const sum = h.reviews.reduce((acc, r) => acc + r.overallRating, 0);
        rating = Math.round((sum / h.reviews.length) * 10) / 10;
      }
      const occ = occMap.get(h.hostelId) || { totalCapacity: 0, availableBeds: 0 };

      eligible.push({
        hostelId: h.hostelId,
        name: h.name,
        gender: h.gender,
        location: h.address || 'Main Campus, Jamshoro',
        totalCapacity: occ.totalCapacity,
        availableBeds: occ.availableBeds,
        rating,
        keyAmenities: h.amenities ? h.amenities.map((a) => a.amenityName) : [],
        isEligible: true,
        eligibilityReason: 'Eligible based on gender & hostel rules',
      });
    }

    return eligible;
  }

  /** Load district names from the Districts table. */
  static async getDistricts(): Promise<string[]> {
    const districtRepo = AppDataSource.getRepository(District);
    const districts = await districtRepo.find({ order: { name: 'ASC' } });
    return districts.map((d) => d.name);
  }

  /** Return known campus names. */
  static async getCampuses(): Promise<string[]> {
    return [
      'Main Campus',
      'Old Campus',
      'Mirpurkhas Campus',
      'Larkana Campus',
      'Dadu Campus',
      'Naushahro Feroze Campus',
      'Thatta Campus',
      'Badin Campus',
      'Sujawal Campus',
    ];
  }
}
