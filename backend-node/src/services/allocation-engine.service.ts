import { AppDataSource } from '../config/database';
import { ApplicationStatus } from '../domain/application-status';
import { AcademicYear } from '../entities/AcademicYear';
import { AdminSettings } from '../entities/AdminSettings';
import { Allocation } from '../entities/Allocation';
import { AllocationRound } from '../entities/AllocationRound';
import { Application } from '../entities/Application';
import { ApplicationStatusHistory } from '../entities/ApplicationStatusHistory';
import { AuditLog } from '../entities/AuditLog';
import { Bed } from '../entities/Bed';
import { Challan } from '../entities/Challan';
import { District } from '../entities/District';
import { Hostel } from '../entities/Hostel';
import { HostelDistrictQuota } from '../entities/HostelDistrictQuota';
import { HostelDistributionRun } from '../entities/HostelDistributionRun';
import { MeritResult } from '../entities/MeritResult';
import { Notification } from '../entities/Notification';
import { PaymentSubmission } from '../entities/PaymentSubmission';
import { ProcessingFee } from '../entities/ProcessingFee';
import { PublishedMeritList } from '../entities/PublishedMeritList';
import { SimulatedUniversityRecord } from '../entities/SimulatedUniversityRecord';
import { Student } from '../entities/Student';
import { StudentDocument } from '../entities/StudentDocument';
import { transition } from './application-transition.service';
import { EligibilityService } from './eligibility.service';
import { PublishedMeritService } from './published-merit.service';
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

  private static async preloadEvalContext(students: Student[]) {
    const [hostels, rules, allDistricts] = await Promise.all([
      AppDataSource.getRepository(Hostel).find({
        where: { isActive: true, isDeleted: false },
        order: { allocationOrder: 'ASC', hostelId: 'ASC' },
      }),
      EligibilityService.loadActiveRules(),
      AppDataSource.getRepository(District).find(),
    ]);

    const districtNameById = new Map<number, string>();
    const districtByLowerName = new Map<string, { districtId: number; districtName: string }>();
    for (const d of allDistricts) {
      districtNameById.set(d.districtId, d.name);
      districtByLowerName.set(d.name.trim().toLowerCase(), { districtId: d.districtId, districtName: d.name });
    }

    const simByCnic = new Map<string, SimulatedUniversityRecord>();
    const simByRoll = new Map<string, SimulatedUniversityRecord>();
    if (students.length > 0) {
      const simRows = await AppDataSource.getRepository(SimulatedUniversityRecord).find({
        select: ['cnic', 'rollNumber', 'cpn', 'admissionCategory'],
      });
      for (const r of simRows) {
        if (r.cnic) simByCnic.set(String(r.cnic).replace(/\D/g, ''), r);
        if (r.rollNumber) simByRoll.set(String(r.rollNumber).trim().toUpperCase(), r);
      }
    }

    const evalCache = new Map<
      number,
      {
        candidates: Hostel[];
        reasons: string[];
        cpn: number | null;
        districtId: number | null;
        districtName: string;
      }
    >();

    for (const st of students) {
      const cnicDigits = String(st.cnic || '').replace(/\D/g, '');
      const rollUpper = String(st.registrationNumber || '').trim().toUpperCase();
      const sim = simByCnic.get(cnicDigits) || simByRoll.get(rollUpper) || null;

      let districtId: number | null = st.districtId ?? null;
      let districtName =
        st.district?.name || (districtId ? districtNameById.get(districtId) || '' : '') || '';
      if (!districtId && districtName) {
        const mapped = districtByLowerName.get(districtName.trim().toLowerCase());
        if (mapped) {
          districtId = mapped.districtId;
          districtName = mapped.districtName;
        }
      }

      const rawCpn = st.universityRecord?.cpn ?? sim?.cpn ?? null;
      const cpn =
        rawCpn !== null && rawCpn !== undefined && !isNaN(Number(rawCpn)) ? Number(rawCpn) : null;

      const evalStudent = {
        studentId: st.studentId,
        gender: st.gender || '',
        districtId,
        districtName: districtName || '',
        academicYear: '',
        program: '',
        cpn,
        admissionCategory: (st as any).admissionCategory || sim?.admissionCategory || 'Merit',
      };

      const candidates: Hostel[] = [];
      const reasons: string[] = [];
      let sameGenderCount = 0;
      for (const h of hostels) {
        const res = EligibilityService.evaluateWithRules(
          evalStudent,
          { hostelId: h.hostelId, name: h.name, gender: h.gender },
          rules
        );
        if ((h.gender || '').trim().toLowerCase() === (st.gender || '').trim().toLowerCase()) {
          sameGenderCount++;
          if (!res.eligible) {
            for (const r of res.reasons) {
              if (!reasons.includes(r)) reasons.push(r);
            }
          }
        }
        if (res.eligible) candidates.push(h);
      }
      if (sameGenderCount === 0 && reasons.length === 0) {
        reasons.push('No active hostel is available for your gender.');
      }

      evalCache.set(st.studentId, {
        candidates,
        reasons,
        cpn,
        districtId,
        districtName: districtName || 'Unknown',
      });
    }

    return { hostels, rules, evalCache };
  }

  /** GET /api/admin/merit/rounds/:roundId/start-next/preview */
  static async previewStartNextRound(roundId: number) {
    const round = await AppDataSource.getRepository(AllocationRound).findOne({ where: { roundId } });
    if (!round) throw { status: 404, message: 'Allocation round not found.' };

    const [readiness, seatStats, waitlistedCount] = await Promise.all([
      this.getRoundCloseReadiness(round),
      this.getSeatStatsPerHostel(),
      AppDataSource.getRepository(Application).count({
        where: { academicYear: round.academicYear, status: ApplicationStatus.Waitlisted },
      }),
    ]);

    const challanByAppId = new Map<number, Challan>();
    for (const c of readiness.challans) {
      if (c.applicationId) challanByAppId.set(c.applicationId, c);
    }

    const unpaidAllocs = readiness.allocs.filter((al) => {
      const ch = challanByAppId.get(al.applicationId);
      return al.status === 'Provisional' && ch?.status !== 'Verified';
    });
    const feeVerifiedCount = readiness.allocs.length - unpaidAllocs.length;

    let unpaidList: Array<{
      applicationId: number;
      studentName: string;
      rollNumber: string;
      hostelId: number | null;
      hostelName: string;
      roomNumber: string;
      bedLabel: string;
    }> = [];

    if (unpaidAllocs.length > 0) {
      const rows = await AppDataSource.getRepository(Allocation)
        .createQueryBuilder('al')
        .innerJoinAndSelect('al.student', 'st')
        .innerJoinAndSelect('st.user', 'u')
        .innerJoinAndSelect('al.bed', 'b')
        .innerJoinAndSelect('b.room', 'r')
        .innerJoinAndSelect('r.floor', 'f')
        .innerJoinAndSelect('f.block', 'bl')
        .innerJoinAndSelect('bl.hostel', 'h')
        .where('al.allocationId IN (:...ids)', { ids: unpaidAllocs.map((a) => a.allocationId) })
        .getMany();

      unpaidList = rows.map((al) => ({
        applicationId: al.applicationId,
        studentName: `${al.student?.user?.firstName || ''} ${al.student?.user?.lastName || ''}`.trim() || 'Student',
        rollNumber: al.student?.registrationNumber || '',
        hostelId: al.bed?.room?.floor?.block?.hostelId ?? null,
        hostelName: al.bed?.room?.floor?.block?.hostel?.name || '—',
        roomNumber: al.bed?.room?.roomNumber || '—',
        bedLabel: al.bed?.bedLabel || '—',
      }));
    }

    const releaseByHostel = new Map<number, number>();
    for (const u of unpaidList) {
      if (u.hostelId) releaseByHostel.set(u.hostelId, (releaseByHostel.get(u.hostelId) || 0) + 1);
    }
    const vacantPerHostelAfter = seatStats.perHostel.map((h: any) => ({
      ...h,
      vacantAfterRelease: h.vacant + (releaseByHostel.get(h.hostelId) || 0),
    }));
    const vacantTotalAfter = seatStats.total + unpaidAllocs.length;

    return {
      roundId: round.roundId,
      roundNumber: round.roundNumber,
      status: round.status,
      feeVerifiedCount,
      pendingSlipsCount: readiness.pendingSlipsCount,
      unpaidCount: unpaidAllocs.length,
      unpaidList,
      vacantTotalAfter,
      vacantPerHostelAfter,
      waitlistedCount,
      canStartNext: round.status === 'Allocated' && readiness.pendingSlipsCount === 0,
      willCreateNextRound: waitlistedCount > 0 && vacantTotalAfter > 0,
    };
  }

  /**
   * Shared close-round function used by BOTH early "Start Second Round" (mode='Manual')
   * and post-deadline "Run Eligibility Check" (mode='Deadline'). Idempotent.
   */
  static async closeRoundAndOpenNext(
    roundId: number,
    mode: 'Manual' | 'Deadline',
    actor: EngineActor
  ) {
    return withAllocationLock(() => this.closeRoundAndOpenNextUnlocked(roundId, mode, actor));
  }

  private static async closeRoundAndOpenNextUnlocked(
    roundId: number,
    mode: 'Manual' | 'Deadline',
    actor: EngineActor
  ) {
    const roundRepoOuter = AppDataSource.getRepository(AllocationRound);
    const currentRound = await roundRepoOuter.findOne({ where: { roundId } });
    if (!currentRound) throw { status: 404, message: 'Allocation round not found.' };

    const academicYear = currentRound.academicYear;

    if (currentRound.status === 'Closed') {
      const rounds = await roundRepoOuter.find({ where: { academicYear }, order: { roundNumber: 'ASC' } });
      const nextRound = rounds.find((r) => r.roundNumber === currentRound.roundNumber + 1) || null;
      return {
        action: 'CLOSE_ROUND',
        alreadyClosed: true,
        roundNumber: currentRound.roundNumber,
        summaryJson: currentRound.summaryJson,
        nextRoundNumber: nextRound ? nextRound.roundNumber : null,
        cycleClosed: !nextRound,
      };
    }

    if (currentRound.status !== 'Allocated') {
      throw {
        status: 409,
        message: `Round ${currentRound.roundNumber} must be in Allocated stage to close (current: ${currentRound.status}).`,
      };
    }

    const readiness = await this.getRoundCloseReadiness(currentRound);
    if (readiness.pendingSlipsCount > 0) {
      throw {
        status: 409,
        code: 'PENDING_SLIPS',
        message: `Verify or reject ${readiness.pendingSlipsCount} pending payment slip(s) before closing this round.`,
      };
    }
    if (mode === 'Deadline' && !readiness.canClose) {
      throw { status: 409, message: readiness.reason || 'Cannot close round yet.' };
    }

    const now = new Date();
    let releasedCount = 0;
    let feeVerifiedCount = 0;
    let nextRoundCreated: number | null = null;
    let summaryJson: any = {};

    await AppDataSource.transaction(async (manager) => {
      const allocRepo = manager.getRepository(Allocation);
      const chRepo = manager.getRepository(Challan);
      const roundRepo = manager.getRepository(AllocationRound);
      const auditRepo = manager.getRepository(AuditLog);
      const notifRepo = manager.getRepository(Notification);
      const histRepo = manager.getRepository(ApplicationStatusHistory);

      const roundAllocs = await allocRepo
        .createQueryBuilder('al')
        .leftJoinAndSelect('al.application', 'app')
        .leftJoinAndSelect('app.student', 'st')
        .where('al.roundId = :rid AND al.isDeleted = 0', { rid: currentRound.roundId })
        .getMany();

      const appIds = roundAllocs.map((a) => a.applicationId);
      const challans =
        appIds.length > 0
          ? await chRepo
              .createQueryBuilder('c')
              .where('c.applicationId IN (:...appIds)', { appIds })
              .andWhere("c.type = 'FinalAllocationFee'")
              .getMany()
          : [];
      const challanByApp = new Map<number, Challan>();
      for (const c of challans) {
        if (c.applicationId) challanByApp.set(c.applicationId, c);
      }

      const allocIdsToExpire: number[] = [];
      const bedIdsToFree: number[] = [];
      const challanIdsToExpire: number[] = [];
      const appIdsToExpire: number[] = [];
      const histRows: any[] = [];
      const notifRows: any[] = [];

      const reasonText =
        mode === 'Manual'
          ? `Round ${currentRound.roundNumber} closed early by admin; unpaid seat released.`
          : `Round ${currentRound.roundNumber} closed after payment deadline; unpaid seat released.`;
      const notifMsg =
        mode === 'Manual'
          ? 'Your allocation was released because the payment window was closed early by the admin.'
          : `Round ${currentRound.roundNumber} has closed and your unpaid provisional allocation has been released.`;

      for (const alloc of roundAllocs) {
        const ch = challanByApp.get(alloc.applicationId);
        if (alloc.status === 'Confirmed' || ch?.status === 'Verified') {
          feeVerifiedCount++;
          continue;
        }
        if (alloc.status === 'Provisional') {
          releasedCount++;
          allocIdsToExpire.push(alloc.allocationId);
          bedIdsToFree.push(alloc.bedId);
          appIdsToExpire.push(alloc.applicationId);
          if (ch && ch.status !== 'Verified') challanIdsToExpire.push(ch.challanId);

          histRows.push({
            applicationId: alloc.applicationId,
            fromStatus: alloc.application?.status || ApplicationStatus.RoomAllocatedFeePending,
            toStatus: ApplicationStatus.AllocationExpired,
            changedByUserId: actor.userId,
            changedByRole: 'Admin',
            reason: reasonText,
            changedAt: now,
          });
          if (alloc.application?.student?.userId) {
            notifRows.push({
              userId: alloc.application.student.userId,
              title: 'Allocation Expired',
              message: notifMsg,
              link: '/student/challans',
              isRead: false,
              sentAt: now,
            });
          }
        }
      }

      const CHUNK = 500;
      for (let i = 0; i < allocIdsToExpire.length; i += CHUNK) {
        await manager.query(
          `UPDATE Allocations SET Status = 'Expired', IsActive = 0, ActiveStudentId = NULL, ActiveBedId = NULL WHERE AllocationId IN (?)`,
          [allocIdsToExpire.slice(i, i + CHUNK)]
        );
      }
      for (let i = 0; i < bedIdsToFree.length; i += CHUNK) {
        await manager.query(
          `UPDATE Beds SET Status = 'Available' WHERE BedId IN (?) AND Status = 'Reserved'`,
          [bedIdsToFree.slice(i, i + CHUNK)]
        );
      }
      for (let i = 0; i < challanIdsToExpire.length; i += CHUNK) {
        await manager.query(`UPDATE Challans SET Status = 'Expired' WHERE ChallanId IN (?)`, [
          challanIdsToExpire.slice(i, i + CHUNK),
        ]);
      }
      for (let i = 0; i < appIdsToExpire.length; i += CHUNK) {
        await manager.query(`UPDATE Applications SET Status = ? WHERE ApplicationId IN (?)`, [
          ApplicationStatus.AllocationExpired,
          appIdsToExpire.slice(i, i + CHUNK),
        ]);
      }
      for (let i = 0; i < histRows.length; i += CHUNK) {
        await histRepo.createQueryBuilder().insert().into(ApplicationStatusHistory).values(histRows.slice(i, i + CHUNK)).execute();
      }
      for (let i = 0; i < notifRows.length; i += CHUNK) {
        await notifRepo.createQueryBuilder().insert().into(Notification).values(notifRows.slice(i, i + CHUNK)).execute();
      }

      const seatStats = await this.getSeatStatsPerHostel(manager);
      const waitlistedCount = await manager.getRepository(Application).count({
        where: { academicYear, status: ApplicationStatus.Waitlisted },
      });

      summaryJson = {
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
        } else {
          nextRoundCreated = existingNext.roundNumber;
        }
      }

      await auditRepo.save(
        auditRepo.create({
          tableName: 'allocation_rounds',
          recordId: String(currentRound.roundId),
          action: 'UPDATE',
          newValues: {
            action: 'CLOSE_ROUND',
            mode: mode === 'Manual' ? 'early' : 'deadline',
            roundNumber: currentRound.roundNumber,
            summaryJson,
            nextRoundCreated,
          },
          performedByUserId: actor.userId,
          ipAddress: actor.ipAddress || null,
        })
      );
    });

    PublishedMeritService.invalidateSnapshot();
    const compliance = await this.runComplianceCheck();
    const rounds = await roundRepoOuter.find({ where: { academicYear }, order: { roundNumber: 'ASC' } });

    return {
      action: 'CLOSE_ROUND',
      alreadyClosed: false,
      roundNumber: currentRound.roundNumber,
      summaryJson,
      nextRoundNumber: nextRoundCreated,
      cycleClosed: !nextRoundCreated,
      roundsCount: rounds.length,
      compliance,
    };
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

    if (currentRound.status === 'Allocated') {
      return this.closeRoundAndOpenNextUnlocked(currentRound.roundId, 'Deadline', actor);
    }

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
    const students = poolApps.map((a) => a.student).filter((s): s is Student => Boolean(s));
    const { evalCache } = await this.preloadEvalContext(students);

    const now = new Date();
    let eligibleCount = 0;
    let excludedCount = 0;
    const excludedByReason: Record<string, number> = {};

    const meritInserts: any[] = [];
    const appIdsToIneligible: number[] = [];
    const histInserts: any[] = [];
    const notifInserts: any[] = [];

    for (const app of poolApps) {
      const ev = evalCache.get(app.studentId);
      const anyElig = Boolean(ev && ev.candidates.length > 0);
      if (anyElig) {
        eligibleCount++;
        meritInserts.push({
          applicationId: app.applicationId,
          academicYear,
          roundNumber: currentRound.roundNumber,
          eligible: true,
          ineligibleReason: null,
          generatedAt: now,
        });
      } else {
        excludedCount++;
        const reason = ev?.reasons[0] || 'Does not satisfy hostel eligibility rules';
        excludedByReason[reason] = (excludedByReason[reason] || 0) + 1;
        meritInserts.push({
          applicationId: app.applicationId,
          academicYear,
          roundNumber: currentRound.roundNumber,
          eligible: false,
          ineligibleReason: reason,
          generatedAt: now,
        });
        if (app.status !== ApplicationStatus.Ineligible) {
          appIdsToIneligible.push(app.applicationId);
          histInserts.push({
            applicationId: app.applicationId,
            fromStatus: app.status,
            toStatus: ApplicationStatus.Ineligible,
            changedByUserId: actor.userId,
            changedByRole: 'Admin',
            reason,
            changedAt: now,
          });
          if (app.student?.userId) {
            notifInserts.push({
              userId: app.student.userId,
              title: 'Application Marked Not Eligible',
              message: reason,
              link: '/student/apply',
              isRead: false,
              sentAt: now,
            });
          }
        }
      }
    }

    const seatStats = await this.getSeatStatsPerHostel();
    const CHUNK = 500;

    await AppDataSource.transaction(async (manager) => {
      const mrRepo = manager.getRepository(MeritResult);
      const roundRepo = manager.getRepository(AllocationRound);
      const auditRepo = manager.getRepository(AuditLog);
      const histRepo = manager.getRepository(ApplicationStatusHistory);
      const notifRepo = manager.getRepository(Notification);

      await mrRepo.delete({ academicYear, roundNumber: currentRound.roundNumber });

      for (let i = 0; i < meritInserts.length; i += CHUNK) {
        await mrRepo.createQueryBuilder().insert().into(MeritResult).values(meritInserts.slice(i, i + CHUNK)).execute();
      }
      for (let i = 0; i < appIdsToIneligible.length; i += CHUNK) {
        await manager.query(`UPDATE Applications SET Status = ? WHERE ApplicationId IN (?)`, [
          ApplicationStatus.Ineligible,
          appIdsToIneligible.slice(i, i + CHUNK),
        ]);
      }
      for (let i = 0; i < histInserts.length; i += CHUNK) {
        await histRepo.createQueryBuilder().insert().into(ApplicationStatusHistory).values(histInserts.slice(i, i + CHUNK)).execute();
      }
      for (let i = 0; i < notifInserts.length; i += CHUNK) {
        await notifRepo.createQueryBuilder().insert().into(Notification).values(notifInserts.slice(i, i + CHUNK)).execute();
      }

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
      seats: seatStats,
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
      const [challans, fees] = await Promise.all([
        AppDataSource.getRepository(Challan)
          .createQueryBuilder('c')
          .select(['c.applicationId', 'c.verifiedAt'])
          .where('c.applicationId IN (:...appIds)', { appIds })
          .andWhere("c.type = 'ProcessingFee'")
          .getMany(),
        AppDataSource.getRepository(ProcessingFee)
          .createQueryBuilder('f')
          .select(['f.applicationId', 'f.verifiedAt'])
          .where('f.applicationId IN (:...appIds)', { appIds })
          .getMany(),
      ]);
      for (const c of challans) {
        if (c.applicationId && c.verifiedAt) feeVerifiedAtMap.set(c.applicationId, c.verifiedAt.getTime());
      }
      for (const f of fees) {
        if (!feeVerifiedAtMap.has(f.applicationId) && f.verifiedAt) {
          feeVerifiedAtMap.set(f.applicationId, f.verifiedAt.getTime());
        }
      }
    }

    const students = poolApps.map((a) => a.student).filter((s): s is Student => Boolean(s));
    const { evalCache } = await this.preloadEvalContext(students);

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
      const ev = evalCache.get(app.studentId);
      const cpn = ev?.cpn ?? null;
      let eligible = Boolean(ev && ev.candidates.length > 0);
      let ineligibleReason: string | null = null;
      if (!eligible) {
        ineligibleReason = ev?.reasons[0] || 'Not eligible for any active hostel';
      } else if (cpn === null) {
        eligible = false;
        ineligibleReason = 'CPN missing';
      }

      const districtKey = (ev?.districtName || st?.district?.name || 'Unknown').trim().toLowerCase();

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
    const CHUNK = 500;
    const insertRows = candidates.map((c) => ({
      applicationId: c.application.applicationId,
      academicYear,
      roundNumber: currentRound.roundNumber,
      meritScore: c.cpn,
      rank: rankByAppId.get(c.application.applicationId) ?? null,
      districtRank: districtRankByAppId.get(c.application.applicationId) ?? null,
      eligible: c.eligible,
      ineligibleReason: c.ineligibleReason,
      generatedAt: now,
    }));

    await AppDataSource.transaction(async (manager) => {
      const mrRepo = manager.getRepository(MeritResult);
      const roundRepo = manager.getRepository(AllocationRound);
      const auditRepo = manager.getRepository(AuditLog);

      await mrRepo.delete({ academicYear, roundNumber: currentRound.roundNumber, eligible: true });
      for (let i = 0; i < insertRows.length; i += CHUNK) {
        await mrRepo.createQueryBuilder().insert().into(MeritResult).values(insertRows.slice(i, i + CHUNK)).execute();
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

      const students = orderedApps.map((a) => a.student).filter((s): s is Student => Boolean(s));
      const { hostels: activeHostels, evalCache } = await this.preloadEvalContext(students);
      const hostelNameById = new Map<number, string>(activeHostels.map((h) => [h.hostelId, h.name]));

      // Check every hostel needed by eligible applicants has a distribution for this round
      const neededHostelIds = new Set<number>();
      for (const app of orderedApps) {
        if (allocatedStudentIds.has(app.studentId)) continue;
        const cands = evalCache.get(app.studentId)?.candidates || [];
        for (const h of cands) neededHostelIds.add(h.hostelId);
      }
      for (const hid of neededHostelIds) {
        if (!runByHostel.has(hid)) {
          const hName = hostelNameById.get(hid) || `Hostel #${hid}`;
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

      // Preload existing FinalAllocationFee challans for orderedApps in ONE query
      const orderedAppIds = orderedApps.map((a) => a.applicationId);
      const existingFinalChallans =
        orderedAppIds.length > 0
          ? await chRepo
              .createQueryBuilder('c')
              .where('c.applicationId IN (:...appIds)', { appIds: orderedAppIds })
              .andWhere("c.type = 'FinalAllocationFee'")
              .getMany()
          : [];
      const existingFinalByApp = new Map<number, Challan>();
      for (const fc of existingFinalChallans) {
        if (fc.applicationId) existingFinalByApp.set(fc.applicationId, fc);
      }

      // Preload User IDs for notifications in ONE query
      const orderedStudentIds = Array.from(new Set(orderedApps.map((a) => a.studentId)));
      const studentUsers: Array<{ StudentId: number; UserId: number }> =
        orderedStudentIds.length > 0
          ? await manager.query(`SELECT StudentId, UserId FROM Students WHERE StudentId IN (?)`, [orderedStudentIds])
          : [];
      const userIdByStudentId = new Map<number, number>(studentUsers.map((su) => [Number(su.StudentId), Number(su.UserId)]));

      // In-memory match & batch buffers
      const allocInserts: any[] = [];
      const reservedBedIds: number[] = [];
      const challanInserts: any[] = [];
      const challanUpdates: Array<{ challanId: number }> = [];
      const allocatedAppIds: number[] = [];
      const waitlistedAppIds: number[] = [];
      const histInserts: any[] = [];
      const notifInserts: any[] = [];
      const mrUpdates: Array<{ meritResultId: number; allocatedHostelId: number | null; waitlistRank: number | null }> = [];
      const touchedQuotaRows = new Set<HostelDistrictQuota>();

      const queueAllocation = (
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
          touchedQuotaRows.add(quotaRowToInc);
        }

        allocInserts.push({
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
        reservedBedIds.push(matchedBed.bedId);

        const existingCh = existingFinalByApp.get(app.applicationId);
        if (!existingCh) {
          const challanNo = `FA-${yearPart}-${String(app.applicationId).padStart(6, '0')}`;
          challanInserts.push({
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
        } else {
          challanUpdates.push({ challanId: existingCh.challanId });
        }

        mr.allocatedHostelId = matchedHostelId;
        mr.waitlistRank = null;
        mrUpdates.push({ meritResultId: mr.meritResultId, allocatedHostelId: matchedHostelId, waitlistRank: null });

        allocatedAppIds.push(app.applicationId);
        const reason = `Round ${currentRound.roundNumber}: Bed ${matchedBed.bedLabel} (Room ${matchedBed.room.roomNumber}) reserved; Final Allocation Fee PKR ${finalFee} due by ${dueDateStr}.`;
        histInserts.push({
          applicationId: app.applicationId,
          fromStatus: app.status,
          toStatus: ApplicationStatus.RoomAllocatedFeePending,
          changedByUserId: actor.userId,
          changedByRole: 'Admin',
          reason,
          changedAt: now,
        });
        const uid = userIdByStudentId.get(app.studentId);
        if (uid) {
          notifInserts.push({
            userId: uid,
            title: 'Room Allocated - Fee Pending',
            message: reason,
            link: '/student/challans',
            isRead: false,
            sentAt: now,
          });
        }
      };

      // Pass 1: District quotas + initial open pool (100% in memory)
      const pass2Apps: Application[] = [];
      for (const app of orderedApps) {
        if (allocatedStudentIds.has(app.studentId)) continue;

        const ev = evalCache.get(app.studentId);
        const candidateHostels = ev?.candidates || [];
        const distId = ev?.districtId ?? null;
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
          queueAllocation(app, matchedBed, matchedHostelId, usedQuotaRow);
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

        const candidateHostels = evalCache.get(app.studentId)?.candidates || [];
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
          queueAllocation(app, matchedBed, matchedHostelId, null);
        } else {
          waitlistedCount++;
          waitlistRankCounter++;
          mr.allocatedHostelId = null;
          mr.waitlistRank = waitlistRankCounter;
          mrUpdates.push({ meritResultId: mr.meritResultId, allocatedHostelId: null, waitlistRank: waitlistRankCounter });

          if (app.status !== ApplicationStatus.Waitlisted) {
            waitlistedAppIds.push(app.applicationId);
            const reason = `Round ${currentRound.roundNumber}: No matching vacant seat available; placed on waitlist (#${waitlistRankCounter}).`;
            histInserts.push({
              applicationId: app.applicationId,
              fromStatus: app.status,
              toStatus: ApplicationStatus.Waitlisted,
              changedByUserId: actor.userId,
              changedByRole: 'Admin',
              reason,
              changedAt: now,
            });
            const uid = userIdByStudentId.get(app.studentId);
            if (uid) {
              notifInserts.push({
                userId: uid,
                title: 'Waitlisted',
                message: reason,
                link: '/student/apply',
                isRead: false,
                sentAt: now,
              });
            }
          }
        }
      }

      // Batch-write all changes in chunks of 500
      const CHUNK = 500;
      const histRepo = manager.getRepository(ApplicationStatusHistory);
      const notifRepo = manager.getRepository(Notification);

      if (touchedQuotaRows.size > 0) {
        await quotaRepo.save(Array.from(touchedQuotaRows));
      }
      for (let i = 0; i < reservedBedIds.length; i += CHUNK) {
        await bedRepo
          .createQueryBuilder()
          .update(Bed)
          .set({ status: 'Reserved' })
          .whereInIds(reservedBedIds.slice(i, i + CHUNK))
          .execute();
      }
      for (let i = 0; i < allocInserts.length; i += CHUNK) {
        await allocRepo.createQueryBuilder().insert().into(Allocation).values(allocInserts.slice(i, i + CHUNK)).execute();
      }
      for (let i = 0; i < challanInserts.length; i += CHUNK) {
        await chRepo.createQueryBuilder().insert().into(Challan).values(challanInserts.slice(i, i + CHUNK)).execute();
      }
      for (let i = 0; i < challanUpdates.length; i += CHUNK) {
        const ids = challanUpdates.slice(i, i + CHUNK).map((c) => c.challanId);
        await manager.query(
          `UPDATE Challans SET Amount = ?, Status = 'Issued', IssuedAt = ?, DueDate = ?, DueAt = ? WHERE ChallanId IN (?)`,
          [finalFee, now, dueDateStr, deadlineAt, ids]
        );
      }
      for (let i = 0; i < allocatedAppIds.length; i += CHUNK) {
        await manager.query(`UPDATE Applications SET Status = ? WHERE ApplicationId IN (?)`, [
          ApplicationStatus.RoomAllocatedFeePending,
          allocatedAppIds.slice(i, i + CHUNK),
        ]);
      }
      for (let i = 0; i < waitlistedAppIds.length; i += CHUNK) {
        await manager.query(`UPDATE Applications SET Status = ? WHERE ApplicationId IN (?)`, [
          ApplicationStatus.Waitlisted,
          waitlistedAppIds.slice(i, i + CHUNK),
        ]);
      }
      for (let i = 0; i < histInserts.length; i += CHUNK) {
        await histRepo.createQueryBuilder().insert().into(ApplicationStatusHistory).values(histInserts.slice(i, i + CHUNK)).execute();
      }
      for (let i = 0; i < notifInserts.length; i += CHUNK) {
        await notifRepo.createQueryBuilder().insert().into(Notification).values(notifInserts.slice(i, i + CHUNK)).execute();
      }
      // Bulk-update merit_results (AllocatedHostelId & WaitlistRank) via chunked CASE
      for (let i = 0; i < mrUpdates.length; i += CHUNK) {
        const slice = mrUpdates.slice(i, i + CHUNK);
        const ids = slice.map((m) => m.meritResultId);
        const hostelCases = slice
          .map((m) => `WHEN ${m.meritResultId} THEN ${m.allocatedHostelId === null ? 'NULL' : Number(m.allocatedHostelId)}`)
          .join(' ');
        const waitCases = slice
          .map((m) => `WHEN ${m.meritResultId} THEN ${m.waitlistRank === null ? 'NULL' : Number(m.waitlistRank)}`)
          .join(' ');
        await manager.query(
          `UPDATE merit_results SET AllocatedHostelId = CASE MeritResultId ${hostelCases} END, WaitlistRank = CASE MeritResultId ${waitCases} END WHERE MeritResultId IN (?)`,
          [ids]
        );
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
    const needSim: Student[] = [];
    for (const st of students) {
      const raw = st?.universityRecord?.cpn ?? null;
      if (raw !== null && raw !== undefined && !isNaN(Number(raw))) {
        result.set(st.studentId, Number(raw));
      } else {
        needSim.push(st);
      }
    }
    if (needSim.length > 0) {
      const simRows = await AppDataSource.getRepository(SimulatedUniversityRecord).find({
        select: ['cnic', 'rollNumber', 'cpn'],
      });
      const byCnic = new Map<string, number | null>();
      const byRoll = new Map<string, number | null>();
      for (const r of simRows) {
        const val = r.cpn !== null && r.cpn !== undefined && !isNaN(Number(r.cpn)) ? Number(r.cpn) : null;
        if (r.cnic) byCnic.set(String(r.cnic).replace(/\D/g, ''), val);
        if (r.rollNumber) byRoll.set(String(r.rollNumber).trim().toUpperCase(), val);
      }
      for (const st of needSim) {
        const cnicDigits = String(st.cnic || '').replace(/\D/g, '');
        const rollUpper = String(st.registrationNumber || '').trim().toUpperCase();
        result.set(st.studentId, byCnic.get(cnicDigits) ?? byRoll.get(rollUpper) ?? null);
      }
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
    page?: number;
    pageSize?: number;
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
        isManual: Boolean(alloc.isManual),
        quotaOverride: Boolean(alloc.quotaOverride),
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

    const pageSize = filters?.pageSize && filters.pageSize > 0 ? Math.min(200, filters.pageSize) : 0;
    const page = filters?.page && filters.page > 0 ? filters.page : 1;
    const slicePage = <T>(arr: T[]) => {
      if (!pageSize) return arr;
      const start = (page - 1) * pageSize;
      return arr.slice(start, start + pageSize);
    };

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
      pagination: {
        page,
        pageSize: pageSize || eligibleRows.length,
        totalRows: eligibleRows.length,
        totalExcluded: excludedRows.length,
        totalFeeTracking: feeTracking.length,
      },
      rows: slicePage(eligibleRows),
      excluded: slicePage(excludedRows),
      feeTracking: slicePage(feeTracking),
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

    const allStudentsToCheck: Student[] = [];
    for (const alloc of activeAllocs) {
      if (alloc.student) allStudentsToCheck.push(alloc.student);
    }
    let meritApps: Application[] = [];
    if (eligibleMerits.length > 0) {
      const appIds = eligibleMerits.map((m) => m.applicationId);
      meritApps = await AppDataSource.getRepository(Application)
        .createQueryBuilder('app')
        .leftJoinAndSelect('app.student', 'st')
        .leftJoinAndSelect('st.user', 'u')
        .leftJoinAndSelect('st.district', 'd')
        .where('app.applicationId IN (:...appIds)', { appIds })
        .getMany();
      for (const a of meritApps) {
        if (a.student) allStudentsToCheck.push(a.student);
      }
    }

    const { rules, evalCache } = await this.preloadEvalContext(allStudentsToCheck);

    for (const alloc of activeAllocs) {
      const h = alloc.bed?.room?.floor?.block?.hostel;
      const hid = h?.hostelId;
      const hName = h?.name || `Hostel #${hid}`;
      const hGender = (h?.gender || '').trim().toLowerCase();
      const sGender = (alloc.student?.gender || '').trim().toLowerCase();
      if (!hid || !alloc.studentId || !alloc.student || !h) continue;
      checkedCount++;
      const ev = evalCache.get(alloc.studentId);
      const res = EligibilityService.evaluateWithRules(
        {
          studentId: alloc.studentId,
          gender: alloc.student.gender || '',
          districtId: ev?.districtId ?? alloc.student.districtId ?? null,
          districtName: ev?.districtName ?? alloc.student.district?.name ?? '',
          academicYear: '',
          program: '',
          cpn: ev?.cpn ?? null,
          admissionCategory: (alloc.student as any).admissionCategory || 'Merit',
        },
        { hostelId: h.hostelId, name: h.name, gender: h.gender },
        rules
      );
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
            ? `Gender mismatch (${alloc.student?.gender} student in ${h.gender} hostel)`
            : res.reasons[0] || 'Ineligible under current rules',
        });
      }
    }

    for (const app of meritApps) {
      checkedCount++;
      const ev = evalCache.get(app.studentId);
      if (!ev || ev.candidates.length === 0) {
        violations.push({
          studentId: app.studentId,
          studentName: `${app.student?.user?.firstName || ''} ${app.student?.user?.lastName || ''}`.trim() || 'Student',
          rollNumber: app.student?.registrationNumber || '',
          hostelId: 0,
          hostel: 'No eligible hostel',
          source: 'MeritList',
          reason: ev?.reasons[0] || 'Ineligible under current rules',
        });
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
