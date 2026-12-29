import assert from 'assert';
import {
  evaluateRulesSync,
  EvalCategoryRuleInput,
  EvalDistrictRuleInput,
  EvalHostelInput,
  EvalStudentInput,
} from '../services/eligibility.service';

const HOSTEL_A: EvalHostelInput = { hostelId: 11, name: 'Allama Iqbal Hostel', gender: 'Male' };
const HOSTEL_B: EvalHostelInput = { hostelId: 8, name: 'Lal Shahbaz Hostel', gender: 'Male' };

function makeStudent(overrides: Partial<EvalStudentInput> = {}): EvalStudentInput {
  return {
    studentId: 1,
    gender: 'Male',
    districtId: 1, // Hyderabad
    districtName: 'Hyderabad',
    admissionCategory: 'Merit',
    academicYear: '2025-2026',
    program: 'BS Computer Science',
    cpn: 80,
    ...overrides,
  };
}

function runTests() {
  console.log('Running EligibilityService.evaluate() unit tests...\n');

  // 1. District Step 5: Default Allow when no rules exist
  {
    const res = evaluateRulesSync({
      student: makeStudent(),
      hostel: HOSTEL_A,
      districtRules: [],
      categoryRules: [],
    });
    assert.strictEqual(res.eligible, true, 'Default with no rules must be Allow');
    console.log('PASS 1: District Step 5 (Default Allow)');
  }

  // 2. District Step 4: Global wildcard ("all other districts") Block
  {
    const districtRules: EvalDistrictRuleInput[] = [
      { scope: 'Global', hostelId: null, districtId: null, effect: 'Block', isActive: true },
    ];
    const res = evaluateRulesSync({
      student: makeStudent(),
      hostel: HOSTEL_A,
      districtRules,
      categoryRules: [],
    });
    assert.strictEqual(res.eligible, false, 'Global wildcard Block must block');
    assert.ok(res.reasons[0].includes('hostel accommodation'));
    console.log('PASS 2: District Step 4 (Global wildcard Block)');
  }

  // 3. District Step 3 overrides Step 4: Wildcard "allow only listed districts"
  {
    const districtRules: EvalDistrictRuleInput[] = [
      { scope: 'Global', hostelId: null, districtId: null, effect: 'Block', isActive: true },
      { scope: 'Global', hostelId: null, districtId: 6, effect: 'Allow', isActive: true }, // Dadu
    ];
    const dadu = evaluateRulesSync({
      student: makeStudent({ districtId: 6, districtName: 'Dadu' }),
      hostel: HOSTEL_A,
      districtRules,
      categoryRules: [],
    });
    const hyd = evaluateRulesSync({
      student: makeStudent({ districtId: 1, districtName: 'Hyderabad' }),
      hostel: HOSTEL_A,
      districtRules,
      categoryRules: [],
    });
    const unknown = evaluateRulesSync({
      student: makeStudent({ districtId: null, districtName: 'Unknown' }),
      hostel: HOSTEL_A,
      districtRules,
      categoryRules: [],
    });
    assert.strictEqual(dadu.eligible, true, 'Listed district Dadu must be allowed');
    assert.strictEqual(hyd.eligible, false, 'Unlisted district Hyderabad must be blocked by wildcard');
    assert.strictEqual(unknown.eligible, false, 'Unknown district must hit wildcard Block');
    console.log('PASS 3: District Step 3 ("allow only listed districts" + unknown district wildcard)');
  }

  // 4. District Step 2 overrides Step 3: Hostel wildcard overrides Global exact rule
  {
    const districtRules: EvalDistrictRuleInput[] = [
      { scope: 'Global', hostelId: null, districtId: 1, effect: 'Allow', isActive: true },
      { scope: 'Hostel', hostelId: HOSTEL_A.hostelId, districtId: null, effect: 'Block', isActive: true },
    ];
    const resA = evaluateRulesSync({
      student: makeStudent({ districtId: 1, districtName: 'Hyderabad' }),
      hostel: HOSTEL_A,
      districtRules,
      categoryRules: [],
    });
    const resB = evaluateRulesSync({
      student: makeStudent({ districtId: 1, districtName: 'Hyderabad' }),
      hostel: HOSTEL_B,
      districtRules,
      categoryRules: [],
    });
    assert.strictEqual(resA.eligible, false, 'Hostel A wildcard Block overrides Global Allow');
    assert.strictEqual(resB.eligible, true, 'Hostel B still uses Global Allow');
    console.log('PASS 4: District Step 2 (Hostel wildcard overrides Global exact)');
  }

  // 5. District Step 1 overrides Step 2 & Step 3: Exception (Global Block + Hostel Allow)
  {
    const districtRules: EvalDistrictRuleInput[] = [
      { scope: 'Global', hostelId: null, districtId: 1, effect: 'Block', isActive: true },
      { scope: 'Hostel', hostelId: HOSTEL_A.hostelId, districtId: null, effect: 'Block', isActive: true },
      { scope: 'Hostel', hostelId: HOSTEL_A.hostelId, districtId: 1, effect: 'Allow', isActive: true },
    ];
    const resA = evaluateRulesSync({
      student: makeStudent({ districtId: 1, districtName: 'Hyderabad' }),
      hostel: HOSTEL_A,
      districtRules,
      categoryRules: [],
    });
    const resB = evaluateRulesSync({
      student: makeStudent({ districtId: 1, districtName: 'Hyderabad' }),
      hostel: HOSTEL_B,
      districtRules,
      categoryRules: [],
    });
    assert.strictEqual(resA.eligible, true, 'Hostel A exact Allow overrides Hostel wildcard & Global Block');
    assert.strictEqual(resB.eligible, false, 'Hostel B still blocked by Global Block');
    console.log('PASS 5: District Step 1 (Hostel exact Allow exception overrides Global Block & Hostel wildcard)');
  }

  // 6. Category Rules: Global Block + Hostel Allow exception + inactive ignored
  {
    const categoryRules: EvalCategoryRuleInput[] = [
      { scope: 'Global', hostelId: null, admissionCategory: 'SelfFinance', effect: 'Block', isActive: true },
      { scope: 'Hostel', hostelId: HOSTEL_A.hostelId, admissionCategory: 'SelfFinance', effect: 'Allow', isActive: true },
      { scope: 'Global', hostelId: null, admissionCategory: 'Evening', effect: 'Block', isActive: false },
    ];
    const sfA = evaluateRulesSync({
      student: makeStudent({ admissionCategory: 'SelfFinance' }),
      hostel: HOSTEL_A,
      districtRules: [],
      categoryRules,
    });
    const sfB = evaluateRulesSync({
      student: makeStudent({ admissionCategory: 'SelfFinance' }),
      hostel: HOSTEL_B,
      districtRules: [],
      categoryRules,
    });
    const eve = evaluateRulesSync({
      student: makeStudent({ admissionCategory: 'Evening' }),
      hostel: HOSTEL_B,
      districtRules: [],
      categoryRules,
    });
    assert.strictEqual(sfA.eligible, true, 'SelfFinance allowed on Hostel A via Hostel Allow');
    assert.strictEqual(sfB.eligible, false, 'SelfFinance blocked on Hostel B via Global Block');
    assert.ok(sfB.reasons[0].includes('Self Finance students are not eligible'));
    assert.strictEqual(eve.eligible, true, 'Inactive Evening rule must be ignored');
    console.log('PASS 6: Category Rules (Global Block, Hostel Allow override, inactive ignored)');
  }

  // 7. AcademicYear, Program, and MinCpn are no longer evaluated
  {
    const res = evaluateRulesSync({
      student: makeStudent({ academicYear: '2020-2021', program: 'BA', cpn: 20 }),
      hostel: HOSTEL_A,
      districtRules: [],
      categoryRules: [],
    });
    assert.strictEqual(res.eligible, true, 'AcademicYear, Program, and CPN must not block eligibility');
    console.log('PASS 7: AcademicYear / Program / MinCpn ignored (only gender, district, category apply)');
  }

  console.log('\nALL ELIGIBILITY UNIT TESTS PASSED (7/7)!');
}

runTests();
