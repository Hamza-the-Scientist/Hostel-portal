import assert from 'assert';
import { calculateDistrictQuotas } from '../services/seat-distribution-formula';

function runTests() {
  console.log('Running calculateDistrictQuotas() unit tests...\n');

  // 1. capacity 235, N 520, Mithi 100 -> Mithi quota = 45 (raw 45.19)
  {
    const res = calculateDistrictQuotas(235, [
      { districtId: 1, districtName: 'Mithi', count: 100 },
      { districtId: 2, districtName: 'Hyderabad', count: 150 },
      { districtId: 3, districtName: 'Dadu', count: 120 },
      { districtId: 4, districtName: 'Jamshoro', count: 90 },
      { districtId: 5, districtName: 'Badin', count: 60 },
    ]);
    const mithi = res.rows.find((r) => r.districtName === 'Mithi')!;
    assert.strictEqual(res.totalApplicants, 520);
    assert.strictEqual(mithi.rawSeats, 45.19);
    assert.strictEqual(mithi.finalSeats, 45);
    assert.strictEqual(res.totalQuotaSeats, 235);
    assert.strictEqual(res.openPoolSeats, 0);
    console.log('PASS 1: capacity=235, N=520, Mithi=100 -> raw=45.19, quota=45, sum=235');
  }

  // 2. Case where rounding sum is 236 -> reconciles to 235 (-1)
  {
    // 3 districts with ~0.50 fractional parts summing to 236 before reconciliation
    // capacity=235, counts [10, 10, 10, 440] -> N=470 -> shares * 235 = [5.0, 5.0, 5.0, 220.0] (exact)
    // Use counts [1, 1, 1, 1, 1, 1] with cap=7? Better: cap=235, N=705:
    // A: 200 -> 66.67 (67, frac 0.67), B: 200 -> 66.67 (67, frac 0.67), C: 200 -> 66.67 (67, frac 0.67), D: 105 -> 35.0 (35) -> sum = 236!
    const res = calculateDistrictQuotas(235, [
      { districtId: 1, districtName: 'Alpha', count: 200 },
      { districtId: 2, districtName: 'Beta', count: 200 },
      { districtId: 3, districtName: 'Gamma', count: 200 },
      { districtId: 4, districtName: 'Delta', count: 105 },
    ]);
    const rawRoundedSum = res.rows.reduce((s, r) => s + r.roundedSeats, 0);
    assert.strictEqual(rawRoundedSum, 236, 'Expected pre-reconciliation sum 236');
    assert.strictEqual(res.totalQuotaSeats, 235, 'Expected reconciled sum 235');
    assert.ok(res.rows.some((r) => r.adjustment === -1), 'Expected -1 adjustment flag');
    console.log('PASS 2: Sum 236 reconciled to 235 (adjustment -1 applied)');
  }

  // 3. Case where rounding sum is 234 -> reconciles to 235 (+1)
  {
    // cap=235, N=705:
    // A: 100 -> 33.33 (33, frac 0.33), B: 100 -> 33.33 (33, frac 0.33), C: 100 -> 33.33 (33, frac 0.33), D: 405 -> 135.0 (135) -> sum = 234!
    const res = calculateDistrictQuotas(235, [
      { districtId: 1, districtName: 'Alpha', count: 100 },
      { districtId: 2, districtName: 'Beta', count: 100 },
      { districtId: 3, districtName: 'Gamma', count: 100 },
      { districtId: 4, districtName: 'Delta', count: 405 },
    ]);
    const rawRoundedSum = res.rows.reduce((s, r) => s + r.roundedSeats, 0);
    assert.strictEqual(rawRoundedSum, 234, 'Expected pre-reconciliation sum 234');
    assert.strictEqual(res.totalQuotaSeats, 235, 'Expected reconciled sum 235');
    assert.ok(res.rows.some((r) => r.adjustment === 1), 'Expected +1 adjustment flag');
    console.log('PASS 3: Sum 234 reconciled to 235 (adjustment +1 applied)');
  }

  // 4. Cap rule: applicants < capacity -> capped at applicantCount, excess goes to openPoolSeats
  {
    const res = calculateDistrictQuotas(100, [
      { districtId: 1, districtName: 'Dadu', count: 10 },
      { districtId: 2, districtName: 'Jamshoro', count: 20 },
    ]);
    assert.strictEqual(res.totalApplicants, 30);
    assert.strictEqual(res.totalQuotaSeats, 30);
    assert.strictEqual(res.openPoolSeats, 70);
    console.log('PASS 4: Cap rule (30 applicants < 100 capacity -> 30 quota seats, 70 open pool)');
  }

  // 5. N = 0 -> no quotas
  {
    const res = calculateDistrictQuotas(100, []);
    assert.strictEqual(res.rows.length, 0);
    assert.strictEqual(res.totalQuotaSeats, 0);
    assert.strictEqual(res.openPoolSeats, 100);
    console.log('PASS 5: N = 0 -> empty quotas, 100 open pool');
  }

  console.log('\nALL SEAT DISTRIBUTION FORMULA TESTS PASSED (5/5)!');
}

runTests();
