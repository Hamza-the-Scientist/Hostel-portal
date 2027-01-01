import { AppDataSource } from '../config/database';
import { ApplicationStatus } from '../domain/application-status';
import { AcademicYear } from '../entities/AcademicYear';
import { AdminSettings } from '../entities/AdminSettings';
import { Allocation } from '../entities/Allocation';
import { AllocationRound } from '../entities/AllocationRound';
import { Application } from '../entities/Application';
import { AuditLog } from '../entities/AuditLog';
import { Bed } from '../entities/Bed';
import { Challan } from '../entities/Challan';
import { Hostel } from '../entities/Hostel';
import { HostelDistrictQuota } from '../entities/HostelDistrictQuota';
import { HostelDistributionRun } from '../entities/HostelDistributionRun';
import { MeritResult } from '../entities/MeritResult';
import { Notification } from '../entities/Notification';
import { PaymentSubmission } from '../entities/PaymentSubmission';
import { ProcessingFee } from '../entities/ProcessingFee';
import { PublishedMeritList } from '../entities/PublishedMeritList';
import { Student } from '../entities/Student';
import { StudentDocument } from '../entities/StudentDocument';
import { transition } from './application-transition.service';
import { EligibilityService } from './eligibility.service';
import { SeatDistributionService } from './seat-distribution.service';
import { universityVerificationService } from './university-verification.service';
import { withAllocationLock } from '../utils/allocation-lock';

export interface EngineActor {
  userId: number;
  name: string;
  ipAddress?: string;
}

export interface AllocationRunSummary {
  roundNumber: number;
  roundId: number;
  eligibleCount: number;
  totalAvailableSeats: number;
  allocatedCount: number;
  waitlistedCount: number;
  conflicts: number;
  deadlineAt: string;
  summaryText: string;
  compliance?: {
    passed: boolean;
    checkedCount: number;
    violations: any[];
  };
}

export class AllocationEngineService {
  private static async getCurrentCycleLabel(): Promise<string> {
    const ayRepo = AppDataSource.getRepository(AcademicYear);
    const active = await ayRepo.findOne({ where: { isActive: true } });
    return active?.label || '2025-2026';
  }

  private static async getOrEnsureRounds(academicYear: string, requestedRoundNumber?: number) {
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
    const currentRound = requestedRoundNumber
      ? rounds.find((r) => r.roundNumber === requestedRoundNumber)
      : rounds[rounds.length - 1];
    if (!currentRound) {
      throw { status: 404, message: `Allocation Round ${requestedRoundNumber} not found.` };
    }
    return { rounds, currentRound };
  }

  private static async getPoolApplications(academicYear: string, roundNumber: number) {
    const targetStatus = roundNumber === 1 ? ApplicationStatus.UnderProcess : ApplicationStatus.Waitlisted;
    const apps = await AppDataSource.getRepository(Application).find({
      where: { academicYear, status: targetStatus },
      relations: [
        'student',
        'student.user',
        'student.district',
        'student.universityRecord',
        'student.universityRecord.department',
        'preferences',
        'preferences.hostel',
      ],
    });
    if (apps.length === 0) return [];
    const activeConfirmed = await AppDataSource.getRepository(Allocation).find({
      where: { isActive: true, isDeleted: false, status: 'Confirmed' },
      select: ['studentId'],
    });
    const residentIds = new Set(activeConfirmed.map((a) => a.studentId));
    return apps.filter((a) => !residentIds.has(a.studentId));
  }

  private static async getSeatStatsPerHostel(manager?: any) {
    const hRepo = manager ? manager.getRepository(Hostel) : AppDataSource.getRepository(Hostel);
    const bRepo = manager ? manager.getRepository(Bed) : AppDataSource.getRepository(Bed);
    const [hostels, beds] = await Promise.all([
      hRepo.find({ where: { isDeleted: false, isActive: true }, order: { name: 'ASC' } }),
      bRepo
        .createQueryBuilder('b')
        .innerJoinAndSelect('b.room', 'r')
        .innerJoinAndSelect('r.floor', 'f')
        .innerJoinAndSelect('f.block', 'bl')
        .where('b.isDeleted = 0 AND b.isActive = 1 AND r.isDeleted = 0 AND r.isActive = 1')
        .getMany(),
    ]);

    const perHostel = hostels.map((h: any) => {
      const hBeds = beds.filter((b: any) => b.room.floor.block.hostelId === h.hostelId);
      const capacity = hBeds.length;
      const occupied = hBeds.filter((b: any) => b.status === 'Occupied').length;
      const reserved = hBeds.filter((b: any) => b.status === 'Reserved').length;
      const vacant = hBeds.filter((b: any) => b.status === 'Available').length;
      return { hostelId: h.hostelId, hostelName: h.name, gender: h.gender, capacity, occupied, reserved, vacant };
    });

    return {
      total: perHostel.reduce((s: number, h: any) => s + h.vacant, 0),
      totalCapacity: perHostel.reduce((s: number, h: any) => s + h.capacity, 0),
      perHostel,
    };
  }

  private static async getRoundCloseReadiness(round: AllocationRound) {
    const allocs = await AppDataSource.getRepository(Allocation).find({
      where: { roundId: round.roundId, isDeleted: false },
    });
    const appIds = allocs.map((a) => a.applicationId);
    let challans: Challan[] = [];
    let pendingSlipsCount = 0;

    if (appIds.length > 0) {
      challans = await AppDataSource.getRepository(Challan)
        .createQueryBuilder('c')
        .where('c.applicationId IN (:...appIds)', { appIds })
        .andWhere("c.type = 'FinalAllocationFee'")
        .getMany();

      const chIds = challans.map((c) => c.challanId);
      if (chIds.length > 0) {
        pendingSlipsCount = await AppDataSource.getRepository(PaymentSubmission)
          .createQueryBuilder('ps')
          .where('ps.challanId IN (:...chIds)', { chIds })
          .andWhere("ps.status = 'Submitted'")
          .getCount();
      }
      const slipSubChallans = challans.filter((c) => c.status === 'SlipSubmitted').length;
      pendingSlipsCount = Math.max(pendingSlipsCount, slipSubChallans);
    }

    const allVerified = challans.length > 0 && challans.every((c) => c.status === 'Verified');
    const now = new Date();
    const deadlinePassed = Boolean(round.deadlineAt && now >= new Date(round.deadlineAt));
    const canClose = round.status === 'Allocated' && (deadlinePassed || allVerified) && pendingSlipsCount === 0;

    let reason: string | null = null;
    if (round.status === 'Allocated') {
      if (!deadlinePassed && !allVerified) {
        const dStr = round.deadlineAt ? new Date(round.deadlineAt).toLocaleString() : 'not set';
        reason = `Fee deadline not reached (${dStr})`;
      } else if (pendingSlipsCount > 0) {
        reason = `Verify or reject ${pendingSlipsCount} pending slips first`;
      }
    }

    return { canClose, reason, pendingSlipsCount, deadlinePassed, allVerified, challans, allocs };
  }

  // ── Legacy Quota helpers (kept for internal read compatibility) ────────────
  static async getDistrictQuotas(hostelId: number) {
    const hostel = await AppDataSource.getRepository(Hostel).findOne({
      where: { hostelId, isDeleted: false },
    });
    if (!hostel) throw { status: 404, message: 'Hostel not found.' };

    const usableBedsRow = await AppDataSource.getRepository(Bed)
      .createQueryBuilder('b')
      .leftJoin('b.room', 'r')
      .leftJoin('r.floor', 'f')
      .leftJoin('f.block', 'bl')
      .where('bl.hostelId = :hostelId', { hostelId })
      .andWhere('b.isDeleted = 0 AND b.isActive = 1')
      .andWhere('r.isDeleted = 0 AND r.isActive = 1')
      .getCount();

    const quotas = await AppDataSource.getRepository(HostelDistrictQuota).find({
      where: { hostelId },
      order: { district: 'ASC' },
    });
    const allocatedQuotaSeats = quotas.reduce((s, q) => s + Number(q.seats || 0), 0);

    return {
      hostelId,
      hostelName: hostel.name,
      totalBeds: usableBedsRow,
      allocatedQuotaSeats,
      openMeritSeats: Math.max(0, usableBedsRow - allocatedQuotaSeats),
      quotas: quotas.map((q) => ({
        quotaId: q.quotaId,
        hostelId: q.hostelId,
        district: q.district,
        seats: q.seats,
      })),
    };
  }

  static async saveDistrictQuotas(
    hostelId: number,
    quotas: Array<{ district: string; seats: number }>,
    actor: EngineActor
  ) {
    const info = await this.getDistrictQuotas(hostelId);
    const cleaned: Array<{ district: string; seats: number }> = [];
    const seen = new Set<string>();

    for (const q of quotas || []) {
      const district = (q.district || '').trim();
      const seats = Math.floor(Number(q.seats));
      if (!district) throw { status: 400, message: 'District name is required for every quota row.' };
      if (isNaN(seats) || seats < 0) throw { status: 400, message: `Invalid seats for ${district}.` };
      const key = district.toLowerCase();
      if (seen.has(key)) throw { status: 400, message: `Duplicate district quota: ${district}.` };
      seen.add(key);
      if (seats > 0) cleaned.push({ district, seats });
    }

    const totalSeats = cleaned.reduce((s, q) => s + q.seats, 0);
    if (totalSeats > info.totalBeds) {
      throw {
        status: 400,
        message: `Quota total (${totalSeats}) cannot exceed hostel bed count (${info.totalBeds}).`,
      };
    }

    await AppDataSource.transaction(async (manager) => {
      const qRepo = manager.getRepository(HostelDistrictQuota);
      const auditRepo = manager.getRepository(AuditLog);
      await qRepo.delete({ hostelId });
      for (const item of cleaned) {
        await qRepo.save(qRepo.create({ hostelId, district: item.district, seats: item.seats }));
      }
      await auditRepo.save(
        auditRepo.create({
          tableName: 'hostel_district_quotas',
          recordId: String(hostelId),
          action: 'UPDATE',
          newValues: cleaned,
          performedByUserId: actor.userId,
          ipAddress: actor.ipAddress || null,
        })
      );
    });

    return this.getDistrictQuotas(hostelId);
  }

  // ── STAGE 1 & STAGE 4: Run Eligibility Check (Pre-Allocation OR Post-Deadline Close) ──
  static async runEligibilityCheck(actor: EngineActor, requestedRoundNumber?: number) {
    return withAllocationLock(() => this.runEligibilityCheckUnlocked(actor, requestedRoundNumber));
  }

  private static async runEligibilityCheckUnlocked(actor: EngineActor, requestedRoundNumber?: number) {
    const academicYear = await this.getCurrentCycleLabel();
    const { currentRound } = await this.getOrEnsureRounds(academicYear, requestedRoundNumber);

    if (currentRound.status === 'Closed') {
      throw { status: 409, message: `Round ${currentRound.roundNumber} is already closed.` };
    }

    // STAGE 4: Post-deadline Close Round
    if (currentRound.status === 'Allocated') {
      const readiness = await this.getRoundCloseReadiness(currentRound);
      if (!readiness.canClose) {
        throw { status: 409, message: readiness.reason || 'Cannot close round yet.' };
      }

      const now = new Date();
      let releasedCount = 0;
      let feeVerifiedCount = 0;

      await AppDataSource.transaction(async (manager) => {
        const allocRepo = manager.getRepository(Allocation);
        const bedRepo = manager.getRepository(Bed);
        const chRepo = manager.getRepository(Challan);
        const roundRepo = manager.getRepository(AllocationRound);
        const auditRepo = manager.getRepository(AuditLog);
        const notifRepo = manager.getRepository(Notification);

        const roundAllocs = await allocRepo.find({
          where: { roundId: currentRound.roundId, isDeleted: false },
          relations: ['bed', 'application', 'application.student'],
        });

        for (const alloc of roundAllocs) {
          const challan = await chRepo.findOne({
            where: { applicationId: alloc.applicationId, type: 'FinalAllocationFee' },
          });

          if (alloc.status === 'Confirmed' || challan?.status === 'Verified') {
            feeVerifiedCount++;
            continue;
          }

          if (alloc.status === 'Provisional') {
            alloc.status = 'Expired';
            alloc.isActive = false;
            alloc.activeStudentId = null;
            alloc.activeBedId = null;
            await allocRepo.save(alloc);

            if (alloc.bed && alloc.bed.status === 'Reserved') {
              alloc.bed.status = 'Available';
              await bedRepo.save(alloc.bed);
            }

            if (challan && challan.status !== 'Verified') {
              challan.status = 'Expired';
              await chRepo.save(challan);
            }

            await transition(
              alloc.applicationId,
              ApplicationStatus.AllocationExpired,
              { userId: actor.userId, role: 'Admin', name: actor.name, ipAddress: actor.ipAddress },
              `Round ${currentRound.roundNumber} closed after payment deadline; unpaid seat released.`,
              manager
            );

            if (alloc.application?.student?.userId) {
              await notifRepo.save(
                notifRepo.create({
                  userId: alloc.application.student.userId,
                  title: 'Allocation Expired',
                  message: `Round ${currentRound.roundNumber} has closed and your unpaid provisional allocation has been released.`,
                  link: '/student/challans',
                  isRead: false,
                  sentAt: now,
                })
              );
            }
            releasedCount++;
          }
        }

        const seatStats = await this.getSeatStatsPerHostel(manager);
        const waitlistedCount = await manager.getRepository(Application).count({
          where: { academicYear, status: ApplicationStatus.Waitlisted },
        });

        const summaryJson = {
          allocated: roundAllocs.length,
          feeVerified: feeVerifiedCount,
          released: releasedCount,
          vacantSeatsNow: seatStats.total,
          vacantPerHostel: seatStats.perHostel,
          waitlistedCount,
          feesSubmitted: feeVerifiedCount,
        };

        currentRound.status = 'Closed';
        currentRound.closedAt = now;
        currentRound.summaryJson = summaryJson;
        await roundRepo.save(currentRound);

        if (releasedCount > 0) {
          await manager
            .getRepository(PublishedMeritList)
            .update({ roundId: currentRound.roundId, isActive: true }, { needsRepublish: true });
        }

        let nextRoundCreated: number | null = null;
        if (waitlistedCount > 0 && seatStats.total > 0) {
          const nextNum = currentRound.roundNumber + 1;
          const existingNext = await roundRepo.findOne({ where: { academicYear, roundNumber: nextNum } });
          if (!existingNext) {
            await roundRepo.save(
              roundRepo.create({
                academicYear,
                roundNumber: nextNum,
                status: 'EligibilityPending',
                createdBy: actor.userId,
              })
            );
            nextRoundCreated = nextNum;
          }
        }

        await auditRepo.save(
          auditRepo.create({
            tableName: 'allocation_rounds',
            recordId: String(currentRound.roundId),
            action: 'UPDATE',
            newValues: { action: 'CLOSE_ROUND', roundNumber: currentRound.roundNumber, summaryJson, nextRoundCreated },
            performedByUserId: actor.userId,
            ipAddress: actor.ipAddress || null,
          })
        );
      });

      const compliance = await this.runComplianceCheck();
      const updatedRound = await AppDataSource.getRepository(AllocationRound).findOne({
        where: { roundId: currentRound.roundId },
      });
      const rounds = await AppDataSource.getRepository(AllocationRound).find({
        where: { academicYear },
        order: { roundNumber: 'ASC' },
      });

      return {
        action: 'CLOSE_ROUND',
        roundNumber: currentRound.roundNumber,
        summaryJson: updatedRound?.summaryJson,
        nextRoundNumber: rounds[rounds.length - 1]?.roundNumber !== currentRound.roundNumber ? rounds[rounds.length - 1]?.roundNumber : null,
        compliance,
      };
    }

    // STAGE 1: Pre-Allocation Eligibility Check
    const allowedStatuses = ['EligibilityPending', 'EligibilityDone', 'MeritGenerated'];
    if (!allowedStatuses.includes(currentRound.status)) {
      throw { status: 409, message: `Cannot run eligibility check when round status is "${currentRound.status}".` };
    }
    const activePub1 = await AppDataSource.getRepository(PublishedMeritList).findOne({
      where: { roundId: currentRound.roundId, isActive: true },
    });
    if (activePub1) {
      throw { status: 409, message: 'This round is currently published. Unpublish it first before re-running eligibility.' };
    }

    const poolApps = await this.getPoolApplications(academicYear, currentRound.roundNumber);
    const now = new Date();
    let eligibleCount = 0;
    let excludedCount = 0;
    const excludedByReason: Record<string, number> = {};

    await AppDataSource.transaction(async (manager) => {
      const mrRepo = manager.getRepository(MeritResult);
      const roundRepo = manager.getRepository(AllocationRound);
      const auditRepo = manager.getRepository(AuditLog);

      await mrRepo.delete({ academicYear, roundNumber: currentRound.roundNumber });

      for (const app of poolApps) {
        const cand = await EligibilityService.getCandidateHostelsDetailed(app.studentId);
        const anyElig = cand.candidates.length > 0;
        const reasons = cand.reasons;

        if (anyElig) {
          eligibleCount++;
          await mrRepo.save(
            mrRepo.create({
              applicationId: app.applicationId,
              academicYear,
              roundNumber: currentRound.roundNumber,
              eligible: true,
              ineligibleReason: null,
              generatedAt: now,
            })
          );
        } else {
          excludedCount++;
          const reason = reasons[0] || 'Does not satisfy hostel eligibility rules';
          excludedByReason[reason] = (excludedByReason[reason] || 0) + 1;

          await mrRepo.save(
            mrRepo.create({
              applicationId: app.applicationId,
              academicYear,
              roundNumber: currentRound.roundNumber,
              eligible: false,
              ineligibleReason: reason,
              generatedAt: now,
            })
          );

          if (app.status !== ApplicationStatus.Ineligible) {
            await transition(
              app.applicationId,
              ApplicationStatus.Ineligible,
              { userId: actor.userId, role: 'Admin', name: actor.name, ipAddress: actor.ipAddress },
              reason,
              manager
            );
          }
        }
      }

      const seatStats = await this.getSeatStatsPerHostel();
      currentRound.status = 'EligibilityDone';
      currentRound.eligibilityRunAt = now;
      currentRound.meritGeneratedAt = null;
      currentRound.summaryJson = {
        poolSize: poolApps.length,
        eligible: eligibleCount,
        excluded: excludedCount,
        excludedByReason,
        seats: seatStats,
      };
      await roundRepo.save(currentRound);

      await auditRepo.save(
        auditRepo.create({
          tableName: 'allocation_rounds',
          recordId: String(currentRound.roundId),
          action: 'UPDATE',
          newValues: {
            action: 'RUN_ELIGIBILITY_CHECK',
            roundNumber: currentRound.roundNumber,
            poolSize: poolApps.length,
            eligible: eligibleCount,
            excluded: excludedCount,
          },
          performedByUserId: actor.userId,
          ipAddress: actor.ipAddress || null,
        })
      );
    });

    return {
      action: 'ELIGIBILITY_CHECK',
      roundNumber: currentRound.roundNumber,
      poolSize: poolApps.length,
      eligible: eligibleCount,
      excluded: excludedCount,
      excludedByReason,
      seats: await this.getSeatStatsPerHostel(),
    };
  }

  // ── STAGE 2: Generate Merit List ───────────────────────────────────────────
  static async generateMeritList(actor: EngineActor, requestedRoundNumber?: number) {
    return withAllocationLock(() => this.generateMeritListUnlocked(actor, requestedRoundNumber));
  }

  private static async generateMeritListUnlocked(actor: EngineActor, requestedRoundNumber?: number) {
    const academicYear = await this.getCurrentCycleLabel();
    const { currentRound } = await this.getOrEnsureRounds(academicYear, requestedRoundNumber);

    if (currentRound.status !== 'EligibilityDone' && currentRound.status !== 'MeritGenerated') {
      throw {
        status: 409,
        message: `Run Eligibility Check first before generating the merit list (current status: ${currentRound.status}).`,
      };
    }
    const activePub2 = await AppDataSource.getRepository(PublishedMeritList).findOne({
      where: { roundId: currentRound.roundId, isActive: true },
    });
    if (activePub2) {
      throw { status: 409, message: 'This round is currently published. Unpublish it first before regenerating the merit list.' };
    }

    const readiness = await SeatDistributionService.getRoundReadiness(currentRound.roundId);
    if (!readiness.ready) {
      throw {
        status: 409,
        code: 'SEAT_DISTRIBUTION_REQUIRED',
        message: 'Run Seat Distribution first for all active hostels in this round before generating the merit list.',
        hostels: readiness.hostels,
      };
    }

    const poolApps = await this.getPoolApplications(academicYear, currentRound.roundNumber);
    const appIds = poolApps.map((a) => a.applicationId);
    const feeVerifiedAtMap = new Map<number, number>();

    if (appIds.length > 0) {
      const challans = await AppDataSource.getRepository(Challan)
        .createQueryBuilder('c')
        .where('c.applicationId IN (:...appIds)', { appIds })
        .andWhere("c.type = 'ProcessingFee'")
        .getMany();
      for (const c of challans) {
        if (c.applicationId && c.verifiedAt) {
          feeVerifiedAtMap.set(c.applicationId, c.verifiedAt.getTime());
        }
      }
      const fees = await AppDataSource.getRepository(ProcessingFee)
        .createQueryBuilder('f')
        .where('f.applicationId IN (:...appIds)', { appIds })
        .getMany();
      for (const f of fees) {
        if (!feeVerifiedAtMap.has(f.applicationId) && f.verifiedAt) {
          feeVerifiedAtMap.set(f.applicationId, f.verifiedAt.getTime());
        }
      }
    }

    interface Candidate {
      application: Application;
      cpn: number | null;
      eligible: boolean;
      ineligibleReason: string | null;
      feeVerifiedTs: number;
      rollNumber: string;
      districtKey: string;
    }

    const candidates: Candidate[] = [];
    for (const app of poolApps) {
      const st = app.student;
      let rawCpn = st?.universityRecord?.cpn ?? null;
      if (rawCpn === null || rawCpn === undefined) {
        const rec = st ? await universityVerificationService.findByCnicOrRoll(st.cnic, st.registrationNumber) : null;
        rawCpn = rec?.cpn ?? null;
      }
      const cpn = rawCpn !== null && rawCpn !== undefined && !isNaN(Number(rawCpn)) ? Number(rawCpn) : null;

      let eligible = false;
      let ineligibleReason: string | null = null;
      const cand = await EligibilityService.getCandidateHostelsDetailed(app.studentId);
      eligible = cand.candidates.length > 0;
      if (!eligible) {
        ineligibleReason = cand.reasons[0] || 'Not eligible for any active hostel';
      } else if (cpn === null) {
        eligible = false;
        ineligibleReason = 'CPN missing';
      }

      const resolvedDist = await EligibilityService.resolveStudentDistrict(st);
      const districtKey = (resolvedDist.districtName || st?.district?.name || 'Unknown').trim().toLowerCase();

      candidates.push({
        application: app,
        cpn,
        eligible,
        ineligibleReason,
        feeVerifiedTs: feeVerifiedAtMap.get(app.applicationId) ?? Number.MAX_SAFE_INTEGER,
        rollNumber: (st?.registrationNumber || '').toUpperCase(),
        districtKey,
      });
    }

    const ranked = candidates
      .filter((c) => c.eligible && c.cpn !== null)
      .sort((a, b) => {
        if ((b.cpn ?? 0) !== (a.cpn ?? 0)) return (b.cpn ?? 0) - (a.cpn ?? 0);
        if (a.feeVerifiedTs !== b.feeVerifiedTs) return a.feeVerifiedTs - b.feeVerifiedTs;
        return a.rollNumber.localeCompare(b.rollNumber);
      });

    const rankByAppId = new Map<number, number>();
    const districtRankByAppId = new Map<number, number>();
    const distCounter = new Map<string, number>();

    ranked.forEach((c, idx) => {
      rankByAppId.set(c.application.applicationId, idx + 1);
      const nextD = (distCounter.get(c.districtKey) || 0) + 1;
      distCounter.set(c.districtKey, nextD);
      districtRankByAppId.set(c.application.applicationId, nextD);
    });

    const now = new Date();
    await AppDataSource.transaction(async (manager) => {
      const mrRepo = manager.getRepository(MeritResult);
      const roundRepo = manager.getRepository(AllocationRound);
      const auditRepo = manager.getRepository(AuditLog);

      for (const c of candidates) {
        const rank = rankByAppId.get(c.application.applicationId) ?? null;
        const districtRank = districtRankByAppId.get(c.application.applicationId) ?? null;
        let mr = await mrRepo.findOne({
          where: {
            applicationId: c.application.applicationId,
            academicYear,
            roundNumber: currentRound.roundNumber,
          },
        });
        if (!mr) {
          mr = mrRepo.create({
            applicationId: c.application.applicationId,
            academicYear,
            roundNumber: currentRound.roundNumber,
            meritScore: c.cpn,
            rank,
            districtRank,
            eligible: c.eligible,
            ineligibleReason: c.ineligibleReason,
            generatedAt: now,
          });
        } else {
          mr.meritScore = c.cpn;
          mr.rank = rank;
          mr.districtRank = districtRank;
          mr.eligible = c.eligible;
          mr.ineligibleReason = c.ineligibleReason;
          mr.generatedAt = now;
        }
        await mrRepo.save(mr);
      }

      currentRound.status = 'MeritGenerated';
      currentRound.meritGeneratedAt = now;
      await roundRepo.save(currentRound);

      await auditRepo.save(
        auditRepo.create({
          tableName: 'allocation_rounds',
          recordId: String(currentRound.roundId),
          action: 'UPDATE',
          newValues: {
            action: 'GENERATE_MERIT_LIST',
            roundNumber: currentRound.roundNumber,
            totalEvaluated: candidates.length,
            rankedEligible: ranked.length,
          },
          performedByUserId: actor.userId,
          ipAddress: actor.ipAddress || null,
        })
      );
    });

    return {
      academicYear,
      roundNumber: currentRound.roundNumber,
      totalEvaluated: candidates.length,
      rankedEligible: ranked.length,
      ineligibleOrMissingCpn: candidates.length - ranked.length,
    };
  }

  // ── STAGE 3: Allocate Rooms ────────────────────────────────────────────────
  static async allocateRooms(actor: EngineActor, requestedRoundNumber?: number): Promise<AllocationRunSummary> {
    return withAllocationLock(() => this.allocateRoomsUnlocked(actor, requestedRoundNumber));
  }

  private static async allocateRoomsUnlocked(actor: EngineActor, requestedRoundNumber?: number): Promise<AllocationRunSummary> {
    const academicYear = await this.getCurrentCycleLabel();
    const { currentRound } = await this.getOrEnsureRounds(academicYear, requestedRoundNumber);

    // Double-click idempotency
    if (currentRound.status === 'Allocated' && currentRound.summaryJson) {
      return currentRound.summaryJson as AllocationRunSummary;
    }
    if (currentRound.status !== 'MeritGenerated') {
      throw {
        status: 409,
        message: `Generate Merit List first before allocating rooms (current status: ${currentRound.status}).`,
      };
    }
    const activePub3 = await AppDataSource.getRepository(PublishedMeritList).findOne({
      where: { roundId: currentRound.roundId, isActive: true },
    });
    if (activePub3) {
      throw { status: 409, message: 'This round is currently published. Unpublish it first before re-allocating.' };
    }

    const targetStatus =
      currentRound.roundNumber === 1 ? ApplicationStatus.UnderProcess : ApplicationStatus.Waitlisted;

    const summary = await AppDataSource.transaction(async (manager) => {
      const appRepo = manager.getRepository(Application);
      const mrRepo = manager.getRepository(MeritResult);
      const quotaRepo = manager.getRepository(HostelDistrictQuota);
      const allocRepo = manager.getRepository(Allocation);
      const bedRepo = manager.getRepository(Bed);
      const chRepo = manager.getRepository(Challan);
      const settingsRepo = manager.getRepository(AdminSettings);
      const roundRepo = manager.getRepository(AllocationRound);
      const auditRepo = manager.getRepository(AuditLog);

      const settings = await settingsRepo.findOne({ where: {} });
      const finalFee = Number(settings?.finalAllocationFee ?? 12000);
      const deadlineDays = Math.max(1, Number(settings?.allocationPaymentDeadlineDays ?? 7));
      const now = new Date();
      const deadlineAt = new Date(now.getTime() + deadlineDays * 24 * 60 * 60 * 1000);
      const dueDateStr = deadlineAt.toISOString().split('T')[0];
      const yearPart = academicYear.slice(0, 4);

      const apps = await appRepo.find({
        where: { academicYear, status: targetStatus },
        relations: ['student', 'student.district', 'preferences'],
      });

      const merits = await mrRepo.find({
        where: { academicYear, roundNumber: currentRound.roundNumber, eligible: true },
        order: { rank: 'ASC' },
      });
      const meritByApp = new Map<number, MeritResult>();
      for (const m of merits) {
        if (m.rank !== null) meritByApp.set(m.applicationId, m);
      }

      const orderedApps = apps
        .filter((a) => meritByApp.has(a.applicationId))
        .sort(
          (a, b) =>
            (meritByApp.get(a.applicationId)?.rank ?? 999999) -
            (meritByApp.get(b.applicationId)?.rank ?? 999999)
        );

      const activeAllocs = await allocRepo.find({
        where: { isActive: true, isDeleted: false },
      });
      const allocatedStudentIds = new Set<number>(activeAllocs.map((a) => a.studentId));

      const allUsableBeds = await bedRepo
        .createQueryBuilder('b')
        .innerJoinAndSelect('b.room', 'r')
        .innerJoinAndSelect('r.floor', 'f')
        .innerJoinAndSelect('f.block', 'bl')
        .innerJoinAndSelect('bl.hostel', 'h')
        .where('b.isDeleted = 0 AND b.isActive = 1')
        .andWhere('r.isDeleted = 0 AND r.isActive = 1')
        .andWhere('h.isDeleted = 0 AND h.isActive = 1')
        .orderBy('h.hostelId', 'ASC')
        .addOrderBy('r.roomNumber', 'ASC')
        .addOrderBy('b.bedLabel', 'ASC')
        .getMany();

      const availableBedsByHostel = new Map<number, Bed[]>();
      for (const b of allUsableBeds) {
        const hid = b.room.floor.block.hostelId;
        if (b.status === 'Available') {
          const list = availableBedsByHostel.get(hid) || [];
          list.push(b);
          availableBedsByHostel.set(hid, list);
        }
      }

      const distRuns = await manager.getRepository(HostelDistributionRun).find({
        where: { academicYear, roundNumber: currentRound.roundNumber },
      });
      const runByHostel = new Map<number, HostelDistributionRun>();
      for (const r of distRuns) {
        const prev = runByHostel.get(r.hostelId);
        if (!prev || r.runId > prev.runId) runByHostel.set(r.hostelId, r);
      }

      const allQuotas = await quotaRepo.find({
        where: { academicYear, roundNumber: currentRound.roundNumber },
      });
      const quotaRowByHostelDist = new Map<number, Map<number, HostelDistrictQuota>>();
      const remainingQuotaSeats = new Map<number, Map<number, number>>();
      const openPoolRemaining = new Map<number, number>();

      for (const q of allQuotas) {
        if (q.districtId == null) continue;
        const rowMap = quotaRowByHostelDist.get(q.hostelId) || new Map<number, HostelDistrictQuota>();
        rowMap.set(q.districtId, q);
        quotaRowByHostelDist.set(q.hostelId, rowMap);

        const remMap = remainingQuotaSeats.get(q.hostelId) || new Map<number, number>();
        remMap.set(q.districtId, Math.max(0, q.seats - (q.seatsAllocated || 0)));
        remainingQuotaSeats.set(q.hostelId, remMap);
      }

      for (const [hid, run] of runByHostel.entries()) {
        const availLen = (availableBedsByHostel.get(hid) || []).length;
        let totalRemQuota = 0;
        for (const rem of remainingQuotaSeats.get(hid)?.values() || []) {
          totalRemQuota += rem;
        }
        openPoolRemaining.set(hid, Math.max(0, Math.min(run.openPoolSeats, availLen - totalRemQuota)));
      }

      // Check every hostel needed by eligible applicants has a distribution for this round
      const neededHostelIds = new Set<number>();
      for (const app of orderedApps) {
        if (allocatedStudentIds.has(app.studentId)) continue;
        const cands = await EligibilityService.getCandidateHostels(app.studentId);
        for (const h of cands) {
          neededHostelIds.add(h.hostelId);
        }
      }
      for (const hid of neededHostelIds) {
        if (!runByHostel.has(hid)) {
          const hostelObj = await manager.getRepository(Hostel).findOne({ where: { hostelId: hid } });
          const hName = hostelObj?.name || `Hostel #${hid}`;
          throw { status: 409, code: 'DISTRIBUTE_SEATS_FIRST', message: `Distribute seats first for ${hName}.` };
        }
      }

      let totalAvailableSeats = 0;
      for (const arr of availableBedsByHostel.values()) totalAvailableSeats += arr.length;

      let allocatedCount = 0;
      let waitlistedCount = 0;
      let waitlistRankCounter = 0;
      if (currentRound.roundNumber > 1) {
        const maxWait = await mrRepo
          .createQueryBuilder('mr')
          .select('MAX(mr.waitlistRank)', 'maxW')
          .where('mr.academicYear = :academicYear', { academicYear })
          .getRawOne();
        waitlistRankCounter = Number(maxWait?.maxW || 0);
      }

      const commitAllocation = async (
        app: Application,
        matchedBed: Bed,
        matchedHostelId: number,
        quotaRowToInc?: HostelDistrictQuota | null
      ) => {
        allocatedStudentIds.add(app.studentId);
        allocatedCount++;
        const mr = meritByApp.get(app.applicationId)!;

        if (quotaRowToInc) {
          quotaRowToInc.seatsAllocated = (quotaRowToInc.seatsAllocated || 0) + 1;
          await quotaRepo.save(quotaRowToInc);
        }

        const alloc = allocRepo.create({
          applicationId: app.applicationId,
          studentId: app.studentId,
          bedId: matchedBed.bedId,
          roundId: currentRound.roundId,
          allocatedAt: now,
          status: 'Provisional',
          deadlineAt,
          activeStudentId: app.studentId,
          activeBedId: matchedBed.bedId,
          isActive: true,
          isDeleted: false,
        });
        await allocRepo.save(alloc);

        matchedBed.status = 'Reserved';
        await bedRepo.save(matchedBed);

        let finalChallan = await chRepo.findOne({
          where: { applicationId: app.applicationId, type: 'FinalAllocationFee' },
        });
        if (!finalChallan) {
          const challanNo = `FA-${yearPart}-${String(app.applicationId).padStart(6, '0')}`;
          finalChallan = chRepo.create({
            studentId: app.studentId,
            applicationId: app.applicationId,
            type: 'FinalAllocationFee',
            academicYear,
            challanNumber: challanNo,
            amount: finalFee,
            status: 'Issued',
            issuedAt: now,
            dueDate: dueDateStr,
            dueAt: deadlineAt,
          });
          await chRepo.save(finalChallan);
        } else {
          finalChallan.amount = finalFee;
          finalChallan.status = 'Issued';
          finalChallan.issuedAt = now;
          finalChallan.dueDate = dueDateStr;
          finalChallan.dueAt = deadlineAt;
          await chRepo.save(finalChallan);
        }

        mr.allocatedHostelId = matchedHostelId;
        mr.waitlistRank = null;
        await mrRepo.save(mr);

        await transition(
          app.applicationId,
          ApplicationStatus.RoomAllocatedFeePending,
          { userId: actor.userId, role: 'Admin', name: actor.name, ipAddress: actor.ipAddress },
          `Round ${currentRound.roundNumber}: Bed ${matchedBed.bedLabel} (Room ${matchedBed.room.roomNumber}) reserved; Final Allocation Fee PKR ${finalFee} due by ${dueDateStr}.`,
          manager
        );
      };

      // Pass 1: District quotas + initial open pool (walk getCandidateHostels in allocationOrder)
      const pass2Apps: Application[] = [];
      for (const app of orderedApps) {
        if (allocatedStudentIds.has(app.studentId)) continue;

        const candidateHostels = await EligibilityService.getCandidateHostels(app.studentId);
        const resolvedDist = await EligibilityService.resolveStudentDistrict(app.student);
        const distId = resolvedDist?.districtId ?? null;
        let matchedBed: Bed | null = null;
        let matchedHostelId: number | null = null;
        let usedQuotaRow: HostelDistrictQuota | null = null;

        for (const ch of candidateHostels) {
          const hid = ch.hostelId;
          const availList = availableBedsByHostel.get(hid) || [];
          if (availList.length === 0) continue;

          const remMap = remainingQuotaSeats.get(hid);
          const distRem = distId !== null ? remMap?.get(distId) ?? 0 : 0;
          const openRem = openPoolRemaining.get(hid) ?? 0;

          if (distId !== null && distRem > 0) {
            remMap!.set(distId, distRem - 1);
            usedQuotaRow = quotaRowByHostelDist.get(hid)?.get(distId) || null;
            matchedBed = availList.shift()!;
            matchedHostelId = hid;
            break;
          } else if (openRem > 0) {
            openPoolRemaining.set(hid, openRem - 1);
            matchedBed = availList.shift()!;
            matchedHostelId = hid;
            break;
          }
        }

        if (matchedBed && matchedHostelId) {
          await commitAllocation(app, matchedBed, matchedHostelId, usedQuotaRow);
        } else {
          pass2Apps.push(app);
        }
      }

      // Pass 2: Unfilled district quota seats flow into open merit pool
      for (const [hid, remMap] of remainingQuotaSeats.entries()) {
        let unfilled = 0;
        for (const rem of remMap.values()) {
          if (rem > 0) unfilled += rem;
        }
        if (unfilled > 0) {
          openPoolRemaining.set(hid, (openPoolRemaining.get(hid) || 0) + unfilled);
        }
      }

      for (const app of pass2Apps) {
        if (allocatedStudentIds.has(app.studentId)) continue;

        const candidateHostels = await EligibilityService.getCandidateHostels(app.studentId);
        let matchedBed: Bed | null = null;
        let matchedHostelId: number | null = null;

        for (const ch of candidateHostels) {
          const hid = ch.hostelId;
          const availList = availableBedsByHostel.get(hid) || [];
          if (availList.length === 0) continue;

          const openRem = openPoolRemaining.get(hid) ?? 0;
          if (openRem > 0) {
            openPoolRemaining.set(hid, openRem - 1);
            matchedBed = availList.shift()!;
            matchedHostelId = hid;
            break;
          }
        }

        const mr = meritByApp.get(app.applicationId)!;
        if (matchedBed && matchedHostelId) {
          await commitAllocation(app, matchedBed, matchedHostelId, null);
        } else {
          waitlistedCount++;
          waitlistRankCounter++;
          mr.allocatedHostelId = null;
          mr.waitlistRank = waitlistRankCounter;
          await mrRepo.save(mr);

          if (app.status !== ApplicationStatus.Waitlisted) {
            await transition(
              app.applicationId,
              ApplicationStatus.Waitlisted,
              { userId: actor.userId, role: 'Admin', name: actor.name, ipAddress: actor.ipAddress },
              `Round ${currentRound.roundNumber}: No matching vacant seat available; placed on waitlist (#${waitlistRankCounter}).`,
              manager
            );
          }
        }
      }

      const summaryText = `Round ${currentRound.roundNumber}: ${orderedApps.length} eligible, ${totalAvailableSeats} seats, ${allocatedCount} allocated, ${waitlistedCount} waitlisted, 0 conflicts`;
      const result: AllocationRunSummary = {
        roundNumber: currentRound.roundNumber,
        roundId: currentRound.roundId,
        eligibleCount: orderedApps.length,
        totalAvailableSeats,
        allocatedCount,
        waitlistedCount,
        conflicts: 0,
        deadlineAt: deadlineAt.toISOString(),
        summaryText,
      };

      currentRound.status = 'Allocated';
      currentRound.allocatedAt = now;
      currentRound.deadlineAt = deadlineAt;
      currentRound.summaryJson = result;
      await roundRepo.save(currentRound);

      await auditRepo.save(
        auditRepo.create({
          tableName: 'allocation_rounds',
          recordId: String(currentRound.roundId),
          action: 'UPDATE',
          newValues: { action: 'ALLOCATE_ROOMS', ...result },
          performedByUserId: actor.userId,
          ipAddress: actor.ipAddress || null,
        })
      );

      return result;
    });

    const compliance = await this.runComplianceCheck();
    return { ...summary, compliance };
  }

  // ── STEP E: Round Overview & Tabs Data ─────────────────────────────────────
  /**
   * Shared CPN resolver: reads from verified UniversityStudentRecord.cpn,
   * falling back to SimulatedUniversityRecords via UniversityVerificationService.
   */
  static async getStudentCpn(studentId: number): Promise<number | null> {
    const st = await AppDataSource.getRepository(Student).findOne({
      where: { studentId },
      relations: ['universityRecord'],
    });
    if (!st) return null;
    const map = await this.getStudentCpnMap([st]);
    return map.get(studentId) ?? null;
  }

  static async getStudentCpnMap(students: Student[]): Promise<Map<number, number | null>> {
    const result = new Map<number, number | null>();
    for (const st of students) {
      let rawCpn: unknown = st?.universityRecord?.cpn ?? null;
      if (rawCpn === null || rawCpn === undefined) {
        const rec = await universityVerificationService.findByCnicOrRoll(
          st.cnic,
          st.registrationNumber
        );
        rawCpn = rec?.cpn ?? null;
      }
      const cpn =
        rawCpn !== null && rawCpn !== undefined && !isNaN(Number(rawCpn))
          ? Number(rawCpn)
          : null;
      result.set(st.studentId, cpn);
    }
    return result;
  }

  static async getMeritOverview(filters?: {
    roundNumber?: number;
    gender?: string;
    department?: string;
    academicYear?: string;
    district?: string;
    hostelId?: number;
    status?: string;
    search?: string;
  }) {
    const academicYear = await this.getCurrentCycleLabel();
    const { rounds, currentRound } = await this.getOrEnsureRounds(academicYear, filters?.roundNumber);

    const [
      allApps,
      merits,
      seatStats,
      hostels,
      quotas,
      roundAllocs,
      documentsPendingCount,
      photos,
      closeReadiness,
    ] = await Promise.all([
      AppDataSource.getRepository(Application).find({
        where: { academicYear },
        relations: [
          'student',
          'student.user',
          'student.district',
          'student.universityRecord',
          'student.universityRecord.department',
          'preferences',
          'preferences.hostel',
        ],
      }),
      AppDataSource.getRepository(MeritResult).find({
        where: { academicYear, roundNumber: currentRound.roundNumber },
      }),
      this.getSeatStatsPerHostel(),
      AppDataSource.getRepository(Hostel).find({ where: { isDeleted: false }, order: { name: 'ASC' } }),
      AppDataSource.getRepository(HostelDistrictQuota).find({
        where: { academicYear, roundNumber: currentRound.roundNumber },
      }),
      AppDataSource.getRepository(Allocation).find({
        where: { roundId: currentRound.roundId, isDeleted: false },
        relations: ['bed', 'bed.room', 'bed.room.floor', 'bed.room.floor.block', 'bed.room.floor.block.hostel'],
      }),
      AppDataSource.getRepository(Application).count({
        where: { academicYear, status: ApplicationStatus.DocumentRejected },
      }),
      AppDataSource.getRepository(StudentDocument).find({ where: { type: 'Photo' } }),
      this.getRoundCloseReadiness(currentRound),
    ]);

    const hostelNameMap = new Map<number, string>(hostels.map((h) => [h.hostelId, h.name]));
    const meritMap = new Map<number, MeritResult>(merits.map((m) => [m.applicationId, m]));
    const allocByAppId = new Map<number, Allocation>(roundAllocs.map((a) => [a.applicationId, a]));
    const photoMap = new Map<number, StudentDocument>(photos.map((p) => [p.studentId, p]));

    const challanByAppId = new Map<number, Challan>();
    for (const c of closeReadiness.challans) {
      if (c.applicationId) challanByAppId.set(c.applicationId, c);
    }

    // Pool filter for this round:
    // Only NEW applicants (not existing residents) who are in this round's merit_results OR in this round's pool status
    const poolStatus = currentRound.roundNumber === 1 ? ApplicationStatus.UnderProcess : ApplicationStatus.Waitlisted;
    const confirmedResidentIds = new Set(
      (await AppDataSource.getRepository(Allocation).find({ where: { isActive: true, isDeleted: false, status: 'Confirmed' }, select: ['studentId'] })).map((a) => a.studentId)
    );

    const participatingApps = allApps.filter((a) => {
      if (meritMap.has(a.applicationId)) return true;
      if (allocByAppId.has(a.applicationId)) return true;
      if (a.status === poolStatus && !confirmedResidentIds.has(a.studentId)) {
        return true;
      }
      return false;
    });

    const cpnMap = await this.getStudentCpnMap(
      participatingApps.map((a) => a.student).filter((s): s is Student => Boolean(s))
    );

    let rows = participatingApps.map((a) => {
      const mr = meritMap.get(a.applicationId);
      const st = a.student;
      const alloc = allocByAppId.get(a.applicationId);
      const photo = photoMap.get(a.studentId);
      const prefs = (a.preferences || []).slice().sort((x, y) => x.preferenceOrder - y.preferenceOrder);
      const allocHostelId = alloc?.bed?.room?.floor?.block?.hostelId ?? mr?.allocatedHostelId ?? null;
      const allocHostelName =
        alloc?.bed?.room?.floor?.block?.hostel?.name ||
        (allocHostelId ? hostelNameMap.get(allocHostelId) || null : null);
      const resolvedCpn =
        cpnMap.get(a.studentId) ??
        (mr?.meritScore !== null && mr?.meritScore !== undefined ? Number(mr.meritScore) : null);

      return {
        applicationId: a.applicationId,
        studentId: a.studentId,
        studentName: `${st?.user?.firstName || ''} ${st?.user?.lastName || ''}`.trim(),
        rollNumber: st?.registrationNumber || '',
        cnic: st?.cnic || '',
        gender: st?.gender || '',
        department: st?.universityRecord?.department?.name || '',
        academicYear: a.academicYear,
        district: st?.district?.name || '',
        category: (st as any)?.admissionCategory || 'Merit',
        hasPhoto: Boolean(photo),
        photoVersion: photo?.updatedAt ? new Date(photo.updatedAt).getTime() : 0,
        cpn: resolvedCpn,
        meritScore: mr?.meritScore !== null && mr?.meritScore !== undefined ? Number(mr.meritScore) : null,
        rank: mr?.rank ?? null,
        districtRank: mr?.districtRank ?? null,
        waitlistRank: mr?.waitlistRank ?? null,
        eligible: mr ? mr.eligible : a.status !== ApplicationStatus.Ineligible,
        ineligibleReason: mr?.ineligibleReason || null,
        applicationStatus: a.status,
        allocatedHostelId: allocHostelId,
        allocatedHostelName: allocHostelName,
        roomNumber: alloc?.bed?.room?.roomNumber || null,
        bedLabel: alloc?.bed?.bedLabel || null,
        preferences: prefs.map((p) => ({ hostelId: p.hostelId, hostelName: p.hostel?.name || '' })),
      };
    });

    if (filters?.gender && filters.gender !== 'all') {
      rows = rows.filter((r) => r.gender.toLowerCase() === filters.gender!.toLowerCase());
    }
    if (filters?.department && filters.department !== 'all') {
      rows = rows.filter((r) => r.department.toLowerCase().includes(filters.department!.toLowerCase()));
    }
    if (filters?.district && filters.district !== 'all') {
      rows = rows.filter((r) => r.district.toLowerCase().includes(filters.district!.toLowerCase()));
    }
    if (filters?.hostelId) {
      rows = rows.filter(
        (r) =>
          r.allocatedHostelId === filters.hostelId ||
          r.preferences.some((p) => p.hostelId === filters.hostelId)
      );
    }
    if (filters?.status && filters.status !== 'all') {
      rows = rows.filter((r) => r.applicationStatus === filters.status);
    }
    if (filters?.search && filters.search.trim()) {
      const q = filters.search.trim().toLowerCase();
      rows = rows.filter(
        (r) =>
          r.studentName.toLowerCase().includes(q) ||
          r.rollNumber.toLowerCase().includes(q) ||
          r.cnic.toLowerCase().includes(q)
      );
    }

    rows.sort((a, b) => (a.rank ?? 999999) - (b.rank ?? 999999));
    const eligibleRows = rows.filter((r) => r.eligible && r.applicationStatus !== ApplicationStatus.Ineligible);
    const excludedRows = rows.filter((r) => !r.eligible || r.applicationStatus === ApplicationStatus.Ineligible);

    // Fee tracking rows for this round's allocations
    const now = new Date();
    const feeTracking = roundAllocs.map((alloc) => {
      const app = allApps.find((a) => a.applicationId === alloc.applicationId);
      const st = app?.student;
      const photo = photoMap.get(alloc.studentId);
      const ch = challanByAppId.get(alloc.applicationId);
      const deadlinePassed = Boolean(alloc.deadlineAt && now > new Date(alloc.deadlineAt));

      let feeState: 'Verified' | 'Pending Verification' | 'Overdue' | 'Unpaid' | 'Expired' = 'Unpaid';
      if (ch?.status === 'Verified' || alloc.status === 'Confirmed') feeState = 'Verified';
      else if (ch?.status === 'SlipSubmitted') feeState = 'Pending Verification';
      else if (ch?.status === 'Expired' || alloc.status === 'Expired') feeState = 'Expired';
      else if (deadlinePassed) feeState = 'Overdue';

      return {
        applicationId: alloc.applicationId,
        studentId: alloc.studentId,
        studentName: `${st?.user?.firstName || ''} ${st?.user?.lastName || ''}`.trim() || 'Student',
        rollNumber: st?.registrationNumber || '',
        district: st?.district?.name || '',
        hasPhoto: Boolean(photo),
        photoVersion: photo?.updatedAt ? new Date(photo.updatedAt).getTime() : 0,
        hostelName: alloc.bed?.room?.floor?.block?.hostel?.name || '—',
        roomNumber: alloc.bed?.room?.roomNumber || '—',
        bedLabel: alloc.bed?.bedLabel || '—',
        challanNumber: ch?.challanNumber || '—',
        amount: ch?.amount ?? null,
        deadlineAt: alloc.deadlineAt,
        feeState,
      };
    });

    const summary = {
      pool: participatingApps.length,
      eligible: merits.length > 0 ? merits.filter((m) => m.eligible).length : participatingApps.length,
      excluded: excludedRows.length,
      vacantSeats: seatStats.total,
      totalSeats: seatStats.totalCapacity,
      allocated: roundAllocs.length,
      waitlisted: eligibleRows.filter((r) => r.applicationStatus === ApplicationStatus.Waitlisted).length,
      feesVerified: feeTracking.filter((f) => f.feeState === 'Verified').length,
      feesPending: feeTracking.filter((f) => f.feeState === 'Pending Verification').length,
      overdue: feeTracking.filter((f) => f.feeState === 'Overdue').length,
      released: currentRound.summaryJson?.released ?? 0,
      vacantSeatsNow: currentRound.summaryJson?.vacantSeatsNow ?? seatStats.total,
    };

    const quotaUsage = hostels
      .map((h) => {
        const hQuotas = quotas.filter((q) => q.hostelId === h.hostelId);
        const quota = hQuotas.reduce((s, q) => s + q.seats, 0);
        const used = hQuotas.reduce((s, q) => s + (q.seatsAllocated || 0), 0);
        return { hostelId: h.hostelId, hostelName: h.name, quota, used };
      })
      .filter((x) => x.quota > 0 || x.used > 0);

    const activePub = await AppDataSource.getRepository(PublishedMeritList).findOne({
      where: { roundId: currentRound.roundId, isActive: true },
      order: { version: 'DESC' },
    });

    return {
      academicYear,
      serverNow: now.toISOString(),
      rounds: rounds.map((r) => ({
        roundId: r.roundId,
        roundNumber: r.roundNumber,
        status: r.status,
        eligibilityRunAt: r.eligibilityRunAt,
        meritGeneratedAt: r.meritGeneratedAt,
        allocatedAt: r.allocatedAt,
        deadlineAt: r.deadlineAt,
        closedAt: r.closedAt,
        summaryJson: r.summaryJson,
      })),
      currentRound: {
        roundId: currentRound.roundId,
        roundNumber: currentRound.roundNumber,
        status: currentRound.status,
        eligibilityRunAt: currentRound.eligibilityRunAt,
        meritGeneratedAt: currentRound.meritGeneratedAt,
        allocatedAt: currentRound.allocatedAt,
        deadlineAt: currentRound.deadlineAt,
        closedAt: currentRound.closedAt,
        summaryJson: currentRound.summaryJson,
      },
      publishedInfo: activePub
        ? {
            publishId: activePub.publishId,
            version: activePub.version,
            isActive: activePub.isActive,
            maskCnic: activePub.maskCnic,
            publishedAt: activePub.publishedAt,
            needsRepublish: activePub.needsRepublish,
          }
        : null,
      documentsPendingCount,
      canCloseInfo: {
        canClose: closeReadiness.canClose,
        reason: closeReadiness.reason,
        pendingSlipsCount: closeReadiness.pendingSlipsCount,
      },
      summary,
      rows: eligibleRows,
      excluded: excludedRows,
      feeTracking,
      quotaUsage,
    };
  }

  // ── STEP E: Rule Compliance Check ──────────────────────────────────────────
  static async runComplianceCheck() {
    const academicYear = await this.getCurrentCycleLabel();
    const [activeAllocs, eligibleMerits] = await Promise.all([
      AppDataSource.getRepository(Allocation).find({
        where: { isActive: true, isDeleted: false },
        relations: [
          'student',
          'student.user',
          'bed',
          'bed.room',
          'bed.room.floor',
          'bed.room.floor.block',
          'bed.room.floor.block.hostel',
        ],
      }),
      AppDataSource.getRepository(MeritResult).find({
        where: { academicYear, eligible: true },
      }),
    ]);

    const violations: Array<{
      studentId: number;
      studentName: string;
      rollNumber: string;
      hostelId: number;
      hostel: string;
      source: 'Allocation' | 'MeritList';
      reason: string;
    }> = [];

    let checkedCount = 0;

    for (const alloc of activeAllocs) {
      const hid = alloc.bed?.room?.floor?.block?.hostelId;
      const hName = alloc.bed?.room?.floor?.block?.hostel?.name || `Hostel #${hid}`;
      const hGender = (alloc.bed?.room?.floor?.block?.hostel?.gender || '').trim().toLowerCase();
      const sGender = (alloc.student?.gender || '').trim().toLowerCase();
      if (!hid || !alloc.studentId) continue;
      checkedCount++;
      const res = await EligibilityService.evaluate(alloc.studentId, hid);
      const genderMismatch = hGender !== sGender;
      if (!res.eligible || genderMismatch) {
        violations.push({
          studentId: alloc.studentId,
          studentName: `${alloc.student?.user?.firstName || ''} ${alloc.student?.user?.lastName || ''}`.trim() || 'Student',
          rollNumber: alloc.student?.registrationNumber || '',
          hostelId: hid,
          hostel: hName,
          source: 'Allocation',
          reason: genderMismatch
            ? `Gender mismatch (${alloc.student?.gender} student in ${alloc.bed?.room?.floor?.block?.hostel?.gender} hostel)`
            : res.reasons[0] || 'Ineligible under current rules',
        });
      }
    }

    if (eligibleMerits.length > 0) {
      const appIds = eligibleMerits.map((m) => m.applicationId);
      const meritApps = await AppDataSource.getRepository(Application)
        .createQueryBuilder('app')
        .leftJoinAndSelect('app.student', 'st')
        .leftJoinAndSelect('st.user', 'u')
        .where('app.applicationId IN (:...appIds)', { appIds })
        .getMany();
      const appMap = new Map(meritApps.map((a) => [a.applicationId, a]));

      for (const mr of eligibleMerits) {
        const app = appMap.get(mr.applicationId);
        if (!app) continue;
        checkedCount++;
        const cand = await EligibilityService.getCandidateHostelsDetailed(app.studentId);
        if (cand.candidates.length === 0) {
          violations.push({
            studentId: app.studentId,
            studentName: `${app.student?.user?.firstName || ''} ${app.student?.user?.lastName || ''}`.trim() || 'Student',
            rollNumber: app.student?.registrationNumber || '',
            hostelId: 0,
            hostel: 'No eligible hostel',
            source: 'MeritList',
            reason: cand.reasons[0] || 'Ineligible under current rules',
          });
        }
      }
    }

    return {
      passed: violations.length === 0,
      checkedCount,
      violations,
    };
  }

  // ── Admin Extend Deadline & Re-queue Expired (for Applications modal) ──────
  static async extendAllocationDeadline(
    applicationId: number,
    days: number,
    reason: string,
    actor: EngineActor
  ) {
    const cleanReason = (reason || '').trim();
    if (!days || isNaN(days) || days < 1) {
      throw { status: 400, message: 'Extension days must be at least 1.' };
    }
    if (!cleanReason) {
      throw { status: 400, message: 'Reason is required to extend an allocation deadline.' };
    }

    return AppDataSource.transaction(async (manager) => {
      const appRepo = manager.getRepository(Application);
      const allocRepo = manager.getRepository(Allocation);
      const bedRepo = manager.getRepository(Bed);
      const chRepo = manager.getRepository(Challan);
      const studentRepo = manager.getRepository(Student);
      const notifRepo = manager.getRepository(Notification);
      const auditRepo = manager.getRepository(AuditLog);

      const app = await appRepo.findOne({ where: { applicationId } });
      if (!app) throw { status: 404, message: 'Application not found.' };

      const alloc = await allocRepo.findOne({
        where: { applicationId, isDeleted: false },
        order: { allocationId: 'DESC' },
      });
      if (!alloc) throw { status: 404, message: 'No allocation found for this application.' };

      const now = new Date();
      const baseTime = alloc.deadlineAt && alloc.deadlineAt > now ? alloc.deadlineAt.getTime() : now.getTime();
      const newDeadline = new Date(baseTime + days * 24 * 60 * 60 * 1000);
      const newDueStr = newDeadline.toISOString().split('T')[0];

      if (alloc.status === 'Expired') {
        const bed = await bedRepo.findOne({ where: { bedId: alloc.bedId } });
        if (!bed || bed.status !== 'Available') {
          throw { status: 409, message: 'Original bed is no longer available. Re-queue to waitlist instead.' };
        }
        bed.status = 'Reserved';
        await bedRepo.save(bed);

        alloc.status = 'Provisional';
        alloc.isActive = true;
        alloc.activeStudentId = alloc.studentId;
        alloc.activeBedId = alloc.bedId;
      }

      alloc.deadlineAt = newDeadline;
      await allocRepo.save(alloc);

      const challan = await chRepo.findOne({
        where: { applicationId, type: 'FinalAllocationFee' },
      });
      if (challan) {
        if (challan.status === 'Expired') challan.status = 'Issued';
        challan.dueAt = newDeadline;
        challan.dueDate = newDueStr;
        await chRepo.save(challan);
      }

      if (app.status === ApplicationStatus.AllocationExpired) {
        await transition(
          applicationId,
          ApplicationStatus.RoomAllocatedFeePending,
          { userId: actor.userId, role: 'Admin', name: actor.name, ipAddress: actor.ipAddress },
          `Allocation deadline extended by ${days} day(s): ${cleanReason}`,
          manager
        );
      } else {
        const st = await studentRepo.findOne({ where: { studentId: app.studentId } });
        if (st?.userId) {
          await notifRepo.save(
            notifRepo.create({
              userId: st.userId,
              title: 'Payment Deadline Extended',
              message: `Your final allocation fee deadline for application #${applicationId} has been extended to ${newDueStr}. Reason: ${cleanReason}`,
              link: '/student/challans',
              isRead: false,
              sentAt: now,
            })
          );
        }
      }

      await auditRepo.save(
        auditRepo.create({
          tableName: 'Allocations',
          recordId: String(alloc.allocationId),
          action: 'UPDATE',
          newValues: { action: 'EXTEND_DEADLINE', days, newDeadline, reason: cleanReason },
          performedByUserId: actor.userId,
          ipAddress: actor.ipAddress || null,
        })
      );

      return { message: `Deadline extended by ${days} day(s) until ${newDueStr}.`, deadlineAt: newDeadline };
    });
  }

  static async requeueExpiredToWaitlist(applicationId: number, reason: string, actor: EngineActor) {
    const cleanReason = (reason || '').trim();
    if (!cleanReason) {
      throw { status: 400, message: 'Reason is required to re-queue an expired application.' };
    }

    return AppDataSource.transaction(async (manager) => {
      const appRepo = manager.getRepository(Application);
      const auditRepo = manager.getRepository(AuditLog);
      const app = await appRepo.findOne({ where: { applicationId } });
      if (!app) throw { status: 404, message: 'Application not found.' };
      if (app.status !== ApplicationStatus.AllocationExpired) {
        throw { status: 400, message: 'Only AllocationExpired applications can be re-queued to waitlist.' };
      }

      await transition(
        applicationId,
        ApplicationStatus.Waitlisted,
        { userId: actor.userId, role: 'Admin', name: actor.name, ipAddress: actor.ipAddress },
        `Re-queued to waitlist by admin: ${cleanReason}`,
        manager
      );

      await auditRepo.save(
        auditRepo.create({
          tableName: 'Applications',
          recordId: String(applicationId),
          action: 'UPDATE',
          newValues: { action: 'REQUEUE_TO_WAITLIST', reason: cleanReason },
          performedByUserId: actor.userId,
          ipAddress: actor.ipAddress || null,
        })
      );

      return { message: 'Application re-queued to waitlist.' };
    });
  }
}
