import PDFDocument from 'pdfkit';
import { Challan } from '../entities/Challan';
import { AdminSettings } from '../entities/AdminSettings';
import { PaymentSubmission } from '../entities/PaymentSubmission';

export interface ChallanStudentInfo {
  fullName: string;
  rollNumber: string;
  cnic: string;
  department: string;
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function belowThousandToWords(n: number): string {
  let out = '';
  if (n >= 100) {
    out += `${ONES[Math.floor(n / 100)]} Hundred `;
    n %= 100;
  }
  if (n >= 20) {
    out += `${TENS[Math.floor(n / 10)]} `;
    n %= 10;
  }
  if (n > 0) {
    out += `${ONES[n]} `;
  }
  return out.trim();
}

export function amountToWords(amount: number): string {
  const whole = Math.floor(Math.max(0, amount));
  if (whole === 0) return 'Zero Rupees Only';

  const parts: string[] = [];
  const millions = Math.floor(whole / 1_000_000);
  const thousands = Math.floor((whole % 1_000_000) / 1_000);
  const rest = whole % 1_000;

  if (millions > 0) parts.push(`${belowThousandToWords(millions)} Million`);
  if (thousands > 0) parts.push(`${belowThousandToWords(thousands)} Thousand`);
  if (rest > 0) parts.push(belowThousandToWords(rest));

  return `${parts.join(' ')} Rupees Only`;
}

export function formatChallanTypeLabel(type: string): string {
  switch (type) {
    case 'ProcessingFee':
      return 'Hostel Application Processing Fee';
    case 'FinalAllocationFee':
      return 'Final Hostel Allocation Fee';
    case 'AnnualResidentFee':
      return 'Annual Resident Hostel Fee';
    default:
      return type || 'Hostel Fee';
  }
}

function formatDate(d: Date | string | null | undefined): string {
  if (!d) return '—';
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return String(d);
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function drawCopyBlock(
  doc: PDFKit.PDFDocument,
  copyTitle: string,
  topY: number,
  challan: Challan,
  student: ChallanStudentInfo,
  settings: AdminSettings
): void {
  const left = 40;
  const width = 515;
  const amt = Number(challan.amount ?? 0);

  // Outer border
  doc.rect(left, topY, width, 355).lineWidth(1).strokeColor('#015C3A').stroke();

  // Header band
  doc.rect(left, topY, width, 46).fill('#015C3A');
  doc
    .fillColor('#FFFFFF')
    .font('Helvetica-Bold')
    .fontSize(13)
    .text('UNIVERSITY OF SINDH, JAMSHORO', left + 12, topY + 9, { width: 350 });
  doc
    .fillColor('#D4AF37')
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .text('DIRECTORATE OF HOSTELS & DORMITORIES', left + 12, topY + 26, { width: 350 });

  // Copy badge on top-right
  doc
    .rect(left + width - 122, topY + 11, 110, 24)
    .fill('#D4AF37');
  doc
    .fillColor('#013828')
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .text(copyTitle.toUpperCase(), left + width - 122, topY + 18, {
      width: 110,
      align: 'center',
    });

  // Challan metadata row
  let y = topY + 56;
  doc.fillColor('#1a202c').font('Helvetica-Bold').fontSize(9.5);
  doc.text(`Challan No: ${challan.challanNumber}`, left + 12, y);
  doc.text(`Issued: ${formatDate(challan.issuedAt || challan.createdAt)}`, left + 215, y);
  doc.fillColor('#9b2c2c').text(`Due Date: ${formatDate(challan.dueAt || challan.dueDate)}`, left + 365, y);

  y += 18;
  doc.moveTo(left + 10, y).lineTo(left + width - 10, y).lineWidth(0.5).strokeColor('#cbd5e1').stroke();

  // Student & Fee info two-column grid
  y += 8;
  const rows: Array<[string, string, string, string]> = [
    ['Student Name', student.fullName, 'Roll / Reg No.', student.rollNumber],
    ['CNIC No.', student.cnic, 'Department', student.department],
    ['Challan Type', formatChallanTypeLabel(challan.type), 'Academic Year', challan.academicYear || '—'],
  ];

  for (const [k1, v1, k2, v2] of rows) {
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#475569').text(`${k1}:`, left + 12, y, { width: 82 });
    doc.font('Helvetica').fontSize(9).fillColor('#0f172a').text(v1 || '—', left + 96, y, { width: 160 });
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#475569').text(`${k2}:`, left + 270, y, { width: 82 });
    doc.font('Helvetica').fontSize(9).fillColor('#0f172a').text(v2 || '—', left + 354, y, { width: 150 });
    y += 18;
  }

  // Amount highlight box
  y += 4;
  doc.rect(left + 12, y, width - 24, 40).fillAndStroke('#f4fbf7', '#015C3A');
  doc.fillColor('#015C3A').font('Helvetica-Bold').fontSize(11).text(
    `Amount Payable: PKR ${amt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    left + 22,
    y + 7
  );
  doc.fillColor('#334155').font('Helvetica').fontSize(8.5).text(
    `In Words: ${amountToWords(amt)}`,
    left + 22,
    y + 23,
    { width: width - 44 }
  );

  // Bank Details box
  y += 50;
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#015C3A').text('BANK DEPOSIT DETAILS', left + 12, y);
  y += 13;
  doc.font('Helvetica').fontSize(8.5).fillColor('#1e293b');
  doc.text(`Bank: ${settings.bankName || 'HBL - University of Sindh Branch'}  |  Branch: ${settings.branchName || 'Jamshoro Campus'}`, left + 12, y, { width: width - 24 });
  y += 13;
  doc.text(`Account Title: ${settings.accountTitle || 'University of Sindh Hostel Account'}  |  A/C / IBAN: ${settings.accountNumberOrIban || '—'}`, left + 12, y, { width: width - 24 });
  y += 15;
  doc.font('Helvetica-Oblique').fontSize(7.8).fillColor('#475569').text(
    `Instructions: ${settings.paymentInstructions || 'Deposit at designated bank branch and upload the stamped slip.'}`,
    left + 12,
    y,
    { width: width - 24 }
  );

  // Signature line at bottom of copy
  const sigY = topY + 332;
  doc.moveTo(left + 18, sigY).lineTo(left + 165, sigY).lineWidth(0.6).strokeColor('#64748b').stroke();
  doc.moveTo(left + width - 175, sigY).lineTo(left + width - 18, sigY).lineWidth(0.6).strokeColor('#64748b').stroke();
  doc.font('Helvetica').fontSize(8).fillColor('#475569');
  doc.text('Depositor Signature', left + 18, sigY + 4, { width: 147, align: 'center' });
  doc.text('Bank Officer Stamp & Sign', left + width - 175, sigY + 4, { width: 157, align: 'center' });
}

export async function generateChallanPdfBuffer(
  challan: Challan,
  student: ChallanStudentInfo,
  settings: AdminSettings
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 0 });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    drawCopyBlock(doc, 'Bank Copy', 35, challan, student, settings);

    // Cut line in middle of A4 (height 841.89)
    const cutY = 418;
    doc
      .save()
      .moveTo(30, cutY)
      .lineTo(565, cutY)
      .dash(5, { space: 4 })
      .lineWidth(0.8)
      .strokeColor('#64748b')
      .stroke()
      .restore();
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor('#64748b')
      .text('--- CUT HERE ---', 0, cutY - 4, { width: 595, align: 'center' });

    drawCopyBlock(doc, 'Student Copy', 442, challan, student, settings);

    doc.end();
  });
}

export async function generateReceiptPdfBuffer(
  challan: Challan,
  submission: PaymentSubmission | null,
  student: ChallanStudentInfo,
  settings: AdminSettings
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 45 });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const amt = Number(challan.amount ?? 0);

    doc.rect(45, 45, 505, 70).fill('#015C3A');
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(16).text('UNIVERSITY OF SINDH, JAMSHORO', 60, 60);
    doc.fillColor('#D4AF37').font('Helvetica-Bold').fontSize(10.5).text('OFFICIAL HOSTEL PAYMENT RECEIPT', 60, 84);

    doc.rect(45, 130, 505, 34).fillAndStroke('#dcfce7', '#166534');
    doc.fillColor('#166534').font('Helvetica-Bold').fontSize(12).text('PAYMENT VERIFIED', 45, 141, {
      width: 505,
      align: 'center',
    });

    let y = 185;
    const fields: Array<[string, string]> = [
      ['Challan Number', challan.challanNumber],
      ['Fee Type', formatChallanTypeLabel(challan.type)],
      ['Academic Year', challan.academicYear || '—'],
      ['Student Name', student.fullName],
      ['Roll / Registration No.', student.rollNumber],
      ['CNIC Number', student.cnic],
      ['Department', student.department],
      ['Amount Paid', `PKR ${amt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (${amountToWords(amt)})`],
      ['Transaction / Receipt ID', submission?.transactionRef || challan.transactionReference || '—'],
      ['Deposit Date', formatDate(submission?.depositDate || challan.paymentDate)],
      ['Payment Method', submission?.paymentMethod || challan.paymentMethod || 'Manual'],
      ['Verified At', formatDate(submission?.verifiedAt || challan.verifiedAt)],
      ['Deposited Bank', `${settings.bankName || 'HBL'} (${settings.branchName || 'Jamshoro'})`],
    ];

    for (const [k, v] of fields) {
      doc.rect(45, y, 505, 24).lineWidth(0.5).strokeColor('#cbd5e1').stroke();
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#475569').text(k, 55, y + 7, { width: 170 });
      doc.font('Helvetica').fontSize(9.5).fillColor('#0f172a').text(v, 235, y + 7, { width: 305 });
      y += 24;
    }

    y += 30;
    doc.font('Helvetica-Oblique').fontSize(8.5).fillColor('#64748b').text(
      'This is a system-generated verified payment receipt from the University of Sindh Dormitory Portal.',
      45,
      y,
      { width: 505, align: 'center' }
    );

    doc.end();
  });
}
