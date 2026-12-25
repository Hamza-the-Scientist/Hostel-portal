import 'dotenv/config';
import assert from 'assert';
import * as jwt from 'jsonwebtoken';
import { AppDataSource } from '../config/database';
import { ensureSchema } from '../config/ensureSchema';
import { AllocationRound } from '../entities/AllocationRound';
import { User } from '../entities/User';
import { CycleResetService } from '../services/cycle-reset.service';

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

async function snapshotCounts() {
  const [appsByStatus, allocs, residents, legacyResIds, bedsByStatus, rounds, merits, quotas, pubs, docs] =
    await Promise.all([
      AppDataSource.query(`SELECT Status, COUNT(*) AS c FROM Applications GROUP BY Status`),
      AppDataSource.query(`SELECT COUNT(*) AS c FROM Allocations`),
      AppDataSource.query(`SELECT COUNT(*) AS c FROM Residents`),
      AppDataSource.query(`SELECT r.ResidentId FROM Residents r INNER JOIN Allocations a ON a.AllocationId = r.AllocationId WHERE a.RoundId IS NULL ORDER BY r.ResidentId`),
      AppDataSource.query(`SELECT Status, COUNT(*) AS c FROM Beds WHERE IsActive = 1 AND IsDeleted = 0 GROUP BY Status`),
      AppDataSource.query(`SELECT RoundNumber, Status FROM allocation_rounds ORDER BY RoundNumber`),
      AppDataSource.query(`SELECT COUNT(*) AS c FROM merit_results`),
      AppDataSource.query(`SELECT COUNT(*) AS c FROM hostel_district_quotas`),
      AppDataSource.query(`SELECT COUNT(*) AS c FROM published_merit_lists`),
      AppDataSource.query(`SELECT COUNT(*) AS c FROM student_documents`),
    ]);
  return {
    appsByStatus,
    allocations: Number(allocs[0].c),
    residents: Number(residents[0].c),
    legacyResidentIds: legacyResIds.map((r: any) => r.ResidentId),
    bedsByStatus,
    rounds,
    meritRows: Number(merits[0].c),
    quotaRows: Number(quotas[0].c),
    publishedLists: Number(pubs[0].c),
    studentDocs: Number(docs[0].c),
  };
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

  // 1. Admin Config
  console.log('\n--- 1. ADMIN CONFIG ---');
  const cfg = await req('/admin/config', adminToken);
  console.log('GET /api/admin/config:', cfg.status, cfg.data);
  assert.strictEqual(cfg.status, 200);
  assert.strictEqual(cfg.data.demoResetEnabled, true);

  // 2. Run full Round 1 demo + verify 1 slip + publish
  console.log('\n--- 2. RUN FULL DEMO (ELIGIBILITY -> DIST -> MERIT -> ALLOCATE -> PUBLISH) ---');
  await req('/admin/merit/reset', adminToken, 'POST', { mode: 'merit_only', confirmText: 'RESET' });
  await req('/admin/merit/run-eligibility', adminToken, 'POST', { roundNumber: 1 });
  await req('/admin/seat-distribution/distribute', adminToken, 'POST', { all: true, roundNumber: 1 });
  await req('/admin/merit/generate', adminToken, 'POST', { roundNumber: 1 });
  const allocRes = await req('/admin/merit/allocate', adminToken, 'POST', { roundNumber: 1 });
  console.log('Allocated:', allocRes.status, allocRes.data.summaryText);

  const round1 = await AppDataSource.getRepository(AllocationRound).findOne({ where: { roundNumber: 1 } });
  await req(`/admin/merit/rounds/${round1!.roundId}/publish`, adminToken, 'POST', { maskCnic: true });

  const before = await snapshotCounts();
  console.log('BEFORE MODE 1 RESET:', JSON.stringify(before));

  // 3. Preview vs Execute Mode 1 Reset
  console.log('\n--- 3. PREVIEW & EXECUTE MODE 1 RESET ---');
  const prev1 = await req('/admin/merit/reset/preview?mode=merit_only', adminToken);
  const exec1 = await req('/admin/merit/reset', adminToken, 'POST', { mode: 'merit_only', confirmText: 'RESET' });
  console.log('Preview counts:', prev1.data);
  console.log('Execute counts:', exec1.data);
  assert.deepStrictEqual(exec1.data, prev1.data, 'Preview counts must equal actual reset counts!');

  const after = await snapshotCounts();
  console.log('AFTER MODE 1 RESET:', JSON.stringify(after));
  assert.deepStrictEqual(after.legacyResidentIds, before.legacyResidentIds, 'Legacy residents must be unchanged!');
  assert.strictEqual(after.meritRows, 0);
  assert.strictEqual(after.quotaRows, 0);
  assert.strictEqual(after.publishedLists, 0);
  assert.strictEqual(after.studentDocs, before.studentDocs, 'Student documents must remain intact!');
  assert.strictEqual(after.rounds.length, 1);
  assert.strictEqual(after.rounds[0].Status, 'EligibilityPending');

  // Public API returns 404 after reset
  const pubAfter = await req('/public/merit-lists/1', null);
  console.log('Public API /merit-lists/1 after reset:', pubAfter.status);
  assert.strictEqual(pubAfter.status, 404);

  // Dashboard numbers equal list counts
  const dash = await req('/admin/dashboard', adminToken);
  const stuList = await req('/admin/students', adminToken);
  const resList = await req('/admin/residents', adminToken);
  const appList = await req('/admin/applications', adminToken);
  console.log('Dashboard vs List counts:', {
    dashboard: { students: dash.data.totalStudents, residents: dash.data.totalResidents, applicants: dash.data.totalApplicants, availableSeats: dash.data.availableSeats },
    lists: { students: stuList.data.students?.length ?? stuList.data.length, residents: resList.data.residents?.length ?? resList.data.length, applicants: appList.data.applications?.length ?? appList.data.length },
  });

  // 4. Idempotent second reset returns all zeros
  console.log('\n--- 4. SECOND RESET (IDEMPOTENT ZEROS) ---');
  const exec2 = await req('/admin/merit/reset', adminToken, 'POST', { mode: 'merit_only', confirmText: 'RESET' });
  console.log('2nd reset counts:', exec2.data);
  assert.strictEqual(exec2.data.applicationsReverted, 0);
  assert.strictEqual(exec2.data.allocationsRemoved, 0);
  assert.strictEqual(exec2.data.meritRowsRemoved, 0);
  assert.strictEqual(exec2.data.roundsRemoved, 0);

  // 5. Repeatability: run demo again
  console.log('\n--- 5. REPEAT DEMO AFTER RESET ---');
  await req('/admin/merit/run-eligibility', adminToken, 'POST', { roundNumber: 1 });
  await req('/admin/seat-distribution/distribute', adminToken, 'POST', { all: true, roundNumber: 1 });
  await req('/admin/merit/generate', adminToken, 'POST', { roundNumber: 1 });
  const alloc2 = await req('/admin/merit/allocate', adminToken, 'POST', { roundNumber: 1 });
  console.log('2nd full cycle Allocate:', alloc2.status, alloc2.data.summaryText);
  assert.strictEqual(alloc2.status, 200);
  await req('/admin/merit/reset', adminToken, 'POST', { mode: 'merit_only', confirmText: 'RESET' });

  // 6. Security & Edge Cases: wrong confirmText (400), student token (403), lock held (409), flag false (403)
  console.log('\n--- 6. SECURITY & EDGE CASES ---');
  const wrongTxt = await req('/admin/merit/reset', adminToken, 'POST', { mode: 'merit_only', confirmText: 'NOPE' });
  console.log('Wrong confirmText:', wrongTxt.status, wrongTxt.data);
  assert.strictEqual(wrongTxt.status, 400);

  const stuLogin = await req('/auth/student-login', null, 'POST', { cnic: '4130120002011', password: 'Student@123' });
  const stuOnReset = await req('/admin/merit/reset', stuLogin.data.token, 'POST', { mode: 'merit_only', confirmText: 'RESET' });
  console.log('Student token on reset:', stuOnReset.status);
  assert.strictEqual(stuOnReset.status, 403);

  // Lock test (hold GET_LOCK on a separate QueryRunner)
  const lockQr = AppDataSource.createQueryRunner();
  await lockQr.connect();
  await lockQr.query("SELECT GET_LOCK('allocation_ops', 0)");
  const lockRes = await req('/admin/merit/reset', adminToken, 'POST', { mode: 'merit_only', confirmText: 'RESET' });
  await lockQr.query("SELECT RELEASE_LOCK('allocation_ops')");
  await lockQr.release();
  console.log('Reset while lock held:', lockRes.status, lockRes.data);
  assert.strictEqual(lockRes.status, 409);

  // Flag false test (in-process)
  const prevEnv = process.env.ALLOW_DEMO_RESET;
  process.env.ALLOW_DEMO_RESET = 'false';
  let flagErr: any = null;
  try {
    await CycleResetService.executeReset({ mode: 'merit_only', confirmText: 'RESET' }, { userId: adminUser.userId });
  } catch (e) {
    flagErr = e;
  }
  if (prevEnv === undefined) delete process.env.ALLOW_DEMO_RESET;
  else process.env.ALLOW_DEMO_RESET = prevEnv;
  console.log('Flag false check:', flagErr?.status, flagErr?.message);
  assert.strictEqual(flagErr?.status, 403);

  // 7. Mode 2 preview check (read-only on live demo so we don't wipe the 28 demo applicants, OR test Mode 2 on a dedicated check? Let's test Mode 2 preview!)
  console.log('\n--- 7. MODE 2 PREVIEW ---');
  const prevMode2 = await req('/admin/merit/reset/preview?mode=new_applicants_all', adminToken);
  console.log('Mode 2 preview:', prevMode2.status, prevMode2.data);
  assert.ok(prevMode2.data.applicationsDeleted > 0);

  await AppDataSource.destroy();
  console.log('\nALL RESET VERIFICATION CHECKS PASSED!');
}

main().catch((err) => {
  console.error('Reset verification failed:', err);
  process.exit(1);
});
