import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

export interface ResidentCardData {
  cardNumber: string;
  cardToken: string;
  fullName: string;
  fatherName: string;
  surname: string;
  bloodGroup: string;
  permanentAddress: string;
  category: string;
  cnic: string;
  rollNumber: string;
  department: string;
  program: string;
  yearLabel: string;
  hostelName: string;
  blockName: string;
  roomNumber: string;
  bedLabel: string;
  session: string;
  validUpto: string;
  wardenName: string | null;
  wardenPhone: string | null;
  photoPath: string | null;
}

const LOGO_PATH = path.resolve(__dirname, '..', '..', 'assets', 'university-logo.png');

const GREEN = '#015C3A';
const DARK_GREEN = '#013828';
const GOLD = '#C9A227';
const LIGHT_GOLD = '#F5DC7A';
const RED = '#B91C1C';

export function formatResidentCardNumber(session: string, residentId: number): string {
  const yearMatch = String(session || '').match(/\d{4}/);
  const startYear = yearMatch ? yearMatch[0] : String(new Date().getFullYear());
  return `HR-${startYear}-${String(residentId).padStart(6, '0')}`;
}

export function computeValidUptoLabel(academicYear: string): string {
  const month = (process.env.RESIDENT_CARD_VALID_MONTH || 'AUGUST').trim().toUpperCase() || 'AUGUST';
  const years = String(academicYear || '').match(/\d{4}/g);
  const endYear = years && years.length > 0 ? years[years.length - 1] : String(new Date().getFullYear() + 1);
  return `${month} ${endYear}`;
}

export function formatCategoryDisplay(cat?: string | null): string {
  if (cat === 'SelfFinance') return 'Self Finance';
  if (cat === 'Evening') return 'Evening';
  return 'Merit';
}

export function getVerifyUrl(cardToken: string): string {
  const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:4200').replace(/\/+$/, '');
  return `${frontendUrl}/verify/${cardToken}`;
}

export async function generateQrDataUrl(cardToken: string): Promise<string> {
  return QRCode.toDataURL(getVerifyUrl(cardToken), {
    width: 160,
    margin: 1,
    color: { dark: DARK_GREEN, light: '#FFFFFF' },
  });
}

function getInitials(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'SU';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export async function generateResidentCardPdfBuffer(data: ResidentCardData): Promise<Buffer> {
  const verifyUrl = getVerifyUrl(data.cardToken);
  const qrBuffer = await QRCode.toBuffer(verifyUrl, {
    type: 'png',
    width: 180,
    margin: 1,
    color: { dark: DARK_GREEN, light: '#FFFFFF' },
  });

  // CR80 landscape: 85.6 mm x 54 mm -> 242.65 pt x 153.07 pt; 3 mm radius -> 8.5 pt
  const W = 242.65;
  const H = 153.07;
  const R = 8.5;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: [W, H], margin: 0, autoFirstPage: false });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // ════════════════════════════════════════════════════════════════════════
    // PAGE 1: FRONT
    // ════════════════════════════════════════════════════════════════════════
    doc.addPage({ size: [W, H], margin: 0 });
    doc.save();
    doc.roundedRect(0, 0, W, H, R).clip();

    // White body background
    doc.rect(0, 0, W, H).fill('#FFFFFF');

    // Green header (~17 mm = 48 pt -> scaled cleanly to 42 pt so body & footer breathe)
    const fHeaderH = 42;
    doc.rect(0, 0, W, fHeaderH).fill(GREEN);
    doc.rect(0, fHeaderH, W, 2).fill(GOLD);

    let logoEndX = 8;
    if (fs.existsSync(LOGO_PATH)) {
      try {
        doc.image(LOGO_PATH, 7, 5, { width: 30, height: 30 });
        logoEndX = 41;
      } catch {
        logoEndX = 8;
      }
    }

    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text('UNIVERSITY OF SINDH', logoEndX, 6, { width: 128, ellipsis: true });
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica')
      .fontSize(6)
      .text('JAMSHORO, SINDH, PAKISTAN.', logoEndX, 17, { width: 128, ellipsis: true });
    doc
      .fillColor(LIGHT_GOLD)
      .font('Helvetica-Bold')
      .fontSize(6.5)
      .text(data.hostelName || 'University Hostel', logoEndX, 26, { width: 132, ellipsis: true });

    // Right badge: HOSTEL / RESIDENT CARD
    doc
      .fillColor(GOLD)
      .font('Helvetica-Bold')
      .fontSize(6.8)
      .text('HOSTEL /', W - 70, 9, { width: 63, align: 'right', lineBreak: false })
      .text('RESIDENT CARD', W - 70, 18, { width: 63, align: 'right', lineBreak: false });

    // Left Photo Box (~22x27 mm scaled proportionally inside body: 54 x 66 pt)
    const photoX = 8;
    const photoY = 48;
    const photoW = 54;
    const photoH = 66;
    doc.rect(photoX, photoY, photoW, photoH).fill('#F8FAFC');
    doc.rect(photoX, photoY, photoW, photoH).lineWidth(0.8).strokeColor(GREEN).stroke();

    let photoDrawn = false;
    if (data.photoPath && fs.existsSync(data.photoPath)) {
      try {
        doc.save();
        doc.rect(photoX + 0.8, photoY + 0.8, photoW - 1.6, photoH - 1.6).clip();
        doc.image(data.photoPath, photoX + 0.8, photoY + 0.8, {
          cover: [photoW - 1.6, photoH - 1.6],
          align: 'center',
          valign: 'center',
        });
        doc.restore();
        photoDrawn = true;
      } catch {
        photoDrawn = false;
      }
    }
    if (!photoDrawn) {
      doc
        .fillColor(GREEN)
        .font('Helvetica-Bold')
        .fontSize(14)
        .text(getInitials(data.fullName), photoX, photoY + 24, { width: photoW, align: 'center' });
    }

    // Top-right ID #
    doc
      .fillColor('#475569')
      .font('Helvetica')
      .fontSize(6)
      .text('ID #', 67, 48, { width: 168, align: 'right', lineBreak: false });
    doc
      .fillColor(DARK_GREEN)
      .font('Times-BoldItalic')
      .fontSize(6.5)
      .text(data.cardNumber, 150, 55, { width: 85, align: 'right', lineBreak: false, ellipsis: true });

    // Labelled Fields (Helvetica labels, Times-BoldItalic values)
    const fx = 67;
    const fw = 104;
    let fy = 48;

    doc.fillColor('#475569').font('Helvetica').fontSize(6).text('Name:', fx, fy, { lineBreak: false });
    doc
      .fillColor('#0F172A')
      .font('Times-BoldItalic')
      .fontSize(7.5)
      .text((data.fullName || '—').toUpperCase(), fx, fy + 7, { width: 108, lineBreak: false, ellipsis: true });

    fy += 18;
    doc.fillColor('#475569').font('Helvetica').fontSize(6).text('Roll No:', fx, fy, { lineBreak: false });
    doc
      .fillColor('#0F172A')
      .font('Times-BoldItalic')
      .fontSize(6.8)
      .text(data.rollNumber || '—', fx + 27, fy - 0.5, { width: fw + 35, lineBreak: false, ellipsis: true });

    fy += 11;
    doc.fillColor('#475569').font('Helvetica').fontSize(6).text('Block / Room / Bed:', fx, fy, { lineBreak: false });
    const locVal = `${data.blockName || '—'} / R-${data.roomNumber || '—'} / ${data.bedLabel || '—'}`;
    doc
      .fillColor('#0F172A')
      .font('Times-BoldItalic')
      .fontSize(6.6)
      .text(locVal, fx, fy + 7, { width: 165, lineBreak: false, ellipsis: true });

    fy += 18;
    doc.fillColor('#475569').font('Helvetica').fontSize(6).text('Valid Upto:', fx, fy, { lineBreak: false });
    doc
      .fillColor(RED)
      .font('Times-BoldItalic')
      .fontSize(6.8)
      .text(data.validUpto, fx + 34, fy - 0.5, { width: 72, lineBreak: false, ellipsis: true });

    // Bottom-right Signature Line (no signature image)
    doc.moveTo(W - 68, 110).lineTo(W - 8, 110).lineWidth(0.6).strokeColor('#334155').stroke();
    doc
      .fillColor('#334155')
      .font('Helvetica-Bold')
      .fontSize(6)
      .text('HOSTEL PROVOST', W - 70, 112, { width: 64, align: 'center', lineBreak: false });

    // Bottom Gold Stripe & Green Band
    const fFooterH = 26;
    doc.rect(0, H - fFooterH - 2, W, 2).fill(GOLD);
    doc.rect(0, H - fFooterH, W, fFooterH).fill(GREEN);
    doc
      .fillColor(LIGHT_GOLD)
      .font('Helvetica-Bold')
      .fontSize(6.3)
      .text(`${data.program || 'Degree Program'} — ${data.department || 'Department'}`, 8, H - fFooterH + 4, {
        width: W - 16,
        lineBreak: false,
        ellipsis: true,
      });
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(6.3)
      .text(`SESSION ${data.session} - ${data.yearLabel}`, 8, H - fFooterH + 14, {
        width: W - 16,
        lineBreak: false,
        ellipsis: true,
      });

    doc.restore();

    // ════════════════════════════════════════════════════════════════════════
    // PAGE 2: BACK
    // ════════════════════════════════════════════════════════════════════════
    doc.addPage({ size: [W, H], margin: 0 });
    doc.save();
    doc.roundedRect(0, 0, W, H, R).clip();

    // White body background
    doc.rect(0, 0, W, H).fill('#FFFFFF');

    // Green header
    const bHeaderH = 42;
    doc.rect(0, 0, W, bHeaderH).fill(GREEN);
    doc.rect(0, bHeaderH, W, 2).fill(GOLD);

    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(8.2)
      .text(data.hostelName || 'University Hostel', 8, 9, { width: W - 68, lineBreak: false, ellipsis: true });
    doc
      .fillColor(LIGHT_GOLD)
      .font('Helvetica-Bold')
      .fontSize(6.2)
      .text('UNIVERSITY OF SINDH HOSTELS', 8, 21, { width: W - 68, lineBreak: false, ellipsis: true });

    // QR Code in white tile at top right (at least 17 mm = 48.2 pt; 48.5 pt tile)
    const qrTile = 48.5;
    const qrX = W - qrTile - 6;
    const qrY = 4;
    doc.roundedRect(qrX, qrY, qrTile, qrTile, 3).fill('#FFFFFF');
    doc.roundedRect(qrX, qrY, qrTile, qrTile, 3).lineWidth(0.7).strokeColor(GOLD).stroke();
    doc.image(qrBuffer, qrX + 2, qrY + 2, { width: qrTile - 4, height: qrTile - 4 });

    // Faint University Seal Watermark (~8% opacity)
    if (fs.existsSync(LOGO_PATH)) {
      try {
        doc.save();
        doc.opacity(0.08);
        doc.image(LOGO_PATH, (W - 60) / 2, 50, { width: 60, height: 60 });
        doc.restore();
      } catch {
        // ignore watermark failure
      }
    }

    // Back Fields (Helvetica labels, Times-BoldItalic values, min 6 pt)
    const bx = 8;
    const bFullW = W - 16;
    const bTopW = W - qrTile - 18;
    let by = 48;

    const drawInlineField = (label: string, val: string, x: number, y: number, totalW: number, labelW: number) => {
      doc.fillColor('#475569').font('Helvetica').fontSize(6).text(label, x, y, { width: labelW, lineBreak: false });
      doc
        .fillColor('#0F172A')
        .font('Times-BoldItalic')
        .fontSize(6.5)
        .text(val || '—', x + labelW, y - 0.3, { width: totalW - labelW, lineBreak: false, ellipsis: true });
    };

    drawInlineField("Father's Name:", data.fatherName || '—', bx, by, bTopW, 47);
    by += 10;
    drawInlineField('Surname:', data.surname || '—', bx, by, bTopW, 33);
    drawInlineField('Blood Group:', data.bloodGroup || '—', bx + 98, by, bTopW - 98, 42);
    by += 10;

    // Address wraps to max 2 lines then ellipsis
    doc.fillColor('#475569').font('Helvetica').fontSize(6).text('Address:', bx, by, { width: 29, lineBreak: false });
    doc
      .fillColor('#0F172A')
      .font('Times-BoldItalic')
      .fontSize(6.2)
      .text(data.permanentAddress || '—', bx + 29, by - 0.2, {
        width: bFullW - 29,
        height: 16,
        ellipsis: true,
      });
    by += 16.5;

    drawInlineField('Category:', data.category || 'Merit', bx, by, 98, 32);
    drawInlineField('Department:', data.department || '—', bx + 98, by, bFullW - 98, 40);
    by += 10;

    if (data.wardenName && data.wardenName !== 'Not available') {
      const wardenLine = [data.wardenName, data.wardenPhone].filter(Boolean).join(' • ');
      drawInlineField('Warden:', wardenLine, bx, by, bFullW, 28);
    }

    // Bottom Gold Stripe & Green Band with 13 CNIC digit boxes
    const bFooterH = 34;
    doc.rect(0, H - bFooterH - 2, W, 2).fill(GOLD);
    doc.rect(0, H - bFooterH, W, bFooterH).fill(GREEN);

    const digits = String(data.cnic || '').replace(/\D/g, '').padEnd(13, ' ').slice(0, 13);
    const boxW = 13.5;
    const boxH = 14;
    const gap = 1.6;
    const dashW = 5;
    const totalCnicW = 13 * boxW + 12 * gap + 2 * dashW;
    let cx = (W - totalCnicW) / 2;
    const cy = H - bFooterH + 4;

    for (let i = 0; i < 13; i++) {
      doc.roundedRect(cx, cy, boxW, boxH, 1.5).fill('#FFFFFF');
      doc
        .fillColor(DARK_GREEN)
        .font('Helvetica-Bold')
        .fontSize(8)
        .text(digits[i] || '', cx, cy + 3, { width: boxW, align: 'center', lineBreak: false });
      cx += boxW + gap;
      if (i === 4 || i === 11) {
        doc
          .fillColor('#FFFFFF')
          .font('Helvetica-Bold')
          .fontSize(8)
          .text('-', cx - 0.5, cy + 3, { width: dashW, align: 'center', lineBreak: false });
        cx += dashW;
      }
    }

    doc
      .fillColor('#E2E8F0')
      .font('Helvetica')
      .fontSize(6)
      .text(
        'Property of University of Sindh. If found, please return to Hostel Office.',
        6,
        H - 12,
        { width: W - 12, height: 9, align: 'center', lineBreak: false, ellipsis: true }
      );

    doc.restore();
    doc.end();
  });
}
