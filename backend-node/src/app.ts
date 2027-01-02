import 'reflect-metadata';
import express, { Request, Response } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import cron from 'node-cron';
import { AppDataSource } from './config/database';
import { ensureSchema } from './config/ensureSchema';
import { seedDatabase } from './seeders/seed';
import { errorHandler } from './middleware/errorHandler';
import { AllocationEngineService } from './services/allocation-engine.service';
import { AdminSettings } from './entities/AdminSettings';
import { isAllocationAccepting } from './services/hostel.service';

import authRoutes from './routes/auth.routes';
import studentRoutes from './routes/student.routes';
import adminRoutes from './routes/admin.routes';
import hostelRoutes from './routes/hostel.routes';
import announcementRoutes from './routes/announcement.routes';
import eligibilityRoutes from './routes/eligibility.routes';
import publicRoutes from './routes/public.routes';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
app.set('trust proxy', 1);

// Disable ETag and prevent 304 Not Modified / stale browser caching on API responses
// (Except documented cacheable public merit-list & hostel-image endpoints)
app.set('etag', false);
app.use('/api', (req: Request, res: Response, next) => {
  if (
    req.path.startsWith('/public/merit-lists') ||
    req.path.startsWith('/public/hostel-images')
  ) {
    next();
    return;
  }
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

// ── CORS Configuration ────────────────────────────────────────────────────────
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow localhost or no origin (e.g., Postman / curl)
      if (!origin || origin.includes('localhost') || origin.includes('127.0.0.1')) {
        callback(null, true);
      } else {
        callback(null, true); // Permissive for local dev
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  })
);

// ── Body Parser ───────────────────────────────────────────────────────────────
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ── Health Check ──────────────────────────────────────────────────────────────
app.get('/health', (req: Request, res: Response) => {
  res.json({
    status: 'OK',
    service: 'Sindh University Dormitory Management System Backend (Node.js + Express)',
    timestamp: new Date(),
  });
});

// ── API Routes ────────────────────────────────────────────────────────────────
app.get('/api/allocation/state', async (_req: Request, res: Response, next) => {
  try {
    const settings = await AppDataSource.getRepository(AdminSettings).findOne({ where: {} });
    const now = new Date();
    const open = Boolean(settings?.allocationOpen ?? true);
    const deadline = settings?.allocationDeadline ? new Date(settings.allocationDeadline).toISOString() : null;
    const accepting = settings ? isAllocationAccepting(settings, now) : true;
    res.json({
      open,
      deadline,
      accepting,
      serverNow: now.toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/hostels', hostelRoutes);
app.use('/api/announcements', announcementRoutes);
app.use('/api/eligibility', eligibilityRoutes);
app.use('/api/public', publicRoutes);

// ── Global Error Handler ──────────────────────────────────────────────────────
app.use(errorHandler);

// ── Database Initialization & Server Startup ──────────────────────────────────
AppDataSource.initialize()
  .then(async () => {
    console.log('✅ Database connected via TypeORM (MySQL)');

    // Ensure schema extensions (status history, challan & fee columns, unique constraint)
    await ensureSchema();

    // Warm up DB connection pool so first request is fast
    await AppDataSource.query('SELECT 1');

    // Seed initial demo & admin data
    try {
      await seedDatabase();
    } catch (seedErr) {
      console.warn('⚠️ Seeding notice:', seedErr);
    }

    app.listen(PORT, () => {
      console.log(`=======================================================`);
      console.log(`🚀 Sindh Dormitory Node Backend running on port ${PORT}`);
      console.log(`🔗 API Base: http://localhost:${PORT}/api`);
      console.log(`=======================================================`);
    });
  })
  .catch((error) => {
    console.error('❌ Database connection error:', error);
  });

export default app;
