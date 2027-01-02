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
import { Challan } from '../entities/Challan';
import { Hostel } from '../entities/Hostel';
import { HostelDistrictQuota } from '../entities/HostelDistrictQuota';
import { MeritResult } from '../entities/MeritResult';
import { transition } from './application-transition.service';
import { EligibilityService } from './eligibility.service';

export interface ManualActor {
  userId: number;
  role?: 'Admin' | 'SuperAdmin' | string;
  ipAddress?: string | null;
}

export class ManualAllocationService {
  private static async generateUniqueChallanNumber(
    manager: any,
    academicYear: string,
    studentId: number
  ): Promise<string> {
    const yr = academicYear.replace(/[^0-9]/g, '').slice(0, 4) || '2026';
    for (let i = 0; i < 6; i++) {
      const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
      const candidate = `FA-${yr}-${studentId}-${rand}`;
      const exists = await manager.getRepository(Challan).findOne({ where: { challanNumber: candidate } });
      if (!exists) return candidate;
    }
    return `FA-${yr}-${studentId}-${Date.now()}`;
  }

  /** GET /api/admin/applications/:id/assign-room/options */
  static async getAssignRoomOptions(applicationId: number) {
    const app = await AppDataSource.getRepository(Application).findOne({
      where: { applicationId },
      relations: [
        'student',
        'student.user',
        'student.district',
        'student.universityRecord',
        'student.universityRecord.department',
        'student.universityRecord.program',
      ],
    });
    if (!app || !app.student) {
      throw { status: 404, message: 'Application not found.' };
    }

    const stuGender = (app.student.gender || '').trim();
    const hostels = await AppDataSource.getRepository(Hostel).find({
      where: { isActive: true, isDeleted: false },
      order: { allocationOrder: 'ASC', name: 'ASC' },
    });

    const sameGenderHostels = hostels.filter(
      (h) => (h.gender || '').trim().toLowerCase() === stuGender.toLowerCase()
    );

    const bedRows: Array<{
      hostelId: number;
      blockId: number;
      blockName: string;
      roomId: number;
      roomNumber: string;
      floorNumber: number;
      bedId: number;
      bedLabel: string;
    }> = sameGenderHostels.length
      ? await AppDataSource.query(
          `SELECT h.HostelId AS hostelId,
                  bl.BlockId AS blockId,
                  bl.BlockName AS blockName,
                  r.RoomId AS roomId,
                  r.RoomNumber AS roomNumber,
                  f.FloorNumber AS floorNumber,
                  b.BedId AS bedId,
                  b.BedLabel AS bedLabel
           FROM Beds b
           INNER JOIN Rooms r ON r.RoomId = b.RoomId AND r.IsActive = 1 AND r.IsDeleted = 0
           INNER JOIN Floors f ON f.FloorId = r.FloorId
           INNER JOIN Blocks bl ON bl.BlockId = f.BlockId
           INNER JOIN Hostels h ON h.HostelId = bl.HostelId AND h.IsActive = 1 AND h.IsDeleted = 0
           WHERE h.HostelId IN (?)
             AND b.Status = 'Available'
             AND b.IsActive = 1
             AND b.IsDeleted = 0
           ORDER BY h.HostelId ASC, bl.BlockName ASC, r.RoomNumber ASC, b.BedLabel ASC`,
          [sameGenderHostels.map((h) => h.hostelId)]
        )
      : [];

    const hostelBlocksMap = new Map<number, Map<number, { blockId: number; blockName: string; roomsMap: Map<number, any> }>>();
    for (const row of bedRows) {
      const hId = Number(row.hostelId);
      const bId = Number(row.blockId);
      const rId = Number(row.roomId);
      if (!hostelBlocksMap.has(hId)) hostelBlocksMap.set(hId, new Map());
      const bMap = hostelBlocksMap.get(hId)!;
      if (!bMap.has(bId)) bMap.set(bId, { blockId: bId, blockName: row.blockName, roomsMap: new Map() });
      const blk = bMap.get(bId)!;
      if (!blk.roomsMap.has(rId)) {
        blk.roomsMap.set(rId, {
          roomId: rId,
          roomNumber: row.roomNumber,
          floorNumber: Number(row.floorNumber),
          vacantBeds: 0,
          beds: [],
        });
      }
      const rm = blk.roomsMap.get(rId)!;
      rm.vacantBeds += 1;
      rm.beds.push({ bedId: Number(row.bedId), bedLabel: row.bedLabel });
    }

    const resultHostels = [];
    for (const h of sameGenderHostels) {
      const elig = await EligibilityService.evaluate(app.student, h);
      const bMap = hostelBlocksMap.get(h.hostelId);
      const blocks = bMap
        ? Array.from(bMap.values()).map((b) => ({
            blockId: b.blockId,
            blockName: b.blockName,
            rooms: Array.from(b.roomsMap.values()),
          }))
        : [];
      resultHostels.push({
        hostelId: h.hostelId,
        name: h.name,
        gender: h.gender,
        eligible: elig.eligible,
        reasons: elig.reasons,
        blocks,
      });
    }

    return {
      applicationId: app.applicationId,
      studentName: `${app.student.user?.firstName || ''} ${app.student.user?.lastName || ''}`.trim(),
      gender: stuGender,
      district: app.student.district?.name || null,
      hostels: resultHostels,
    };
  }

  /** GET /api/admin/beds/:bedId/eligible-applicants */
  static async getEligibleApplicantsForBed(bedId: number) {
    const bed = await AppDataSource.getRepository(Bed).findOne({
      where: { bedId, isActive: true, isDeleted: false },
      relations: ['room', 'room.floor', 'room.floor.block', 'room.floor.block.hostel'],
    });
    if (!bed || !bed.room?.floor?.block?.hostel) {
      throw { status: 404, message: 'Bed or hostel not found.' };
    }
    const hostel = bed.room.floor.block.hostel;

    const activeYear = await AppDataSource.getRepository(AcademicYear).findOne({ where: { isActive: true } });
    const academicYear = activeYear?.label || '2025-2026';

    const apps = await AppDataSource.getRepository(Application).find({
      where: [
        { academicYear, status: ApplicationStatus.UnderProcess },
        { academicYear, status: ApplicationStatus.Waitlisted },
      ],
      relations: [
        'student',
        'student.user',
        'student.district',
        'student.universityRecord',
        'student.universityRecord.department',
      ],
      order: { applicationId: 'ASC' },
    });

    const appIds = apps.map((a) => a.applicationId);
    const verifiedFeeAppIds = new Set<number>();
    if (appIds.length > 0) {
      const chRows: Array<{ ApplicationId: number }> = await AppDataSource.query(
        `SELECT ApplicationId FROM Challans WHERE ApplicationId IN (?) AND Type = 'ProcessingFee' AND Status = 'Verified'`,
        [appIds]
      );
      for (const c of chRows) verifiedFeeAppIds.add(Number(c.ApplicationId));
    }

    const activeAllocStudentIds = new Set<number>();
    const activeAllocs: Array<{ StudentId: number }> = await AppDataSource.query(
      `SELECT StudentId FROM Allocations WHERE IsActive = 1 AND IsDeleted = 0`
    );
    for (const al of activeAllocs) activeAllocStudentIds.add(Number(al.StudentId));

    const eligibleList = [];
    for (const a of apps) {
      if (!a.student) continue;
      if (!verifiedFeeAppIds.has(a.applicationId)) continue;
      if (activeAllocStudentIds.has(a.student.studentId)) continue;
      const ev = await EligibilityService.evaluate(a.student, hostel);
      if (!ev.eligible) continue;
      eligibleList.push({
        applicationId: a.applicationId,
        studentId: a.student.studentId,
        fullName: `${a.student.user?.firstName || ''} ${a.student.user?.lastName || ''}`.trim() || 'Student',
        rollNumber: a.student.registrationNumber || '',
        cnic: a.student.cnic || '',
        department: a.student.universityRecord?.department?.name || '—',
        district: a.student.district?.name || '—',
        cpn: a.student.universityRecord?.cpn ?? null,
        status: a.status,
      });
    }

    return {
      bedId: bed.bedId,
      bedLabel: bed.bedLabel,
      roomNumber: bed.room.roomNumber,
      blockName: bed.room.floor.block.blockName,
      hostelId: hostel.hostelId,
      hostelName: hostel.name,
      gender: hostel.gender,
      applicants: eligibleList,
    };
  }

  /** POST /api/admin/applications/:id/assign-room */
  static async assignRoomManually(
    applicationId: number,
    bedId: number,
    reason: string,
    actor: ManualActor
  ) {
    const cleanReason = (reason || '').trim();
    if (!cleanReason) {
      throw { status: 400, message: 'A reason for manual assignment is required.' };
    }
    if (!bedId || isNaN(Number(bedId))) {
      throw { status: 400, message: 'A valid bed must be selected.' };
    }

    try {
      return await AppDataSource.transaction(async (manager) => {
        const bedRepo = manager.getRepository(Bed);
        const appRepo = manager.getRepository(Application);
        const allocRepo = manager.getRepository(Allocation);
        const challanRepo = manager.getRepository(Challan);
        const quotaRepo = manager.getRepository(HostelDistrictQuota);
        const meritRepo = manager.getRepository(MeritResult);
        const auditRepo = manager.getRepository(AuditLog);
        const settingsRepo = manager.getRepository(AdminSettings);
        const roundRepo = manager.getRepository(AllocationRound);

        // 1. Lock the bed row for update
        const lockedBed = await bedRepo
          .createQueryBuilder('b')
          .setLock('pessimistic_write')
          .where('b.bedId = :bedId', { bedId: Number(bedId) })
          .getOne();

        if (!lockedBed || !lockedBed.isActive || lockedBed.isDeleted) {
          throw { status: 404, message: 'Selected bed not found.' };
        }
        if (lockedBed.status !== 'Available') {
          throw { status: 409, code: 'BED_UNAVAILABLE', message: 'Selected bed is no longer available.' };
        }

        const bedWithHierarchy = await bedRepo.findOne({
          where: { bedId: lockedBed.bedId },
          relations: ['room', 'room.floor', 'room.floor.block', 'room.floor.block.hostel'],
        });
        const hostel = bedWithHierarchy?.room?.floor?.block?.hostel;
        if (!hostel || !hostel.isActive || hostel.isDeleted) {
          throw { status: 400, message: 'Selected bed belongs to an inactive or deleted hostel.' };
        }

        // 2. Load application & student
        const app = await appRepo.findOne({
          where: { applicationId },
          relations: ['student', 'student.district', 'student.universityRecord', 'student.user'],
        });
        if (!app || !app.student) {
          throw { status: 404, message: 'Application not found.' };
        }
        if (
          app.status !== ApplicationStatus.UnderProcess &&
          app.status !== ApplicationStatus.Waitlisted
        ) {
          throw {
            status: 409,
            code: 'INVALID_STATUS',
            message: `Cannot assign room when application status is "${app.status}".`,
          };
        }

        // 3. Verified Rs. 100 fee check
        const procChallan = await challanRepo.findOne({
          where: { applicationId: app.applicationId, type: 'ProcessingFee', status: 'Verified' },
        });
        if (!procChallan) {
          throw {
            status: 400,
            message: 'Processing fee (Rs. 100) must be verified before assigning a room.',
          };
        }

        // 4. Gender check
        if ((hostel.gender || '').toLowerCase() !== (app.student.gender || '').toLowerCase()) {
          throw {
            status: 400,
            code: 'GENDER_MISMATCH',
            message: `Cannot assign a ${hostel.gender} hostel bed to a ${app.student.gender} student.`,
          };
        }

        // 5. Eligibility check (no override for district or category rules)
        const elig = await EligibilityService.evaluate(app.student, hostel);
        if (!elig.eligible) {
          throw {
            status: 403,
            code: 'NOT_ELIGIBLE',
            message: elig.reasons[0] || 'Student is not eligible for this hostel.',
            reasons: elig.reasons,
          };
        }

        // 6. Check no active allocation for this student
        const existingAlloc = await allocRepo.findOne({
          where: { studentId: app.student.studentId, isActive: true, isDeleted: false },
        });
        if (existingAlloc) {
          throw { status: 409, code: 'ALREADY_ALLOCATED', message: 'Student already has an active allocation.' };
        }

        const settings = await settingsRepo.findOne({ where: {} });
        const activeYearRow = await manager.getRepository(AcademicYear).findOne({ where: { isActive: true } });
        const academicYear = app.academicYear || activeYearRow?.label || '2025-2026';
        const deadlineDays = Math.max(1, Number(settings?.allocationPaymentDeadlineDays ?? 7));
        const finalFeeAmount = Number(settings?.finalAllocationFee ?? 12000);

        const activeRound = await roundRepo
          .createQueryBuilder('r')
          .where('r.academicYear = :ay', { ay: academicYear })
          .andWhere("r.status != 'Closed'")
          .orderBy('r.roundNumber', 'DESC')
          .getOne();

        const now = new Date();
        const deadlineAt =
          activeRound?.status === 'Allocated' && activeRound.deadlineAt && new Date(activeRound.deadlineAt) > now
            ? new Date(activeRound.deadlineAt)
            : new Date(now.getTime() + deadlineDays * 86_400_000);

        // 7. District quota update + quotaOverride flag
        let quotaOverride = false;
        if (app.student.districtId) {
          const roundNum = activeRound?.roundNumber ?? 1;
          const quotaRow = await quotaRepo.findOne({
            where: {
              hostelId: hostel.hostelId,
              academicYear,
              roundNumber: roundNum,
              districtId: app.student.districtId,
            },
          });
          if (quotaRow) {
            quotaRow.seatsAllocated = Number(quotaRow.seatsAllocated || 0) + 1;
            if (quotaRow.seatsAllocated > Number(quotaRow.seats || 0)) {
              quotaOverride = true;
            }
            await quotaRepo.save(quotaRow);
          }
        }

        // 8. Reserve bed & create manual Allocation
        lockedBed.status = 'Reserved';
        await bedRepo.save(lockedBed);

        const alloc = allocRepo.create({
          applicationId: app.applicationId,
          studentId: app.student.studentId,
          bedId: lockedBed.bedId,
          roundId: activeRound?.roundId ?? null,
          allocatedAt: now,
          status: 'Provisional',
          deadlineAt,
          isManual: true,
          manualAssignedBy: actor.userId,
          manualReason: cleanReason.slice(0, 500),
          quotaOverride,
          activeStudentId: app.student.studentId,
          activeBedId: lockedBed.bedId,
          isActive: true,
          isDeleted: false,
        });
        await allocRepo.save(alloc);

        // 9. Clear waitlist rank if present
        if (activeRound) {
          await meritRepo.update(
            { applicationId: app.applicationId, academicYear, roundNumber: activeRound.roundNumber },
            { waitlistRank: null }
          );
        }

        // 10. Transition application -> RoomAllocatedFeePending (writes history, notification, audit)
        await transition(
          app.applicationId,
          ApplicationStatus.RoomAllocatedFeePending,
          { userId: actor.userId, role: (actor.role as any) || 'Admin', ipAddress: actor.ipAddress || undefined },
          `Manual room assignment: ${cleanReason}`,
          manager
        );

        // 11. Issue FinalAllocationFee challan idempotently
        let finalChallan = await challanRepo.findOne({
          where: { applicationId: app.applicationId, type: 'FinalAllocationFee' },
        });
        if (!finalChallan || finalChallan.status === 'Cancelled' || finalChallan.status === 'Expired') {
          const challanNumber = await this.generateUniqueChallanNumber(manager, academicYear, app.student.studentId);
          if (!finalChallan) {
            finalChallan = challanRepo.create({
              feeId: null,
              studentId: app.student.studentId,
              applicationId: app.applicationId,
              type: 'FinalAllocationFee',
              academicYear,
              challanNumber,
              amount: finalFeeAmount,
              status: 'Issued',
              issuedAt: now,
              dueAt: deadlineAt,
              dueDate: deadlineAt.toISOString().split('T')[0],
            });
          } else {
            finalChallan.challanNumber = challanNumber;
            finalChallan.amount = finalFeeAmount;
            finalChallan.status = 'Issued';
            finalChallan.issuedAt = now;
            finalChallan.dueAt = deadlineAt;
            finalChallan.dueDate = deadlineAt.toISOString().split('T')[0];
          }
          await challanRepo.save(finalChallan);
        }

        await auditRepo.save(
          auditRepo.create({
            tableName: 'Allocations',
            recordId: String(alloc.allocationId),
            action: 'INSERT',
            newValues: {
              action: 'MANUAL_ROOM_ASSIGNMENT',
              applicationId: app.applicationId,
              studentId: app.student.studentId,
              hostelId: hostel.hostelId,
              bedId: lockedBed.bedId,
              reason: cleanReason,
              quotaOverride,
            },
            performedByUserId: actor.userId,
            ipAddress: actor.ipAddress || null,
          })
        );

        return {
          message: `Manually assigned ${hostel.name} • Room ${bedWithHierarchy?.room?.roomNumber} • ${lockedBed.bedLabel}`,
          allocationId: alloc.allocationId,
          applicationId: app.applicationId,
          bedId: lockedBed.bedId,
          isManual: true,
          quotaOverride,
          deadlineAt,
        };
      });
    } catch (err: any) {
      if (err?.code === 'ER_DUP_ENTRY' || err?.errno === 1062) {
        throw {
          status: 409,
          code: 'ALLOCATION_CONFLICT',
          message: 'This bed or student was already allocated by another request.',
        };
      }
      throw err;
    }
  }

  /** POST /api/admin/applications/:id/remove-assignment */
  static async removeManualAssignment(applicationId: number, reason: string, actor: ManualActor) {
    const cleanReason = (reason || '').trim() || 'Assignment removed by admin';
    return AppDataSource.transaction(async (manager) => {
      const appRepo = manager.getRepository(Application);
      const allocRepo = manager.getRepository(Allocation);
      const bedRepo = manager.getRepository(Bed);
      const challanRepo = manager.getRepository(Challan);
      const quotaRepo = manager.getRepository(HostelDistrictQuota);
      const auditRepo = manager.getRepository(AuditLog);

      const app = await appRepo.findOne({
        where: { applicationId },
        relations: ['student'],
      });
      if (!app || !app.student) {
        throw { status: 404, message: 'Application not found.' };
      }

      const alloc = await allocRepo.findOne({
        where: { applicationId, isActive: true, isDeleted: false },
        relations: ['bed', 'bed.room', 'bed.room.floor', 'bed.room.floor.block'],
      });
      if (!alloc) {
        throw { status: 404, message: 'No active allocation found for this application.' };
      }

      const finalChallan = await challanRepo.findOne({
        where: { applicationId, type: 'FinalAllocationFee' },
      });
      if (finalChallan && finalChallan.status === 'Verified') {
        throw {
          status: 409,
          code: 'FEE_ALREADY_VERIFIED',
          message: 'Cannot remove assignment after the final allocation fee has been verified.',
        };
      }

      if (finalChallan && finalChallan.status !== 'Cancelled') {
        finalChallan.status = 'Cancelled';
        await challanRepo.save(finalChallan);
      }

      await bedRepo.update({ bedId: alloc.bedId }, { status: 'Available' });

      const hostelId = alloc.bed?.room?.floor?.block?.hostelId;
      if (hostelId && app.student.districtId) {
        const quotaRow = await quotaRepo.findOne({
          where: {
            hostelId,
            academicYear: app.academicYear || '2025-2026',
            districtId: app.student.districtId,
          },
          order: { roundNumber: 'DESC' },
        });
        if (quotaRow && Number(quotaRow.seatsAllocated || 0) > 0) {
          quotaRow.seatsAllocated = Number(quotaRow.seatsAllocated) - 1;
          await quotaRepo.save(quotaRow);
        }
      }

      alloc.status = 'Cancelled';
      alloc.isActive = false;
      alloc.activeStudentId = null;
      alloc.activeBedId = null;
      await allocRepo.save(alloc);

      await transition(
        app.applicationId,
        ApplicationStatus.UnderProcess,
        { userId: actor.userId, role: (actor.role as any) || 'Admin', ipAddress: actor.ipAddress || undefined },
        cleanReason,
        manager
      );

      await auditRepo.save(
        auditRepo.create({
          tableName: 'Allocations',
          recordId: String(alloc.allocationId),
          action: 'UPDATE',
          oldValues: { status: 'Provisional', bedId: alloc.bedId },
          newValues: { action: 'REMOVE_MANUAL_ASSIGNMENT', status: 'Cancelled', reason: cleanReason },
          performedByUserId: actor.userId,
          ipAddress: actor.ipAddress || null,
        })
      );

      return { message: 'Room assignment removed and application returned to Under Process.' };
    });
  }
}
