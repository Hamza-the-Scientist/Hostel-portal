import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

export interface ResidentCardData {
  cardNumber: string;
  cardToken: string;
  fullName: string;
  fatherName: string;
  rollNumber: string;
  department: string;
  hostelName: string;
  roomNumber: string;
  bedLabel: string;
  session: string;
  photoPath: string | null;
}

const LOGO_PATH = path.resolve(__dirname, '..', '..', 'assets', 'university-logo.png');

export async function generateResidentCardPdfBuffer(data: ResidentCardData): Promise<Buffer> {
  const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:4200').replace(/\/+$/, '');
  const verifyUrl = `${frontendUrl}/verify/${data.cardToken}`;
  const qrBuffer = await QRCode.toBuffer(verifyUrl, {
    type: 'png',
    width: 140,
    margin: 1,
    color: { dark: '#013828', light: '#FFFFFF' },
  });

  // CR80 landscape: 85.6 mm x 54 mm -> 242.65 pt x 153.07 pt
  const W = 242.65;
  const H = 153.07;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: [W, H], margin: 0 });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Card background
    doc.rect(0, 0, W, H).fill('#FFFFFF');

    // Deep green header band
    doc.rect(0, 0, W, 30).fill('#015C3A');
    doc.rect(0, 30, W, 2.5).fill('#D4AF37');

    let textStartX = 8;
    if (fs.existsSync(LOGO_PATH)) {
      try {
        doc.image(LOGO_PATH, 7, 4, { width: 22, height: 22 });
        textStartX = 33;
      } catch {
        // fallback to text only
      }
    }

    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .text('UNIVERSITY OF SINDH, JAMSHORO', textStartX, 6, { width: 135 });
    doc
      .fillColor('#D4AF37')
      .font('Helvetica-Bold')
      .fontSize(6)
      .text('DIRECTORATE OF HOSTELS', textStartX, 16, { width: 135 });

    // RESIDENT CARD badge on top-right
    doc.rect(W - 68, 7, 61, 15).fill('#D4AF37');
    doc
      .fillColor('#013828')
      .font('Helvetica-Bold')
      .fontSize(6.5)
      .text('RESIDENT CARD', W - 68, 11.5, { width: 61, align: 'center' });

    // Student photo box (left)
    const photoX = 8;
    const photoY = 38;
    const photoW = 46;
    const photoH = 54;
    doc.rect(photoX, photoY, photoW, photoH).lineWidth(0.8).strokeColor('#015C3A').stroke();
    let photoDrawn = false;
    if (data.photoPath && fs.existsSync(data.photoPath)) {
      try {
        doc.image(data.photoPath, photoX + 1, photoY + 1, {
          fit: [photoW - 2, photoH - 2],
          align: 'center',
          valign: 'center',
        });
        photoDrawn = true;
      } catch {
        photoDrawn = false;
      }
    }
    if (!photoDrawn) {
      doc
        .fillColor('#64748b')
        .font('Helvetica-Bold')
        .fontSize(6)
        .text('NO PHOTO', photoX, photoY + 23, { width: photoW, align: 'center' });
    }

    // Card details (middle)
    const infoX = 60;
    const infoW = 122;
    let y = 37;
    doc.fillColor('#013828').font('Helvetica-Bold').fontSize(8.2).text(data.fullName.toUpperCase(), infoX, y, {
      width: infoW,
      ellipsis: true,
    });
    y += 11;
    doc.fillColor('#334155').font('Helvetica').fontSize(6.2);
    doc.text(`S/D/o: ${data.fatherName || '—'}`, infoX, y, { width: infoW, ellipsis: true });
    y += 9;
    doc.text(`Roll: ${data.rollNumber}`, infoX, y, { width: infoW, ellipsis: true });
    y += 9;
    doc.text(`Dept: ${data.department}`, infoX, y, { width: infoW, ellipsis: true });
    y += 9;
    doc.fillColor('#015C3A').font('Helvetica-Bold').fontSize(6.4);
    doc.text(`${data.hostelName}`, infoX, y, { width: infoW, ellipsis: true });
    y += 9;
    doc.fillColor('#0f172a').font('Helvetica').fontSize(6.2);
    doc.text(`Room ${data.roomNumber} | Bed ${data.bedLabel}`, infoX, y, { width: infoW, ellipsis: true });
    y += 9;
    doc.text(`Session: ${data.session}`, infoX, y, { width: infoW, ellipsis: true });

    // QR Code (right)
    const qrSize = 50;
    const qrX = W - qrSize - 7;
    const qrY = 38;
    doc.image(qrBuffer, qrX, qrY, { width: qrSize, height: qrSize });
    doc
      .fillColor('#475569')
      .font('Helvetica')
      .fontSize(5)
      .text('Scan to Verify', qrX, qrY + qrSize + 2, { width: qrSize, align: 'center' });

    // Bottom bar
    doc.rect(0, H - 20, W, 20).fill('#f4fbf7');
    doc.moveTo(0, H - 20).lineTo(W, H - 20).lineWidth(0.5).strokeColor('#cbd5e1').stroke();
    doc
      .fillColor('#015C3A')
      .font('Helvetica-Bold')
      .fontSize(6.5)
      .text(`Card No: ${data.cardNumber}`, 8, H - 13);
    doc
      .fillColor('#475569')
      .font('Helvetica')
      .fontSize(5.5)
      .text('University of Sindh Dormitory Portal', W - 125, H - 12.5, { width: 117, align: 'right' });

    doc.end();
  });
}
