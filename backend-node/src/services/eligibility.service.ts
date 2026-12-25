import { AppDataSource } from '../config/database';
import { CategoryRule } from '../entities/CategoryRule';
import { District } from '../entities/District';
import { DistrictRule, RuleEffect, RuleScope } from '../entities/DistrictRule';
import { EligibilityRule } from '../entities/EligibilityRule';
import { Hostel } from '../entities/Hostel';
import { Room } from '../entities/Room';
import { Student } from '../entities/Student';
import { universityVerificationService } from './university-verification.service';

export interface EvalStudentInput {
  studentId?: number;
  gender: string;
  districtId: number | null;
  districtName: string;
  admissionCategory: 'Merit' | 'SelfFinance' | 'Evening';
  academicYear: string;
  program: string;
  cpn: number | null;
  campus?: string;
}

export interface EvalHostelInput {
  hostelId: number;
  name: string;
  gender: string;
}

export interface EvalDistrictRuleInput {
  scope: RuleScope;
  hostelId: number | null;
  districtId: number | null;
  effect: RuleEffect;
  isActive: boolean;
}

export interface EvalCategoryRuleInput {
  scope: RuleScope;
  hostelId: number | null;
  admissionCategory: string;
  effect: RuleEffect;
  isActive: boolean;
}

export interface EvaluationResult {
  eligible: boolean;
  reasons: string[];
}

function formatCategoryLabel(cat: string): string {
  if (cat === 'SelfFinance') return 'Self Finance';
  return cat || 'Merit';
}

/**
 * Pure synchronous evaluation function — single source of truth for all eligibility decisions.
 * Used by both EligibilityService.evaluate() and unit tests.
 */
export function evaluateRulesSync(params: {
  student: EvalStudentInput;
  hostel: EvalHostelInput;
  districtRules: EvalDistrictRuleInput[];
  categoryRules: EvalCategoryRuleInput[];
  legacyRules?: Array<Pick<EligibilityRule, 'ruleType' | 'mode' | 'values' | 'isActive'>>;
}): EvaluationResult {
  const { student, hostel, districtRules, categoryRules, legacyRules = [] } = params;
  const reasons: string[] = [];

  // 1. Strict gender match
  if (
    (hostel.gender || '').trim().toLowerCase() !==
    (student.gender || '').trim().toLowerCase()
  ) {
    reasons.push(`${hostel.name} is restricted to ${hostel.gender} students.`);
  }

  // 2. District resolution order (first match wins, active rules only):
  //    1. Hostel rule for student's exact districtId
  //    2. Hostel rule with "all other districts" (districtId = null)
  //    3. Global rule for exact districtId
  //    4. Global rule with "all other districts" (districtId = null)
  //    5. Default: Allow
  const activeDistRules = districtRules.filter((r) => r.isActive);
  let matchedDistRule: EvalDistrictRuleInput | undefined;
  let matchedDistScope: RuleScope | null = null;

  if (student.districtId !== null) {
    matchedDistRule = activeDistRules.find(
      (r) =>
        r.scope === 'Hostel' &&
        r.hostelId === hostel.hostelId &&
        r.districtId === student.districtId
    );
    if (matchedDistRule) matchedDistScope = 'Hostel';
  }
  if (!matchedDistRule) {
    matchedDistRule = activeDistRules.find(
      (r) =>
        r.scope === 'Hostel' &&
        r.hostelId === hostel.hostelId &&
        r.districtId === null
    );
    if (matchedDistRule) matchedDistScope = 'Hostel';
  }
  if (!matchedDistRule && student.districtId !== null) {
    matchedDistRule = activeDistRules.find(
      (r) => r.scope === 'Global' && r.districtId === student.districtId
    );
    if (matchedDistRule) matchedDistScope = 'Global';
  }
  if (!matchedDistRule) {
    matchedDistRule = activeDistRules.find(
      (r) => r.scope === 'Global' && r.districtId === null
    );
    if (matchedDistRule) matchedDistScope = 'Global';
  }

  if (matchedDistRule && matchedDistRule.effect === 'Block') {
    const distLabel = student.districtName || 'your';
    if (matchedDistScope === 'Hostel') {
      reasons.push(`Students from ${distLabel} district are not eligible for ${hostel.name}.`);
    } else {
      reasons.push(`Students from ${distLabel} district are not eligible for hostel accommodation.`);
    }
  }

  // 3. Admission Category resolution order (active rules only):
  //    1. Hostel rule for category
  //    2. Global rule for category
  //    3. Default: Allow
  const activeCatRules = categoryRules.filter((r) => r.isActive);
  const catNorm = (student.admissionCategory || 'Merit').trim();
  let matchedCatRule = activeCatRules.find(
    (r) =>
      r.scope === 'Hostel' &&
      r.hostelId === hostel.hostelId &&
      r.admissionCategory === catNorm
  );
  let matchedCatScope: RuleScope | null = matchedCatRule ? 'Hostel' : null;
  if (!matchedCatRule) {
    matchedCatRule = activeCatRules.find(
      (r) => r.scope === 'Global' && r.admissionCategory === catNorm
    );
    if (matchedCatRule) matchedCatScope = 'Global';
  }
  if (matchedCatRule && matchedCatRule.effect === 'Block') {
    const catLabel = formatCategoryLabel(catNorm);
    if (matchedCatScope === 'Hostel') {
      reasons.push(`${catLabel} students are not eligible for ${hostel.name}.`);
    } else {
      reasons.push(`${catLabel} students are not eligible for hostel accommodation.`);
    }
  }

  // 4. Existing rules (Campus, Program, AcademicYear, MinCpn)
  const activeLegacy = legacyRules.filter((r) => r.isActive);
  const studentCampus = (student.campus || 'Main Campus').trim();
  const studentProgram = (student.program || '').trim();
  const studentYear = (student.academicYear || '').trim();

  const campusRules = activeLegacy.filter((r) => r.ruleType === 'Campus');
  if (campusRules.length > 0) {
    const excluded = campusRules.some((r) => r.mode === 'Exclude' && r.values?.includes(studentCampus));
    const includes = campusRules.filter((r) => r.mode === 'Include');
    const missingInc = includes.length > 0 && !includes.some((r) => r.values?.includes(studentCampus));
    if (excluded || missingInc) {
      reasons.push(`Campus (${studentCampus}) is not eligible for ${hostel.name}.`);
    }
  }

  const programRules = activeLegacy.filter((r) => r.ruleType === 'Program');
  if (programRules.length > 0) {
    const excluded = programRules.some((r) => r.mode === 'Exclude' && r.values?.includes(studentProgram));
    const includes = programRules.filter((r) => r.mode === 'Include');
    const missingInc = includes.length > 0 && !includes.some((r) => r.values?.includes(studentProgram));
    if (excluded || missingInc) {
      reasons.push(`Program (${studentProgram || 'Unknown'}) is not eligible for ${hostel.name}.`);
    }
  }

  const yearRules = activeLegacy.filter((r) => r.ruleType === 'AcademicYear');
  if (yearRules.length > 0) {
    const includes = yearRules.filter((r) => r.mode === 'Include');
    if (includes.length > 0 && !includes.some((r) => r.values?.includes(studentYear))) {
      reasons.push(`Academic year (${studentYear || 'Unknown'}) is not eligible for ${hostel.name}.`);
    }
  }

  const cpnRules = activeLegacy.filter((r) => r.ruleType === 'MinCpn' || r.ruleType === 'CPN');
  for (const rule of cpnRules) {
    const minVal = Number(rule.values?.[0] ?? 0);
    if (!isNaN(minVal) && (student.cpn === null || student.cpn < minVal)) {
      reasons.push(`Minimum CPN of ${minVal} is required for ${hostel.name}.`);
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons,
  };
}

export class EligibilityService {
  /** Maps a raw district string or student.districtId against the Districts master table. */
  static async resolveStudentDistrict(
    student: Student,
    rawDistrictText?: string | null
  ): Promise<{ districtId: number | null; districtName: string; mapped: boolean }> {
    const districts = await AppDataSource.getRepository(District).find();
    if (student.districtId) {
      const byId = districts.find((d) => d.districtId === student.districtId);
      if (byId) {
        return { districtId: byId.districtId, districtName: byId.name, mapped: true };
      }
    }

    const raw = (rawDistrictText || student.district?.name || '').trim();
    if (raw) {
      const byName = districts.find((d) => d.name.trim().toLowerCase() === raw.toLowerCase());
      if (byName) {
        return { districtId: byName.districtId, districtName: byName.name, mapped: true };
      }
    }

    return {
      districtId: null,
      districtName: raw || 'Unknown',
      mapped: false,
    };
  }

  static async buildEvalStudentInput(studentId: number): Promise<EvalStudentInput | null> {
    const student = await AppDataSource.getRepository(Student).findOne({
      where: { studentId },
      relations: ['district', 'universityRecord', 'universityRecord.program'],
    });
    if (!student) return null;

    const verifiedRec = await universityVerificationService.findByCnicOrRoll(
      student.cnic,
      student.registrationNumber
    );
    const resolvedDist = await this.resolveStudentDistrict(student, verifiedRec?.district);
    const cpnRaw = verifiedRec?.cpn ?? student.universityRecord?.cpn ?? null;
    const cpn = cpnRaw !== null && cpnRaw !== undefined && !isNaN(Number(cpnRaw)) ? Number(cpnRaw) : null;

    return {
      studentId: student.studentId,
      gender: student.gender,
      districtId: resolvedDist.districtId,
      districtName: resolvedDist.districtName,
      admissionCategory: (verifiedRec?.admissionCategory || 'Merit') as 'Merit' | 'SelfFinance' | 'Evening',
      academicYear: String(verifiedRec?.academicYear || '').trim(),
      program: (verifiedRec?.academicProgram || student.universityRecord?.program?.name || '').trim(),
      cpn,
      campus: 'Main Campus',
    };
  }

  /**
   * Single evaluation entry point: EligibilityService.evaluate(studentId, hostelId).
   */
  static async evaluate(
    studentOrId: number | Student,
    hostelOrId: number | Hostel
  ): Promise<EvaluationResult> {
    const studentId = typeof studentOrId === 'number' ? studentOrId : studentOrId.studentId;
    const hostelId = typeof hostelOrId === 'number' ? hostelOrId : hostelOrId.hostelId;

    const [studentInput, hostel, districtRules, categoryRules, legacyRules] = await Promise.all([
      this.buildEvalStudentInput(studentId),
      typeof hostelOrId === 'number'
        ? AppDataSource.getRepository(Hostel).findOne({ where: { hostelId, isActive: true, isDeleted: false } })
        : Promise.resolve(hostelOrId),
      AppDataSource.getRepository(DistrictRule).find({ where: { isActive: true } }),
      AppDataSource.getRepository(CategoryRule).find({ where: { isActive: true } }),
      AppDataSource.getRepository(EligibilityRule).find({ where: { hostelId, isActive: true } }),
    ]);

    if (!studentInput || !hostel || !hostel.isActive || hostel.isDeleted) {
      return { eligible: false, reasons: ['Student or hostel record is unavailable.'] };
    }

    return evaluateRulesSync({
      student: studentInput,
      hostel: { hostelId: hostel.hostelId, name: hostel.name, gender: hostel.gender },
      districtRules,
      categoryRules,
      legacyRules,
    });
  }

  /** Backwards-compatible boolean wrapper. */
  static async checkEligibility(studentId: number, hostelId: number): Promise<boolean> {
    const res = await this.evaluate(studentId, hostelId);
    return res.eligible;
  }

  /** Per-hostel evaluation for a student (used by Application tab & Admin Check-a-Student tool). */
  static async evaluateAllHostels(studentId: number) {
    const [studentInput, hostels, districtRules, categoryRules, allLegacyRules] = await Promise.all([
      this.buildEvalStudentInput(studentId),
      AppDataSource.getRepository(Hostel).find({
        where: { isActive: true, isDeleted: false },
        relations: ['amenities', 'reviews'],
        order: { name: 'ASC' },
      }),
      AppDataSource.getRepository(DistrictRule).find({ where: { isActive: true } }),
      AppDataSource.getRepository(CategoryRule).find({ where: { isActive: true } }),
      AppDataSource.getRepository(EligibilityRule).find({ where: { isActive: true } }),
    ]);

    const occRaw = await AppDataSource.getRepository(Room)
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
      .addSelect(
        "COUNT(DISTINCT CASE WHEN (alloc.allocationId IS NOT NULL OR bed.status IN ('Occupied', 'Reserved')) AND bed.isActive = 1 AND room.isActive = 1 THEN bed.bedId END)",
        'occupiedBeds'
      )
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

    if (!studentInput) {
      return { allBlocked: true, primaryReason: 'Student profile not found.', hostels: [] };
    }

    const results = hostels.map((h) => {
      const hLegacy = allLegacyRules.filter((lr) => lr.hostelId === h.hostelId);
      const evalRes = evaluateRulesSync({
        student: studentInput,
        hostel: { hostelId: h.hostelId, name: h.name, gender: h.gender },
        districtRules,
        categoryRules,
        legacyRules: hLegacy,
      });

      let rating = 4.3;
      if (h.reviews && h.reviews.length > 0) {
        const sum = h.reviews.reduce((acc, r) => acc + r.overallRating, 0);
        rating = Math.round((sum / h.reviews.length) * 10) / 10;
      }
      const occ = occMap.get(h.hostelId) || { totalCapacity: 0, availableBeds: 0 };

      return {
        hostelId: h.hostelId,
        name: h.name,
        gender: h.gender,
        location: h.address || 'Main Campus, Jamshoro',
        totalCapacity: occ.totalCapacity,
        availableBeds: occ.availableBeds,
        rating,
        keyAmenities: h.amenities ? h.amenities.map((a) => a.amenityName) : [],
        isEligible: evalRes.eligible,
        eligible: evalRes.eligible,
        reasons: evalRes.reasons,
        eligibilityReason: evalRes.eligible ? 'Eligible based on gender & hostel rules' : evalRes.reasons[0] || 'Not eligible',
      };
    });

    // Only consider gender-matching hostels when determining primary global/category/district block reason
    const sameGenderHostels = results.filter(
      (r) => r.gender.toLowerCase() === studentInput.gender.toLowerCase()
    );
    const eligibleCount = results.filter((r) => r.eligible).length;
    const allBlocked = eligibleCount === 0;
    const primaryReason = allBlocked
      ? sameGenderHostels[0]?.reasons[0] || results[0]?.reasons[0] || 'You are not eligible for any hostel.'
      : null;

    return {
      allBlocked,
      primaryReason,
      student: {
        districtId: studentInput.districtId,
        districtName: studentInput.districtName,
        admissionCategory: studentInput.admissionCategory,
        gender: studentInput.gender,
      },
      hostels: results,
    };
  }

  /** Used by GET /api/students/eligible-hostels */
  static async getEligibleHostelsForStudent(studentId: number) {
    return this.evaluateAllHostels(studentId);
  }

  /**
   * Pure candidate-hostel filter & sorter (used by getCandidateHostels and unit tests).
   * Filters to same gender, orders by allocationOrder ASC then hostelId ASC,
   * keeping only hostels where evaluateRulesSync() returns eligible: true.
   */
  static filterCandidateHostelsSync(params: {
    student: EvalStudentInput;
    hostels: Array<EvalHostelInput & { allocationOrder?: number }>;
    districtRules: EvalDistrictRuleInput[];
    categoryRules: EvalCategoryRuleInput[];
    legacyRules?: Array<Pick<EligibilityRule, 'ruleType' | 'mode' | 'values' | 'isActive'> & { hostelId?: number | null }>;
  }): {
    sameGenderCount: number;
    candidates: Array<EvalHostelInput & { allocationOrder: number }>;
    reasons: string[];
  } {
    const { student, hostels, districtRules, categoryRules, legacyRules = [] } = params;
    const sameGender = hostels
      .filter((h) => (h.gender || '').trim().toLowerCase() === (student.gender || '').trim().toLowerCase())
      .map((h) => ({ ...h, allocationOrder: Number(h.allocationOrder ?? h.hostelId) }))
      .sort((a, b) => a.allocationOrder - b.allocationOrder || a.hostelId - b.hostelId);

    const candidates: Array<EvalHostelInput & { allocationOrder: number }> = [];
    const reasons: string[] = [];

    for (const h of sameGender) {
      const hLegacy = legacyRules.filter((lr) => lr.hostelId === h.hostelId);
      const ev = evaluateRulesSync({
        student,
        hostel: { hostelId: h.hostelId, name: h.name, gender: h.gender },
        districtRules,
        categoryRules,
        legacyRules: hLegacy,
      });
      if (ev.eligible) {
        candidates.push(h);
      } else {
        for (const r of ev.reasons) {
          if (!reasons.includes(r)) reasons.push(r);
        }
      }
    }

    return { sameGenderCount: sameGender.length, candidates, reasons };
  }

  /**
   * Single shared function used everywhere:
   * Active hostels with the same gender as the student, ordered by allocationOrder ASC then hostelId ASC,
   * keeping only those where EligibilityService.evaluate(student, hostel).eligible is true.
   */
  static async getCandidateHostelsDetailed(studentId: number): Promise<{
    sameGenderCount: number;
    candidates: Hostel[];
    reasons: string[];
  }> {
    const [studentInput, hostels, districtRules, categoryRules, allLegacyRules] = await Promise.all([
      this.buildEvalStudentInput(studentId),
      AppDataSource.getRepository(Hostel).find({
        where: { isActive: true, isDeleted: false },
        order: { allocationOrder: 'ASC', hostelId: 'ASC' },
      }),
      AppDataSource.getRepository(DistrictRule).find({ where: { isActive: true } }),
      AppDataSource.getRepository(CategoryRule).find({ where: { isActive: true } }),
      AppDataSource.getRepository(EligibilityRule).find({ where: { isActive: true } }),
    ]);

    if (!studentInput) {
      return { sameGenderCount: 0, candidates: [], reasons: ['Student profile not found.'] };
    }

    const res = this.filterCandidateHostelsSync({
      student: studentInput,
      hostels,
      districtRules,
      categoryRules,
      legacyRules: allLegacyRules,
    });

    const hostelMap = new Map(hostels.map((h) => [h.hostelId, h]));
    return {
      sameGenderCount: res.sameGenderCount,
      candidates: res.candidates.map((c) => hostelMap.get(c.hostelId)!).filter(Boolean),
      reasons: res.reasons,
    };
  }

  static async getCandidateHostels(studentId: number): Promise<Hostel[]> {
    const res = await this.getCandidateHostelsDetailed(studentId);
    return res.candidates;
  }

  static async getDistricts(): Promise<string[]> {
    const districts = await AppDataSource.getRepository(District).find({ order: { name: 'ASC' } });
    return districts.map((d) => d.name);
  }

  static async getDistrictObjects(): Promise<Array<{ districtId: number; name: string; province: string }>> {
    const districts = await AppDataSource.getRepository(District).find({ order: { name: 'ASC' } });
    return districts.map((d) => ({ districtId: d.districtId, name: d.name, province: d.province }));
  }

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
