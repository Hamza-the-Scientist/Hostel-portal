import {
  DEMO_ADMIN,
  DEMO_APPLICANTS,
  DEMO_BLOCKED_STUDENTS,
  DEMO_EXTRA_APPLICANTS,
  DEMO_RESIDENTS,
  STUDENT_DEMO_PASSWORD,
} from './demo-data';

export const LEGACY_STUDENT_PASSWORD = 'StudentPassword123!';
export const LEGACY_ADMIN_PASSWORD = 'AdminPassword123!';

/** Single registry of all known seeded plain passwords for demo verification. */
export const KNOWN_SEED_PASSWORDS: string[] = [
  STUDENT_DEMO_PASSWORD,
  LEGACY_STUDENT_PASSWORD,
  LEGACY_ADMIN_PASSWORD,
  DEMO_ADMIN.password,
];

export const KNOWN_ADMIN_PASSWORDS: Record<string, string> = {
  [DEMO_ADMIN.email.toLowerCase()]: DEMO_ADMIN.password,
  'admin@usindh.edu.pk': LEGACY_ADMIN_PASSWORD,
};

/** Legacy seeded CNICs from seed.ts */
export const LEGACY_SEEDED_CNICS = new Set<string>([
  '4130411111111',
  '4130422222222',
  '4130433333333',
  '4130444444444',
  '4130455555555',
]);

export function isKnownSeededCnic(cnic: string): boolean {
  const clean = String(cnic || '').replace(/\D/g, '');
  if (LEGACY_SEEDED_CNICS.has(clean)) return true;
  return (
    DEMO_RESIDENTS.some((x) => x.cnic === clean) ||
    DEMO_APPLICANTS.some((x) => x.cnic === clean) ||
    DEMO_BLOCKED_STUDENTS.some((x) => x.cnic === clean) ||
    DEMO_EXTRA_APPLICANTS.some((x) => x.cnic === clean)
  );
}
