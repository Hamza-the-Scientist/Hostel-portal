import 'dotenv/config';
import * as fs from 'fs';
import * as path from 'path';
import bcrypt from 'bcrypt';
import PDFDocument from 'pdfkit';
import { AppDataSource } from '../config/database';
import { ApplicationStatus } from '../domain/application-status';
import { CategoryRule } from '../entities/CategoryRule';
import { District } from '../entities/District';
import { DistrictRule } from '../entities/DistrictRule';
import { Hostel } from '../entities/Hostel';
import { SimulatedUniversityRecord } from '../entities/SimulatedUniversityRecord';
import { DEMO_UNREGISTERED_RECORDS, STUDENT_DEMO_PASSWORD } from '../seeders/demo-data';
import {
  KNOWN_ADMIN_PASSWORDS,
  KNOWN_SEED_PASSWORDS,
  isKnownSeededCnic,
} from '../seeders/seed-passwords';

const OUT_DIR = path.resolve(__dirname, '..', '..', 'demo-docs');
const OUT_FILE = path.join(OUT_DIR, 'Demo-Credentials.pdf');

interface VerifiedPasswordInfo {
  displayPassword: string;
  verifyStatus: 'Verified' | 'NOT MATCHING' | 'Chosen by student';
  needsAttention: boolean;
}

async function resolveAndVerifyPassword(
  opts: {
    userId: number;
    email: string;
    cnic?: string;
    isAdmin?: boolean;
    passwordHash: string;
    resetUnknown: boolean;
  }
): Promise<VerifiedPasswordInfo> {
  const candidates: string[] = [];
  if (opts.isAdmin && KNOWN_ADMIN_PASSWORDS[opts.email.toLowerCase()]) {
    candidates.push(KNOWN_ADMIN_PASSWORDS[opts.email.toLowerCase()]);
  }
  for (const p of KNOWN_SEED_PASSWORDS) {
    if (!candidates.includes(p)) candidates.push(p);
  }

  for (const plain of candidates) {
    const ok = await bcrypt.compare(plain, opts.passwordHash);
    if (ok) {
      return { displayPassword: plain, verifyStatus: 'Verified', needsAttention: false };
    }
  }

  const seeded = opts.isAdmin || (opts.cnic ? isKnownSeededCnic(opts.cnic) : false);
  if (seeded && opts.resetUnknown && !opts.isAdmin) {
    const newHash = await bcrypt.hash(STUDENT_DEMO_PASSWORD, 10);
    await AppDataSource.query('UPDATE Users SET PasswordHash = ? WHERE UserId = ?', [newHash, opts.userId]);
    console.log(`[RESET] Reset password to ${STUDENT_DEMO_PASSWORD} for seeded account ${opts.email}`);
    return { displayPassword: STUDENT_DEMO_PASSWORD, verifyStatus: 'Verified', needsAttention: false };
  }

  if (seeded) {
    return {
      displayPassword: '(unknown seeded hash)',
      verifyStatus: 'NOT MATCHING',
      needsAttention: true,
    };
  }

  return {
    displayPassword: 'password chosen by the student',
    verifyStatus: 'Chosen by student',
    needsAttention: false,
  };
}

function drawTableHeader(doc: PDFKit.PDFDocument, cols: Array<{ label: string; x: number; w: number }>, y: number) {
  doc.save();
  doc.rect(36, y, 770, 20).fill('#015C3A');
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.2);
  for (const c of cols) {
    doc.text(c.label, c.x + 4, y + 6, { width: c.w - 8, ellipsis: true, lineBreak: false });
  }
  doc.restore();
  return y + 20;
}

function ensureSpace(doc: PDFKit.PDFDocument, y: number, needed = 28): number {
  if (y + needed > 545) {
    doc.addPage();
    return 44;
  }
  return y;
}

function drawSectionTitle(doc: PDFKit.PDFDocument, title: string, y: number): number {
  y = ensureSpace(doc, y, 48);
  doc.fillColor('#013828').font('Helvetica-Bold').fontSize(11).text(title, 36, y);
  return y + 16;
}

function drawRows(
  doc: PDFKit.PDFDocument,
  cols: Array<{ label: string; x: number; w: number }>,
  rows: string[][],
  startY: number
): number {
  let y = drawTableHeader(doc, cols, startY);
  if (rows.length === 0) {
    doc.fillColor('#64748B').font('Helvetica').fontSize(8.5).text('None in this section.', 40, y + 6);
    return y + 24;
  }

  rows.forEach((cells, idx) => {
    if (y + 20 > 545) {
      doc.addPage();
      y = drawTableHeader(doc, cols, 44);
    }
    if (idx % 2 === 1) {
      doc.rect(36, y, 770, 18).fill('#F8FAFC');
    }
    doc.fillColor('#0F172A').font('Helvetica').fontSize(7.6);
    cols.forEach((c, ci) => {
      doc.text(cells[ci] ?? '—', c.x + 4, y + 5, { width: c.w - 8, ellipsis: true, lineBreak: false });
    });
    y += 18;
  });
  return y + 14;
}

async function main() {
  const resetUnknown = process.argv.includes('--reset-unknown-passwords');
  if (resetUnknown) {
    if (process.env.ALLOW_DEMO_RESET !== 'true') {
      console.error('ERROR: --reset-unknown-passwords is only allowed when ALLOW_DEMO_RESET=true');
      process.exit(1);
    }
    console.warn('WARNING: --reset-unknown-passwords is enabled. Seeded accounts with non-matching passwords will be reset to Student@123.');
  }

  await AppDataSource.initialize();

  const [
    adminRows,
    residentRows,
    studentRows,
    appRows,
    simRecords,
    districtRules,
    categoryRules,
    districts,
    hostels,
  ] = await Promise.all([
    AppDataSource.query(
      `SELECT UserId AS userId, Email AS email, FirstName AS firstName, LastName AS lastName, Role AS role, PasswordHash AS passwordHash FROM Users WHERE Role IN ('Admin', 'SuperAdmin') ORDER BY UserId ASC`
    ),
    AppDataSource.query(`
      SELECT r.ResidentId AS residentId, s.StudentId AS studentId, s.UserId AS userId, s.Cnic AS cnic,
             s.RegistrationNumber AS rollNumber, u.Email AS email, u.FirstName AS firstName, u.LastName AS lastName,
             u.PasswordHash AS passwordHash, h.Name AS hostelName, bl.BlockName AS blockName,
             rm.RoomNumber AS roomNumber, b.BedLabel AS bedLabel
      FROM Residents r
      JOIN Allocations a ON a.AllocationId = r.AllocationId
      JOIN Students s ON s.StudentId = a.StudentId
      JOIN Users u ON u.UserId = s.UserId
      LEFT JOIN Beds b ON b.BedId = a.BedId
      LEFT JOIN Rooms rm ON rm.RoomId = b.RoomId
      LEFT JOIN Floors f ON f.FloorId = rm.FloorId
      LEFT JOIN Blocks bl ON bl.BlockId = f.BlockId
      LEFT JOIN Hostels h ON h.HostelId = bl.HostelId
      WHERE r.IsCurrentResident = 1
      ORDER BY r.ResidentId ASC
    `),
    AppDataSource.query(`
      SELECT s.StudentId AS studentId, s.UserId AS userId, s.Cnic AS cnic, s.RegistrationNumber AS rollNumber,
             s.Gender AS gender, d.Name AS districtName, u.Email AS email, u.FirstName AS firstName,
             u.LastName AS lastName, u.PasswordHash AS passwordHash
      FROM Students s
      JOIN Users u ON u.UserId = s.UserId
      LEFT JOIN Districts d ON d.DistrictId = s.DistrictId
      WHERE s.IsDeleted = 0
      ORDER BY s.StudentId ASC
    `),
    AppDataSource.query(`
      SELECT ApplicationId AS applicationId, StudentId AS studentId, Status AS status, AcademicYear AS academicYear
      FROM Applications
      ORDER BY ApplicationId DESC
    `),
    AppDataSource.getRepository(SimulatedUniversityRecord).find({ order: { recordId: 'ASC' } }),
    AppDataSource.getRepository(DistrictRule).find({ where: { isActive: true } }),
    AppDataSource.getRepository(CategoryRule).find({ where: { isActive: true } }),
    AppDataSource.getRepository(District).find(),
    AppDataSource.getRepository(Hostel).find({ where: { isActive: true, isDeleted: false } }),
  ]);

  const latestAppByStudent = new Map<number, any>();
  for (const a of appRows) {
    if (!latestAppByStudent.has(a.studentId)) {
      latestAppByStudent.set(a.studentId, a);
    }
  }

  const residentStudentIds = new Set<number>(residentRows.map((r: any) => Number(r.studentId)));
  const registeredCnics = new Set<string>(studentRows.map((s: any) => String(s.cnic || '').replace(/\D/g, '')));

  const needsAttention: Array<{ role: string; name: string; identifier: string; email: string }> = [];

  // 1. Admins
  const adminPdfRows: string[][] = [];
  for (const a of adminRows) {
    const v = await resolveAndVerifyPassword({
      userId: a.userId,
      email: a.email,
      isAdmin: true,
      passwordHash: a.passwordHash,
      resetUnknown,
    });
    const fullName = `${a.firstName || ''} ${a.lastName || ''}`.trim() || 'Admin';
    if (v.needsAttention) {
      needsAttention.push({ role: a.role, name: fullName, identifier: a.email, email: a.email });
    }
    adminPdfRows.push([fullName, a.role, a.email, v.displayPassword, v.verifyStatus]);
  }

  // 2. Current Residents (EVERY row with isCurrentResident = true)
  const residentPdfRows: string[][] = [];
  for (const r of residentRows) {
    const v = await resolveAndVerifyPassword({
      userId: r.userId,
      email: r.email,
      cnic: r.cnic,
      passwordHash: r.passwordHash,
      resetUnknown,
    });
    const fullName = `${r.firstName || ''} ${r.lastName || ''}`.trim() || 'Resident';
    if (v.needsAttention) {
      needsAttention.push({ role: 'Resident', name: fullName, identifier: r.cnic, email: r.email });
    }
    residentPdfRows.push([
      fullName,
      r.cnic,
      r.rollNumber,
      `${r.hostelName || '—'}`,
      `${r.blockName || '—'} / R-${r.roomNumber || '—'} / ${r.bedLabel || '—'}`,
      v.displayPassword,
      v.verifyStatus,
    ]);
  }

  // Categorize non-resident registered students
  const FEE_VERIFIED_STATUSES = new Set<string>([
    ApplicationStatus.UnderProcess,
    ApplicationStatus.DocumentRejected,
    ApplicationStatus.Waitlisted,
    ApplicationStatus.RoomAllocatedFeePending,
    ApplicationStatus.FinalFeeVerificationPending,
  ]);

  const feeVerifiedPdfRows: string[][] = [];
  const blockedPdfRows: string[][] = [];
  const otherPdfRows: string[][] = [];
  const listedApplicantIds = new Set<number>();

  for (const s of studentRows) {
    const app = latestAppByStudent.get(Number(s.studentId));
    if (app) listedApplicantIds.add(Number(app.applicationId));
    if (residentStudentIds.has(Number(s.studentId))) continue;

    const v = await resolveAndVerifyPassword({
      userId: s.userId,
      email: s.email,
      cnic: s.cnic,
      passwordHash: s.passwordHash,
      resetUnknown,
    });
    const fullName = `${s.firstName || ''} ${s.lastName || ''}`.trim() || 'Student';
    if (v.needsAttention) {
      needsAttention.push({ role: 'Student', name: fullName, identifier: s.cnic, email: s.email });
    }

    const status = app?.status || 'No Application';
    if (status === ApplicationStatus.Ineligible || (!app && (s.districtName || '').toLowerCase() === 'hyderabad')) {
      blockedPdfRows.push([fullName, s.cnic, s.rollNumber, s.districtName || '—', status, v.displayPassword, v.verifyStatus]);
    } else if (FEE_VERIFIED_STATUSES.has(status)) {
      feeVerifiedPdfRows.push([fullName, s.cnic, s.rollNumber, s.districtName || '—', status, v.displayPassword, v.verifyStatus]);
    } else {
      otherPdfRows.push([fullName, s.cnic, s.rollNumber, s.districtName || '—', status, v.displayPassword, v.verifyStatus]);
    }
  }

  // Students to register manually (unregistered SimulatedUniversityRecords)
  const manualPdfRows: string[][] = [];
  for (const rec of simRecords) {
    const clean = String(rec.cnic || '').replace(/\D/g, '');
    if (registeredCnics.has(clean)) continue;
    const isDemoManual = DEMO_UNREGISTERED_RECORDS.some((u) => u.cnic === clean);
    const note = isDemoManual ? 'Walkthrough manual test record' : 'Unregistered university record';
    manualPdfRows.push([
      rec.fullName,
      clean,
      rec.rollNumber,
      rec.districtName || '—',
      rec.admissionCategory || 'Merit',
      note,
    ]);
  }

  // Build PDF
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const doc = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margin: 36,
    bufferPages: true,
  });
  const stream = fs.createWriteStream(OUT_FILE);
  doc.pipe(stream);

  const generatedDate = new Date().toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' });

  doc.rect(36, 30, 770, 48).fill('#015C3A');
  doc.fillColor('#D4AF37').font('Helvetica-Bold').fontSize(15).text('UNIVERSITY OF SINDH — DORMITORY PORTAL', 48, 40);
  doc.fillColor('#FFFFFF').font('Helvetica').fontSize(9.5).text(`Demo Credentials & Complete Database Audit  |  Generated: ${generatedDate}`, 48, 60);

  doc.rect(36, 84, 770, 24).fillAndStroke('#FEF2F2', '#DC2626');
  doc
    .fillColor('#B91C1C')
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .text(
      'Demo credentials only. Contains plain passwords. Never commit, never share, never reuse in production.',
      46,
      92,
      { width: 750, align: 'center' }
    );

  let y = 122;

  // Section 1: Admin
  y = drawSectionTitle(doc, `1. Administrators (${adminPdfRows.length})`, y);
  y = drawRows(
    doc,
    [
      { label: 'Name', x: 36, w: 160 },
      { label: 'Role', x: 196, w: 90 },
      { label: 'Email', x: 286, w: 210 },
      { label: 'Password', x: 496, w: 170 },
      { label: 'Verification', x: 666, w: 140 },
    ],
    adminPdfRows,
    y
  );

  // Section 2: Current Residents
  y = drawSectionTitle(doc, `2. Current Residents (${residentPdfRows.length})`, y);
  y = drawRows(
    doc,
    [
      { label: 'Name', x: 36, w: 120 },
      { label: 'CNIC', x: 156, w: 95 },
      { label: 'Roll No', x: 251, w: 85 },
      { label: 'Hostel', x: 336, w: 130 },
      { label: 'Block / Room / Bed', x: 466, w: 130 },
      { label: 'Password', x: 596, w: 125 },
      { label: 'Verification', x: 721, w: 85 },
    ],
    residentPdfRows,
    y
  );

  // Section 3: Fee-verified Applicants
  y = drawSectionTitle(doc, `3. Fee-Verified Applicants (${feeVerifiedPdfRows.length})`, y);
  y = drawRows(
    doc,
    [
      { label: 'Name', x: 36, w: 130 },
      { label: 'CNIC', x: 166, w: 95 },
      { label: 'Roll No', x: 261, w: 95 },
      { label: 'District', x: 356, w: 90 },
      { label: 'Status', x: 446, w: 120 },
      { label: 'Password', x: 566, w: 150 },
      { label: 'Verification', x: 716, w: 90 },
    ],
    feeVerifiedPdfRows,
    y
  );

  // Section 4: Blocked-District / Ineligible Students
  y = drawSectionTitle(doc, `4. Blocked-District / Ineligible Students (${blockedPdfRows.length})`, y);
  y = drawRows(
    doc,
    [
      { label: 'Name', x: 36, w: 130 },
      { label: 'CNIC', x: 166, w: 95 },
      { label: 'Roll No', x: 261, w: 95 },
      { label: 'District', x: 356, w: 90 },
      { label: 'Status', x: 446, w: 120 },
      { label: 'Password', x: 566, w: 150 },
      { label: 'Verification', x: 716, w: 90 },
    ],
    blockedPdfRows,
    y
  );

  // Section 5: Students to Register Manually
  y = drawSectionTitle(doc, `5. Students to Register Manually (${manualPdfRows.length})`, y);
  y = drawRows(
    doc,
    [
      { label: 'Name', x: 36, w: 150 },
      { label: 'CNIC', x: 186, w: 105 },
      { label: 'Roll No', x: 291, w: 105 },
      { label: 'District', x: 396, w: 100 },
      { label: 'Category', x: 496, w: 90 },
      { label: 'Note', x: 586, w: 220 },
    ],
    manualPdfRows,
    y
  );

  // Section 6: Other Registered Students
  y = drawSectionTitle(doc, `6. Other Registered Students (${otherPdfRows.length})`, y);
  y = drawRows(
    doc,
    [
      { label: 'Name', x: 36, w: 130 },
      { label: 'CNIC', x: 166, w: 95 },
      { label: 'Roll No', x: 261, w: 95 },
      { label: 'District', x: 356, w: 90 },
      { label: 'Status', x: 446, w: 120 },
      { label: 'Password', x: 566, w: 150 },
      { label: 'Verification', x: 716, w: 90 },
    ],
    otherPdfRows,
    y
  );

  // Needs Attention (if any)
  if (needsAttention.length > 0) {
    y = drawSectionTitle(doc, `Needs Attention — Password NOT MATCHING (${needsAttention.length})`, y);
    y = drawRows(
      doc,
      [
        { label: 'Role', x: 36, w: 100 },
        { label: 'Name', x: 136, w: 200 },
        { label: 'CNIC / ID', x: 336, w: 160 },
        { label: 'Email', x: 496, w: 310 },
      ],
      needsAttention.map((n) => [n.role, n.name, n.identifier, n.email]),
      y
    );
  }

  // Completeness Check on last page
  const totalResidentsDb = residentRows.length;
  const listedResidents = residentPdfRows.length;
  const totalStudentsDb = studentRows.length;
  const listedStudents = residentPdfRows.length + feeVerifiedPdfRows.length + blockedPdfRows.length + otherPdfRows.length;
  const uniqueAppCountDb = latestAppByStudent.size;
  const listedApplicants = listedApplicantIds.size;

  y = ensureSpace(doc, y, 80);
  doc.rect(36, y, 770, 68).fillAndStroke('#F4FBF7', '#015C3A');
  doc.fillColor('#013828').font('Helvetica-Bold').fontSize(10).text('Database Completeness Verification', 48, y + 10);
  doc.fillColor('#0F172A').font('Helvetica').fontSize(9);
  doc.text(`Residents in database: ${totalResidentsDb}, listed: ${listedResidents}`, 48, y + 26);
  doc.text(`Students in database: ${totalStudentsDb}, listed: ${listedStudents}`, 48, y + 40);
  doc.text(`Applicants (latest per student) in database: ${uniqueAppCountDb}, listed: ${listedApplicants}`, 48, y + 54);

  // Page numbers
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(i);
    doc
      .fillColor('#64748B')
      .font('Helvetica')
      .fontSize(8)
      .text(`University of Sindh Dormitory Portal  |  Page ${i + 1} of ${range.count}`, 36, 565, {
        width: 770,
        align: 'center',
      });
  }

  doc.end();
  await new Promise<void>((resolve, reject) => {
    stream.on('finish', resolve);
    stream.on('error', reject);
  });

  console.log(`\nGenerated ${OUT_FILE} (${range.count} pages)`);
  console.log(`Residents in database: ${totalResidentsDb}, listed: ${listedResidents}`);
  console.log(`Students in database: ${totalStudentsDb}, listed: ${listedStudents}`);
  console.log(`Applicants in database: ${uniqueAppCountDb}, listed: ${listedApplicants}`);
  if (needsAttention.length > 0) {
    console.log(`Needs attention (NOT MATCHING): ${needsAttention.length}`);
  }

  await AppDataSource.destroy();

  if (
    totalResidentsDb !== listedResidents ||
    totalStudentsDb !== listedStudents ||
    uniqueAppCountDb !== listedApplicants
  ) {
    console.error('COMPLETENESS CHECK FAILED: database counts do not match listed counts!');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Failed to generate Demo-Credentials.pdf:', err);
  process.exit(1);
});
