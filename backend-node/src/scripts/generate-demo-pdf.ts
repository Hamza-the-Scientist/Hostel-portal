import 'dotenv/config';
import * as fs from 'fs';
import * as path from 'path';
import PDFDocument from 'pdfkit';
import { AppDataSource } from '../config/database';
import { CategoryRule } from '../entities/CategoryRule';
import { District } from '../entities/District';
import { DistrictRule } from '../entities/DistrictRule';
import { Hostel } from '../entities/Hostel';
import {
  DEMO_ADMIN,
  DEMO_APPLICANTS,
  DEMO_BLOCKED_STUDENTS,
  DEMO_EXTRA_APPLICANTS,
  DEMO_RESIDENTS,
  DEMO_UNREGISTERED_RECORDS,
  STUDENT_DEMO_PASSWORD,
} from '../seeders/demo-data';

const OUT_DIR = path.resolve(__dirname, '..', '..', 'demo-docs');
const OUT_FILE = path.join(OUT_DIR, 'Demo-Credentials.pdf');

function computeExpectedOutcome(
  rec: (typeof DEMO_UNREGISTERED_RECORDS)[number],
  districtRules: DistrictRule[],
  categoryRules: CategoryRule[],
  districts: District[],
  hostels: Hostel[]
): string {
  const dist = districts.find((d) => d.name.trim().toLowerCase() === rec.district.trim().toLowerCase());
  const genderHostels = hostels.filter((h) => h.gender.toLowerCase() === rec.gender.toLowerCase());

  const activeDist = districtRules.filter((r) => r.isActive);
  const activeCat = categoryRules.filter((r) => r.isActive);

  let eligibleCount = 0;
  for (const h of genderHostels) {
    // District check
    let dRule: DistrictRule | undefined;
    if (dist) {
      dRule = activeDist.find((r) => r.scope === 'Hostel' && r.hostelId === h.hostelId && r.districtId === dist.districtId);
    }
    if (!dRule) dRule = activeDist.find((r) => r.scope === 'Hostel' && r.hostelId === h.hostelId && r.districtId === null);
    if (!dRule && dist) dRule = activeDist.find((r) => r.scope === 'Global' && r.districtId === dist.districtId);
    if (!dRule) dRule = activeDist.find((r) => r.scope === 'Global' && r.districtId === null);

    const distBlocked = dRule?.effect === 'Block';

    // Category check
    let cRule = activeCat.find((r) => r.scope === 'Hostel' && r.hostelId === h.hostelId && r.admissionCategory === rec.admissionCategory);
    if (!cRule) cRule = activeCat.find((r) => r.scope === 'Global' && r.admissionCategory === rec.admissionCategory);
    const catBlocked = cRule?.effect === 'Block';

    if (!distBlocked && !catBlocked) eligibleCount++;
  }

  if (eligibleCount === 0) {
    return `Registration succeeds, but blocked on Application tab (${rec.district} / ${rec.admissionCategory} blocked by active rules).`;
  }
  const docType = rec.semester >= 2 ? 'Student ID Card (Re-Allotment)' : 'Admission Challan (Fresh)';
  return `Eligible for ${eligibleCount} ${rec.gender} hostel(s); requires ${docType}; CPN ${rec.cpn.toFixed(2)}.`;
}

function drawTableHeader(doc: PDFKit.PDFDocument, cols: Array<{ label: string; x: number; w: number }>, y: number) {
  doc.save();
  doc.rect(36, y, 770, 20).fill('#015C3A');
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.5);
  for (const c of cols) {
    doc.text(c.label, c.x + 4, y + 6, { width: c.w - 8, ellipsis: true });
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

async function main() {
  await AppDataSource.initialize();

  const [districtRules, categoryRules, districts, hostels] = await Promise.all([
    AppDataSource.getRepository(DistrictRule).find({ where: { isActive: true } }),
    AppDataSource.getRepository(CategoryRule).find({ where: { isActive: true } }),
    AppDataSource.getRepository(District).find(),
    AppDataSource.getRepository(Hostel).find({ where: { isActive: true, isDeleted: false } }),
  ]);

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

  // Page 1 Header
  doc.rect(36, 30, 770, 48).fill('#015C3A');
  doc.fillColor('#D4AF37').font('Helvetica-Bold').fontSize(15).text('UNIVERSITY OF SINDH — DORMITORY PORTAL', 48, 40);
  doc.fillColor('#FFFFFF').font('Helvetica').fontSize(9.5).text(`Demo Credentials & Walkthrough Reference  |  Generated: ${generatedDate}`, 48, 60);

  // Red Warning Banner on Page 1
  doc.rect(36, 84, 770, 24).fillAndStroke('#FEF2F2', '#DC2626');
  doc
    .fillColor('#B91C1C')
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .text(
      'Demo credentials only. Contains plain passwords. Never commit, never share, never reuse in production.',
      46,
      92
    );

  let y = 122;
  const headings: string[] = [];

  // SECTION 1: Admin Login
  const s1 = '1. Admin Login';
  headings.push(s1);
  doc.fillColor('#013828').font('Helvetica-Bold').fontSize(12).text(s1, 36, y);
  y += 18;
  const adminCols = [
    { label: 'Role', x: 36, w: 120 },
    { label: 'Name', x: 156, w: 160 },
    { label: 'Email', x: 316, w: 240 },
    { label: 'Password', x: 556, w: 250 },
  ];
  y = drawTableHeader(doc, adminCols, y);
  doc.rect(36, y, 770, 20).fill('#F8FAFC');
  doc.fillColor('#0F172A').font('Helvetica').fontSize(8.5);
  doc.text('Admin', 40, y + 6, { width: 112 });
  doc.text(DEMO_ADMIN.name, 160, y + 6, { width: 152 });
  doc.text(DEMO_ADMIN.email, 320, y + 6, { width: 232 });
  doc.font('Helvetica-Bold').text(DEMO_ADMIN.password, 560, y + 6, { width: 242 });
  y += 32;

  // SECTION 2: Existing Residents
  const s2 = '2. Existing Residents (10 Seeded)';
  headings.push(s2);
  y = ensureSpace(doc, y, 60);
  doc.fillColor('#013828').font('Helvetica-Bold').fontSize(12).text(s2, 36, y);
  y += 18;
  const resCols = [
    { label: 'CNIC', x: 36, w: 110 },
    { label: 'Password', x: 146, w: 85 },
    { label: 'Name', x: 231, w: 140 },
    { label: 'Email', x: 371, w: 175 },
    { label: 'Hostel', x: 546, w: 185 },
    { label: 'Room', x: 731, w: 75 },
  ];
  y = drawTableHeader(doc, resCols, y);
  DEMO_RESIDENTS.forEach((r, idx) => {
    y = ensureSpace(doc, y, 20);
    if (y === 44) y = drawTableHeader(doc, resCols, y);
    if (idx % 2 === 1) doc.rect(36, y, 770, 18).fill('#F8FAFC');
    doc.fillColor('#0F172A').font('Helvetica').fontSize(8);
    doc.text(r.cnic, 40, y + 5, { width: 102 });
    doc.text(STUDENT_DEMO_PASSWORD, 150, y + 5, { width: 77 });
    doc.text(`${r.firstName} ${r.lastName}`, 235, y + 5, { width: 132 });
    doc.text(r.email, 375, y + 5, { width: 167 });
    doc.text(r.hostelName, 550, y + 5, { width: 177 });
    doc.text(r.roomPref, 735, y + 5, { width: 67 });
    y += 18;
  });
  y += 16;

  // SECTION 3: Fee-Verified Applicants (28 + 38 = 66)
  const allApplicants = [...DEMO_APPLICANTS, ...DEMO_EXTRA_APPLICANTS];
  const s3 = `3. Fee-Verified Applicants (${allApplicants.length} Seeded — Round 1 Merit Pool)`;
  headings.push(s3);
  y = ensureSpace(doc, y, 60);
  doc.fillColor('#013828').font('Helvetica-Bold').fontSize(12).text(s3, 36, y);
  y += 18;
  const appCols = [
    { label: 'CNIC', x: 36, w: 112 },
    { label: 'Password', x: 148, w: 85 },
    { label: 'Name', x: 233, w: 155 },
    { label: 'Gender', x: 388, w: 62 },
    { label: 'District', x: 450, w: 130 },
    { label: 'CPN', x: 580, w: 80 },
    { label: 'Category', x: 660, w: 146 },
  ];
  y = drawTableHeader(doc, appCols, y);
  allApplicants.forEach((a, idx) => {
    y = ensureSpace(doc, y, 20);
    if (y === 44) y = drawTableHeader(doc, appCols, y);
    if (idx % 2 === 1) doc.rect(36, y, 770, 18).fill('#F8FAFC');
    doc.fillColor('#0F172A').font('Helvetica').fontSize(7.8);
    doc.text(a.cnic, 40, y + 5, { width: 104 });
    doc.text(STUDENT_DEMO_PASSWORD, 152, y + 5, { width: 77 });
    doc.text(`${a.firstName} ${a.lastName}`, 237, y + 5, { width: 147 });
    doc.text(a.gender, 392, y + 5, { width: 54 });
    doc.text(a.district, 454, y + 5, { width: 122 });
    doc.text(a.cpn.toFixed(2), 584, y + 5, { width: 72 });
    doc.text(a.admissionCategory, 664, y + 5, { width: 138 });
    y += 18;
  });
  y += 16;

  // SECTION 4: Blocked-District Students
  const s4 = '4. Blocked-District Students (3 Seeded)';
  headings.push(s4);
  y = ensureSpace(doc, y, 60);
  doc.fillColor('#013828').font('Helvetica-Bold').fontSize(12).text(s4, 36, y);
  y += 18;
  const blkCols = [
    { label: 'CNIC', x: 36, w: 105 },
    { label: 'Password', x: 141, w: 80 },
    { label: 'Name', x: 221, w: 120 },
    { label: 'District', x: 341, w: 105 },
    { label: 'Expected Result', x: 446, w: 360 },
  ];
  y = drawTableHeader(doc, blkCols, y);
  DEMO_BLOCKED_STUDENTS.forEach((b, idx) => {
    y = ensureSpace(doc, y, 22);
    if (y === 44) y = drawTableHeader(doc, blkCols, y);
    if (idx % 2 === 1) doc.rect(36, y, 770, 20).fill('#F8FAFC');
    doc.fillColor('#0F172A').font('Helvetica').fontSize(8);
    doc.text(b.cnic, 40, y + 6, { width: 97 });
    doc.text(STUDENT_DEMO_PASSWORD, 145, y + 6, { width: 72 });
    doc.text(`${b.firstName} ${b.lastName}`, 225, y + 6, { width: 112 });
    doc.text(b.district, 345, y + 6, { width: 97 });
    doc.text(b.expectedResult, 450, y + 6, { width: 352, ellipsis: true });
    y += 20;
  });
  y += 16;

  // SECTION 5: Students to Register Manually
  const s5 = '5. Students to Register Manually (12 Unregistered University Records)';
  headings.push(s5);
  y = ensureSpace(doc, y, 65);
  doc.fillColor('#013828').font('Helvetica-Bold').fontSize(12).text(s5, 36, y);
  y += 18;
  const regCols = [
    { label: 'CNIC', x: 36, w: 92 },
    { label: 'Roll No', x: 128, w: 78 },
    { label: 'Email', x: 206, w: 148 },
    { label: 'Phone / Pass', x: 354, w: 90 },
    { label: 'Scenario', x: 444, w: 166 },
    { label: 'Expected Outcome (Live Rules)', x: 610, w: 196 },
  ];
  y = drawTableHeader(doc, regCols, y);
  DEMO_UNREGISTERED_RECORDS.forEach((u, idx) => {
    const outcome = computeExpectedOutcome(u, districtRules, categoryRules, districts, hostels);
    y = ensureSpace(doc, y, 28);
    if (y === 44) y = drawTableHeader(doc, regCols, y);
    if (idx % 2 === 1) doc.rect(36, y, 770, 26).fill('#F8FAFC');
    doc.fillColor('#0F172A').font('Helvetica').fontSize(7.4);
    doc.text(u.cnic, 40, y + 4, { width: 84 });
    doc.text(u.rollNumber, 132, y + 4, { width: 70 });
    doc.text(u.email, 210, y + 4, { width: 140 });
    doc.text(`${u.phone}\n${STUDENT_DEMO_PASSWORD}`, 358, y + 4, { width: 82 });
    doc.text(u.scenario, 448, y + 4, { width: 158 });
    doc.text(outcome, 614, y + 4, { width: 188 });
    y += 26;
  });
  y += 18;

  // SECTION 6: URLs and Recommended Demo Order
  const s6 = '6. URLs and Recommended Demo Order';
  headings.push(s6);
  y = ensureSpace(doc, y, 160);
  doc.fillColor('#013828').font('Helvetica-Bold').fontSize(12).text(s6, 36, y);
  y += 18;

  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(9).text('System URLs:', 36, y);
  y += 14;
  doc.font('Helvetica').fontSize(8.5);
  doc.text('• Frontend Portal:  http://localhost:4200', 46, y); y += 13;
  doc.text('• Backend API:      http://localhost:5000/api', 46, y); y += 13;
  doc.text('• phpMyAdmin:       http://localhost/phpmyadmin  (Database: sindh_dormitory)', 46, y); y += 18;

  doc.font('Helvetica-Bold').fontSize(9).text('Recommended Demo Walkthrough Order:', 36, y);
  y += 14;
  doc.font('Helvetica').fontSize(8.5);
  const steps = [
    '1. Register a manual student from Section 5 (verify CNIC + Roll No lookup against University records).',
    '2. Complete SUH-1 Profile & upload required documents (Admission Challan for Fresh; Student ID Card for Re-Allotment).',
    '3. Apply for eligible hostels, drag-and-drop preferences, and Confirm Details (triggers Rs. 100 Processing Fee challan).',
    '4. Download Rs. 100 challan PDF, submit deposit slip, and log in as Admin to verify payment (moves app to Under Process).',
    '5. Test a Blocked-District student from Section 4 to demonstrate the red eligibility banner and 403 server enforcement.',
    '6. As Admin, open Seat Distribution -> Preview & Distribute Seats (automatic proportional district quotas).',
    '7. Open Merit & Allocation -> Run Eligibility Check -> Generate Merit List -> Preview & Allocate Rooms (8 Male + 8 Female seats; remaining applicants waitlisted).',
    '8. Submit Rs. 12,000 Final Allocation Fee slip as allocated student, verify as Admin -> Resident becomes Active with Resident Card & My Hostel.',
  ];
  for (const st of steps) {
    y = ensureSpace(doc, y, 14);
    doc.text(st, 46, y, { width: 750 });
    y += 13;
  }

  // Add page numbers to all pages
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(i);
    doc
      .fillColor('#64748B')
      .font('Helvetica')
      .fontSize(8)
      .text(`Page ${i + 1} of ${range.count}  |  University of Sindh Dormitory Portal`, 36, 560, {
        width: 770,
        align: 'center',
      });
  }

  doc.end();
  await new Promise<void>((resolve, reject) => {
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });

  await AppDataSource.destroy();
  console.log(`Generated PDF: ${OUT_FILE}`);
  console.log(`Total pages: ${range.count}`);
  console.log('Section headings:');
  headings.forEach((h) => console.log(`  - ${h}`));
}

main().catch((err) => {
  console.error('PDF generation failed:', err);
  process.exit(1);
});
