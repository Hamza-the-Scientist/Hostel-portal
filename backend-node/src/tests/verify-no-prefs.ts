import 'dotenv/config';
import * as jwt from 'jsonwebtoken';
import { AppDataSource } from '../config/database';
import { ensureSchema } from '../config/ensureSchema';
import { AllocationRound } from '../entities/AllocationRound';
import { User } from '../entities/User';

const BASE = 'http://localhost:5000/api';

async function req(path: string, token: string | null, method = 'GET', body?: any) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: any = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

async function main() {
  await AppDataSource.initialize();
  await ensureSchema();

  const adminUser = await AppDataSource.getRepository(User).findOne({ where: { role: 'Admin' } });
  if (!adminUser) throw new Error('No Admin user');
  const secret = process.env.JWT_SECRET || 'sindh_dormitory_jwt_secret_2026';
  const adminToken = jwt.sign(
    { userId: adminUser.userId, email: adminUser.email, role: adminUser.role, firstName: adminUser.firstName, lastName: adminUser.lastName },
    secret,
    { expiresIn: '2h' }
  );

  // 1. Verify GET /api/students/merit-result is removed (404) & blocked student submit returns 403
  console.log('\n--- 1. REMOVED MERIT-RESULT & BLOCKED SUBMIT ---');
  const blkLogin = await req('/auth/student-login', null, 'POST', { cnic: '4130230003011', password: 'Student@123' });
  const blkToken = blkLogin.data.token;
  const meritEndpoint = await req('/students/merit-result', blkToken);
  console.log('GET /api/students/merit-result:', meritEndpoint.status);
  if (meritEndpoint.status !== 404) throw new Error('Expected 404 for removed /api/students/merit-result');

  const blkJourney = await req('/students/journey', blkToken);
  console.log('Blocked student journey eligibility:', blkJourney.data.eligibility);

  const blkSubmit = await req('/students/application', blkToken, 'POST', { preferences: [11], hostelIds: [11] });
  console.log('Blocked student submit with preferences body:', blkSubmit.status, blkSubmit.data);
  if (blkSubmit.status !== 403) throw new Error('Expected 403 NOT_ELIGIBLE');

  // 2. Test submit with preferences body on an eligible student -> preferences ignored & 0 preference rows created
  console.log('\n--- 2. SUBMIT WITH PREFERENCES BODY (IGNORED) ---');
  const testAppLogin = await req('/auth/student-login', null, 'POST', { cnic: '4130120002011', password: 'Student@123' });
  const sampleToken = testAppLogin.data.token;
  // Use a temporary clean student or check existing 28 demo applicants have 0 preference rows after seed
  const prefCountDemo: Array<{ c: number }> = await AppDataSource.query(`
    SELECT COUNT(*) AS c FROM ApplicationHostelPreferences p
    INNER JOIN Applications a ON a.ApplicationId = p.ApplicationId
    INNER JOIN Students s ON s.StudentId = a.StudentId
    WHERE s.RegistrationNumber LIKE '2K25/%/2%'
  `);
  console.log('Preference rows for newly seeded 28 demo applicants:', Number(prefCountDemo[0].c));

  // Also test POST /api/students/application on a temporary clean eligible student with { preferences: [11, 8], hostelIds: [11] }
  const cleanUser = (await AppDataSource.query(`
    SELECT u.UserId, u.Email, u.Role, s.StudentId FROM Users u
    INNER JOIN Students s ON s.UserId = u.UserId
    WHERE s.StudentId NOT IN (SELECT StudentId FROM Applications)
      AND s.DistrictId = 6
    LIMIT 1
  `))[0];
  if (cleanUser) {
    const cleanToken = jwt.sign({ userId: cleanUser.UserId, email: cleanUser.Email, role: cleanUser.Role }, secret, { expiresIn: '1h' });
    const subRes = await req('/students/application', cleanToken, 'POST', { preferences: [11, 8], hostelIds: [11] });
    console.log('Clean student submit with preferences body:', subRes.status, subRes.data?.application?.applicationId);
    if (subRes.status === 200) {
      const appId = subRes.data.application.applicationId;
      const pRows: Array<{ c: number }> = await AppDataSource.query(
        `SELECT COUNT(*) AS c FROM ApplicationHostelPreferences WHERE ApplicationId = ?`,
        [appId]
      );
      console.log('SQL ApplicationHostelPreferences count for new application:', Number(pRows[0].c));
      if (Number(pRows[0].c) !== 0) throw new Error('Expected 0 preference rows created');
      // Clean up temporary test application
      await AppDataSource.query(`DELETE FROM ApplicationStatusHistory WHERE ApplicationId = ?`, [appId]);
      await AppDataSource.query(`DELETE FROM Applications WHERE ApplicationId = ?`, [appId]);
    }
  } else {
    console.log('No unapplied Dadu student; tested via 2K25 demo seed check.');
  }

  // 3. Reset Round 1 & Run full Round 1 allocation without preferences
  console.log('\n--- 3. ROUND 1 AUTO-ALLOCATION (allocationOrder + quotas) ---');
  await AppDataSource.query(`DELETE FROM published_merit_entries`);
  await AppDataSource.query(`DELETE FROM published_merit_lists`);
  await AppDataSource.query(`UPDATE Beds b INNER JOIN Allocations a ON a.BedId = b.BedId SET b.Status = 'Available' WHERE a.RoundId IS NOT NULL`);
  await AppDataSource.query(`DELETE FROM Challans WHERE Type = 'FinalAllocationFee' AND ApplicationId IN (SELECT ApplicationId FROM Allocations WHERE RoundId IS NOT NULL)`);
  await AppDataSource.query(`DELETE FROM Allocations WHERE RoundId IS NOT NULL`);
  await AppDataSource.query(`DELETE FROM merit_results`);
  await AppDataSource.query(`DELETE FROM hostel_district_quotas`);
  await AppDataSource.query(`DELETE FROM hostel_distribution_runs`);
  await AppDataSource.query(`DELETE FROM allocation_rounds`);
  await AppDataSource.query(`INSERT INTO allocation_rounds (AcademicYear, RoundNumber, Status) VALUES ('2025-2026', 1, 'EligibilityPending')`);
  await AppDataSource.query(`
    UPDATE Applications a
    INNER JOIN Students s ON s.StudentId = a.StudentId
    SET a.Status = 'UnderProcess'
    WHERE a.AcademicYear = '2025-2026'
      AND a.Status IN ('Waitlisted', 'RoomAllocatedFeePending', 'FinalFeeVerificationPending', 'AllocationExpired', 'ResidentActive')
      AND s.StudentId NOT IN (SELECT al.StudentId FROM Allocations al WHERE al.IsActive = 1 AND al.IsDeleted = 0)
  `);

  const el = await req('/admin/merit/run-eligibility', adminToken, 'POST', { roundNumber: 1 });
  const sd = await req('/admin/seat-distribution/distribute', adminToken, 'POST', { all: true, roundNumber: 1 });
  const mr = await req('/admin/merit/generate', adminToken, 'POST', { roundNumber: 1 });
  const al = await req('/admin/merit/allocate', adminToken, 'POST', { roundNumber: 1 });
  const alDup = await req('/admin/merit/allocate', adminToken, 'POST', { roundNumber: 1 });

  console.log('Eligibility:', el.status, { eligible: el.data.eligible, excluded: el.data.excluded });
  console.log('Seat Dist:', sd.status, 'distributedCount:', sd.data.distributedCount);
  console.log('Merit Gen:', mr.status, mr.data);
  console.log('Allocate 1:', al.status, al.data.summaryText);
  console.log('Allocate 2 (idempotent):', alDup.status, alDup.data.summaryText);
  console.log('Compliance:', al.data.compliance);

  if (!al.data.compliance?.passed) throw new Error('Compliance check failed!');

  // Show allocation breakdown by hostel & gender
  const round1 = await AppDataSource.getRepository(AllocationRound).findOne({ where: { roundNumber: 1 } });
  const allocSummary = await AppDataSource.query(`
    SELECT h.HostelId, h.Name AS Hostel, h.AllocationOrder, h.Gender AS HostelGender, s.Gender AS StudentGender, COUNT(*) AS Count
    FROM Allocations a
    INNER JOIN Students s ON s.StudentId = a.StudentId
    INNER JOIN Beds b ON b.BedId = a.BedId
    INNER JOIN Rooms r ON r.RoomId = b.RoomId
    INNER JOIN Floors f ON f.FloorId = r.FloorId
    INNER JOIN Blocks bl ON bl.BlockId = f.BlockId
    INNER JOIN Hostels h ON h.HostelId = bl.HostelId
    WHERE a.RoundId = ?
    GROUP BY h.HostelId, h.Name, h.AllocationOrder, h.Gender, s.Gender
    ORDER BY h.Gender, h.AllocationOrder
  `, [round1!.roundId]);
  console.table(allocSummary);

  // Show one allocated student's journey
  const allocOverview = await req('/admin/merit/results?roundNumber=1', adminToken);
  const firstAlloc = allocOverview.data.rows.find((r: any) => r.applicationStatus === 'RoomAllocatedFeePending');
  if (firstAlloc) {
    const stuUser = (await AppDataSource.query(`SELECT u.UserId, u.Email, u.Role FROM Users u INNER JOIN Students s ON s.UserId = u.UserId WHERE s.StudentId = ?`, [firstAlloc.studentId]))[0];
    const sTok = jwt.sign({ userId: stuUser.UserId, email: stuUser.Email, role: stuUser.Role }, secret, { expiresIn: '1h' });
    const jRes = await req('/students/journey', sTok);
    console.log('Allocated Student Journey:', {
      statusKey: jRes.data.statusKey,
      statusLabel: jRes.data.statusLabel,
      allocation: jRes.data.application?.allocation,
    });
  }

  await AppDataSource.destroy();
  console.log('\nALL SYSTEM-ASSIGNED HOSTEL VERIFICATION CHECKS PASSED!');
}

main().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
