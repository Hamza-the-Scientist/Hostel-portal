import { Router, Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { AppDataSource } from '../config/database';
import { Resident } from '../entities/Resident';
import { StudentDocument } from '../entities/StudentDocument';
import { PublishedMeritService } from '../services/published-merit.service';
import { UPLOAD_ROOT } from '../services/student-documents.service';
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

// Rate limiter for public merit-lists API: 60 requests / minute / IP
const MERIT_RATE_MAX = 60;
const meritIpHits = new Map<string, number[]>();

function meritRateLimit(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const recent = (meritIpHits.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= MERIT_RATE_MAX) {
    res.status(429).json({ message: 'Too many requests. Please try again in a minute.' });
    return;
  }
  recent.push(now);
  meritIpHits.set(ip, recent);
  next();
}

router.get('/merit-lists', meritRateLimit, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    res.json(await PublishedMeritService.getPublicLists());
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
    res.json(
      await PublishedMeritService.getPublicRoundEntries(roundNumber, {
        page: req.query.page ? parseInt(String(req.query.page), 10) : 1,
        pageSize: req.query.pageSize ? parseInt(String(req.query.pageSize), 10) : 25,
        hostel: typeof req.query.hostel === 'string' ? req.query.hostel : undefined,
        department: typeof req.query.department === 'string' ? req.query.department : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
      })
    );
  } catch (err) {
    next(err);
  }
});

router.get('/homepage', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    res.json(await adminService.getPublicHomepage());
  } catch (err) {
    next(err);
  }
});

export default router;
