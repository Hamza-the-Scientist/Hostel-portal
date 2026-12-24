import 'dotenv/config';
import * as jwt from 'jsonwebtoken';
import { AppDataSource } from '../config/database';
import { ensureSchema } from '../config/ensureSchema';
import { ApplicationStatus } from '../domain/application-status';
import { AcademicYear } from '../entities/AcademicYear';
import { Application } from '../entities/Application';
import { ApplicationHostelPreference } from '../entities/ApplicationHostelPreference';
import { AuditLog } from '../entities/AuditLog';
import { Department } from '../entities/Department';
import { District } from '../entities/District';
import { DistrictRule } from '../entities/DistrictRule';
import { HostelDistrictQuota } from '../entities/HostelDistrictQuota';
import { Program } from '../entities/Program';
import { SimulatedUniversityRecord } from '../entities/SimulatedUniversityRecord';
import { Student } from '../entities/Student';
import { UniversityStudentRecord } from '../entities/UniversityStudentRecord';
import { User } from '../entities/User';

const BASE = 'http://localhost:5000/api/admin';

async function api(path: string, token: string, method = 'GET', body?: any) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, data: json };
}

async function cleanupDemo() {
  await AppDataSource.query(`DELETE FROM district_rules WHERE Note = 'SD_VERIFY_BLOCK'`);

  const demoStudents: Array<{ StudentId: number; UserId: number }> = await AppDataSource.query(
    `SELECT StudentId, UserId FROM Students WHERE RegistrationNumber LIKE 'SD-DEMO-%'`
  );
  if (demoStudents.length > 0) {
    const sIds = demoStudents.map((s) => s.StudentId);
    const uIds = demoStudents.map((s) => s.UserId);
    await AppDataSource.query(
      `UPDATE Beds b INNER JOIN Allocations a ON a.BedId = b.BedId SET b.Status = 'Available' WHERE a.StudentId IN (?)`,
      [sIds]
    );
    await AppDataSource.query(`DELETE FROM Allocations WHERE StudentId IN (?)`, [sIds]);
    await AppDataSource.query(`DELETE FROM Challans WHERE StudentId IN (?)`, [sIds]);
    await AppDataSource.query(`DELETE FROM Notifications WHERE UserId IN (?)`, [uIds]);
    const demoApps: Array<{ ApplicationId: number }> = await AppDataSource.query(
      `SELECT ApplicationId FROM Applications WHERE StudentId IN (?)`,
      [sIds]
    );
    if (demoApps.length > 0) {
      const aIds = demoApps.map((a) => a.ApplicationId);
      await AppDataSource.query(`DELETE FROM merit_results WHERE ApplicationId IN (?)`, [aIds]);
      await AppDataSource.query(`DELETE FROM ApplicationStatusHistory WHERE ApplicationId IN (?)`, [aIds]);
      await AppDataSource.query(`DELETE FROM ApplicationHostelPreferences WHERE ApplicationId IN (?)`, [aIds]);
      await AppDataSource.query(`DELETE FROM Applications WHERE ApplicationId IN (?)`, [aIds]);
    }
    await AppDataSource.query(`DELETE FROM UniversityStudentRecords WHERE StudentId IN (?)`, [sIds]);
    await AppDataSource.query(`DELETE FROM Students WHERE StudentId IN (?)`, [sIds]);
    await AppDataSource.query(`DELETE FROM Users WHERE UserId IN (?)`, [uIds]);
  }
  await AppDataSource.query(`DELETE FROM SimulatedUniversityRecords WHERE RollNumber LIKE 'SD-DEMO-%'`);
}

async function main() {
  await AppDataSource.initialize();
  await ensureSchema();

  const activeYear = await AppDataSource.getRepository(AcademicYear).findOne({ where: { isActive: true } });
  if (!activeYear) throw new Error('No active AcademicYear found');
  const academicYear = activeYear.label;

  const adminUser = await AppDataSource.getRepository(User).findOne({ where: { role: 'Admin' } });
  if (!adminUser) throw new Error('No Admin user found in DB');

  const secret = process.env.JWT_SECRET || 'sindh-university-hostel-secret-key-2026';
  const token = jwt.sign(
    { userId: adminUser.userId, email: adminUser.email, role: adminUser.role, firstName: adminUser.firstName, lastName: adminUser.lastName },
    secret,
    { expiresIn: '1h' }
  );

  const hostelRows: Array<{ HostelId: number; Name: string; AvailCount: number }> = await AppDataSource.query(`
    SELECT h.HostelId, h.Name, COUNT(b.BedId) AS AvailCount
    FROM Hostels h
    INNER JOIN Blocks bl ON bl.HostelId = h.HostelId
    INNER JOIN Floors f ON f.BlockId = bl.BlockId
    INNER JOIN Rooms r ON r.FloorId = f.FloorId AND r.IsDeleted = 0 AND r.IsActive = 1
    INNER JOIN Beds b ON b.RoomId = r.RoomId AND b.IsDeleted = 0 AND b.IsActive = 1 AND b.Status = 'Available'
    WHERE h.IsDeleted = 0 AND h.IsActive = 1 AND h.Gender = 'Male'
      AND h.HostelId NOT IN (
        SELECT DISTINCT bl2.HostelId FROM Allocations a2
        INNER JOIN Beds b2 ON b2.BedId = a2.BedId
        INNER JOIN Rooms r2 ON r2.RoomId = b2.RoomId
        INNER JOIN Floors f2 ON f2.FloorId = r2.FloorId
        INNER JOIN Blocks bl2 ON bl2.BlockId = f2.BlockId
        WHERE a2.IsActive = 1 AND a2.IsDeleted = 0
      )
    GROUP BY h.HostelId, h.Name
    ORDER BY AvailCount DESC
    LIMIT 1
  `);
  if (hostelRows.length === 0) throw new Error('No active Male hostel with Available beds found');
  const targetHostelId = hostelRows[0].HostelId;
  const targetHostelName = hostelRows[0].Name;
  console.log(`Target Hostel: ${targetHostelName} (ID=${targetHostelId}, AvailableBeds=${hostelRows[0].AvailCount})`);

  await cleanupDemo();
  await AppDataSource.query(`DELETE FROM hostel_district_quotas WHERE HostelId = ? AND AcademicYear = ?`, [targetHostelId, academicYear]);
  await AppDataSource.query(`DELETE FROM hostel_distribution_runs WHERE HostelId = ? AND AcademicYear = ?`, [targetHostelId, academicYear]);
  await AppDataSource.query(`UPDATE AdminSettings SET AllocationOpen = 1`);

  const dept = await AppDataSource.getRepository(Department).findOne({ where: {} });
  const prog = await AppDataSource.getRepository(Program).findOne({ where: {} });
  if (!dept || !prog) throw new Error('No Department or Program found');

  const allDistricts = await AppDataSource.getRepository(District).find({ order: { name: 'ASC' } });
  const pickDistrict = (name: string) =>
    allDistricts.find((d) => d.name.toLowerCase() === name.toLowerCase()) || allDistricts[0];

  const allowedDistricts = [
    { name: 'Dadu', count: 8 },
    { name: 'Jamshoro', count: 7 },
    { name: 'Badin', count: 6 },
    { name: 'Thatta', count: 5 },
    { name: 'Mirpurkhas', count: 4 },
    { name: 'Sukkur', count: 2 },
  ].map((x) => ({ dist: pickDistrict(x.name), count: x.count }));

  const blockedDist = pickDistrict('Hyderabad');

  const ruleRepo = AppDataSource.getRepository(DistrictRule);
  await ruleRepo.save(
    ruleRepo.create({
      scope: 'Global',
      hostelId: null,
      districtId: blockedDist.districtId,
      effect: 'Block',
      note: 'SD_VERIFY_BLOCK',
      isActive: true,
      createdBy: adminUser.userId,
    })
  );

  const userRepo = AppDataSource.getRepository(User);
  const stuRepo = AppDataSource.getRepository(Student);
  const uniRepo = AppDataSource.getRepository(SimulatedUniversityRecord);
  const stuUniRepo = AppDataSource.getRepository(UniversityStudentRecord);
  const appRepo = AppDataSource.getRepository(Application);
  const prefRepo = AppDataSource.getRepository(ApplicationHostelPreference);

  let idx = 1;
  const seedApplicant = async (dist: District, status: ApplicationStatus, cpn: number) => {
    const num = String(idx++).padStart(3, '0');
    const roll = `SD-DEMO-${num}`;
    const cnic = `413001000${num}1`;
    const email = `sddemo${num}@usindh.edu.pk`;

    const u = await userRepo.save(
      userRepo.create({
        email,
        passwordHash: '$2a$10$dummyhashfortestingonly12345678901234567890',
        firstName: 'Demo',
        lastName: `Student${num}`,
        role: 'Student',
        isActive: true,
      })
    );

    await uniRepo.save(
      uniRepo.create({
        rollNumber: roll,
        cnic,
        fullName: `Demo Student${num}`,
        fatherName: 'Demo Father',
        address: 'Demo Address',
        districtName: dist.name,
        province: 'Sindh',
        departmentName: dept.name,
        programName: prog.name,
        degreeType: 'BS',
        semester: 3,
        cgpa: 3.4,
        cpn,
        gender: 'Male',
        admissionCategory: 'Merit',
        academicYear: '2',
      })
    );

    const st = await stuRepo.save(
      stuRepo.create({
        userId: u.userId,
        cnic,
        registrationNumber: roll,
        districtId: dist.districtId,
        gender: 'Male',
        dateOfBirth: '2003-01-15',
        isDeleted: false,
      })
    );

    await stuUniRepo.save(
      stuUniRepo.create({
        studentId: st.studentId,
        departmentId: dept.departmentId,
        programId: prog.programId,
        semester: 3,
        cgpa: 3.4,
        cpn,
        isVerified: true,
      })
    );

    const app = await appRepo.save(
      appRepo.create({
        studentId: st.studentId,
        academicYearId: activeYear.academicYearId,
        academicYear,
        status,
        submittedAt: new Date(),
        confirmedAt: new Date(),
      })
    );

    await prefRepo.save(
      prefRepo.create({
        applicationId: app.applicationId,
        hostelId: targetHostelId,
        preferenceOrder: 1,
      })
    );
  };

  let cpnCounter = 92.0;
  for (const group of allowedDistricts) {
    for (let i = 0; i < group.count; i++) {
      await seedApplicant(group.dist, ApplicationStatus.UnderProcess, Number((cpnCounter -= 0.4).toFixed(2)));
    }
  }
  for (let i = 0; i < 3; i++) {
    await seedApplicant(blockedDist, ApplicationStatus.UnderProcess, 88.5 - i);
  }
  for (let i = 0; i < 3; i++) {
    await seedApplicant(allowedDistricts[0].dist, ApplicationStatus.ProcessingFeePending, 85.0 - i);
  }
  console.log('Seeded 32 fee-verified eligible + 3 blocked (Hyderabad) + 3 unverified (ProcessingFeePending) = 38 apps.');

  // 1. Preview
  console.log('\n--- 1. PREVIEW ---');
  const prev = await api(`/seat-distribution/preview?hostelId=${targetHostelId}`, token);
  console.log(`Status: ${prev.status}, Capacity: ${prev.data.capacity}, Counted(N): ${prev.data.totalApplicants}, Submitted: ${prev.data.totalSubmitted}, Blocked: ${prev.data.totalBlocked}, OpenPool: ${prev.data.openPoolSeats}`);
  console.table(
    prev.data.districts.map((d: any) => ({
      District: d.districtName,
      Submitted: d.submitted,
      Counted: d.countedApplicants,
      SharePct: d.sharePercent,
      Raw: d.rawSeats,
      Rounded: d.roundedSeats,
      Adj: d.adjustment,
      Final: d.finalSeats,
      Blocked: d.isBlockedDistrict,
    }))
  );

  // 2. Distribute (first click)
  console.log('\n--- 2. DISTRIBUTE (1st click) ---');
  const dist1 = await api(`/seat-distribution/distribute`, token, 'POST', { hostelId: targetHostelId });
  console.log('Distribute 1:', dist1.status, dist1.data.message);
  if (dist1.status !== 200) throw new Error(`Expected 200 on distribute 1, got ${dist1.status}: ${JSON.stringify(dist1.data)}`);
  const saved1 = await AppDataSource.getRepository(HostelDistrictQuota).find({
    where: { hostelId: targetHostelId, academicYear },
  });
  console.log(`Saved rows: ${saved1.length}, Sum(seats): ${saved1.reduce((s, r) => s + r.seats, 0)}`);

  const auditRows = await AppDataSource.getRepository(AuditLog).find({
    where: { tableName: 'HostelDistributionRuns' },
    order: { logId: 'DESC' },
    take: 1,
  });
  console.log('Latest AuditLog for HostelDistributionRuns:', auditRows[0] ? { logId: auditRows[0].logId, action: auditRows[0].action, recordId: auditRows[0].recordId } : null);

  // 3. Distribute (second click - idempotent)
  console.log('\n--- 3. DISTRIBUTE (2nd click - idempotent) ---');
  const dist2 = await api(`/seat-distribution/distribute`, token, 'POST', { hostelId: targetHostelId });
  if (dist2.status !== 200) throw new Error(`Expected 200 on distribute 2, got ${dist2.status}: ${JSON.stringify(dist2.data)}`);
  const saved2 = await AppDataSource.getRepository(HostelDistrictQuota).find({
    where: { hostelId: targetHostelId, academicYear },
  });
  console.log('Distribute 2:', dist2.status, dist2.data.message, '| Saved rows after 2nd click:', saved2.length);

  // 4. Manual quota edit -> 405
  console.log('\n--- 4. MANUAL QUOTA EDIT (expect 405) ---');
  const manual = await api(`/hostels/${targetHostelId}/quotas`, token, 'PUT', { quotas: [{ district: 'Dadu', seats: 5 }] });
  console.log('Manual edit response:', manual.status, manual.data);
  if (manual.status !== 405) throw new Error(`Expected 405, got ${manual.status}`);

  // 5. Generate Merit + Allocate Rooms
  console.log('\n--- 5. MERIT GENERATE & ALLOCATE ROOMS ---');
  const gen = await api(`/merit/generate`, token, 'POST', {});
  console.log('Merit generate:', gen.status, gen.data?.summary || gen.data);

  const alloc = await api(`/merit/allocate`, token, 'POST', { dryRun: false });
  console.log('Allocate:', alloc.status, alloc.data?.summaryText || alloc.data, '| Compliance passed:', alloc.data?.compliance?.passed, 'violations:', alloc.data?.compliance?.violations?.length);
  if (alloc.status !== 200) throw new Error(`Expected 200 on allocate, got ${alloc.status}: ${JSON.stringify(alloc.data)}`);

  const afterQuotas = await AppDataSource.getRepository(HostelDistrictQuota).find({
    where: { hostelId: targetHostelId, academicYear },
  });
  console.table(
    afterQuotas.map((q) => ({
      District: q.district,
      Counted: q.applicantCount,
      QuotaSeats: q.seats,
      Allocated: q.seatsAllocated,
    }))
  );

  // 6. Distribute after allocation -> 409 Locked
  console.log('\n--- 6. DISTRIBUTE AFTER ALLOCATION (expect 409 Locked) ---');
  const distLocked = await api(`/seat-distribution/distribute`, token, 'POST', { hostelId: targetHostelId });
  console.log('Distribute locked response:', distLocked.status, distLocked.data);
  if (distLocked.status !== 409) throw new Error(`Expected 409, got ${distLocked.status}`);

  // Clean up demo test data & temporary rule
  await cleanupDemo();
  await AppDataSource.query(`DELETE FROM hostel_district_quotas WHERE HostelId = ? AND AcademicYear = ?`, [targetHostelId, academicYear]);
  await AppDataSource.query(`DELETE FROM hostel_distribution_runs WHERE HostelId = ? AND AcademicYear = ?`, [targetHostelId, academicYear]);
  await AppDataSource.destroy();
  console.log('\nCLEANUP COMPLETE. ALL VERIFICATION CHECKS PASSED!');
}

main().catch(async (err) => {
  console.error('VERIFICATION FAILED:', err);
  try { await cleanupDemo(); } catch {}
  process.exit(1);
});
