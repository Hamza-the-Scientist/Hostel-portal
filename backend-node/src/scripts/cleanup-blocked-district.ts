import 'dotenv/config';
import * as fs from 'fs';
import * as path from 'path';
import { AppDataSource } from '../config/database';
import { ensureSchema } from '../config/ensureSchema';
import { AcademicYear } from '../entities/AcademicYear';
import { Allocation } from '../entities/Allocation';
import { Application } from '../entities/Application';
import { District } from '../entities/District';
import { DistrictRule } from '../entities/DistrictRule';
import { Hostel } from '../entities/Hostel';
import { HostelDistrictQuota } from '../entities/HostelDistrictQuota';
import { MeritResult } from '../entities/MeritResult';
import { Resident } from '../entities/Resident';
import { Student } from '../entities/Student';
import { EligibilityService } from '../services/eligibility.service';

interface MatchedDistrictRule {
  ruleId: number;
  scope: 'Global' | 'Hostel';
  effect: 'Allow' | 'Block';
}

function findMatchingDistrictRule(
  districtId: number | null,
  hostelId: number,
  activeRules: DistrictRule[]
): MatchedDistrictRule | null {
  if (districtId !== null) {
    const r1 = activeRules.find(
      (r) => r.scope === 'Hostel' && r.hostelId === hostelId && r.districtId === districtId
    );
    if (r1) return { ruleId: r1.ruleId, scope: r1.scope, effect: r1.effect };
  }
  const r2 = activeRules.find(
    (r) => r.scope === 'Hostel' && r.hostelId === hostelId && r.districtId === null
  );
  if (r2) return { ruleId: r2.ruleId, scope: r2.scope, effect: r2.effect };

  if (districtId !== null) {
    const r3 = activeRules.find((r) => r.scope === 'Global' && r.districtId === districtId);
    if (r3) return { ruleId: r3.ruleId, scope: r3.scope, effect: r3.effect };
  }
  const r4 = activeRules.find((r) => r.scope === 'Global' && r.districtId === null);
  if (r4) return { ruleId: r4.ruleId, scope: r4.scope, effect: r4.effect };

  return null;
}

async function getStudentDependentCounts(studentId: number, userId: number) {
  const [resRows, allocRows, appRows, prefRows, histRows, meritRows, challanRows, subRows, notifRows] =
    await Promise.all([
      AppDataSource.query(
        `SELECT COUNT(*) AS c FROM Residents r INNER JOIN Allocations a ON a.AllocationId = r.AllocationId WHERE a.StudentId = ?`,
        [studentId]
      ),
      AppDataSource.query(`SELECT COUNT(*) AS c FROM Allocations WHERE StudentId = ?`, [studentId]),
      AppDataSource.query(`SELECT COUNT(*) AS c FROM Applications WHERE StudentId = ?`, [studentId]),
      AppDataSource.query(
        `SELECT COUNT(*) AS c FROM ApplicationHostelPreferences p INNER JOIN Applications a ON a.ApplicationId = p.ApplicationId WHERE a.StudentId = ?`,
        [studentId]
      ),
      AppDataSource.query(
        `SELECT COUNT(*) AS c FROM ApplicationStatusHistory h INNER JOIN Applications a ON a.ApplicationId = h.ApplicationId WHERE a.StudentId = ?`,
        [studentId]
      ),
      AppDataSource.query(
        `SELECT COUNT(*) AS c FROM merit_results m INNER JOIN Applications a ON a.ApplicationId = m.ApplicationId WHERE a.StudentId = ?`,
        [studentId]
      ),
      AppDataSource.query(`SELECT COUNT(*) AS c FROM Challans WHERE StudentId = ?`, [studentId]),
      AppDataSource.query(
        `SELECT COUNT(*) AS c FROM payment_submissions ps INNER JOIN Challans c ON c.ChallanId = ps.ChallanId WHERE c.StudentId = ?`,
        [studentId]
      ),
      AppDataSource.query(`SELECT COUNT(*) AS c FROM Notifications WHERE UserId = ?`, [userId]),
    ]);

  return {
    residents: Number(resRows[0]?.c || 0),
    allocations: Number(allocRows[0]?.c || 0),
    applications: Number(appRows[0]?.c || 0),
    preferences: Number(prefRows[0]?.c || 0),
    statusHistory: Number(histRows[0]?.c || 0),
    meritResults: Number(meritRows[0]?.c || 0),
    challans: Number(challanRows[0]?.c || 0),
    paymentSubmissions: Number(subRows[0]?.c || 0),
    notifications: Number(notifRows[0]?.c || 0),
  };
}

async function main() {
  const applyMode = process.argv.includes('--apply');
  console.log(`=== BLOCKED-DISTRICT CLEANUP (${applyMode ? 'APPLY MODE' : 'DRY RUN MODE'}) ===`);

  await AppDataSource.initialize();
  await ensureSchema();

  const activeYear = await AppDataSource.getRepository(AcademicYear).findOne({ where: { isActive: true } });
  const academicYear = activeYear?.label || '2025-2026';

  const ruleRepo = AppDataSource.getRepository(DistrictRule);
  let activeBlockRules = await ruleRepo.find({ where: { isActive: true, effect: 'Block' } });

  if (activeBlockRules.length === 0) {
    const hyd = await AppDataSource.getRepository(District)
      .createQueryBuilder('d')
      .where('LOWER(TRIM(d.name)) = :n', { n: 'hyderabad' })
      .getOne();
    if (!hyd) {
      throw new Error('No active Block district rule found and Hyderabad district does not exist in Districts table.');
    }
    const created = await ruleRepo.save(
      ruleRepo.create({
        scope: 'Global',
        hostelId: null,
        districtId: hyd.districtId,
        effect: 'Block',
        note: 'Auto-created default Block Hyderabad rule during cleanup',
        isActive: true,
        createdBy: null,
      })
    );
    console.log(`[NOTICE] No active Block district rule existed. Created Global rule "Block Hyderabad" (RuleId=${created.ruleId}).`);
  }

  const allActiveRules = await ruleRepo.find({ where: { isActive: true } });
  console.log(`Loaded ${allActiveRules.length} active district rule(s).`);

  // 1. Check all Residents
  const residents = await AppDataSource.getRepository(Resident).find({
    relations: [
      'allocation',
      'allocation.student',
      'allocation.student.user',
      'allocation.student.district',
      'allocation.bed',
      'allocation.bed.room',
      'allocation.bed.room.floor',
      'allocation.bed.room.floor.block',
      'allocation.bed.room.floor.block.hostel',
    ],
  });

  const matchedStudentIds = new Set<number>();
  const residentMatches: Array<any> = [];

  for (const res of residents) {
    const alloc = res.allocation;
    const st = alloc?.student;
    const hostel = alloc?.bed?.room?.floor?.block?.hostel;
    if (!st || !hostel) continue;

    const resolvedDist = await EligibilityService.resolveStudentDistrict(st);
    const distId = resolvedDist?.districtId ?? st.districtId ?? null;
    const distName = resolvedDist?.districtName ?? st.district?.name ?? 'Unknown';

    const matchedRule = findMatchingDistrictRule(distId, hostel.hostelId, allActiveRules);
    if (matchedRule && matchedRule.effect === 'Block') {
      matchedStudentIds.add(st.studentId);
      const counts = await getStudentDependentCounts(st.studentId, st.userId);
      residentMatches.push({
        type: 'Resident',
        residentId: res.residentId,
        studentId: st.studentId,
        studentName: `${st.user?.firstName || ''} ${st.user?.lastName || ''}`.trim() || st.registrationNumber,
        cnic: st.cnic,
        district: distName,
        hostel: hostel.name,
        status: res.isCurrentResident ? 'Current Resident' : 'Past Resident',
        rule: `${matchedRule.scope} Rule #${matchedRule.ruleId}`,
        dependentCounts: counts,
      });
    }
  }

  // 2. Check all Applications (any status)
  const applications = await AppDataSource.getRepository(Application).find({
    relations: [
      'student',
      'student.user',
      'student.district',
      'preferences',
      'preferences.hostel',
    ],
  });

  const applicationMatches: Array<any> = [];
  for (const app of applications) {
    const st = app.student;
    if (!st) continue;
    const resolvedDist = await EligibilityService.resolveStudentDistrict(st);
    const distId = resolvedDist?.districtId ?? st.districtId ?? null;
    const distName = resolvedDist?.districtName ?? st.district?.name ?? 'Unknown';

    const prefs = app.preferences || [];
    for (const pref of prefs) {
      const hostel: Hostel | undefined = pref.hostel;
      if (!hostel) continue;
      const matchedRule = findMatchingDistrictRule(distId, hostel.hostelId, allActiveRules);
      if (matchedRule && matchedRule.effect === 'Block') {
        matchedStudentIds.add(st.studentId);
        const counts = await getStudentDependentCounts(st.studentId, st.userId);
        applicationMatches.push({
          type: 'Application',
          applicationId: app.applicationId,
          studentId: st.studentId,
          studentName: `${st.user?.firstName || ''} ${st.user?.lastName || ''}`.trim() || st.registrationNumber,
          cnic: st.cnic,
          district: distName,
          hostel: hostel.name,
          status: app.status,
          rule: `${matchedRule.scope} Rule #${matchedRule.ruleId}`,
          dependentCounts: counts,
        });
        break; // one row per blocked application
      }
    }
  }

  console.log(`\nMatched Residents (${residentMatches.length}):`);
  if (residentMatches.length === 0) {
    console.log('  (none)');
  } else {
    for (const m of residentMatches) {
      console.log(
        `  - [Resident #${m.residentId}] ${m.studentName} | CNIC: ${m.cnic} | District: ${m.district} | Hostel: ${m.hostel} | Status: ${m.status} | Matched: ${m.rule} | Deps: ${JSON.stringify(m.dependentCounts)}`
      );
    }
  }

  console.log(`\nMatched Applications (${applicationMatches.length}):`);
  if (applicationMatches.length === 0) {
    console.log('  (none)');
  } else {
    for (const m of applicationMatches) {
      console.log(
        `  - [App #${m.applicationId}] ${m.studentName} | CNIC: ${m.cnic} | District: ${m.district} | Hostel: ${m.hostel} | Status: ${m.status} | Matched: ${m.rule} | Deps: ${JSON.stringify(m.dependentCounts)}`
      );
    }
  }

  console.log(`\nTotal unique district-blocked students to clean: ${matchedStudentIds.size}`);

  if (!applyMode) {
    console.log('\nDRY RUN COMPLETE. Re-run with --apply to execute cleanup.');
    await AppDataSource.destroy();
    return;
  }

  // APPLY MODE
  const beforeCounts = {
    residents: (await AppDataSource.query(`SELECT COUNT(*) AS c FROM Residents`))[0].c,
    allocations: (await AppDataSource.query(`SELECT COUNT(*) AS c FROM Allocations`))[0].c,
    applications: (await AppDataSource.query(`SELECT COUNT(*) AS c FROM Applications`))[0].c,
    challans: (await AppDataSource.query(`SELECT COUNT(*) AS c FROM Challans`))[0].c,
    paymentSubmissions: (await AppDataSource.query(`SELECT COUNT(*) AS c FROM payment_submissions`))[0].c,
    meritResults: (await AppDataSource.query(`SELECT COUNT(*) AS c FROM merit_results WHERE AcademicYear = ?`, [academicYear]))[0].c,
    quotas: (await AppDataSource.query(`SELECT COUNT(*) AS c FROM hostel_district_quotas WHERE AcademicYear = ?`, [academicYear]))[0].c,
  };

  const slipPathsToDelete: string[] = [];

  await AppDataSource.transaction(async (manager) => {
    const sIds = Array.from(matchedStudentIds);
    if (sIds.length > 0) {
      // Collect slip files on disk
      const slips: Array<{ StudentId: number; StoredName: string }> = await manager.query(
        `SELECT c.StudentId, ps.StoredName FROM payment_submissions ps INNER JOIN Challans c ON c.ChallanId = ps.ChallanId WHERE c.StudentId IN (?)`,
        [sIds]
      );
      for (const s of slips) {
        if (s.StoredName) {
          slipPathsToDelete.push(
            path.resolve(__dirname, '..', '..', 'uploads', 'payment-slips', String(s.StudentId), s.StoredName)
          );
        }
      }

      // Free beds held by matched students
      await manager.query(
        `UPDATE Beds b INNER JOIN Allocations a ON a.BedId = b.BedId SET b.Status = 'Available' WHERE a.StudentId IN (?)`,
        [sIds]
      );

      // Delete Residents -> RoomChangeRequests/Complaints referencing ResidentId if any -> Allocations
      const resIdRows: Array<{ ResidentId: number }> = await manager.query(
        `SELECT r.ResidentId FROM Residents r INNER JOIN Allocations a ON a.AllocationId = r.AllocationId WHERE a.StudentId IN (?)`,
        [sIds]
      );
      if (resIdRows.length > 0) {
        const rIds = resIdRows.map((r) => r.ResidentId);
        await manager.query(`DELETE FROM RoomChangeRequests WHERE ResidentId IN (?)`, [rIds]).catch(() => {});
        await manager.query(`DELETE FROM Complaints WHERE ResidentId IN (?)`, [rIds]).catch(() => {});
        await manager.query(`DELETE FROM Residents WHERE ResidentId IN (?)`, [rIds]);
      }

      // Delete payment_submissions, Challans, ProcessingFees
      await manager.query(
        `DELETE ps FROM payment_submissions ps INNER JOIN Challans c ON c.ChallanId = ps.ChallanId WHERE c.StudentId IN (?)`,
        [sIds]
      );
      await manager.query(`DELETE FROM Challans WHERE StudentId IN (?)`, [sIds]);

      // Delete Allocations
      await manager.query(`DELETE FROM Allocations WHERE StudentId IN (?)`, [sIds]);

      // Delete Applications & dependent rows
      const appIdRows: Array<{ ApplicationId: number }> = await manager.query(
        `SELECT ApplicationId FROM Applications WHERE StudentId IN (?)`,
        [sIds]
      );
      if (appIdRows.length > 0) {
        const aIds = appIdRows.map((a) => a.ApplicationId);
        await manager.query(`DELETE FROM ProcessingFees WHERE ApplicationId IN (?)`, [aIds]).catch(() => {});
        await manager.query(`DELETE FROM merit_results WHERE ApplicationId IN (?)`, [aIds]);
        await manager.query(`DELETE FROM ApplicationStatusHistory WHERE ApplicationId IN (?)`, [aIds]);
        await manager.query(`DELETE FROM ApplicationHostelPreferences WHERE ApplicationId IN (?)`, [aIds]);
        await manager.query(`DELETE FROM Applications WHERE ApplicationId IN (?)`, [aIds]);
      }

      // Delete related Notifications for these students' UserIds
      const uIdRows: Array<{ UserId: number }> = await manager.query(
        `SELECT UserId FROM Students WHERE StudentId IN (?)`,
        [sIds]
      );
      if (uIdRows.length > 0) {
        const uIds = uIdRows.map((u) => u.UserId);
        await manager.query(`DELETE FROM Notifications WHERE UserId IN (?)`, [uIds]);
      }
    }

    // Reset current academic year merit_results, hostel_district_quotas, hostel_distribution_runs, and Provisional allocations
    const provAllocs: Array<{ AllocationId: number; ApplicationId: number; BedId: number }> = await manager.query(
      `SELECT a.AllocationId, a.ApplicationId, a.BedId FROM Allocations a
       INNER JOIN Applications app ON app.ApplicationId = a.ApplicationId
       WHERE app.AcademicYear = ? AND a.Status = 'Provisional'`,
      [academicYear]
    );
    if (provAllocs.length > 0) {
      const provBedIds = provAllocs.map((p) => p.BedId);
      const provAllocIds = provAllocs.map((p) => p.AllocationId);
      const provAppIds = provAllocs.map((p) => p.ApplicationId);
      await manager.query(`UPDATE Beds SET Status = 'Available' WHERE BedId IN (?)`, [provBedIds]);
      await manager.query(`DELETE FROM Allocations WHERE AllocationId IN (?)`, [provAllocIds]);
      await manager.query(
        `UPDATE Applications SET Status = 'UnderProcess' WHERE ApplicationId IN (?) AND Status IN ('RoomAllocatedFeePending', 'FinalFeeVerificationPending')`,
        [provAppIds]
      );
    }

    await manager.getRepository(MeritResult).delete({ academicYear });
    await manager.getRepository(HostelDistrictQuota).delete({ academicYear });
    await manager.query(`DELETE FROM hostel_distribution_runs WHERE AcademicYear = ?`, [academicYear]);
  });

  // Delete slip files on disk after commit
  let deletedSlips = 0;
  for (const fp of slipPathsToDelete) {
    if (fs.existsSync(fp)) {
      fs.unlinkSync(fp);
      deletedSlips++;
    }
  }

  const afterCounts = {
    residents: (await AppDataSource.query(`SELECT COUNT(*) AS c FROM Residents`))[0].c,
    allocations: (await AppDataSource.query(`SELECT COUNT(*) AS c FROM Allocations`))[0].c,
    applications: (await AppDataSource.query(`SELECT COUNT(*) AS c FROM Applications`))[0].c,
    challans: (await AppDataSource.query(`SELECT COUNT(*) AS c FROM Challans`))[0].c,
    paymentSubmissions: (await AppDataSource.query(`SELECT COUNT(*) AS c FROM payment_submissions`))[0].c,
    meritResults: (await AppDataSource.query(`SELECT COUNT(*) AS c FROM merit_results WHERE AcademicYear = ?`, [academicYear]))[0].c,
    quotas: (await AppDataSource.query(`SELECT COUNT(*) AS c FROM hostel_district_quotas WHERE AcademicYear = ?`, [academicYear]))[0].c,
  };

  console.log('\nBefore counts:', beforeCounts);
  console.log('After counts:', afterCounts);
  console.log(`Deleted ${deletedSlips} slip file(s) from disk.`);

  // Orphan & consistency checks
  const orphanResidents = await AppDataSource.query(
    `SELECT COUNT(*) AS c FROM Residents r LEFT JOIN Allocations a ON a.AllocationId = r.AllocationId WHERE a.AllocationId IS NULL`
  );
  const orphanAllocations = await AppDataSource.query(
    `SELECT COUNT(*) AS c FROM Allocations a LEFT JOIN Applications app ON app.ApplicationId = a.ApplicationId LEFT JOIN Students s ON s.StudentId = a.StudentId WHERE app.ApplicationId IS NULL OR s.StudentId IS NULL`
  );
  const badOccupiedBeds = await AppDataSource.query(
    `SELECT COUNT(*) AS c FROM Beds b LEFT JOIN Allocations a ON a.BedId = b.BedId AND a.IsActive = 1 AND a.IsDeleted = 0 WHERE b.Status = 'Occupied' AND a.AllocationId IS NULL`
  );
  const orphanSubmissions = await AppDataSource.query(
    `SELECT COUNT(*) AS c FROM payment_submissions ps LEFT JOIN Challans c ON c.ChallanId = ps.ChallanId WHERE c.ChallanId IS NULL`
  );

  console.log('\nOrphan & integrity checks:', {
    orphanResidents: Number(orphanResidents[0].c),
    orphanAllocations: Number(orphanAllocations[0].c),
    occupiedBedsWithoutActiveAlloc: Number(badOccupiedBeds[0].c),
    orphanSubmissions: Number(orphanSubmissions[0].c),
  });

  await AppDataSource.destroy();
}

main().catch((err) => {
  console.error('Cleanup failed:', err);
  process.exit(1);
});
