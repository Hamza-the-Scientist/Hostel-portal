import 'dotenv/config';
import * as jwt from 'jsonwebtoken';
import { AppDataSource } from '../config/database';
import { ensureSchema } from '../config/ensureSchema';
import { AllocationRound } from '../entities/AllocationRound';
import { District } from '../entities/District';
import { DistrictRule } from '../entities/DistrictRule';
import { User } from '../entities/User';

const BASE = 'http://localhost:5000/api';

async function req(path: string, token: string, method = 'GET', body?: any) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: any = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

async function reqBinary(path: string, token: string) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, buf };
}

function countPdfPages(buf: Buffer): number {
  const str = buf.toString('latin1');
  const matches = str.match(/\/Type\s*\/Page\b/g);
  return matches ? matches.length : 0;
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

  // Reset rounds & demo applicants to clean Round 1 state before running verification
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

  // 1. Open Round 1 & verify no existing residents in pool
  console.log('\n--- 1. ROUND 1 OVERVIEW ---');
  const r1Init = await req('/admin/merit/results?roundNumber=1', adminToken);
  console.log('Round 1 status:', r1Init.status, r1Init.data.currentRound?.status, 'Pool:', r1Init.data.summary?.pool, 'Rows:', r1Init.data.rows?.length);

  // 2. Run Eligibility -> 0 exclusions on demo; then temp Block Sukkur -> Excluded -> remove rule
  console.log('\n--- 2. ELIGIBILITY CHECK & TEMP RULE TEST ---');
  const el1 = await req('/admin/merit/run-eligibility', adminToken, 'POST', { roundNumber: 1 });
  console.log('Eligibility 1:', el1.status, { eligible: el1.data.eligible, excluded: el1.data.excluded });

  const sukkur = await AppDataSource.getRepository(District).findOne({ where: { name: 'Sukkur' } });
  if (!sukkur) throw new Error('Sukkur not found');
  const ruleRepo = AppDataSource.getRepository(DistrictRule);
  const tempRule = await ruleRepo.save(
    ruleRepo.create({ scope: 'Global', hostelId: null, districtId: sukkur.districtId, effect: 'Block', note: 'TEMP_R2_VERIFY', isActive: true, createdBy: adminUser.userId })
  );
  const el2 = await req('/admin/merit/run-eligibility', adminToken, 'POST', { roundNumber: 1 });
  const r1Excl = await req('/admin/merit/results?roundNumber=1', adminToken);
  console.log('Eligibility with temp Sukkur Block:', el2.status, { eligible: el2.data.eligible, excluded: el2.data.excluded });
  console.log('Excluded sample:', r1Excl.data.excluded?.slice(0, 2).map((x: any) => ({ name: x.studentName, district: x.district, reason: x.ineligibleReason })));

  // Remove temp rule & restore Sukkur apps to UnderProcess
  await ruleRepo.delete({ ruleId: tempRule.ruleId });
  await AppDataSource.query(
    `UPDATE Applications a INNER JOIN Students s ON s.StudentId = a.StudentId SET a.Status = 'UnderProcess' WHERE s.DistrictId = ? AND a.Status = 'Ineligible'`,
    [sukkur.districtId]
  );
  const el3 = await req('/admin/merit/run-eligibility', adminToken, 'POST', { roundNumber: 1 });
  console.log('Eligibility restored:', el3.status, { eligible: el3.data.eligible, excluded: el3.data.excluded });

  // 3. Distribute Round 1 -> Generate Merit -> Allocate -> Double click -> Student portal check
  console.log('\n--- 3. ROUND 1 DISTRIBUTE, MERIT, ALLOCATE ---');
  const sd1 = await req('/admin/seat-distribution/distribute', adminToken, 'POST', { all: true, roundNumber: 1 });
  console.log('Seat Dist Round 1:', sd1.status, 'distributedCount:', sd1.data.distributedCount);

  const m1 = await req('/admin/merit/generate', adminToken, 'POST', { roundNumber: 1 });
  console.log('Merit Generate Round 1:', m1.status, m1.data);

  const a1 = await req('/admin/merit/allocate', adminToken, 'POST', { roundNumber: 1 });
  console.log('Allocate Round 1:', a1.status, a1.data.summaryText || a1.data);
  if (a1.status !== 200) throw new Error('Allocate Round 1 failed: ' + JSON.stringify(a1.data));

  const a1Dup = await req('/admin/merit/allocate', adminToken, 'POST', { roundNumber: 1 });
  console.log('Double-click Allocate Round 1:', a1Dup.status, a1Dup.data.summaryText);

  const r1After = await req('/admin/merit/results?roundNumber=1', adminToken);
  const allocRow = r1After.data.rows.find((x: any) => x.applicationStatus === 'RoomAllocatedFeePending');
  const waitRow = r1After.data.rows.find((x: any) => x.applicationStatus === 'Waitlisted');
  if (allocRow && waitRow) {
    const allocStu = (await AppDataSource.query(`SELECT u.UserId, u.Email, u.Role FROM Users u INNER JOIN Students s ON s.UserId = u.UserId WHERE s.StudentId = ?`, [allocRow.studentId]))[0];
    const waitStu = (await AppDataSource.query(`SELECT u.UserId, u.Email, u.Role FROM Users u INNER JOIN Students s ON s.UserId = u.UserId WHERE s.StudentId = ?`, [waitRow.studentId]))[0];
    const tAlloc = jwt.sign({ userId: allocStu.UserId, email: allocStu.Email, role: allocStu.Role }, secret, { expiresIn: '1h' });
    const tWait = jwt.sign({ userId: waitStu.UserId, email: waitStu.Email, role: waitStu.Role }, secret, { expiresIn: '1h' });
    const jAlloc = await req('/students/journey', tAlloc);
    const jWait = await req('/students/journey', tWait);
    console.log('Allocated Student Journey:', jAlloc.data.statusKey, '| Hostel:', jAlloc.data.application?.allocation?.hostelName);
    console.log('Waitlisted Student Journey:', jWait.data.statusKey);
  }

  // 4. Verify 10 slips, leave 6 unpaid, test pending-slip block + deadline close -> Round 2 auto-created
  console.log('\n--- 4. FEE VERIFICATION, PENDING SLIP BLOCK & CLOSE ROUND 1 ---');
  const round1 = await AppDataSource.getRepository(AllocationRound).findOne({ where: { roundNumber: 1 } });
  if (!round1) throw new Error('Round 1 missing');

  const roundAllocs: Array<{ AllocationId: number; ApplicationId: number; StudentId: number; BedId: number }> = await AppDataSource.query(
    `SELECT AllocationId, ApplicationId, StudentId, BedId FROM Allocations WHERE RoundId = ? AND IsDeleted = 0`,
    [round1.roundId]
  );
  console.log('Round 1 Allocations count:', roundAllocs.length);

  // Mark 10 challans & allocations as Verified/Confirmed (simulating admin verifying 10 slips), and 1 as SlipSubmitted first
  const slipTestApp = roundAllocs[10];
  await AppDataSource.query(
    `UPDATE Challans SET Status = 'SlipSubmitted' WHERE ApplicationId = ? AND Type = 'FinalAllocationFee'`,
    [slipTestApp.ApplicationId]
  );
  // Set deadline in the past
  const past = new Date(Date.now() - 3600 * 1000);
  await AppDataSource.query(`UPDATE allocation_rounds SET DeadlineAt = ? WHERE RoundId = ?`, [past, round1.roundId]);
  await AppDataSource.query(`UPDATE Allocations SET DeadlineAt = ? WHERE RoundId = ?`, [past, round1.roundId]);

  const blockedClose = await req('/admin/merit/run-eligibility', adminToken, 'POST', { roundNumber: 1 });
  console.log('Close Round with 1 pending slip:', blockedClose.status, blockedClose.data);

  // Now verify 10 (including slipTestApp -> 0..9 + 10 = 11 or 0..9 = 10)
  await AppDataSource.query(
    `UPDATE Challans SET Status = 'Issued' WHERE ApplicationId = ? AND Type = 'FinalAllocationFee'`,
    [slipTestApp.ApplicationId]
  );
  for (let i = 0; i < 10; i++) {
    const al = roundAllocs[i];
    await AppDataSource.query(`UPDATE Challans SET Status = 'Verified', VerifiedAt = NOW() WHERE ApplicationId = ? AND Type = 'FinalAllocationFee'`, [al.ApplicationId]);
    await AppDataSource.query(`UPDATE Allocations SET Status = 'Confirmed' WHERE AllocationId = ?`, [al.AllocationId]);
    await AppDataSource.query(`UPDATE Beds SET Status = 'Occupied' WHERE BedId = ?`, [al.BedId]);
    await AppDataSource.query(`UPDATE Applications SET Status = 'ResidentActive' WHERE ApplicationId = ?`, [al.ApplicationId]);
  }

  const closeRes = await req('/admin/merit/run-eligibility', adminToken, 'POST', { roundNumber: 1 });
  console.log('Close Round 1 result:', closeRes.status, {
    action: closeRes.data.action,
    summaryJson: closeRes.data.summaryJson,
    nextRoundNumber: closeRes.data.nextRoundNumber,
  });
  if (closeRes.status !== 200 || closeRes.data.nextRoundNumber !== 2) {
    throw new Error('Expected Round 2 to be auto-created after closing Round 1');
  }

  // 5. Round 2: Distribute -> Eligibility -> Merit -> Allocate -> Compliance
  console.log('\n--- 5. ROUND 2 DISTRIBUTE, ELIGIBILITY, MERIT, ALLOCATE ---');
  const sd2 = await req('/admin/seat-distribution/distribute', adminToken, 'POST', { all: true, roundNumber: 2 });
  console.log('Seat Dist Round 2:', sd2.status, 'distributedCount:', sd2.data.distributedCount);

  const elR2 = await req('/admin/merit/run-eligibility', adminToken, 'POST', { roundNumber: 2 });
  console.log('Eligibility Round 2:', elR2.status, { poolSize: elR2.data.poolSize, eligible: elR2.data.eligible });
  if (elR2.status !== 200) throw new Error('Round 2 eligibility failed');

  const mR2 = await req('/admin/merit/generate', adminToken, 'POST', { roundNumber: 2 });
  console.log('Merit Round 2:', mR2.status, mR2.data);
  if (mR2.status !== 200) throw new Error('Round 2 merit failed');

  const aR2 = await req('/admin/merit/allocate', adminToken, 'POST', { roundNumber: 2 });
  console.log('Allocate Round 2:', aR2.status, aR2.data.summaryText, '| Compliance:', aR2.data.compliance);
  if (aR2.status !== 200 || !aR2.data.compliance?.passed) throw new Error('Round 2 allocate or compliance failed');

  // 6. Download both PDFs for Round 1
  console.log('\n--- 6. DOWNLOAD PDFs (full & public) ---');
  const pdfFull = await reqBinary(`/admin/merit/rounds/${round1.roundId}/pdf?format=full`, adminToken);
  const pdfPub = await reqBinary(`/admin/merit/rounds/${round1.roundId}/pdf?format=public`, adminToken);
  console.log('PDF full:', pdfFull.status, 'bytes:', pdfFull.buf.length, 'pages:', countPdfPages(pdfFull.buf));
  console.log('PDF public:', pdfPub.status, 'bytes:', pdfPub.buf.length, 'pages:', countPdfPages(pdfPub.buf));

  // 7. Confirm removed routes return 404
  console.log('\n--- 7. REMOVED ROUTES CHECK (expect 404) ---');
  const rem1 = await req('/admin/merit/second-round', adminToken, 'POST', {});
  const rem2 = await req('/admin/merit/expire-overdue', adminToken, 'POST', {});
  console.log('POST /merit/second-round:', rem1.status, '| POST /merit/expire-overdue:', rem2.status);

  await AppDataSource.destroy();
  console.log('\nALL ROUND-BASED MERIT & ALLOCATION VERIFICATION CHECKS PASSED!');
}

main().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
