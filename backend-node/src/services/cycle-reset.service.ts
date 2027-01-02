import * as fs from 'fs';
import * as path from 'path';
import { AppDataSource } from '../config/database';
import { ApplicationStatus } from '../domain/application-status';
import { AcademicYear } from '../entities/AcademicYear';
import { AuditLog } from '../entities/AuditLog';
import { PublishedMeritService } from './published-merit.service';
import { isDemoResetEnabled, withAllocationLock } from '../utils/allocation-lock';

export type ResetMode = 'merit_only' | 'new_applicants_all';

export interface ResetCounts {
  mode: ResetMode;
  academicYear: string;
  applicationsReverted: number;
  applicationsDeleted: number;
  allocationsRemoved: number;
  cycleResidentsRemoved: number;
  challansRemoved: number;
  slipFilesRemoved: number;
  bedsFreed: number;
  meritRowsRemoved: number;
  quotaRowsRemoved: number;
  roundsRemoved: number;
  publishedListsRemoved: number;
  notificationsRemoved: number;
  skippedStudents: Array<{ studentId: number; rollNumber: string; reason: string }>;
}

const MODE1_REVERT_STATUSES = [
  ApplicationStatus.UnderProcess,
  ApplicationStatus.Waitlisted,
  ApplicationStatus.DocumentRejected,
  ApplicationStatus.Ineligible,
  ApplicationStatus.RoomAllocatedFeePending,
  ApplicationStatus.FinalFeeVerificationPending,
  ApplicationStatus.ResidentActive,
  ApplicationStatus.AllocationExpired,
];

const MODE1_NOTIF_TITLES = [
  'Application Status: Room Allocated - Fee Pending',
  'Application Status: Waitlisted',
  'Application Status: Document Rejected',
  'Application Status: Final Fee Verification Pending',
  'Application Status: Resident (Active)',
  'Application Status: Allocation Expired',
  'Application Status: Not Eligible',
  'Allocation Expired',
  'Payment Deadline Extended',
];

export class CycleResetService {
  private static async getCurrentCycleLabel(): Promise<string> {
    const active = await AppDataSource.getRepository(AcademicYear).findOne({ where: { isActive: true } });
    return active?.label || '2025-2026';
  }

  private static async analyzeScope(academicYear: string, mode: ResetMode) {
    // 1. Scoped applications: current academicYear with applicantType = 'Fresh' (or no SUH-1 form & semester = 1)
    const freshAppRows: Array<{
      ApplicationId: number;
      StudentId: number;
      UserId: number;
      RegistrationNumber: string;
      Status: string;
    }> = await AppDataSource.query(
      `SELECT a.ApplicationId, a.StudentId, s.UserId, s.RegistrationNumber, a.Status
       FROM Applications a
       INNER JOIN Students s ON s.StudentId = a.StudentId
       LEFT JOIN student_hostel_forms f ON f.StudentId = a.StudentId
       LEFT JOIN UniversityStudentRecords u ON u.StudentId = a.StudentId
       WHERE a.AcademicYear = ?
         AND (f.ApplicantType = 'Fresh' OR (f.FormId IS NULL AND COALESCE(u.Semester, 1) = 1))`,
      [academicYear]
    );

    // Check legacy residents/allocations (roundId IS NULL AND isActive = 1)
    const legacyAllocRows: Array<{ StudentId: number }> = await AppDataSource.query(
      `SELECT DISTINCT StudentId FROM Allocations WHERE RoundId IS NULL AND IsActive = 1 AND IsDeleted = 0`
    );
    const legacyStudentSet = new Set(legacyAllocRows.map((r) => r.StudentId));

    const skippedStudents: Array<{ studentId: number; rollNumber: string; reason: string }> = [];
    const scopedApps: typeof freshAppRows = [];
    for (const row of freshAppRows) {
      if (legacyStudentSet.has(row.StudentId)) {
        skippedStudents.push({
          studentId: row.StudentId,
          rollNumber: row.RegistrationNumber,
          reason: 'Owns legacy resident/allocation (roundId NULL)',
        });
      } else {
        scopedApps.push(row);
      }
    }

    const scopedAppIds = scopedApps.map((a) => a.ApplicationId);
    const scopedStudentIds = Array.from(new Set(scopedApps.map((a) => a.StudentId)));
    const scopedUserIds = Array.from(new Set(scopedApps.map((a) => a.UserId)));

    // 2. Round-created allocations (roundId IS NOT NULL) in current academicYear (excluding skipped students)
    const roundAllocRows: Array<{
      AllocationId: number;
      ApplicationId: number;
      StudentId: number;
      BedId: number;
    }> = await AppDataSource.query(
      `SELECT al.AllocationId, al.ApplicationId, al.StudentId, al.BedId
       FROM Allocations al
       INNER JOIN allocation_rounds ar ON ar.RoundId = al.RoundId
       WHERE ar.AcademicYear = ? AND al.RoundId IS NOT NULL`,
      [academicYear]
    );
    const targetAllocs = roundAllocRows.filter((al) => !legacyStudentSet.has(al.StudentId));
    const targetAllocIds = targetAllocs.map((al) => al.AllocationId);
    const targetBedIds = Array.from(new Set(targetAllocs.map((al) => al.BedId)));

    // Residents linked to those round allocations
    let cycleResidentsCount = 0;
    if (targetAllocIds.length > 0) {
      const rCnt = await AppDataSource.query(
        `SELECT COUNT(*) AS c FROM Residents WHERE AllocationId IN (?)`,
        [targetAllocIds]
      );
      cycleResidentsCount = Number(rCnt[0]?.c || 0);
    }

    // Beds that will actually be freed (Reserved/Occupied, active, not Maintenance, no other active alloc)
    let bedsToFree: number[] = [];
    if (targetBedIds.length > 0) {
      const bedRows: Array<{ BedId: number }> = await AppDataSource.query(
        `SELECT b.BedId FROM Beds b
         WHERE b.BedId IN (?)
           AND b.IsActive = 1 AND b.IsDeleted = 0
           AND b.Status IN ('Reserved', 'Occupied')
           AND b.BedId NOT IN (
             SELECT al.BedId FROM Allocations al
             WHERE al.IsActive = 1 AND al.IsDeleted = 0
               ${targetAllocIds.length > 0 ? 'AND al.AllocationId NOT IN (?)' : ''}
           )`,
        targetAllocIds.length > 0 ? [targetBedIds, targetAllocIds] : [targetBedIds]
      );
      bedsToFree = bedRows.map((b) => b.BedId);
    }

    // 3. Published merit lists for current academicYear
    const pubListRows: Array<{ PublishId: number }> = await AppDataSource.query(
      `SELECT p.PublishId FROM published_merit_lists p
       INNER JOIN allocation_rounds ar ON ar.RoundId = p.RoundId
       WHERE ar.AcademicYear = ?`,
      [academicYear]
    );
    const pubListIds = pubListRows.map((p) => p.PublishId);

    // 4. Merit results, quotas, distribution runs, rounds
    const meritCount = Number(
      (await AppDataSource.query(`SELECT COUNT(*) AS c FROM merit_results WHERE AcademicYear = ?`, [academicYear]))[0]?.c || 0
    );
    const quotaCount = Number(
      (await AppDataSource.query(`SELECT COUNT(*) AS c FROM hostel_district_quotas WHERE AcademicYear = ?`, [academicYear]))[0]?.c || 0
    );
    const roundRows: Array<{
      RoundId: number;
      RoundNumber: number;
      Status: string;
      EligibilityRunAt: Date | null;
      MeritGeneratedAt: Date | null;
      AllocatedAt: Date | null;
      ClosedAt: Date | null;
    }> = await AppDataSource.query(
      `SELECT RoundId, RoundNumber, Status, EligibilityRunAt, MeritGeneratedAt, AllocatedAt, ClosedAt
       FROM allocation_rounds WHERE AcademicYear = ?`,
      [academicYear]
    );
    const isAlreadyCleanRound1 =
      roundRows.length === 1 &&
      roundRows[0].RoundNumber === 1 &&
      roundRows[0].Status === 'EligibilityPending' &&
      !roundRows[0].EligibilityRunAt &&
      !roundRows[0].MeritGeneratedAt &&
      !roundRows[0].AllocatedAt &&
      !roundRows[0].ClosedAt;
    const roundsRemovedCount = isAlreadyCleanRound1 ? 0 : roundRows.length;

    // 5. Verified ProcessingFee apps among scopedApps (for Mode 1 reversion)
    let verifiedProcApps: Array<{ ApplicationId: number; StudentId: number; Status: string; VerifiedAt: Date | null }> = [];
    if (scopedAppIds.length > 0) {
      verifiedProcApps = await AppDataSource.query(
        `SELECT a.ApplicationId, a.StudentId, a.Status, c.VerifiedAt
         FROM Applications a
         INNER JOIN Challans c ON c.ApplicationId = a.ApplicationId AND c.Type = 'ProcessingFee' AND c.Status = 'Verified'
         WHERE a.ApplicationId IN (?)`,
        [scopedAppIds]
      );
    }

    const appsToRevert =
      mode === 'merit_only'
        ? verifiedProcApps.filter(
            (a) => MODE1_REVERT_STATUSES.includes(a.Status as ApplicationStatus) && a.Status !== ApplicationStatus.UnderProcess
          )
        : [];
    const appsToDelete = mode === 'new_applicants_all' ? scopedApps : [];

    // 6. Challans & slip files
    let targetChallanIds: number[] = [];
    let slipRows: Array<{ StudentId: number; StoredName: string }> = [];
    if (scopedAppIds.length > 0) {
      const chTypes = mode === 'merit_only' ? ['FinalAllocationFee'] : ['FinalAllocationFee', 'ProcessingFee'];
      const chRows: Array<{ ChallanId: number }> = await AppDataSource.query(
        `SELECT ChallanId FROM Challans WHERE ApplicationId IN (?) AND Type IN (?)`,
        [scopedAppIds, chTypes]
      );
      targetChallanIds = chRows.map((c) => c.ChallanId);
      if (targetChallanIds.length > 0) {
        slipRows = await AppDataSource.query(
          `SELECT c.StudentId, ps.StoredName
           FROM payment_submissions ps
           INNER JOIN Challans c ON c.ChallanId = ps.ChallanId
           WHERE ps.ChallanId IN (?)`,
          [targetChallanIds]
        );
      }
    }

    // 7. Notifications count
    let notifIds: number[] = [];
    if (scopedUserIds.length > 0) {
      if (mode === 'merit_only') {
        const nRows: Array<{ NotificationId: number }> = await AppDataSource.query(
          `SELECT NotificationId FROM Notifications
           WHERE UserId IN (?)
             AND (
               Title IN (?)
               OR (Title IN ('Payment Verified', 'Payment Slip Rejected')
                   AND (Message LIKE '%Final%' OR Message LIKE '%Allocation Fee%' OR Message LIKE '%12,000%' OR Message LIKE '%12000%'))
             )`,
          [scopedUserIds, MODE1_NOTIF_TITLES]
        );
        notifIds = nRows.map((n) => n.NotificationId);
      } else {
        const nRows: Array<{ NotificationId: number }> = await AppDataSource.query(
          `SELECT NotificationId FROM Notifications
           WHERE UserId IN (?)
             AND (Link IN ('/student/apply', '/student/challans', '/student/hostel')
                  OR Title LIKE 'Application Status:%'
                  OR Title LIKE 'Payment%'
                  OR Title LIKE 'Allocation%')`,
          [scopedUserIds]
        );
        notifIds = nRows.map((n) => n.NotificationId);
      }
    }

    return {
      academicYear,
      mode,
      scopedAppIds,
      scopedStudentIds,
      scopedUserIds,
      targetAllocIds,
      bedsToFree,
      pubListIds,
      isAlreadyCleanRound1,
      roundsRemovedCount,
      meritCount,
      quotaCount,
      appsToRevert,
      appsToDelete,
      verifiedProcApps,
      targetChallanIds,
      slipRows,
      notifIds,
      cycleResidentsCount,
      skippedStudents,
    };
  }

  static async preview(mode: ResetMode = 'merit_only'): Promise<ResetCounts> {
    const academicYear = await this.getCurrentCycleLabel();
    const s = await this.analyzeScope(academicYear, mode);
    return {
      mode,
      academicYear,
      applicationsReverted: s.appsToRevert.length,
      applicationsDeleted: s.appsToDelete.length,
      allocationsRemoved: s.targetAllocIds.length,
      cycleResidentsRemoved: s.cycleResidentsCount,
      challansRemoved: s.targetChallanIds.length,
      slipFilesRemoved: s.slipRows.length,
      bedsFreed: s.bedsToFree.length,
      meritRowsRemoved: s.meritCount,
      quotaRowsRemoved: s.quotaCount,
      roundsRemoved: s.roundsRemovedCount,
      publishedListsRemoved: s.pubListIds.length,
      notificationsRemoved: s.notifIds.length,
      skippedStudents: s.skippedStudents,
    };
  }

  static async executeReset(
    body: { mode?: ResetMode; confirmText?: string },
    actor: { userId: number; ipAddress?: string }
  ): Promise<ResetCounts> {
    if (!isDemoResetEnabled()) {
      throw { status: 403, message: 'Demo reset is disabled (ALLOW_DEMO_RESET=false).' };
    }
    if (body?.confirmText !== 'RESET') {
      throw { status: 400, message: 'Confirmation text must be exactly RESET.' };
    }
    const mode: ResetMode = body?.mode === 'new_applicants_all' ? 'new_applicants_all' : 'merit_only';

    return withAllocationLock(async () => {
      const academicYear = await this.getCurrentCycleLabel();
      const s = await this.analyzeScope(academicYear, mode);

      const slipPathsToDelete = s.slipRows.map((r) =>
        path.resolve(__dirname, '..', '..', 'uploads', 'payment-slips', String(r.StudentId), r.StoredName)
      );

      await AppDataSource.transaction(async (manager) => {
        // a. Published merit entries & lists
        if (s.pubListIds.length > 0) {
          await manager.query(`DELETE FROM published_merit_entries WHERE PublishId IN (?)`, [s.pubListIds]);
          await manager.query(`DELETE FROM published_merit_lists WHERE PublishId IN (?)`, [s.pubListIds]);
        }

        // b. Merit results, quotas, distribution runs, allocation_rounds
        await manager.query(`DELETE FROM merit_results WHERE AcademicYear = ?`, [academicYear]);
        await manager.query(`DELETE FROM hostel_district_quotas WHERE AcademicYear = ?`, [academicYear]);
        await manager.query(`DELETE FROM hostel_distribution_runs WHERE AcademicYear = ?`, [academicYear]);

        // c. Round allocations -> residents -> free beds
        if (s.targetAllocIds.length > 0) {
          const resRows: Array<{ ResidentId: number }> = await manager.query(
            `SELECT ResidentId FROM Residents WHERE AllocationId IN (?)`,
            [s.targetAllocIds]
          );
          if (resRows.length > 0) {
            const rIds = resRows.map((r) => r.ResidentId);
            await manager.query(`DELETE FROM RoomChangeRequests WHERE ResidentId IN (?)`, [rIds]).catch(() => {});
            await manager.query(`DELETE FROM Complaints WHERE ResidentId IN (?)`, [rIds]).catch(() => {});
            await manager.query(`DELETE FROM Residents WHERE ResidentId IN (?)`, [rIds]);
          }
          await manager.query(`DELETE FROM Allocations WHERE AllocationId IN (?)`, [s.targetAllocIds]);
        }

        if (s.bedsToFree.length > 0) {
          await manager.query(
            `UPDATE Beds SET Status = 'Available' WHERE BedId IN (?) AND Status IN ('Reserved', 'Occupied') AND IsActive = 1 AND IsDeleted = 0`,
            [s.bedsToFree]
          );
        }

        if (!s.isAlreadyCleanRound1) {
          await manager.query(`DELETE FROM allocation_rounds WHERE AcademicYear = ?`, [academicYear]);
          // h. Fresh Round 1 (EligibilityPending)
          await manager.query(
            `INSERT INTO allocation_rounds (AcademicYear, RoundNumber, Status, CreatedBy) VALUES (?, 1, 'EligibilityPending', ?)`,
            [academicYear, actor.userId]
          );
        }

        // d. Delete challans & payment_submissions
        if (s.targetChallanIds.length > 0) {
          await manager.query(`DELETE FROM payment_submissions WHERE ChallanId IN (?)`, [s.targetChallanIds]);
          await manager.query(`DELETE FROM Challans WHERE ChallanId IN (?)`, [s.targetChallanIds]);
        }

        // e, f, g. Mode 1 vs Mode 2 application handling
        if (mode === 'merit_only') {
          if (s.appsToRevert.length > 0) {
            const revAppIds = s.appsToRevert.map((a) => a.ApplicationId);
            await manager.query(`UPDATE Applications SET Status = ? WHERE ApplicationId IN (?)`, [
              ApplicationStatus.UnderProcess,
              revAppIds,
            ]);
          }

          // Reset document review status for scoped verified students
          const revStuIds = Array.from(new Set(s.verifiedProcApps.map((a) => a.StudentId)));
          if (revStuIds.length > 0) {
            await manager.query(
              `UPDATE student_documents SET ReviewStatus = 'Pending', ReviewNote = NULL, ReviewedBy = NULL, ReviewedAt = NULL WHERE StudentId IN (?)`,
              [revStuIds]
            );
          }

          // Delete post-Rs.100-verification status history
          for (const va of s.verifiedProcApps) {
            if (va.VerifiedAt) {
              await manager.query(
                `DELETE FROM ApplicationStatusHistory
                 WHERE ApplicationId = ?
                   AND (CreatedAt > ? OR NewStatus IN ('RoomAllocatedFeePending','Waitlisted','DocumentRejected','Ineligible','FinalFeeVerificationPending','ResidentActive','AllocationExpired'))`,
                [va.ApplicationId, va.VerifiedAt]
              );
            } else {
              await manager.query(
                `DELETE FROM ApplicationStatusHistory
                 WHERE ApplicationId = ?
                   AND NewStatus IN ('RoomAllocatedFeePending','Waitlisted','DocumentRejected','Ineligible','FinalFeeVerificationPending','ResidentActive','AllocationExpired')`,
                [va.ApplicationId]
              );
            }
          }
        } else {
          // Mode 2: delete scoped applications entirely
          if (s.scopedAppIds.length > 0) {
            await manager.query(`DELETE FROM ProcessingFees WHERE ApplicationId IN (?)`, [s.scopedAppIds]).catch(() => {});
            await manager.query(`DELETE FROM ApplicationHostelPreferences WHERE ApplicationId IN (?)`, [s.scopedAppIds]);
            await manager.query(`DELETE FROM ApplicationStatusHistory WHERE ApplicationId IN (?)`, [s.scopedAppIds]);
            await manager.query(`DELETE FROM Applications WHERE ApplicationId IN (?)`, [s.scopedAppIds]);
          }
          if (s.scopedStudentIds.length > 0) {
            await manager.query(
              `UPDATE student_documents SET ReviewStatus = 'Pending', ReviewNote = NULL, ReviewedBy = NULL, ReviewedAt = NULL WHERE StudentId IN (?)`,
              [s.scopedStudentIds]
            );
          }
        }

        // Delete matched notifications
        if (s.notifIds.length > 0) {
          await manager.query(`DELETE FROM Notifications WHERE NotificationId IN (?)`, [s.notifIds]);
        }

        // Integrity checks inside transaction (roll back on failure)
        const leftoverRoundAllocs = await manager.query(
          `SELECT COUNT(*) AS c FROM Allocations al INNER JOIN allocation_rounds ar ON ar.RoundId = al.RoundId WHERE ar.AcademicYear = ? AND al.RoundId IS NOT NULL`,
          [academicYear]
        );
        if (Number(leftoverRoundAllocs[0]?.c || 0) > 0 && s.skippedStudents.length === 0) {
          throw new Error('Integrity check failed: round allocations still remain.');
        }

        const badBeds = await manager.query(
          `SELECT COUNT(*) AS c FROM Beds b
           LEFT JOIN Allocations a ON a.BedId = b.BedId AND a.IsActive = 1 AND a.IsDeleted = 0
           WHERE b.IsActive = 1 AND b.IsDeleted = 0 AND b.Status IN ('Reserved', 'Occupied') AND a.AllocationId IS NULL`
        );
        if (Number(badBeds[0]?.c || 0) > 0) {
          throw new Error('Integrity check failed: bed Reserved/Occupied without active allocation.');
        }

        const orphanRes = await manager.query(
          `SELECT COUNT(*) AS c FROM Residents r LEFT JOIN Allocations a ON a.AllocationId = r.AllocationId WHERE a.AllocationId IS NULL`
        );
        if (Number(orphanRes[0]?.c || 0) > 0) {
          throw new Error('Integrity check failed: resident without allocation.');
        }

        const pubLeft = await manager.query(
          `SELECT COUNT(*) AS c FROM published_merit_lists p INNER JOIN allocation_rounds ar ON ar.RoundId = p.RoundId WHERE ar.AcademicYear = ?`,
          [academicYear]
        );
        if (Number(pubLeft[0]?.c || 0) > 0) {
          throw new Error('Integrity check failed: published merit list still remains.');
        }

        const countsSummary: ResetCounts = {
          mode,
          academicYear,
          applicationsReverted: s.appsToRevert.length,
          applicationsDeleted: s.appsToDelete.length,
          allocationsRemoved: s.targetAllocIds.length,
          cycleResidentsRemoved: s.cycleResidentsCount,
          challansRemoved: s.targetChallanIds.length,
          slipFilesRemoved: s.slipRows.length,
          bedsFreed: s.bedsToFree.length,
          meritRowsRemoved: s.meritCount,
          quotaRowsRemoved: s.quotaCount,
          roundsRemoved: s.roundsRemovedCount,
          publishedListsRemoved: s.pubListIds.length,
          notificationsRemoved: s.notifIds.length,
          skippedStudents: s.skippedStudents,
        };

        await manager.getRepository(AuditLog).save(
          manager.getRepository(AuditLog).create({
            tableName: 'allocation_rounds',
            recordId: academicYear,
            action: 'DELETE',
            newValues: { action: 'CYCLE_RESET', ...countsSummary },
            performedByUserId: actor.userId,
            ipAddress: actor.ipAddress || null,
          })
        );
      });

      // After commit: delete collected slip files from disk (never fail request on fs error)
      for (const fp of slipPathsToDelete) {
        try {
          if (fs.existsSync(fp)) fs.unlinkSync(fp);
        } catch (err) {
          console.warn('Reset slip file cleanup warning:', fp, err);
        }
      }

      PublishedMeritService.invalidateSnapshot();

      return {
        mode,
        academicYear,
        applicationsReverted: s.appsToRevert.length,
        applicationsDeleted: s.appsToDelete.length,
        allocationsRemoved: s.targetAllocIds.length,
        cycleResidentsRemoved: s.cycleResidentsCount,
        challansRemoved: s.targetChallanIds.length,
        slipFilesRemoved: s.slipRows.length,
        bedsFreed: s.bedsToFree.length,
        meritRowsRemoved: s.meritCount,
        quotaRowsRemoved: s.quotaCount,
        roundsRemoved: s.roundsRemovedCount,
        publishedListsRemoved: s.pubListIds.length,
        notificationsRemoved: s.notifIds.length,
        skippedStudents: s.skippedStudents,
      };
    });
  }
}
