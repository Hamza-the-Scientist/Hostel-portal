import { AppDataSource } from '../config/database';
import { ApplicationStatus } from '../domain/application-status';
import { Allocation } from '../entities/Allocation';
import { AllocationRound } from '../entities/AllocationRound';
import { Application } from '../entities/Application';
import { AuditLog } from '../entities/AuditLog';
import { MeritResult } from '../entities/MeritResult';
import { PublishedMeritEntry } from '../entities/PublishedMeritEntry';
import { PublishedMeritList } from '../entities/PublishedMeritList';
import { withAllocationLock } from '../utils/allocation-lock';

export interface PublicMeritRowDto {
  sr: number;
  cnic: string;
  department: string;
  hostel: string;
  room: string;
  status: 'Allocated' | 'Waitlisted';
  waitlistNo: number | null;
}

export function formatPublicCnic(rawCnic: string, maskCnic: boolean): string {
  const d = String(rawCnic || '').replace(/\D/g, '');
  if (d.length !== 13) return rawCnic || '—';
  if (maskCnic) {
    return `${d.slice(0, 5)}-*******-${d.slice(12, 13)}`;
  }
  return `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12, 13)}`;
}

/**
 * Strict whitelist serializer for public merit entries.
 * Never exposes names, CPN, district, rollNumber, phone, or photo.
 */
export function serializePublicEntry(
  entry: Pick<PublishedMeritEntry, 'sr' | 'cnic' | 'department' | 'hostelName' | 'roomLabel' | 'status' | 'waitlistNo'>,
  maskCnic: boolean
): PublicMeritRowDto {
  return {
    sr: entry.sr,
    cnic: formatPublicCnic(entry.cnic, maskCnic),
    department: entry.department,
    hostel: entry.hostelName,
    room: entry.roomLabel,
    status: entry.status,
    waitlistNo: entry.waitlistNo ?? null,
  };
}

export class PublishedMeritService {
  private static async buildSnapshotRows(round: AllocationRound) {
    const [allocs, merits, apps] = await Promise.all([
      AppDataSource.getRepository(Allocation).find({
        where: { roundId: round.roundId, isActive: true, isDeleted: false },
        relations: [
          'student',
          'student.universityRecord',
          'student.universityRecord.department',
          'bed',
          'bed.room',
          'bed.room.floor',
          'bed.room.floor.block',
          'bed.room.floor.block.hostel',
        ],
      }),
      AppDataSource.getRepository(MeritResult).find({
        where: { academicYear: round.academicYear, roundNumber: round.roundNumber, eligible: true },
        order: { rank: 'ASC', waitlistRank: 'ASC' },
      }),
      AppDataSource.getRepository(Application).find({
        where: { academicYear: round.academicYear },
        relations: ['student', 'student.universityRecord', 'student.universityRecord.department'],
      }),
    ]);

    const appById = new Map(apps.map((a) => [a.applicationId, a]));
    const meritByAppId = new Map(merits.map((m) => [m.applicationId, m]));

    // Active allocations (Provisional or Confirmed) — exclude Expired
    const allocatedEntries = allocs
      .filter((al) => al.status === 'Provisional' || al.status === 'Confirmed')
      .sort((a, b) => {
        const ra = meritByAppId.get(a.applicationId)?.rank ?? 999999;
        const rb = meritByAppId.get(b.applicationId)?.rank ?? 999999;
        return ra - rb;
      })
      .map((al) => {
        const st = al.student;
        const blockName = al.bed?.room?.floor?.block?.blockName || 'Block';
        const roomNo = al.bed?.room?.roomNumber || '—';
        const hostelName = al.bed?.room?.floor?.block?.hostel?.name || '—';
        const dept = st?.universityRecord?.department?.name || '—';
        const digits = String(st?.cnic || '').replace(/\D/g, '');
        return {
          cnic: digits,
          department: dept,
          hostelName,
          roomLabel: `${blockName} - Room ${roomNo}`, // NEVER bed
          status: 'Allocated' as const,
          waitlistNo: null as number | null,
        };
      });

    // Waitlisted rows from this round (exclude Expired / Allocated)
    const allocAppIds = new Set(allocs.map((al) => al.applicationId));
    const waitlistedEntries = merits
      .filter((m) => {
        if (allocAppIds.has(m.applicationId)) return false;
        const app = appById.get(m.applicationId);
        return app && app.status === ApplicationStatus.Waitlisted;
      })
      .sort((a, b) => (a.waitlistRank ?? 999999) - (b.waitlistRank ?? 999999))
      .map((m, idx) => {
        const app = appById.get(m.applicationId)!;
        const st = app.student;
        const digits = String(st?.cnic || '').replace(/\D/g, '');
        return {
          cnic: digits,
          department: st?.universityRecord?.department?.name || '—',
          hostelName: '—',
          roomLabel: '—',
          status: 'Waitlisted' as const,
          waitlistNo: m.waitlistRank ?? idx + 1,
        };
      });

    const combined = [...allocatedEntries, ...waitlistedEntries].map((item, idx) => ({
      sr: idx + 1,
      ...item,
    }));

    return {
      rows: combined,
      allocatedCount: allocatedEntries.length,
      waitlistedCount: waitlistedEntries.length,
    };
  }

  static async getPublishPreview(roundId: number, maskCnic = true) {
    const round = await AppDataSource.getRepository(AllocationRound).findOne({ where: { roundId } });
    if (!round) throw { status: 404, message: 'Allocation round not found.' };
    if (round.status !== 'Allocated' && round.status !== 'Closed') {
      throw { status: 409, message: 'Round must be Allocated or Closed before publishing.' };
    }

    const { rows, allocatedCount, waitlistedCount } = await this.buildSnapshotRows(round);
    return {
      roundId: round.roundId,
      roundNumber: round.roundNumber,
      academicYear: round.academicYear,
      status: round.status,
      allocatedCount,
      waitlistedCount,
      totalCount: rows.length,
      previewRows: rows.slice(0, 5).map((r) => serializePublicEntry(r, maskCnic)),
    };
  }

  static async publishRound(
    roundId: number,
    maskCnic: boolean,
    actor: { userId: number; ipAddress?: string }
  ) {
    return withAllocationLock(() => this.publishRoundUnlocked(roundId, maskCnic, actor));
  }

  private static async publishRoundUnlocked(
    roundId: number,
    maskCnic: boolean,
    actor: { userId: number; ipAddress?: string }
  ) {
    const round = await AppDataSource.getRepository(AllocationRound).findOne({ where: { roundId } });
    if (!round) throw { status: 404, message: 'Allocation round not found.' };
    if (round.status !== 'Allocated' && round.status !== 'Closed') {
      throw { status: 409, message: 'Round must be Allocated or Closed before publishing.' };
    }

    const { rows, allocatedCount, waitlistedCount } = await this.buildSnapshotRows(round);
    const now = new Date();

    const savedList = await AppDataSource.transaction(async (manager) => {
      const listRepo = manager.getRepository(PublishedMeritList);
      const entryRepo = manager.getRepository(PublishedMeritEntry);
      const auditRepo = manager.getRepository(AuditLog);

      const prevLists = await listRepo.find({ where: { roundId: round.roundId } });
      const maxVer = prevLists.reduce((m, l) => Math.max(m, l.version), 0);
      for (const pl of prevLists) {
        if (pl.isActive) {
          pl.isActive = false;
          await listRepo.save(pl);
        }
      }

      const newList = await listRepo.save(
        listRepo.create({
          roundId: round.roundId,
          version: maxVer + 1,
          isActive: true,
          maskCnic,
          publishedAt: now,
          publishedBy: actor.userId,
          needsRepublish: false,
        })
      );

      for (const r of rows) {
        await entryRepo.save(
          entryRepo.create({
            publishId: newList.publishId,
            sr: r.sr,
            cnic: r.cnic,
            department: r.department,
            hostelName: r.hostelName,
            roomLabel: r.roomLabel,
            status: r.status,
            waitlistNo: r.waitlistNo,
          })
        );
      }

      await auditRepo.save(
        auditRepo.create({
          tableName: 'published_merit_lists',
          recordId: String(newList.publishId),
          action: 'INSERT',
          newValues: {
            action: 'PUBLISH_MERIT_LIST',
            roundId: round.roundId,
            roundNumber: round.roundNumber,
            version: newList.version,
            maskCnic,
            allocatedCount,
            waitlistedCount,
          },
          performedByUserId: actor.userId,
          ipAddress: actor.ipAddress || null,
        })
      );

      return newList;
    });

    return {
      publishId: savedList.publishId,
      roundId: savedList.roundId,
      roundNumber: round.roundNumber,
      version: savedList.version,
      isActive: savedList.isActive,
      maskCnic: savedList.maskCnic,
      publishedAt: savedList.publishedAt,
      needsRepublish: savedList.needsRepublish,
      allocatedCount,
      waitlistedCount,
    };
  }

  static async unpublishRound(
    roundId: number,
    actor: { userId: number; ipAddress?: string }
  ) {
    return withAllocationLock(() => this.unpublishRoundUnlocked(roundId, actor));
  }

  private static async unpublishRoundUnlocked(
    roundId: number,
    actor: { userId: number; ipAddress?: string }
  ) {
    const round = await AppDataSource.getRepository(AllocationRound).findOne({ where: { roundId } });
    if (!round) throw { status: 404, message: 'Allocation round not found.' };

    await AppDataSource.transaction(async (manager) => {
      const listRepo = manager.getRepository(PublishedMeritList);
      const auditRepo = manager.getRepository(AuditLog);
      const activeLists = await listRepo.find({ where: { roundId: round.roundId, isActive: true } });

      for (const l of activeLists) {
        l.isActive = false;
        await listRepo.save(l);
      }

      await auditRepo.save(
        auditRepo.create({
          tableName: 'published_merit_lists',
          recordId: String(round.roundId),
          action: 'UPDATE',
          newValues: { action: 'UNPUBLISH_MERIT_LIST', roundId: round.roundId, roundNumber: round.roundNumber },
          performedByUserId: actor.userId,
          ipAddress: actor.ipAddress || null,
        })
      );
    });

    return { message: `Round ${round.roundNumber} merit list unpublished.` };
  }

  // ── Public API (no login) ──────────────────────────────────────────────────
  static async getPublicLists() {
    const activeLists = await AppDataSource.getRepository(PublishedMeritList).find({
      where: { isActive: true },
      order: { publishId: 'DESC' },
    });
    if (activeLists.length === 0) return { lists: [] };

    const roundIds = Array.from(new Set(activeLists.map((l) => l.roundId)));
    const rounds = await AppDataSource.getRepository(AllocationRound)
      .createQueryBuilder('r')
      .where('r.roundId IN (:...roundIds)', { roundIds })
      .getMany();
    const roundMap = new Map(rounds.map((r) => [r.roundId, r]));

    const result = [];
    for (const pub of activeLists) {
      const round = roundMap.get(pub.roundId);
      if (!round) continue;
      const entries = await AppDataSource.getRepository(PublishedMeritEntry).find({
        where: { publishId: pub.publishId },
        order: { sr: 'ASC' },
      });
      const allocatedCount = entries.filter((e) => e.status === 'Allocated').length;
      const waitlistedCount = entries.filter((e) => e.status === 'Waitlisted').length;

      result.push({
        roundNumber: round.roundNumber,
        academicYear: round.academicYear,
        version: pub.version,
        publishedAt: pub.publishedAt,
        feeDeadline: round.deadlineAt,
        maskCnic: pub.maskCnic,
        counts: {
          allocated: allocatedCount,
          waitlisted: waitlistedCount,
          total: entries.length,
        },
        previewRows: entries.slice(0, 10).map((e) => serializePublicEntry(e, pub.maskCnic)),
      });
    }

    result.sort((a, b) => a.roundNumber - b.roundNumber);
    return { lists: result };
  }

  static async getPublicRoundEntries(
    roundNumber: number,
    query: {
      page?: number;
      pageSize?: number;
      hostel?: string;
      department?: string;
      status?: string;
      q?: string;
    }
  ) {
    const rounds = await AppDataSource.getRepository(AllocationRound).find({
      where: { roundNumber },
      order: { roundId: 'DESC' },
    });
    if (rounds.length === 0) {
      throw { status: 404, message: 'Published merit list not found.' };
    }

    let pub: PublishedMeritList | null = null;
    let round: AllocationRound | null = null;
    for (const r of rounds) {
      const found = await AppDataSource.getRepository(PublishedMeritList).findOne({
        where: { roundId: r.roundId, isActive: true },
        order: { version: 'DESC' },
      });
      if (found) {
        pub = found;
        round = r;
        break;
      }
    }

    if (!pub || !round) {
      throw { status: 404, message: 'Published merit list not found.' };
    }

    const allEntries = await AppDataSource.getRepository(PublishedMeritEntry).find({
      where: { publishId: pub.publishId },
      order: { sr: 'ASC' },
    });

    const hostels = Array.from(new Set(allEntries.map((e) => e.hostelName).filter((h) => h && h !== '—'))).sort();
    const departments = Array.from(new Set(allEntries.map((e) => e.department).filter((d) => d && d !== '—'))).sort();
    const counts = {
      allocated: allEntries.filter((e) => e.status === 'Allocated').length,
      waitlisted: allEntries.filter((e) => e.status === 'Waitlisted').length,
      total: allEntries.length,
    };

    let filtered = allEntries;
    if (query.hostel && query.hostel !== 'all') {
      filtered = filtered.filter((e) => e.hostelName.toLowerCase() === query.hostel!.toLowerCase());
    }
    if (query.department && query.department !== 'all') {
      filtered = filtered.filter((e) => e.department.toLowerCase() === query.department!.toLowerCase());
    }
    if (query.status && query.status !== 'all') {
      filtered = filtered.filter((e) => e.status.toLowerCase() === query.status!.toLowerCase());
    }

    if (query.q && query.q.trim()) {
      const qDigits = query.q.replace(/\D/g, '');
      if (pub.maskCnic) {
        // Strict privacy: when masked, only exact 13-digit CNIC lookup is permitted
        if (qDigits.length !== 13) {
          filtered = [];
        } else {
          const exact = filtered.find((e) => e.cnic === qDigits);
          filtered = exact ? [exact] : [];
        }
      } else {
        if (!qDigits) {
          filtered = [];
        } else {
          filtered = filtered.filter((e) => e.cnic.includes(qDigits));
        }
      }
    }

    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize || 25)));
    const totalFiltered = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
    const page = Math.min(totalPages, Math.max(1, Number(query.page || 1)));
    const start = (page - 1) * pageSize;
    const pageRows = filtered.slice(start, start + pageSize).map((e) => serializePublicEntry(e, pub!.maskCnic));

    return {
      roundNumber: round.roundNumber,
      academicYear: round.academicYear,
      version: pub.version,
      publishedAt: pub.publishedAt,
      feeDeadline: round.deadlineAt,
      maskCnic: pub.maskCnic,
      counts,
      filters: { hostels, departments },
      pagination: { page, pageSize, totalFiltered, totalPages },
      rows: pageRows,
    };
  }
}
