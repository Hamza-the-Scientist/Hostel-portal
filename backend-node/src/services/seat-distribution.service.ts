import crypto from 'crypto';
import { AppDataSource } from '../config/database';
import { ApplicationStatus } from '../domain/application-status';
import { AcademicYear } from '../entities/AcademicYear';
import { AdminSettings } from '../entities/AdminSettings';
import { Allocation } from '../entities/Allocation';
import { AllocationRound } from '../entities/AllocationRound';
import { Application } from '../entities/Application';
import { AuditLog } from '../entities/AuditLog';
import { Bed } from '../entities/Bed';
import { District } from '../entities/District';
import { Hostel } from '../entities/Hostel';
import { HostelDistributionRun } from '../entities/HostelDistributionRun';
import { HostelDistrictQuota } from '../entities/HostelDistrictQuota';
import { EligibilityService, EvalStudentInput } from './eligibility.service';
import { calculateDistrictQuotas } from './seat-distribution-formula';
import {
  normalizeCnic,
  normalizeRollNumber,
  universityVerificationService,
} from './university-verification.service';
import { withAllocationLock } from '../utils/allocation-lock';

const COUNTED_STATUSES = new Set<string>([
  ApplicationStatus.UnderProcess,
  ApplicationStatus.DocumentRejected,
  ApplicationStatus.Waitlisted,
]);

const SUBMITTED_NOT_VERIFIED_STATUSES = new Set<string>([
  ApplicationStatus.PendingConfirmation,
  ApplicationStatus.DetailsConfirmed,
  ApplicationStatus.ProcessingFeePending,
  ApplicationStatus.PaymentVerificationPending,
]);

export interface DistributionActor {
  userId: number;
  ipAddress?: string;
}

export interface BulkAppRecord {
  applicationId: number;
  studentId: number;
  status: string;
  genderLower: string;
  evalInput: EvalStudentInput;
  districtId: number | null;
  districtName: string;
}

export type ReadinessState = 'DONE' | 'NOT_DISTRIBUTED' | 'OUTDATED';

export interface HostelReadinessRow {
  hostelId: number;
  name: string;
  gender: string;
  state: ReadinessState;
  outdatedReason?: string | null;
  applicantsNow: number;
  applicantsAtDistribution: number | null;
}

export function computePoolSignature(appIds: number[]): string {
  const sorted = [...appIds].sort((a, b) => a - b);
  return crypto.createHash('sha256').update(sorted.join(',')).digest('hex');
}

export class SeatDistributionService {
  private static async getCycleLabel(requested?: string): Promise<string> {
    if (requested && requested.trim()) return requested.trim();
    const active = await AppDataSource.getRepository(AcademicYear).findOne({ where: { isActive: true } });
    return active?.label || '2025-2026';
  }

  private static async resolveRounds(academicYear: string, requestedRound?: number) {
    const roundRepo = AppDataSource.getRepository(AllocationRound);
    let rounds = await roundRepo.find({
      where: { academicYear },
      order: { roundNumber: 'ASC' },
    });
    if (rounds.length === 0) {
      const r1 = await roundRepo.save(
        roundRepo.create({ academicYear, roundNumber: 1, status: 'EligibilityPending' })
      );
      rounds = [r1];
    }
    const target = requestedRound
      ? rounds.find((r) => r.roundNumber === requestedRound) || rounds[rounds.length - 1]
      : rounds[rounds.length - 1];
    return { rounds, round: target, roundNumber: target.roundNumber };
  }

  /**
   * Bulk-loads applications + students + districts + university records in 3 queries total
   * (applications+students+district+program raw join, districts table, university records batch).
   */
  private static async loadBulkContext(
    academicYear: string,
    round: AllocationRound,
    filterHostelId?: number
  ) {
    const roundNumber = round.roundNumber;

    const hostelWhere: any = { isActive: true, isDeleted: false };
    if (filterHostelId) {
      delete hostelWhere.isActive;
      hostelWhere.hostelId = filterHostelId;
    }

    const capQb = AppDataSource.getRepository(Bed)
      .createQueryBuilder('b')
      .innerJoin('b.room', 'r')
      .innerJoin('r.floor', 'f')
      .innerJoin('f.block', 'bl')
      .select('bl.hostelId', 'hostelId')
      .addSelect('COUNT(b.bedId)', 'cnt')
      .where('b.isDeleted = 0 AND b.isActive = 1')
      .andWhere('r.isDeleted = 0 AND r.isActive = 1')
      .groupBy('bl.hostelId');
    if (roundNumber > 1) {
      capQb.andWhere("b.status = 'Available'");
    } else {
      capQb.andWhere("b.status NOT IN ('Maintenance', 'Occupied')");
    }
    if (filterHostelId) {
      capQb.andWhere('bl.hostelId = :fid', { fid: filterHostelId });
    }

    const allocLockQb = AppDataSource.getRepository(Allocation)
      .createQueryBuilder('a')
      .innerJoin('a.application', 'app')
      .innerJoin('a.bed', 'b')
      .innerJoin('b.room', 'r')
      .innerJoin('r.floor', 'f')
      .innerJoin('f.block', 'bl')
      .select('bl.hostelId', 'hostelId')
      .addSelect('COUNT(a.allocationId)', 'cnt')
      .where('app.academicYear = :academicYear', { academicYear })
      .andWhere('a.isActive = 1 AND a.isDeleted = 0')
      .andWhere('a.roundId = :rid', { rid: round.roundId })
      .groupBy('bl.hostelId');

    const usedQuotaQb = AppDataSource.getRepository(HostelDistrictQuota)
      .createQueryBuilder('q')
      .select('q.hostelId', 'hostelId')
      .addSelect('COUNT(q.quotaId)', 'cnt')
      .where('q.academicYear = :academicYear AND q.roundNumber = :rn', { academicYear, rn: roundNumber })
      .andWhere('q.seatsAllocated > 0')
      .groupBy('q.hostelId');

    const appQb = AppDataSource.getRepository(Application)
      .createQueryBuilder('app')
      .innerJoin('app.student', 'st')
      .leftJoin('st.district', 'dist')
      .leftJoin('st.universityRecord', 'ur')
      .leftJoin('ur.program', 'prog')
      .select([
        'app.applicationId AS applicationId',
        'app.studentId AS studentId',
        'app.status AS status',
        'st.gender AS gender',
        'st.cnic AS cnic',
        'st.registrationNumber AS registrationNumber',
        'st.districtId AS studentDistrictId',
        'dist.name AS studentDistrictName',
        'ur.cpn AS urCpn',
        'prog.name AS urProgramName',
      ])
      .where('app.academicYear = :academicYear', { academicYear });

    const quotaQb = AppDataSource.getRepository(HostelDistrictQuota).find({
      where: filterHostelId
        ? { hostelId: filterHostelId, academicYear, roundNumber }
        : { academicYear, roundNumber },
    });

    const runQb = AppDataSource.getRepository(HostelDistributionRun).find({
      where: filterHostelId
        ? { hostelId: filterHostelId, academicYear, roundNumber }
        : { academicYear, roundNumber },
      order: { runId: 'DESC' },
    });

    const [
      hostels,
      capRows,
      allocLockRows,
      usedQuotaRows,
      rawApps,
      allDistricts,
      rules,
      savedQuotas,
      allRuns,
      settings,
    ] = await Promise.all([
      AppDataSource.getRepository(Hostel).find({
        where: hostelWhere,
        order: { allocationOrder: 'ASC', hostelId: 'ASC' },
      }),
      capQb.getRawMany(),
      allocLockQb.getRawMany(),
      usedQuotaQb.getRawMany(),
      appQb.getRawMany(),
      AppDataSource.getRepository(District).find({ order: { name: 'ASC' } }),
      EligibilityService.loadActiveRules(),
      quotaQb,
      runQb,
      AppDataSource.getRepository(AdminSettings).findOne({ where: {} }),
    ]);

    const capacityMap = new Map<number, number>();
    for (const r of capRows) capacityMap.set(Number(r.hostelId), Number(r.cnt) || 0);

    const lockedHostelIds = new Set<number>();
    const roundLocked = round.status === 'Allocated' || round.status === 'Closed';
    if (!roundLocked) {
      for (const r of allocLockRows) {
        if (Number(r.cnt) > 0) lockedHostelIds.add(Number(r.hostelId));
      }
      for (const r of usedQuotaRows) {
        if (Number(r.cnt) > 0) lockedHostelIds.add(Number(r.hostelId));
      }
    }

    const distById = new Map<number, District>();
    const distByName = new Map<string, District>();
    for (const d of allDistricts) {
      distById.set(d.districtId, d);
      distByName.set(d.name.trim().toLowerCase(), d);
    }

    const cnics = rawApps.map((a: any) => a.cnic).filter(Boolean);
    const rolls = rawApps.map((a: any) => a.registrationNumber).filter(Boolean);
    const verifiedMap = await universityVerificationService.findManyByCnicsOrRolls(cnics, rolls);

    const apps: BulkAppRecord[] = rawApps.map((a: any) => {
      const cleanCnic = normalizeCnic(a.cnic || '');
      const cleanRoll = normalizeRollNumber(a.registrationNumber || '');
      const verifiedRec =
        (cleanCnic ? verifiedMap.byCnic.get(cleanCnic) : undefined) ||
        (cleanRoll ? verifiedMap.byRoll.get(cleanRoll) : undefined);

      let districtId: number | null = null;
      let districtName = 'Unknown';
      const stDistId = a.studentDistrictId ? Number(a.studentDistrictId) : null;
      if (stDistId && distById.has(stDistId)) {
        const d = distById.get(stDistId)!;
        districtId = d.districtId;
        districtName = d.name;
      } else {
        const rawDist = (verifiedRec?.district || a.studentDistrictName || '').trim();
        if (rawDist) {
          const found = distByName.get(rawDist.toLowerCase());
          if (found) {
            districtId = found.districtId;
            districtName = found.name;
          } else {
            districtName = rawDist;
          }
        }
      }

      const cpnRaw = verifiedRec?.cpn ?? a.urCpn ?? null;
      const cpn = cpnRaw !== null && cpnRaw !== undefined && !isNaN(Number(cpnRaw)) ? Number(cpnRaw) : null;
      const gender = String(a.gender || '');

      return {
        applicationId: Number(a.applicationId),
        studentId: Number(a.studentId),
        status: String(a.status || ''),
        genderLower: gender.trim().toLowerCase(),
        districtId,
        districtName,
        evalInput: {
          studentId: Number(a.studentId),
          gender,
          districtId,
          districtName,
          admissionCategory: (verifiedRec?.admissionCategory || 'Merit') as 'Merit' | 'SelfFinance' | 'Evening',
          academicYear: String(verifiedRec?.academicYear || '').trim(),
          program: (verifiedRec?.academicProgram || a.urProgramName || '').trim(),
          cpn,
          campus: 'Main Campus',
        },
      };
    });

    const quotasByHostel = new Map<number, HostelDistrictQuota[]>();
    for (const q of savedQuotas) {
      const list = quotasByHostel.get(q.hostelId) || [];
      list.push(q);
      quotasByHostel.set(q.hostelId, list);
    }

    const latestRunByHostel = new Map<number, HostelDistributionRun>();
    for (const run of allRuns) {
      if (!latestRunByHostel.has(run.hostelId)) {
        latestRunByHostel.set(run.hostelId, run);
      }
    }

    return {
      hostels,
      capacityMap,
      lockedHostelIds,
      roundLocked,
      apps,
      allDistricts,
      rules,
      quotasByHostel,
      latestRunByHostel,
      settings,
    };
  }

  private static computeHostelFromContext(
    hostel: Hostel,
    academicYear: string,
    roundNumber: number,
    ctx: Awaited<ReturnType<typeof SeatDistributionService.loadBulkContext>>,
    includeDistrictBreakdown: boolean
  ) {
    const hGenderLower = (hostel.gender || '').trim().toLowerCase();
    const capacity = ctx.capacityMap.get(hostel.hostelId) ?? 0;
    const savedQuotas = ctx.quotasByHostel.get(hostel.hostelId) || [];
    const latestRun = ctx.latestRunByHostel.get(hostel.hostelId) || null;
    const locked = ctx.roundLocked || ctx.lockedHostelIds.has(hostel.hostelId);

    const distStats = new Map<
      string,
      {
        districtId: number | null;
        districtName: string;
        submitted: number;
        counted: number;
        blocked: number;
      }
    >();

    const ensureBucket = (districtId: number | null, districtName: string) => {
      const key = districtId !== null ? `id:${districtId}` : `name:${districtName.toLowerCase()}`;
      let b = distStats.get(key);
      if (!b) {
        b = { districtId, districtName, submitted: 0, counted: 0, blocked: 0 };
        distStats.set(key, b);
      }
      return b;
    };

    const countedAppIds: number[] = [];
    let totalSubmitted = 0;
    let totalCounted = 0;
    let totalBlocked = 0;

    for (const app of ctx.apps) {
      if (app.genderLower !== hGenderLower) continue;

      const evalRes = EligibilityService.evaluateWithRules(
        app.evalInput,
        { hostelId: hostel.hostelId, name: hostel.name, gender: hostel.gender },
        ctx.rules
      );

      if (roundNumber === 1) {
        if (SUBMITTED_NOT_VERIFIED_STATUSES.has(app.status)) {
          totalSubmitted++;
          if (includeDistrictBreakdown) {
            ensureBucket(app.districtId, app.districtName).submitted++;
          }
        } else if (COUNTED_STATUSES.has(app.status)) {
          totalSubmitted++;
          if (evalRes.eligible) {
            totalCounted++;
            countedAppIds.push(app.applicationId);
            if (includeDistrictBreakdown) {
              const b = ensureBucket(app.districtId, app.districtName);
              b.submitted++;
              b.counted++;
            }
          } else {
            totalBlocked++;
            if (includeDistrictBreakdown) {
              const b = ensureBucket(app.districtId, app.districtName);
              b.submitted++;
              b.blocked++;
            }
          }
        } else if (app.status === ApplicationStatus.Ineligible) {
          totalSubmitted++;
          totalBlocked++;
          if (includeDistrictBreakdown) {
            const b = ensureBucket(app.districtId, app.districtName);
            b.submitted++;
            b.blocked++;
          }
        }
      } else {
        if (app.status === ApplicationStatus.Waitlisted) {
          totalSubmitted++;
          if (evalRes.eligible) {
            totalCounted++;
            countedAppIds.push(app.applicationId);
            if (includeDistrictBreakdown) {
              const b = ensureBucket(app.districtId, app.districtName);
              b.submitted++;
              b.counted++;
            }
          } else {
            totalBlocked++;
            if (includeDistrictBreakdown) {
              const b = ensureBucket(app.districtId, app.districtName);
              b.submitted++;
              b.blocked++;
            }
          }
        }
      }
    }

    const poolSignature = computePoolSignature(countedAppIds);
    const status: 'Not distributed' | 'Distributed' | 'Locked' = locked
      ? 'Locked'
      : latestRun
        ? 'Distributed'
        : 'Not distributed';

    const openPoolSeatsFast = latestRun ? latestRun.openPoolSeats : 0;

    if (!includeDistrictBreakdown) {
      return {
        hostelId: hostel.hostelId,
        hostelName: hostel.name,
        gender: hostel.gender,
        academicYear,
        capacity,
        totalSubmitted,
        totalApplicants: totalCounted,
        totalBlocked,
        openPoolSeats: openPoolSeatsFast,
        status,
        locked,
        lastDistributedAt: latestRun?.createdAt || null,
        poolSignature,
        latestRun,
      };
    }

    const formulaInput = Array.from(distStats.values())
      .filter((d) => d.counted > 0 && d.districtId !== null)
      .map((d) => ({
        districtId: d.districtId as number,
        districtName: d.districtName,
        count: d.counted,
      }));

    const calc = calculateDistrictQuotas(capacity, formulaInput);
    const calcByDistId = new Map(calc.rows.map((r) => [r.districtId, r]));
    const savedByDistId = new Map(savedQuotas.map((q) => [q.districtId, q]));

    const districtRows = Array.from(distStats.values())
      .map((d) => {
        const cr = d.districtId !== null ? calcByDistId.get(d.districtId) : undefined;
        const sq = d.districtId !== null ? savedByDistId.get(d.districtId) : undefined;
        const blockedOnly = d.counted === 0 && d.blocked > 0;

        return {
          districtId: d.districtId,
          districtName: d.districtName,
          submitted: d.submitted,
          countedApplicants: d.counted,
          blockedByRule: d.blocked,
          isBlockedDistrict: blockedOnly,
          sharePercent: sq ? Number(sq.sharePercent) : (cr?.sharePercent ?? 0),
          rawSeats: sq ? Number(sq.rawSeats) : (cr?.rawSeats ?? 0),
          roundedSeats: sq ? sq.roundedSeats : (cr?.roundedSeats ?? 0),
          adjustment: sq ? sq.adjustment : (cr?.adjustment ?? 0),
          finalSeats: sq ? sq.seats : (cr?.finalSeats ?? 0),
          seatsAllocated: sq ? sq.seatsAllocated : 0,
        };
      })
      .sort((a, b) => b.countedApplicants - a.countedApplicants || b.submitted - a.submitted || a.districtName.localeCompare(b.districtName));

    for (const sq of savedQuotas) {
      if (!districtRows.some((r) => r.districtId === sq.districtId)) {
        const dName = ctx.allDistricts.find((d) => d.districtId === sq.districtId)?.name || sq.district;
        districtRows.push({
          districtId: sq.districtId,
          districtName: dName,
          submitted: 0,
          countedApplicants: sq.applicantCount,
          blockedByRule: 0,
          isBlockedDistrict: false,
          sharePercent: Number(sq.sharePercent),
          rawSeats: Number(sq.rawSeats),
          roundedSeats: sq.roundedSeats,
          adjustment: sq.adjustment,
          finalSeats: sq.seats,
          seatsAllocated: sq.seatsAllocated,
        });
      }
    }

    const sumFinalSeats = districtRows.reduce((s, r) => s + r.finalSeats, 0);
    const openPoolSeats = latestRun ? latestRun.openPoolSeats : calc.openPoolSeats;

    return {
      hostelId: hostel.hostelId,
      hostelName: hostel.name,
      gender: hostel.gender,
      academicYear,
      capacity,
      totalSubmitted,
      totalApplicants: totalCounted,
      totalBlocked,
      sumFinalSeats,
      openPoolSeats,
      status,
      locked,
      lastDistributedAt: latestRun?.createdAt || null,
      poolSignature,
      latestRun,
      districts: districtRows,
      calc,
    };
  }

  /** GET /api/admin/seat-distribution/summary?academicYear=&roundNumber= */
  static async getSummary(requestedYear?: string, requestedRound?: number) {
    const academicYear = await this.getCycleLabel(requestedYear);
    const { rounds, round, roundNumber } = await this.resolveRounds(academicYear, requestedRound);
    const ctx = await this.loadBulkContext(academicYear, round);

    const hostelSummaries = ctx.hostels.map((h) => {
      const data = this.computeHostelFromContext(h, academicYear, roundNumber, ctx, false);
      return {
        hostelId: data.hostelId,
        name: data.hostelName,
        gender: data.gender,
        capacity: data.capacity,
        countedApplicants: data.totalApplicants,
        submittedApplicants: data.totalSubmitted,
        blockedApplicants: data.totalBlocked,
        openPoolSeats: data.openPoolSeats,
        status: data.status,
        lastDistributedAt: data.lastDistributedAt,
      };
    });

    // Cycle/round-wide unique application counts using in-memory rules
    let feeVerifiedCounted = 0;
    let blockedByRule = 0;
    for (const app of ctx.apps) {
      if (roundNumber === 1) {
        if (app.status === ApplicationStatus.Ineligible) {
          blockedByRule++;
          continue;
        }
        if (COUNTED_STATUSES.has(app.status)) {
          const anyEligible = ctx.hostels.some(
            (h) =>
              EligibilityService.evaluateWithRules(
                app.evalInput,
                { hostelId: h.hostelId, name: h.name, gender: h.gender },
                ctx.rules
              ).eligible
          );
          if (anyEligible) feeVerifiedCounted++;
          else blockedByRule++;
        }
      } else {
        if (app.status === ApplicationStatus.Waitlisted) {
          const anyEligible = ctx.hostels.some(
            (h) =>
              EligibilityService.evaluateWithRules(
                app.evalInput,
                { hostelId: h.hostelId, name: h.name, gender: h.gender },
                ctx.rules
              ).eligible
          );
          if (anyEligible) feeVerifiedCounted++;
          else blockedByRule++;
        }
      }
    }

    return {
      academicYear,
      roundNumber,
      rounds: rounds.map((r) => ({ roundId: r.roundId, roundNumber: r.roundNumber, status: r.status })),
      allocationOpen: ctx.settings?.allocationOpen ?? true,
      applicationDeadline: ctx.settings?.allocationDeadline ? ctx.settings.allocationDeadline.toISOString() : null,
      totals: {
        submitted: roundNumber === 1 ? ctx.apps.length : ctx.apps.filter((a) => a.status === ApplicationStatus.Waitlisted).length,
        feeVerifiedCounted,
        blockedByRule,
        hostelsDistributed: hostelSummaries.filter((h) => h.status !== 'Not distributed').length,
        totalHostels: hostelSummaries.length,
      },
      hostels: hostelSummaries,
    };
  }

  /** GET /api/admin/seat-distribution/preview?hostelId=&roundNumber= */
  static async getPreview(hostelId: number, requestedYear?: string, requestedRound?: number) {
    const academicYear = await this.getCycleLabel(requestedYear);
    const { round, roundNumber } = await this.resolveRounds(academicYear, requestedRound);
    const ctx = await this.loadBulkContext(academicYear, round, hostelId);
    const hostel = ctx.hostels[0];
    if (!hostel) {
      throw { status: 404, message: 'Hostel not found.' };
    }
    const data = this.computeHostelFromContext(hostel, academicYear, roundNumber, ctx, true) as any;

    return {
      hostelId: data.hostelId,
      hostelName: data.hostelName,
      gender: data.gender,
      academicYear: data.academicYear,
      capacity: data.capacity,
      totalSubmitted: data.totalSubmitted,
      totalApplicants: data.totalApplicants,
      totalBlocked: data.totalBlocked,
      sumFinalSeats: data.sumFinalSeats,
      openPoolSeats: data.openPoolSeats,
      status: data.status,
      locked: data.locked,
      lastDistributedAt: data.lastDistributedAt,
      districts: data.districts,
      calc: data.calc,
      roundNumber,
      allocationOpen: ctx.settings?.allocationOpen ?? true,
      applicationDeadline: ctx.settings?.allocationDeadline ? ctx.settings.allocationDeadline.toISOString() : null,
    };
  }

  /**
   * Checks whether every active hostel in the pool has a current (up-to-date) seat distribution
   * for the given roundId. Used by Merit readiness check & POST /api/admin/merit/generate.
   */
  static async getRoundReadiness(roundId: number): Promise<{
    ready: boolean;
    roundId: number;
    roundNumber: number;
    academicYear: string;
    hostels: HostelReadinessRow[];
  }> {
    const round = await AppDataSource.getRepository(AllocationRound).findOne({ where: { roundId } });
    if (!round) {
      throw { status: 404, message: 'Allocation round not found.' };
    }
    const ctx = await this.loadBulkContext(round.academicYear, round);

    const manualAfterRows: Array<{ hostelId: number; latestManualAt: Date }> = await AppDataSource.query(
      `SELECT bl.HostelId AS hostelId, MAX(al.CreatedAt) AS latestManualAt
       FROM Allocations al
       INNER JOIN Beds b ON b.BedId = al.BedId
       INNER JOIN Rooms r ON r.RoomId = b.RoomId
       INNER JOIN Floors f ON f.FloorId = r.FloorId
       INNER JOIN Blocks bl ON bl.BlockId = f.BlockId
       WHERE al.IsManual = 1 AND al.IsActive = 1 AND al.IsDeleted = 0
       GROUP BY bl.HostelId`
    );
    const latestManualByHostel = new Map<number, number>();
    for (const mr of manualAfterRows) {
      if (mr.latestManualAt) {
        latestManualByHostel.set(Number(mr.hostelId), new Date(mr.latestManualAt).getTime());
      }
    }

    const hostels: HostelReadinessRow[] = ctx.hostels.map((h) => {
      const data = this.computeHostelFromContext(h, round.academicYear, round.roundNumber, ctx, false);
      const run = data.latestRun;
      let state: ReadinessState = 'NOT_DISTRIBUTED';
      let outdatedReason: string | null = null;
      if (run) {
        const manualTs = latestManualByHostel.get(h.hostelId) || 0;
        const runTs = run.createdAt ? new Date(run.createdAt).getTime() : 0;
        const hasManualAfter = manualTs > runTs;
        if (hasManualAfter || (run.poolSignature && run.poolSignature !== data.poolSignature)) {
          state = 'OUTDATED';
          outdatedReason = hasManualAfter ? 'manual assignment' : 'pool changed';
        } else if (!run.poolSignature && run.totalApplicants !== data.totalApplicants) {
          state = 'OUTDATED';
          outdatedReason = 'pool changed';
        } else {
          state = 'DONE';
        }
      }
      return {
        hostelId: h.hostelId,
        name: h.name,
        gender: h.gender,
        state,
        outdatedReason,
        applicantsNow: data.totalApplicants,
        applicantsAtDistribution: run ? run.totalApplicants : null,
      };
    });

    const ready = hostels.length > 0 && hostels.every((h) => h.state === 'DONE');
    return {
      ready,
      roundId: round.roundId,
      roundNumber: round.roundNumber,
      academicYear: round.academicYear,
      hostels,
    };
  }

  /** POST /api/admin/seat-distribution/distribute */
  static async distribute(
    body: { hostelId?: number; all?: boolean; academicYear?: string; roundNumber?: number },
    actor: DistributionActor
  ) {
    return withAllocationLock(() => this.distributeUnlocked(body, actor));
  }

  private static async distributeUnlocked(
    body: { hostelId?: number; all?: boolean; academicYear?: string; roundNumber?: number },
    actor: DistributionActor
  ) {
    const academicYear = await this.getCycleLabel(body.academicYear);
    const { round, roundNumber } = await this.resolveRounds(academicYear, body.roundNumber);
    const ctx = await this.loadBulkContext(
      academicYear,
      round,
      body.all ? undefined : body.hostelId ? Number(body.hostelId) : undefined
    );

    let targets: Hostel[] = [];
    if (body.all) {
      targets = ctx.hostels;
    } else if (body.hostelId) {
      const h = ctx.hostels.find((x) => x.hostelId === Number(body.hostelId));
      if (!h) throw { status: 404, message: 'Hostel not found.' };
      targets = [h];
    } else {
      throw { status: 400, message: 'Specify hostelId or { all: true }.' };
    }

    const distributed: any[] = [];
    const skippedLocked: string[] = [];

    for (const h of targets) {
      const locked = ctx.roundLocked || ctx.lockedHostelIds.has(h.hostelId);
      if (locked) {
        if (!body.all) {
          throw { status: 409, message: 'Seats are locked because allocation has started.' };
        }
        skippedLocked.push(h.name);
        continue;
      }

      const data = this.computeHostelFromContext(h, academicYear, roundNumber, ctx, true) as any;
      const now = new Date();

      await AppDataSource.transaction(async (manager) => {
        const qRepo = manager.getRepository(HostelDistrictQuota);
        const runRepo = manager.getRepository(HostelDistributionRun);
        const auditRepo = manager.getRepository(AuditLog);

        await qRepo.delete({ hostelId: h.hostelId, academicYear, roundNumber });

        for (const r of data.calc.rows) {
          await qRepo.save(
            qRepo.create({
              hostelId: h.hostelId,
              academicYear,
              roundNumber,
              districtId: r.districtId,
              district: r.districtName,
              applicantCount: r.applicantCount,
              sharePercent: r.sharePercent,
              rawSeats: r.rawSeats,
              roundedSeats: r.roundedSeats,
              adjustment: r.adjustment,
              seats: r.finalSeats,
              seatsAllocated: 0,
              distributedAt: now,
              distributedBy: actor.userId,
            })
          );
        }

        await runRepo.save(
          runRepo.create({
            hostelId: h.hostelId,
            academicYear,
            roundNumber,
            capacity: data.capacity,
            totalApplicants: data.totalApplicants,
            openPoolSeats: data.calc.openPoolSeats,
            poolSignature: data.poolSignature,
            createdBy: actor.userId,
          })
        );

        await auditRepo.save(
          auditRepo.create({
            tableName: 'hostel_district_quotas',
            recordId: `${h.hostelId}:${academicYear}:R${roundNumber}`,
            action: 'INSERT',
            newValues: {
              hostelId: h.hostelId,
              hostelName: h.name,
              academicYear,
              roundNumber,
              capacity: data.capacity,
              totalApplicants: data.totalApplicants,
              openPoolSeats: data.calc.openPoolSeats,
              poolSignature: data.poolSignature,
              quotas: data.calc.rows,
            },
            performedByUserId: actor.userId,
            ipAddress: actor.ipAddress || null,
          })
        );
      });

      distributed.push(await this.getPreview(h.hostelId, academicYear, roundNumber));
    }

    return {
      academicYear,
      roundNumber,
      distributedCount: distributed.length,
      skippedLocked,
      results: distributed,
    };
  }
}
