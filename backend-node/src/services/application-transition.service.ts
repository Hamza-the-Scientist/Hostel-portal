import { EntityManager } from 'typeorm';
import { AppDataSource } from '../config/database';
import { Application } from '../entities/Application';
import { ApplicationStatusHistory } from '../entities/ApplicationStatusHistory';
import { Notification } from '../entities/Notification';
import { AuditLog } from '../entities/AuditLog';
import { User } from '../entities/User';
import {
  ALLOWED_TRANSITIONS,
  ApplicationStatus,
  getStatusMeta,
} from '../domain/application-status';

export interface TransitionActor {
  userId: number;
  role?: string;
  name?: string;
  ipAddress?: string;
}

/**
 * Single source of truth for application status transitions.
 * Validates ALLOWED_TRANSITIONS, executes in a DB transaction,
 * writes ApplicationStatusHistory, creates a student Notification,
 * and (when performed by an Admin/SuperAdmin) writes an AuditLog.
 */
export async function transition(
  applicationId: number,
  to: ApplicationStatus,
  actor: TransitionActor,
  reason?: string,
  externalManager?: EntityManager
): Promise<Application> {
  const run = async (manager: EntityManager): Promise<Application> => {
    const appRepo = manager.getRepository(Application);
    const histRepo = manager.getRepository(ApplicationStatusHistory);
    const notifRepo = manager.getRepository(Notification);
    const auditRepo = manager.getRepository(AuditLog);
    const userRepo = manager.getRepository(User);

    const app = await appRepo.findOne({
      where: { applicationId },
      relations: ['student'],
    });
    if (!app) {
      throw { status: 404, message: 'Application not found.' };
    }

    const from = app.status as ApplicationStatus;
    if (from === to) {
      return app; // Idempotent when already in target state
    }

    const allowed = ALLOWED_TRANSITIONS[from] || [];
    if (!allowed.includes(to)) {
      const fromLabel = getStatusMeta(from).label;
      const toLabel = getStatusMeta(to).label;
      throw {
        status: 400,
        message: `Invalid status transition from "${fromLabel}" to "${toLabel}".`,
      };
    }

    let actorName = actor.name || '';
    if (!actorName && actor.userId) {
      const u = await userRepo.findOne({ where: { userId: actor.userId } });
      actorName = u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email : 'System';
    }
    if (!actorName) actorName = 'System';

    app.status = to;
    await appRepo.save(app);

    const toLabel = getStatusMeta(to).label;
    const fromLabel = getStatusMeta(from).label;

    await histRepo.save(
      histRepo.create({
        applicationId,
        adminUserId: actor.userId || null,
        adminName: actorName,
        oldStatus: from,
        newStatus: to,
        reason: reason || `Status changed to ${toLabel}.`,
      })
    );

    if (app.student?.userId) {
      await notifRepo.save(
        notifRepo.create({
          userId: app.student.userId,
          title: `Application Status: ${toLabel}`,
          message: reason
            ? `Your hostel application (#${applicationId}) moved from "${fromLabel}" to "${toLabel}". ${reason}`
            : `Your hostel application (#${applicationId}) moved from "${fromLabel}" to "${toLabel}".`,
          isRead: false,
          link: '/student/apply',
          sentAt: new Date(),
        })
      );
    }

    const roleLower = (actor.role || '').toLowerCase();
    if (roleLower === 'admin' || roleLower === 'superadmin') {
      await auditRepo.save(
        auditRepo.create({
          tableName: 'Applications',
          recordId: String(applicationId),
          action: 'UPDATE',
          oldValues: { status: from },
          newValues: { status: to, reason: reason || null },
          ipAddress: actor.ipAddress || null,
          performedByUserId: actor.userId || null,
        })
      );
    }

    return app;
  };

  if (externalManager) {
    return run(externalManager);
  }
  return AppDataSource.transaction(run);
}
