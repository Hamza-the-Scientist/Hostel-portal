import PDFDocument from 'pdfkit';
import { AppDataSource } from '../config/database';
import { AdminSettings } from '../entities/AdminSettings';
import { Allocation } from '../entities/Allocation';
import { AllocationRound } from '../entities/AllocationRound';
import { Application } from '../entities/Application';
import { Hostel } from '../entities/Hostel';
import { MeritResult } from '../entities/MeritResult';

export type MeritPdfFormat = 'full' | 'public';

function maskCnic(rawCnic: string | null | undefined, maskPattern?: string | null): string {
  const digits = String(rawCnic || '').replace(/\D/g, '');
  if (digits.length !== 13) return rawCnic || '—';
  // Default / standard Sindh mask: 41301-****567-1
  const p1 = digits.slice(0, 5);
  const p2Last3 = digits.slice(9, 12);
  const p3 = digits.slice(12, 13);
  if (maskPattern && maskPattern.includes('***')) {
    return `${p1}-****${p2Last3}-${p3}`;
  }
  return `${p1}-****${p2Last3}-${p3}`;
}

function formatCnicDashes(rawCnic: string | null | undefined): string {
  const d = String(rawCnic || '').replace(/\D/g, '');
  if (d.length !== 13) return rawCnic || '—';
  return `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12, 13)}`;
}

interface ColDef {
  label: string;
  x: number;
  w: number;
}

export class MeritPdfService {
  static async generatePdf(
    roundId: number,
    format: MeritPdfFormat,
    adminName: string
  ): Promise<{ buffer: Buffer; filename: string }> {
    const round = await AppDataSource.getRepository(AllocationRound).findOne({
      where: { roundId },
    });
    if (!round) {
      throw { status: 404, message: 'Allocation round not found.' };
    }

    const [settings, merits, apps, allocs, hostels] = await Promise.all([
      AppDataSource.getRepository(AdminSettings).findOne({ where: {} }),
      AppDataSource.getRepository(MeritResult).find({
        where: { academicYear: round.academicYear, roundNumber: round.roundNumber },
      }),
      AppDataSource.getRepository(Application).find({
        where: { academicYear: round.academicYear },
        relations: [
          'student',
          'student.user',
          'student.district',
          'student.universityRecord',
          'student.universityRecord.department',
          'preferences',
          'preferences.hostel',
        ],
      }),
      AppDataSource.getRepository(Allocation).find({
        where: { roundId: round.roundId, isDeleted: false },
        relations: [
          'bed',
          'bed.room',
          'bed.room.floor',
          'bed.room.floor.block',
          'bed.room.floor.block.hostel',
        ],
      }),
      AppDataSource.getRepository(Hostel).find(),
    ]);

    const appById = new Map(apps.map((a) => [a.applicationId, a]));
    const allocByAppId = new Map(allocs.map((al) => [al.applicationId, al]));
    const hostelNameMap = new Map(hostels.map((h) => [h.hostelId, h.name]));
    const cnicMask = (settings as any)?.cnicMaskFormat || 'XXXXX-****XXX-X';

    // Build unified row objects
    const allRows = merits.map((mr) => {
      const app = appById.get(mr.applicationId);
      const st = app?.student;
      const alloc = allocByAppId.get(mr.applicationId);
      const hName =
        alloc?.bed?.room?.floor?.block?.hostel?.name ||
        (mr.allocatedHostelId ? hostelNameMap.get(mr.allocatedHostelId) || '—' : '—');
      const roomStr = alloc?.bed?.room?.roomNumber
        ? `R-${alloc.bed.room.roomNumber} / ${alloc.bed.bedLabel}`
        : '—';

      return {
        mr,
        app,
        name: `${st?.user?.firstName || ''} ${st?.user?.lastName || ''}`.trim() || 'Student',
        rollNo: st?.registrationNumber || '—',
        cnic: formatCnicDashes(st?.cnic),
        maskedCnic: maskCnic(st?.cnic, cnicMask),
        department: st?.universityRecord?.department?.name || '—',
        district: st?.district?.name || '—',
        category: (st as any)?.admissionCategory || 'Merit',
        cpn: mr.meritScore !== null && mr.meritScore !== undefined ? Number(mr.meritScore).toFixed(2) : 'CPN missing',
        rank: mr.rank,
        waitlistRank: mr.waitlistRank,
        hostel: hName,
        roomBed: roomStr,
        roomOnly: alloc?.bed?.room?.roomNumber ? `Room ${alloc.bed.room.roomNumber}` : '—',
        status: app?.status || '—',
        eligible: mr.eligible,
        ineligibleReason: mr.ineligibleReason || '—',
        isAllocated: Boolean(alloc || mr.allocatedHostelId),
      };
    });

    const allocatedRows = allRows
      .filter((r) => r.eligible && r.isAllocated)
      .sort((a, b) => a.hostel.localeCompare(b.hostel) || (a.rank ?? 9999) - (b.rank ?? 9999));
    const waitlistedRows = allRows
      .filter((r) => r.eligible && !r.isAllocated)
      .sort((a, b) => (a.waitlistRank ?? a.rank ?? 9999) - (b.waitlistRank ?? b.rank ?? 9999));
    const excludedRows = allRows.filter((r) => !r.eligible);

    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 30,
      bufferPages: true,
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c));

    const generatedAt = new Date().toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' });
    const title = `Hostel Allocation - Merit List - Round ${round.roundNumber} - ${round.academicYear}`;

    const drawPageBanner = () => {
      doc.save();
      doc.rect(30, 24, 782, 42).fill('#015C3A');
      doc.fillColor('#D4AF37').font('Helvetica-Bold').fontSize(13).text('UNIVERSITY OF SINDH — DORMITORY PORTAL', 40, 31);
      doc.fillColor('#FFFFFF').font('Helvetica').fontSize(9).text(
        `${title}  (${format === 'public' ? 'Public Notice' : 'Full Admin Copy'})`,
        40,
        49
      );
      doc.restore();
    };

    const drawTableHead = (cols: ColDef[], y: number): number => {
      doc.save();
      doc.rect(30, y, 782, 18).fill('#013828');
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(7.5);
      for (const c of cols) {
        doc.text(c.label, c.x + 3, y + 5, { width: c.w - 6, ellipsis: true });
      }
      doc.restore();
      return y + 18;
    };

    const checkPage = (y: number, needed: number, cols: ColDef[]): number => {
      if (y + needed > 542) {
        doc.addPage();
        drawPageBanner();
        return drawTableHead(cols, 76);
      }
      return y;
    };

    drawPageBanner();
    let y = 76;

    if (format === 'public') {
      const cols: ColDef[] = [
        { label: 'Sr', x: 30, w: 45 },
        { label: 'CNIC (Masked)', x: 75, w: 155 },
        { label: 'Department', x: 230, w: 185 },
        { label: 'Hostel', x: 415, w: 185 },
        { label: 'Room', x: 600, w: 100 },
        { label: 'Status', x: 700, w: 112 },
      ];
      y = drawTableHead(cols, y);
      const pubRows = [...allocatedRows, ...waitlistedRows];
      if (pubRows.length === 0) {
        doc.fillColor('#475569').font('Helvetica').fontSize(9).text('No records in this round yet.', 36, y + 10);
      } else {
        pubRows.forEach((r, idx) => {
          y = checkPage(y, 18, cols);
          if (idx % 2 === 1) doc.rect(30, y, 782, 17).fill('#F8FAFC');
          doc.fillColor('#0F172A').font('Helvetica').fontSize(7.8);
          doc.text(String(idx + 1), 33, y + 4, { width: 39 });
          doc.text(r.maskedCnic, 78, y + 4, { width: 149 });
          doc.text(r.department, 233, y + 4, { width: 179, ellipsis: true });
          doc.text(r.hostel, 418, y + 4, { width: 179, ellipsis: true });
          doc.text(r.roomOnly, 603, y + 4, { width: 94 });
          doc.text(r.status, 703, y + 4, { width: 106, ellipsis: true });
          y += 17;
        });
      }
    } else {
      const fullCols: ColDef[] = [
        { label: 'Sr', x: 30, w: 26 },
        { label: 'Rank', x: 56, w: 34 },
        { label: 'Name', x: 90, w: 86 },
        { label: 'Roll No', x: 176, w: 68 },
        { label: 'CNIC', x: 244, w: 80 },
        { label: 'Department', x: 324, w: 82 },
        { label: 'District', x: 406, w: 62 },
        { label: 'Cat.', x: 468, w: 48 },
        { label: 'CPN', x: 516, w: 42 },
        { label: 'Hostel', x: 558, w: 104 },
        { label: 'Room/Bed', x: 662, w: 72 },
        { label: 'Status', x: 734, w: 78 },
      ];

      // 1. Allocated (grouped by hostel)
      doc.fillColor('#013828').font('Helvetica-Bold').fontSize(10.5).text(`Allocated Applicants (${allocatedRows.length})`, 30, y);
      y += 16;
      if (allocatedRows.length === 0) {
        doc.fillColor('#64748B').font('Helvetica').fontSize(8.5).text('No allocated applicants in this round yet.', 36, y);
        y += 18;
      } else {
        let currentHostel = '';
        let sr = 1;
        for (const r of allocatedRows) {
          if (r.hostel !== currentHostel) {
            currentHostel = r.hostel;
            if (y + 42 > 542) {
              doc.addPage();
              drawPageBanner();
              y = 76;
            }
            doc.fillColor('#015C3A').font('Helvetica-Bold').fontSize(9).text(`Hostel: ${currentHostel}`, 30, y);
            y += 14;
            y = drawTableHead(fullCols, y);
          }
          y = checkPage(y, 17, fullCols);
          if (sr % 2 === 0) doc.rect(30, y, 782, 16).fill('#F8FAFC');
          doc.fillColor('#0F172A').font('Helvetica').fontSize(7);
          doc.text(String(sr++), 32, y + 4, { width: 22 });
          doc.text(r.rank ? `#${r.rank}` : '—', 58, y + 4, { width: 30 });
          doc.text(r.name, 92, y + 4, { width: 82, ellipsis: true });
          doc.text(r.rollNo, 178, y + 4, { width: 64, ellipsis: true });
          doc.text(r.cnic, 246, y + 4, { width: 76 });
          doc.text(r.department, 326, y + 4, { width: 78, ellipsis: true });
          doc.text(r.district, 408, y + 4, { width: 58, ellipsis: true });
          doc.text(r.category, 470, y + 4, { width: 44, ellipsis: true });
          doc.text(r.cpn, 518, y + 4, { width: 38 });
          doc.text(r.hostel, 560, y + 4, { width: 100, ellipsis: true });
          doc.text(r.roomBed, 664, y + 4, { width: 68, ellipsis: true });
          doc.text(r.status, 736, y + 4, { width: 74, ellipsis: true });
          y += 16;
        }
        y += 12;
      }

      // 2. Waitlisted / Ranked Unallocated
      if (y + 44 > 542) {
        doc.addPage();
        drawPageBanner();
        y = 76;
      }
      doc.fillColor('#013828').font('Helvetica-Bold').fontSize(10.5).text(`Waitlisted / Eligible Pool (${waitlistedRows.length})`, 30, y);
      y += 16;
      if (waitlistedRows.length === 0) {
        doc.fillColor('#64748B').font('Helvetica').fontSize(8.5).text('No waitlisted applicants in this round.', 36, y);
        y += 18;
      } else {
        y = drawTableHead(fullCols, y);
        waitlistedRows.forEach((r, idx) => {
          y = checkPage(y, 17, fullCols);
          if (idx % 2 === 1) doc.rect(30, y, 782, 16).fill('#F8FAFC');
          doc.fillColor('#0F172A').font('Helvetica').fontSize(7);
          doc.text(String(idx + 1), 32, y + 4, { width: 22 });
          doc.text(r.waitlistRank ? `WL#${r.waitlistRank}` : (r.rank ? `#${r.rank}` : '—'), 58, y + 4, { width: 30 });
          doc.text(r.name, 92, y + 4, { width: 82, ellipsis: true });
          doc.text(r.rollNo, 178, y + 4, { width: 64, ellipsis: true });
          doc.text(r.cnic, 246, y + 4, { width: 76 });
          doc.text(r.department, 326, y + 4, { width: 78, ellipsis: true });
          doc.text(r.district, 408, y + 4, { width: 58, ellipsis: true });
          doc.text(r.category, 470, y + 4, { width: 44, ellipsis: true });
          doc.text(r.cpn, 518, y + 4, { width: 38 });
          doc.text('—', 560, y + 4, { width: 100 });
          doc.text('—', 664, y + 4, { width: 68 });
          doc.text(r.status, 736, y + 4, { width: 74, ellipsis: true });
          y += 16;
        });
        y += 12;
      }

      // 3. Excluded Appendix
      if (y + 44 > 542) {
        doc.addPage();
        drawPageBanner();
        y = 76;
      }
      doc.fillColor('#991B1B').font('Helvetica-Bold').fontSize(10.5).text(`Excluded Appendix (${excludedRows.length})`, 30, y);
      y += 16;
      if (excludedRows.length === 0) {
        doc.fillColor('#64748B').font('Helvetica').fontSize(8.5).text('No excluded applicants in this round.', 36, y);
      } else {
        const exCols: ColDef[] = [
          { label: 'Sr', x: 30, w: 30 },
          { label: 'Name', x: 60, w: 120 },
          { label: 'Roll No', x: 180, w: 80 },
          { label: 'CNIC', x: 260, w: 95 },
          { label: 'District', x: 355, w: 85 },
          { label: 'Exclusion Reason', x: 440, w: 372 },
        ];
        y = drawTableHead(exCols, y);
        excludedRows.forEach((r, idx) => {
          y = checkPage(y, 17, exCols);
          if (idx % 2 === 1) doc.rect(30, y, 782, 16).fill('#FEF2F2');
          doc.fillColor('#0F172A').font('Helvetica').fontSize(7.2);
          doc.text(String(idx + 1), 33, y + 4, { width: 24 });
          doc.text(r.name, 63, y + 4, { width: 114, ellipsis: true });
          doc.text(r.rollNo, 183, y + 4, { width: 74 });
          doc.text(r.cnic, 263, y + 4, { width: 89 });
          doc.text(r.district, 358, y + 4, { width: 79 });
          doc.text(r.ineligibleReason, 443, y + 4, { width: 366, ellipsis: true });
          y += 16;
        });
      }
    }

    // Footers on every page
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(i);
      doc
        .fillColor('#64748B')
        .font('Helvetica')
        .fontSize(7.5)
        .text(
          `Generated: ${generatedAt}  |  Admin: ${adminName}  |  Page ${i + 1} of ${range.count}`,
          30,
          560,
          { width: 782, align: 'center' }
        );
    }

    doc.end();
    const buffer = await new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
    });

    const filename = `merit-list-round-${round.roundNumber}-${round.academicYear}-${format}.pdf`;
    return { buffer, filename };
  }
}
