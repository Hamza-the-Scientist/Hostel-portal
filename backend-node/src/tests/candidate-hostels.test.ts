import assert from 'assert';
import { EligibilityService, EvalHostelInput, EvalStudentInput } from '../services/eligibility.service';
import { calculateDistrictQuotas } from '../services/seat-distribution-formula';

const maleStudent: EvalStudentInput = {
  gender: 'Male',
  districtId: 6,
  districtName: 'Dadu',
  admissionCategory: 'Merit',
  academicYear: '1',
  program: 'BS Computer Science',
  cpn: 85,
};

const hostels: Array<EvalHostelInput & { allocationOrder: number }> = [
  { hostelId: 7, name: 'Marvi Girls Hostel', gender: 'Female', allocationOrder: 1 },
  { hostelId: 11, name: 'Allama Iqbal Hostel', gender: 'Male', allocationOrder: 2 },
  { hostelId: 8, name: 'Lal Shahbaz Hostel', gender: 'Male', allocationOrder: 1 },
];

// 1. Gender filter + allocationOrder sorting (Lal Shahbaz order=1 before Allama Iqbal order=2)
const r1 = EligibilityService.filterCandidateHostelsSync({
  student: maleStudent,
  hostels,
  districtRules: [],
  categoryRules: [],
});
assert.strictEqual(r1.sameGenderCount, 2);
assert.deepStrictEqual(
  r1.candidates.map((c) => c.hostelId),
  [8, 11],
  'Should filter to Male only and sort by allocationOrder ASC (8 then 11)'
);
console.log('PASS 1: Gender filter & allocationOrder sorting -> [8, 11]');

// 2. Blocked hostel skipped (Hostel 8 blocked for Dadu -> only Hostel 11 returned)
const r2 = EligibilityService.filterCandidateHostelsSync({
  student: maleStudent,
  hostels,
  districtRules: [
    { scope: 'Hostel', hostelId: 8, districtId: 6, effect: 'Block', isActive: true },
  ],
  categoryRules: [],
});
assert.deepStrictEqual(r2.candidates.map((c) => c.hostelId), [11]);
assert.strictEqual(r2.reasons.length, 1);
console.log('PASS 2: Blocked hostel skipped -> [11]');

// 3. All blocked -> empty candidates + reasons
const r3 = EligibilityService.filterCandidateHostelsSync({
  student: maleStudent,
  hostels,
  districtRules: [
    { scope: 'Global', hostelId: null, districtId: 6, effect: 'Block', isActive: true },
  ],
  categoryRules: [],
});
assert.strictEqual(r3.candidates.length, 0);
assert.ok(r3.reasons.length >= 1);
console.log('PASS 3: All blocked -> empty candidates');

// 4. Quota formula with two same-gender hostels (5 beds + 3 beds, 14 male applicants)
const qH1 = calculateDistrictQuotas(5, [
  { districtId: 6, districtName: 'Dadu', count: 4 },
  { districtId: 7, districtName: 'Badin', count: 3 },
  { districtId: 29, districtName: 'Thatta', count: 3 },
  { districtId: 3, districtName: 'Mirpurkhas', count: 2 },
  { districtId: 5, districtName: 'Larkana', count: 1 },
  { districtId: 4, districtName: 'Sukkur', count: 1 },
]);
const qH2 = calculateDistrictQuotas(3, [
  { districtId: 6, districtName: 'Dadu', count: 4 },
  { districtId: 7, districtName: 'Badin', count: 3 },
  { districtId: 29, districtName: 'Thatta', count: 3 },
  { districtId: 3, districtName: 'Mirpurkhas', count: 2 },
  { districtId: 5, districtName: 'Larkana', count: 1 },
  { districtId: 4, districtName: 'Sukkur', count: 1 },
]);
const sum1 = qH1.rows.reduce((s, r) => s + r.finalSeats, 0);
const sum2 = qH2.rows.reduce((s, r) => s + r.finalSeats, 0);
assert.strictEqual(sum1 + qH1.openPoolSeats, 5);
assert.strictEqual(sum2 + qH2.openPoolSeats, 3);
console.log('PASS 4: Two same-gender hostels quota reconciliation -> 5 + 3 = 8');

console.log('\nALL CANDIDATE HOSTEL & QUOTA UNIT TESTS PASSED (4/4)!');
