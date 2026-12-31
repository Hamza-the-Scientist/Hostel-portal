import 'dotenv/config';
import * as jwt from 'jsonwebtoken';
import { AppDataSource } from '../config/database';
import { ensureSchema } from '../config/ensureSchema';
import { AllocationRound } from '../entities/AllocationRound';
import { User } from '../entities/User';

const BASE = 'http://localhost:5000/api';
const WHITELIST_KEYS = ['sr', 'cnic', 'department', 'hostel', 'room', 'status', 'waitlistNo'].sort();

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

function assertWhitelistOnly(rows: any[]) {
  for (const r of rows) {
    const keys = Object.keys(r).sort();
    if (JSON.stringify(keys) !== JSON.stringify(WHITELIST_KEYS)) {
      throw new Error(`Whitelist violation! Expected ${WHITELIST_KEYS.join(',')}, got ${keys.join(',')}`);
    }
  }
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

  // Reset to clean Round 1 state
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

  // Prepare Round 1
  await req('/admin/merit/run-eligibility', adminToken, 'POST', { roundNumber: 1 });
  await req('/admin/seat-distribution/distribute', adminToken, 'POST', { all: true, roundNumber: 1 });
  await req('/admin/merit/generate', adminToken, 'POST', { roundNumber: 1 });
  await req('/admin/merit/allocate', adminToken, 'POST', { roundNumber: 1 });

  const round1 = await AppDataSource.getRepository(AllocationRound).findOne({ where: { roundNumber: 1 } });
  if (!round1) throw new Error('Round 1 missing');

  // 1. Publish Round 1 with masking ON
  console.log('\n--- 1. PUBLISH ROUND 1 (MASKED) ---');
  const prev = await req(`/admin/merit/rounds/${round1.roundId}/publish-preview?maskCnic=true`, adminToken);
  console.log('Publish preview:', prev.status, { allocated: prev.data.allocatedCount, waitlisted: prev.data.waitlistedCount, previewCount: prev.data.previewRows?.length });

  const pub1 = await req(`/admin/merit/rounds/${round1.roundId}/publish`, adminToken, 'POST', { maskCnic: true });
  console.log('Publish v1:', pub1.status, { version: pub1.data.version, maskCnic: pub1.data.maskCnic, allocated: pub1.data.allocatedCount, waitlisted: pub1.data.waitlistedCount });

  // 2. Privacy & Whitelist Checks
  console.log('\n--- 2. PRIVACY & WHITELIST CHECKS ---');
  const pubLists1 = await req('/public/merit-lists', null);
  console.log('Public lists:', pubLists1.status, 'count:', pubLists1.data.lists?.length);

  const pubR1 = await req('/public/merit-lists/1', null);
  assertWhitelistOnly(pubR1.data.rows);
  console.log('Whitelist check PASSED. Sample full CNIC row:', pubR1.data.rows[0]);
  if (!/^\d{5}-\d{7}-\d$/.test(pubR1.data.rows[0].cnic)) {
    throw new Error(`Expected full CNIC format 12345-1234567-1, got ${pubR1.data.rows[0].cnic}`);
  }

  const shortSearch = await req('/public/merit-lists/1?q=413', null);
  if (shortSearch.data.rows.length !== 0) throw new Error('Search with < 4 digits should return 0 rows');

  const partialSearch = await req('/public/merit-lists/1?q=4130', null);
  console.log('Partial CNIC search (>= 4 digits) rows:', partialSearch.data.rows.length);
  if (partialSearch.data.rows.length === 0) throw new Error('Partial CNIC search (>= 4 digits) should return matching rows');

  const knownCnicRow: Array<{ Cnic: string }> = await AppDataSource.query(
    `SELECT Cnic FROM published_merit_entries WHERE PublishId = ? LIMIT 1`,
    [pub1.data.publishId]
  );
  const exactSearch = await req(`/public/merit-lists/1?q=${knownCnicRow[0].Cnic}`, null);
  console.log('Full 13-digit CNIC search rows:', exactSearch.data.rows.length, exactSearch.data.rows[0]);
  if (exactSearch.data.rows.length !== 1) throw new Error('Full 13-digit CNIC search should return exactly 1 row');

  // 3. Close Round 1 with 6 expired seats -> needsRepublish -> Republish v2
  console.log('\n--- 3. CLOSE ROUND 1 -> NEEDS REPUBLISH -> REPUBLISH v2 ---');
  const roundAllocs: Array<{ AllocationId: number; ApplicationId: number; BedId: number }> = await AppDataSource.query(
    `SELECT AllocationId, ApplicationId, BedId FROM Allocations WHERE RoundId = ? AND IsDeleted = 0`,
    [round1.roundId]
  );
  for (let i = 0; i < 10; i++) {
    const al = roundAllocs[i];
    await AppDataSource.query(`UPDATE Challans SET Status = 'Verified', VerifiedAt = NOW() WHERE ApplicationId = ? AND Type = 'FinalAllocationFee'`, [al.ApplicationId]);
    await AppDataSource.query(`UPDATE Allocations SET Status = 'Confirmed' WHERE AllocationId = ?`, [al.AllocationId]);
    await AppDataSource.query(`UPDATE Beds SET Status = 'Occupied' WHERE BedId = ?`, [al.BedId]);
    await AppDataSource.query(`UPDATE Applications SET Status = 'ResidentActive' WHERE ApplicationId = ?`, [al.ApplicationId]);
  }
  await AppDataSource.query(`UPDATE allocation_rounds SET DeadlineAt = ? WHERE RoundId = ?`, [new Date(Date.now() - 3600000), round1.roundId]);
  await req('/admin/merit/run-eligibility', adminToken, 'POST', { roundNumber: 1 });

  const overviewAfterClose = await req('/admin/merit/results?roundNumber=1', adminToken);
  console.log('After close needsRepublish:', overviewAfterClose.data.publishedInfo?.needsRepublish);
  if (!overviewAfterClose.data.publishedInfo?.needsRepublish) throw new Error('Expected needsRepublish=true');

  const pub2 = await req(`/admin/merit/rounds/${round1.roundId}/publish`, adminToken, 'POST', { maskCnic: true });
  console.log('Republished v2:', pub2.status, {
    version: pub2.data.version,
    needsRepublish: pub2.data.needsRepublish,
    allocated: pub2.data.allocatedCount,
    waitlisted: pub2.data.waitlistedCount,
  });
  if (pub2.data.version !== 2 || pub2.data.allocatedCount !== 10) {
    throw new Error('Expected v2 with 10 confirmed allocated rows after expired removal');
  }

  // 4. Unpublish Round 1 -> empty lists & 404
  console.log('\n--- 4. UNPUBLISH ROUND 1 -> EMPTY & 404 ---');
  const unpub = await req(`/admin/merit/rounds/${round1.roundId}/unpublish`, adminToken, 'POST', {});
  const emptyLists = await req('/public/merit-lists', null);
  const notFoundR1 = await req('/public/merit-lists/1', null);
  console.log('Unpublish:', unpub.status, '| Public lists:', emptyLists.data.lists.length, '| GET /merit-lists/1:', notFoundR1.status);
  if (emptyLists.data.lists.length !== 0 || notFoundR1.status !== 404) {
    throw new Error('Expected empty public lists and 404 after unpublish');
  }

  // 5. Re-publish Round 1 + Prepare & Publish Round 2 -> both appear
  console.log('\n--- 5. PUBLISH ROUND 1 & ROUND 2 ---');
  await req(`/admin/merit/rounds/${round1.roundId}/publish`, adminToken, 'POST', { maskCnic: true });
  await req('/admin/seat-distribution/distribute', adminToken, 'POST', { all: true, roundNumber: 2 });
  await req('/admin/merit/run-eligibility', adminToken, 'POST', { roundNumber: 2 });
  await req('/admin/merit/generate', adminToken, 'POST', { roundNumber: 2 });
  await req('/admin/merit/allocate', adminToken, 'POST', { roundNumber: 2 });
  const round2 = await AppDataSource.getRepository(AllocationRound).findOne({ where: { roundNumber: 2 } });
  if (!round2) throw new Error('Round 2 missing');
  await req(`/admin/merit/rounds/${round2.roundId}/publish`, adminToken, 'POST', { maskCnic: true });

  const bothLists = await req('/public/merit-lists', null);
  console.log('Both published rounds:', bothLists.data.lists.map((l: any) => ({ round: l.roundNumber, version: l.version, counts: l.counts })));
  if (bothLists.data.lists.length !== 2) throw new Error('Expected both Round 1 and Round 2 published');

  // 6. Rate limit test (60/min -> 429)
  console.log('\n--- 6. RATE LIMIT TEST (expect 429) ---');
  let got429 = false;
  for (let i = 0; i < 65; i++) {
    const r = await req('/public/merit-lists', null);
    if (r.status === 429) {
      got429 = true;
      console.log(`Rate limit triggered (429) at request #${i + 1}:`, r.data);
      break;
    }
  }
  if (!got429) throw new Error('Expected 429 rate limit to trigger');

  await AppDataSource.destroy();
  console.log('\nALL PUBLIC MERIT LIST VERIFICATION CHECKS PASSED!');
}

main().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
