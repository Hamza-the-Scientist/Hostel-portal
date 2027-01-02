import { Router, Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { AppDataSource } from '../config/database';
import { Resident } from '../entities/Resident';
import { StudentDocument } from '../entities/StudentDocument';
import { PublishedMeritService } from '../services/published-merit.service';
import { UPLOAD_ROOT } from '../services/student-documents.service';
import { HOSTEL_UPLOADS_ROOT } from '../services/hostel-image.service';
import { AdminService } from '../services/admin.service';

const adminService = new AdminService();

const router = Router();

// Simple in-memory sliding-window rate limiter: 30 requests / minute / IP
const RATE_LIMIT_MAX = 30;
const RATE_WINDOW_MS = 60 * 1000;
const ipHits = new Map<string, number[]>();

function verifyRateLimit(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const recent = (ipHits.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX) {
    res.status(429).json({ message: 'Too many verification requests. Please try again in a minute.' });
    return;
  }
  recent.push(now);
  ipHits.set(ip, recent);
  next();
}

/**
 * GET /api/public/resident-verify/:token
 * Public QR verification endpoint. Never returns CNIC, phone, or address.
 * Unknown tokens return a uniform 404.
 */
router.get('/resident-verify/:token', verifyRateLimit, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const token = (req.params.token || '').trim();
    if (!token || token.length < 16 || token.length > 64) {
      res.status(404).json({ message: 'Resident card not found.' });
      return;
    }

    const resRepo = AppDataSource.getRepository(Resident);
    const resident = await resRepo.findOne({
      where: { cardToken: token },
      relations: [
        'allocation',
        'allocation.application',
        'allocation.student',
        'allocation.student.user',
        'allocation.student.universityRecord',
        'allocation.student.universityRecord.department',
        'allocation.bed',
        'allocation.bed.room',
        'allocation.bed.room.floor',
        'allocation.bed.room.floor.block',
        'allocation.bed.room.floor.block.hostel',
      ],
    });

    if (!resident || !resident.allocation || !resident.allocation.student) {
      res.status(404).json({ message: 'Resident card not found.' });
      return;
    }

    const alloc = resident.allocation;
    const student = alloc.student;
    const valid =
      resident.isCurrentResident === true &&
      !resident.checkOutDate &&
      alloc.isActive === true &&
      !alloc.isDeleted;

    let photoThumb: string | null = null;
    const photoDoc = await AppDataSource.getRepository(StudentDocument).findOne({
      where: { studentId: student.studentId, type: 'Photo' },
    });
    if (photoDoc) {
      const thumbPath = path.join(UPLOAD_ROOT, String(student.studentId), `thumb_${photoDoc.storedName}`);
      const origPath = path.join(UPLOAD_ROOT, String(student.studentId), photoDoc.storedName);
      const chosen = fs.existsSync(thumbPath) ? thumbPath : fs.existsSync(origPath) ? origPath : null;
      if (chosen) {
        try {
          const buf = fs.readFileSync(chosen);
          photoThumb = `data:${photoDoc.mimeType};base64,${buf.toString('base64')}`;
        } catch {
          photoThumb = null;
        }
      }
    }

    res.json({
      valid,
      fullName: `${student.user?.firstName || ''} ${student.user?.lastName || ''}`.trim() || 'Student',
      rollNumber: student.registrationNumber,
      department: student.universityRecord?.department?.name || '—',
      hostel: alloc.bed?.room?.floor?.block?.hostel?.name || '—',
      room: alloc.bed?.room?.roomNumber || '—',
      bed: alloc.bed?.bedLabel || '—',
      session: alloc.application?.academicYear || '2025-2026',
      status: valid ? 'Active Resident' : 'Checked Out / Inactive',
      photoThumb,
    });
  } catch (err) {
    next(err);
  }
});

// Rate limiter for public merit-lists API:
// - Standard read endpoints: PUBLIC_RATE_LIMIT (default 300 req/min/IP), 304 Not Modified not counted
// - CNIC search (?q=): 60 req/min/IP
const PUBLIC_RATE_LIMIT = Math.max(30, Number(process.env.PUBLIC_RATE_LIMIT || 300));
const MERIT_SEARCH_RATE_MAX = 60;
const meritIpHits = new Map<string, number[]>();
const meritSearchIpHits = new Map<string, number[]>();

function checkSlidingLimit(
  store: Map<string, number[]>,
  ip: string,
  maxHits: number
): { allowed: boolean; retryAfter: number } {
  const now = Date.now();
  const recent = (store.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  store.set(ip, recent);
  if (recent.length >= maxHits) {
    const oldest = recent[0] || now;
    const retryAfter = Math.max(1, Math.ceil((oldest + RATE_WINDOW_MS - now) / 1000));
    return { allowed: false, retryAfter };
  }
  return { allowed: true, retryAfter: 0 };
}

function recordSlidingHit(store: Map<string, number[]>, ip: string): void {
  const now = Date.now();
  const recent = (store.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  recent.push(now);
  store.set(ip, recent);
}

function meritRateLimit(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const hasSearch = typeof req.query.q === 'string' && req.query.q.trim().length > 0;

  const general = checkSlidingLimit(meritIpHits, ip, PUBLIC_RATE_LIMIT);
  if (!general.allowed) {
    res.setHeader('Retry-After', String(general.retryAfter));
    res.status(429).json({
      message: `Too many requests. Please wait ${general.retryAfter}s and try again.`,
      code: 'RATE_LIMITED',
      retryAfter: general.retryAfter,
    });
    return;
  }

  if (hasSearch) {
    const search = checkSlidingLimit(meritSearchIpHits, ip, MERIT_SEARCH_RATE_MAX);
    if (!search.allowed) {
      res.setHeader('Retry-After', String(search.retryAfter));
      res.status(429).json({
        message: `Too many search requests. Please wait ${search.retryAfter}s and try again.`,
        code: 'RATE_LIMITED',
        retryAfter: search.retryAfter,
      });
      return;
    }
  }

  res.on('finish', () => {
    if (res.statusCode !== 304) {
      recordSlidingHit(meritIpHits, ip);
      if (hasSearch) {
        recordSlidingHit(meritSearchIpHits, ip);
      }
    }
  });
  next();
}

function sendWithEtag(req: Request, res: Response, etag: string, body: unknown): void {
  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  res.setHeader('ETag', etag);
  const inm = req.headers['if-none-match'];
  if (inm && inm === etag) {
    res.status(304).end();
    return;
  }
  res.json(body);
}

router.get('/merit-lists/summary', meritRateLimit, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { etag, ...payload } = await PublishedMeritService.getPublicSummary();
    sendWithEtag(req, res, etag, payload);
  } catch (err) {
    next(err);
  }
});

router.get('/merit-lists', meritRateLimit, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { etag, ...payload } = await PublishedMeritService.getPublicLists();
    sendWithEtag(req, res, etag, payload);
  } catch (err) {
    next(err);
  }
});

router.get('/merit-lists/:roundNumber', meritRateLimit, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const roundNumber = parseInt(req.params.roundNumber, 10);
    if (isNaN(roundNumber) || roundNumber < 1) {
      res.status(404).json({ message: 'Published merit list not found.' });
      return;
    }
    const { etag, ...payload } = await PublishedMeritService.getPublicRoundEntries(roundNumber, {
      page: req.query.page ? parseInt(String(req.query.page), 10) : 1,
      pageSize: req.query.pageSize ? parseInt(String(req.query.pageSize), 10) : 25,
      hostel: typeof req.query.hostel === 'string' ? req.query.hostel : undefined,
      department: typeof req.query.department === 'string' ? req.query.department : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
    });
    sendWithEtag(req, res, etag, payload);
  } catch (err) {
    next(err);
  }
});

router.get('/hostel-images/:hostelId/:fileName', (req: Request, res: Response) => {
  const hostelId = parseInt(req.params.hostelId, 10);
  const fileName = String(req.params.fileName || '');
  if (!Number.isInteger(hostelId) || hostelId < 1 || !/^[a-zA-Z0-9_-]+\.webp$/.test(fileName)) {
    res.status(404).json({ message: 'Image not found.' });
    return;
  }
  const fullPath = path.join(HOSTEL_UPLOADS_ROOT, String(hostelId), fileName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ message: 'Image not found.' });
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('Content-Type', 'image/webp');
  res.sendFile(fullPath);
});

router.get('/news-bar', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    res.json(await adminService.getPublicNewsBar());
  } catch (err) {
    next(err);
  }
});

export default router;
