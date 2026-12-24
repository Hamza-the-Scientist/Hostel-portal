import { AppDataSource } from '../config/database';
import { ApplicationStatus } from '../domain/application-status';
import { AcademicYear } from '../entities/AcademicYear';
import { AdminSettings } from '../entities/AdminSettings';
import { Allocation } from '../entities/Allocation';
import { Application } from '../entities/Application';
import { AuditLog } from '../entities/AuditLog';
import { Bed } from '../entities/Bed';
import { District } from '../entities/District';
import { Hostel } from '../entities/Hostel';
import { HostelDistributionRun } from '../entities/HostelDistributionRun';
import { HostelDistrictQuota } from '../entities/HostelDistrictQuota';
import { EligibilityService } from './eligibility.service';
import { calculateDistrictQuotas } from './seat-distribution-formula';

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

export class SeatDistributionService {
  private static async getCycleLabel(requested?: string): Promise<string> {
    if (requested && requested.trim()) return requested.trim();
    const active = await AppDataSource.getRepository(AcademicYear).findOne({ where: { isActive: true } });
    return active?.label || '2025-2026';
  }

  private static async getHostelCapacity(hostelId: number): Promise<number> {
    return AppDataSource.getRepository(Bed)
      .createQueryBuilder('b')
      .innerJoin('b.room', 'r')
      .innerJoin('r.floor', 'f')
      .innerJoin('f.block', 'bl')
      .where('bl.hostelId = :hostelId', { hostelId })
      .andWhere('b.isDeleted = 0 AND b.isActive = 1')
      .andWhere('r.isDeleted = 0 AND r.isActive = 1')
      .andWhere("b.status NOT IN ('Maintenance', 'Occupied')")
      .getCount();
  }

  private static async isHostelLocked(hostelId: number, academicYear: string): Promise<boolean> {
    const allocCount = await AppDataSource.getRepository(Allocation)
      .createQueryBuilder('a')
      .innerJoin('a.application', 'app')
      .innerJoin('a.bed', 'b')
      .innerJoin('b.room', 'r')
      .innerJoin('r.floor', 'f')
      .innerJoin('f.block', 'bl')
      .where('bl.hostelId = :hostelId', { hostelId })
      .andWhere('app.academicYear = :academicYear', { academicYear })
      .andWhere('a.isActive = 1 AND a.isDeleted = 0')
      .getCount();
    if (allocCount > 0) return true;

    const usedQuota = await AppDataSource.getRepository(HostelDistrictQuota)
      .createQueryBuilder('q')
      .where('q.hostelId = :hostelId AND q.academicYear = :academicYear', { hostelId, academicYear })
      .andWhere('q.seatsAllocated > 0')
      .getCount();
    return usedQuota > 0;
  }

  private static async computeHostelData(hostel: Hostel, academicYear: string) {
    const [capacity, apps, savedQuotas, latestRun, locked, allDistricts] = await Promise.all([
      this.getHostelCapacity(hostel.hostelId),
      AppDataSource.getRepository(Application)
        .createQueryBuilder('app')
        .innerJoinAndSelect('app.preferences', 'pref', 'pref.hostelId = :hostelId', { hostelId: hostel.hostelId })
        .innerJoinAndSelect('app.student', 'st')
        .leftJoinAndSelect('st.district', 'dist')
        .where('app.academicYear = :academicYear', { academicYear })
        .getMany(),
      AppDataSource.getRepository(HostelDistrictQuota).find({
        where: { hostelId: hostel.hostelId, academicYear },
      }),
      AppDataSource.getRepository(HostelDistributionRun).findOne({
        where: { hostelId: hostel.hostelId, academicYear },
        order: { runId: 'DESC' },
      }),
      this.isHostelLocked(hostel.hostelId, academicYear),
      AppDataSource.getRepository(District).find({ order: { name: 'ASC' } }),
    ]);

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

    for (const app of apps) {
      const resolvedDist = await EligibilityService.resolveStudentDistrict(app.student);
      const bucket = ensureBucket(resolvedDist.districtId, resolvedDist.districtName);
      const evalRes = await EligibilityService.evaluate(app.studentId, hostel.hostelId);

      if (SUBMITTED_NOT_VERIFIED_STATUSES.has(app.status)) {
        bucket.submitted++;
      } else if (COUNTED_STATUSES.has(app.status)) {
        bucket.submitted++;
        if (evalRes.eligible) {
          bucket.counted++;
        } else {
          bucket.blocked++;
        }
      } else if (app.status === ApplicationStatus.Ineligible) {
        bucket.submitted++;
        bucket.blocked++;
      }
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

    const status: 'Not distributed' | 'Distributed' | 'Locked' = locked
      ? 'Locked'
      : latestRun
        ? 'Distributed'
        : 'Not distributed';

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

    // Include any saved quota rows whose district has 0 current applicants (edge case)
    for (const sq of savedQuotas) {
      if (!districtRows.some((r) => r.districtId === sq.districtId)) {
        const dName = allDistricts.find((d) => d.districtId === sq.districtId)?.name || sq.district;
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

    const totalSubmitted = districtRows.reduce((s, r) => s + r.submitted, 0);
    const totalCounted = districtRows.reduce((s, r) => s + r.countedApplicants, 0);
    const totalBlocked = districtRows.reduce((s, r) => s + r.blockedByRule, 0);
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
      districts: districtRows,
      calc,
    };
  }

  /** GET /api/admin/seat-distribution/summary?academicYear= */
  static async getSummary(requestedYear?: string) {
    const academicYear = await this.getCycleLabel(requestedYear);
    const [hostels, allApps, settings] = await Promise.all([
      AppDataSource.getRepository(Hostel).find({
        where: { isActive: true, isDeleted: false },
        order: { name: 'ASC' },
      }),
      AppDataSource.getRepository(Application).find({
        where: { academicYear },
        relations: ['preferences'],
      }),
      AppDataSource.getRepository(AdminSettings).findOne({ where: {} }),
    ]);

    const hostelSummaries = [];
    for (const h of hostels) {
      const data = await this.computeHostelData(h, academicYear);
      hostelSummaries.push({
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
      });
    }

    // Cycle-wide unique application counts
    let feeVerifiedCounted = 0;
    let blockedByRule = 0;
    for (const app of allApps) {
      if (app.status === ApplicationStatus.Ineligible) {
        blockedByRule++;
        continue;
      }
      if (COUNTED_STATUSES.has(app.status)) {
        const prefs = app.preferences || [];
        let anyElig = false;
        for (const p of prefs) {
          if (await EligibilityService.checkEligibility(app.studentId, p.hostelId)) {
            anyElig = true;
            break;
          }
        }
        if (anyElig) feeVerifiedCounted++;
        else blockedByRule++;
      }
    }

    return {
      academicYear,
      allocationOpen: settings?.allocationOpen ?? true,
      applicationDeadline: settings?.allocationDeadline ? settings.allocationDeadline.toISOString() : null,
      totals: {
        submitted: allApps.length,
        feeVerifiedCounted,
        blockedByRule,
        hostelsDistributed: hostelSummaries.filter((h) => h.status !== 'Not distributed').length,
        totalHostels: hostelSummaries.length,
      },
      hostels: hostelSummaries,
    };
  }

  /** GET /api/admin/seat-distribution/preview?hostelId= */
  static async getPreview(hostelId: number, requestedYear?: string) {
    const academicYear = await this.getCycleLabel(requestedYear);
    const hostel = await AppDataSource.getRepository(Hostel).findOne({
      where: { hostelId, isDeleted: false },
    });
    if (!hostel) {
      throw { status: 404, message: 'Hostel not found.' };
    }
    const [data, settings] = await Promise.all([
      this.computeHostelData(hostel, academicYear),
      AppDataSource.getRepository(AdminSettings).findOne({ where: {} }),
    ]);

    return {
      ...data,
      allocationOpen: settings?.allocationOpen ?? true,
      applicationDeadline: settings?.allocationDeadline ? settings.allocationDeadline.toISOString() : null,
    };
  }

  /** POST /api/admin/seat-distribution/distribute */
  static async distribute(
    body: { hostelId?: number; all?: boolean; academicYear?: string },
    actor: DistributionActor
  ) {
    const academicYear = await this.getCycleLabel(body.academicYear);
    const hostelRepo = AppDataSource.getRepository(Hostel);

    let targets: Hostel[] = [];
    if (body.all) {
      targets = await hostelRepo.find({ where: { isActive: true, isDeleted: false }, order: { name: 'ASC' } });
    } else if (body.hostelId) {
      const h = await hostelRepo.findOne({ where: { hostelId: Number(body.hostelId), isDeleted: false } });
      if (!h) throw { status: 404, message: 'Hostel not found.' };
      targets = [h];
    } else {
      throw { status: 400, message: 'Specify hostelId or { all: true }.' };
    }

    const distributed: any[] = [];
    const skippedLocked: string[] = [];

    for (const h of targets) {
      const locked = await this.isHostelLocked(h.hostelId, academicYear);
      if (locked) {
        if (!body.all) {
          throw { status: 409, message: 'Seats are locked because allocation has started.' };
        }
        skippedLocked.push(h.name);
        continue;
      }

      const data = await this.computeHostelData(h, academicYear);
      const now = new Date();

      await AppDataSource.transaction(async (manager) => {
        const qRepo = manager.getRepository(HostelDistrictQuota);
        const runRepo = manager.getRepository(HostelDistributionRun);
        const auditRepo = manager.getRepository(AuditLog);

        await qRepo.delete({ hostelId: h.hostelId, academicYear });

        for (const r of data.calc.rows) {
          await qRepo.save(
            qRepo.create({
              hostelId: h.hostelId,
              academicYear,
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
            capacity: data.capacity,
            totalApplicants: data.totalApplicants,
            openPoolSeats: data.calc.openPoolSeats,
            createdBy: actor.userId,
          })
        );

        await auditRepo.save(
          auditRepo.create({
            tableName: 'hostel_district_quotas',
            recordId: `${h.hostelId}:${academicYear}`,
            action: 'INSERT',
            newValues: {
              hostelId: h.hostelId,
              hostelName: h.name,
              academicYear,
              capacity: data.capacity,
              totalApplicants: data.totalApplicants,
              openPoolSeats: data.calc.openPoolSeats,
              quotas: data.calc.rows,
            },
            performedByUserId: actor.userId,
            ipAddress: actor.ipAddress || null,
          })
        );
      });

      distributed.push(await this.getPreview(h.hostelId, academicYear));
    }

    return {
      academicYear,
      distributedCount: distributed.length,
      skippedLocked,
      results: distributed,
    };
  }
}
