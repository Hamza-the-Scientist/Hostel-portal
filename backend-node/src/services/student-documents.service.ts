import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Response } from 'express';
import { AppDataSource } from '../config/database';
import { StudentDocument, StudentDocumentType } from '../entities/StudentDocument';
import { ApplicantType } from '../entities/StudentHostelForm';

let sharpLib: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  sharpLib = require('sharp');
} catch {
  sharpLib = null;
}

export const UPLOAD_ROOT = path.resolve(__dirname, '..', '..', 'uploads', 'student-documents');

export const ALL_DOCUMENT_TYPES: StudentDocumentType[] = [
  'Photo',
  'CnicFront',
  'CnicBack',
  'AdmissionChallan',
  'StudentIdCard',
];

export function getRequiredDocumentTypes(applicantType: ApplicantType): StudentDocumentType[] {
  return applicantType === 'Fresh'
    ? ['Photo', 'CnicFront', 'CnicBack', 'AdmissionChallan']
    : ['Photo', 'CnicFront', 'CnicBack', 'StudentIdCard'];
}

export function normalizePakMobile(input: string | null | undefined): string | null {
  if (!input) return null;
  let digits = String(input).replace(/[\s\-()]/g, '').trim();
  if (digits.startsWith('+92')) digits = '0' + digits.slice(3);
  else if (digits.startsWith('0092')) digits = '0' + digits.slice(4);
  else if (digits.startsWith('92') && digits.length === 12) digits = '0' + digits.slice(2);
  return /^03\d{9}$/.test(digits) ? digits : null;
}

export function formatCnic(input: string | null | undefined): string | null {
  if (!input) return null;
  const digits = String(input).replace(/\D/g, '');
  if (digits.length !== 13) return null;
  return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
}

export function isValidPastDate(input: string | null | undefined): boolean {
  if (!input) return false;
  const d = new Date(input);
  if (isNaN(d.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return d < today && d.getFullYear() >= 1940;
}

export function deriveApplicantType(
  semester: number | null | undefined,
  academicYear: string | number | null | undefined,
  isCurrentResident: boolean
): ApplicantType {
  if (isCurrentResident) return 'ReAllotment';
  const sem = Number(semester);
  const ayNum = Number(academicYear);
  if (ayNum === 1 || sem === 1) return 'Fresh';
  return 'ReAllotment';
}

/** Detect actual file type from magic bytes (never trusts extension or Content-Type). */
export function detectMagicMime(buf: Buffer): 'image/jpeg' | 'image/png' | 'application/pdf' | null {
  if (!buf || buf.length < 8) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  // PDF: %PDF-
  if (
    buf[0] === 0x25 &&
    buf[1] === 0x50 &&
    buf[2] === 0x44 &&
    buf[3] === 0x46 &&
    buf[4] === 0x2d
  ) {
    return 'application/pdf';
  }
  return null;
}

function extForMime(mime: string): string {
  if (mime === 'image/jpeg') return '.jpg';
  if (mime === 'image/png') return '.png';
  if (mime === 'application/pdf') return '.pdf';
  return '';
}

function thumbNameFor(storedName: string): string {
  const base = path.basename(storedName, path.extname(storedName));
  return `${base}_thumb.jpg`;
}

export class StudentDocumentsService {
  private docRepo = AppDataSource.getRepository(StudentDocument);

  private studentDir(studentId: number): string {
    return path.join(UPLOAD_ROOT, String(studentId));
  }

  private safeDeleteFile(filePath: string) {
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch {
      // ignore cleanup errors
    }
  }

  async uploadDocument(
    studentId: number,
    docType: StudentDocumentType,
    applicantType: ApplicantType,
    file: Express.Multer.File
  ) {
    if (!ALL_DOCUMENT_TYPES.includes(docType)) {
      throw { status: 400, message: `Invalid document type "${docType}".` };
    }
    if (docType === 'AdmissionChallan' && applicantType !== 'Fresh') {
      throw { status: 400, message: 'Admission Challan is only required for Fresh Admission applicants.' };
    }
    if (docType === 'StudentIdCard' && applicantType !== 'ReAllotment') {
      throw { status: 400, message: 'Student Identity Card is only required for Re-Allotment applicants.' };
    }
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw { status: 400, message: 'Uploaded file is empty.' };
    }

    const maxBytes = docType === 'AdmissionChallan' ? 5 * 1024 * 1024 : 2 * 1024 * 1024;
    const maxLabel = docType === 'AdmissionChallan' ? '5 MB' : '2 MB';
    if (file.size > maxBytes || file.buffer.length > maxBytes) {
      throw { status: 400, message: `File size exceeds the ${maxLabel} limit for ${docType}.` };
    }

    const detectedMime = detectMagicMime(file.buffer);
    if (!detectedMime) {
      throw {
        status: 400,
        message: 'Invalid or unsafe file format detected. Only real JPG, PNG, or PDF files are allowed.',
      };
    }

    if (docType !== 'AdmissionChallan' && detectedMime === 'application/pdf') {
      throw { status: 400, message: `${docType} must be a JPG or PNG image.` };
    }

    const dir = this.studentDir(studentId);
    fs.mkdirSync(dir, { recursive: true });

    const storedName = `${crypto.randomUUID()}${extForMime(detectedMime)}`;
    const fullPath = path.join(dir, storedName);
    fs.writeFileSync(fullPath, file.buffer);

    let hasThumbnail = false;
    if (docType === 'Photo' && sharpLib) {
      try {
        const thumbPath = path.join(dir, thumbNameFor(storedName));
        await sharpLib(file.buffer)
          .resize(160, 160, { fit: 'cover', position: 'centre' })
          .jpeg({ quality: 85 })
          .toFile(thumbPath);
        hasThumbnail = true;
      } catch {
        hasThumbnail = false;
      }
    }

    const existing = await this.docRepo.findOne({ where: { studentId, type: docType } });
    if (existing) {
      this.safeDeleteFile(path.join(dir, existing.storedName));
      if (existing.hasThumbnail) {
        this.safeDeleteFile(path.join(dir, thumbNameFor(existing.storedName)));
      }
      existing.originalName = path.basename(file.originalname || storedName).slice(0, 250);
      existing.storedName = storedName;
      existing.mimeType = detectedMime;
      existing.sizeBytes = file.buffer.length;
      existing.hasThumbnail = hasThumbnail;
      await this.docRepo.save(existing);

      return {
        documentId: existing.documentId,
        type: existing.type,
        originalName: existing.originalName,
        mimeType: existing.mimeType,
        sizeBytes: existing.sizeBytes,
        hasThumbnail: existing.hasThumbnail,
        uploadedAt: existing.uploadedAt,
        updatedAt: existing.updatedAt,
        version: new Date(existing.updatedAt).getTime(),
      };
    }

    const created = this.docRepo.create({
      studentId,
      type: docType,
      originalName: path.basename(file.originalname || storedName).slice(0, 250),
      storedName,
      mimeType: detectedMime,
      sizeBytes: file.buffer.length,
      hasThumbnail,
    });
    await this.docRepo.save(created);

    return {
      documentId: created.documentId,
      type: created.type,
      originalName: created.originalName,
      mimeType: created.mimeType,
      sizeBytes: created.sizeBytes,
      hasThumbnail: created.hasThumbnail,
      uploadedAt: created.uploadedAt,
      updatedAt: created.updatedAt,
      version: new Date(created.updatedAt).getTime(),
    };
  }

  async streamDocument(
    studentId: number,
    docType: StudentDocumentType,
    size: string | undefined,
    res: Response
  ): Promise<void> {
    if (!ALL_DOCUMENT_TYPES.includes(docType)) {
      throw { status: 400, message: `Invalid document type "${docType}".` };
    }

    const doc = await this.docRepo.findOne({ where: { studentId, type: docType } });
    if (!doc) {
      throw { status: 404, message: 'Document not found.' };
    }

    const dir = this.studentDir(studentId);
    const useThumb = size === 'thumb' && doc.hasThumbnail;
    const targetName = useThumb ? thumbNameFor(doc.storedName) : doc.storedName;
    let filePath = path.join(dir, targetName);
    let contentType = useThumb ? 'image/jpeg' : doc.mimeType;

    if (!fs.existsSync(filePath)) {
      // Fallback to original if thumb missing
      filePath = path.join(dir, doc.storedName);
      contentType = doc.mimeType;
      if (!fs.existsSync(filePath)) {
        throw { status: 404, message: 'Document file missing on server.' };
      }
    }

    const safeOriginal = doc.originalName.replace(/["\r\n]/g, '_');
    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `inline; filename="${safeOriginal}"`);
    res.setHeader('Cache-Control', 'private, max-age=3600');

    const stream = fs.createReadStream(filePath);
    stream.pipe(res);
  }
}
