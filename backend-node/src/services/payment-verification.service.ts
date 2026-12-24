import crypto from 'crypto';
import { AppDataSource } from '../config/database';
import { ApplicationStatus } from '../domain/application-status';
import { AdminSettings } from '../entities/AdminSettings';
import { Allocation } from '../entities/Allocation';
import { Application } from '../entities/Application';
import { AuditLog } from '../entities/AuditLog';
import { Bed } from '../entities/Bed';
import { Challan } from '../entities/Challan';
import { Notification } from '../entities/Notification';
import { PaymentSubmission } from '../entities/PaymentSubmission';
import { ProcessingFee } from '../entities/ProcessingFee';
import { Resident } from '../entities/Resident';
import { Student } from '../entities/Student';
import { transition } from './application-transition.service';
import { EligibilityService } from './eligibility.service';

/**
 * PaymentVerificationService abstraction.
 * Allows plugging in a real payment gateway provider later (e.g. 1Link / Kuickpay / JazzCash)
 * without changing controller or UI contracts.
 */
export interface PaymentVerificationInput {
  challanId: number;
  amount: number;
  transactionReference: string;
  paymentDate?: Date;
  notes?: string | null;
  verifiedByUserId: number;
  gatewayPayload?: Record<string, unknown> | null;
}

export interface PaymentVerificationResult {
  verified: boolean;
  paymentMethod: 'Manual' | 'Gateway';
  transactionReference: string;
  verifiedAt: Date;
  verifiedBy: number;
  gatewayPayload: string | null;
}

export interface PaymentVerificationService {
  readonly method: 'Manual' | 'Gateway';
  verify(input: PaymentVerificationInput): Promise<PaymentVerificationResult>;
}

/**
 * Manual admin verification provider (used when admin verifies a bank/challan receipt manually).
 *
 * Future gateway integration:
 *   export class GatewayVerificationProvider implements PaymentVerificationService {
 *     readonly method = 'Gateway' as const;
 *     async verify(input: PaymentVerificationInput): Promise<PaymentVerificationResult> {
 *       // Call gateway transaction-status API with input.transactionReference,
 *       // validate signature/amount, and return verified result + raw gatewayPayload.
 *     }
 *   }
 */
export class ManualVerificationProvider implements PaymentVerificationService {
  readonly method = 'Manual' as const;

  async verify(input: PaymentVerificationInput): Promise<PaymentVerificationResult> {
    const ref = (input.transactionReference || '').trim();
    if (!ref) {
      throw { status: 400, message: 'Receipt or transaction reference number is required.' };
    }
    return {
      verified: true,
      paymentMethod: 'Manual',
      transactionReference: ref,
      verifiedAt: new Date(),
      verifiedBy: input.verifiedByUserId,
      gatewayPayload: input.gatewayPayload ? JSON.stringify(input.gatewayPayload) : null,
    };
  }
}

export interface PaymentActor {
  userId: number;
  name: string;
  ipAddress?: string;
}

export class ChallanPaymentWorkflow {
  private static provider: PaymentVerificationService = new ManualVerificationProvider();

  static async verifySubmission(submissionId: number, actor: PaymentActor) {
    return AppDataSource.transaction(async (manager) => {
      const subRepo = manager.getRepository(PaymentSubmission);
      const challanRepo = manager.getRepository(Challan);
      const feeRepo = manager.getRepository(ProcessingFee);
      const appRepo = manager.getRepository(Application);
      const studentRepo = manager.getRepository(Student);
      const notifRepo = manager.getRepository(Notification);
      const auditRepo = manager.getRepository(AuditLog);

      const submission = await subRepo.findOne({ where: { submissionId } });
      if (!submission) {
        throw { status: 404, message: 'Payment submission not found.' };
      }

      const challan = await challanRepo.findOne({ where: { challanId: submission.challanId } });
      if (!challan) {
        throw { status: 404, message: 'Challan not found.' };
      }

      // Idempotent if already verified
      if (submission.status === 'Verified' && challan.status === 'Verified') {
        return { alreadyVerified: true, challan, submission };
      }

      if (submission.status === 'Rejected') {
        throw {
          status: 400,
          message: 'This submission was rejected. The student must upload a new deposit slip.',
        };
      }

      // Re-check eligibility at payment verification time
      if (challan.applicationId) {
        const appCheck = await appRepo.findOne({
          where: { applicationId: challan.applicationId },
          relations: ['preferences'],
        });
        if (appCheck) {
          if (appCheck.status === ApplicationStatus.Ineligible) {
            throw {
              status: 403,
              code: 'NOT_ELIGIBLE',
              message: 'Verification blocked: student application is marked Not Eligible.',
              reasons: ['Verification blocked: student application is marked Not Eligible.'],
            };
          }
          const reasons: string[] = [];
          if (challan.type === 'ProcessingFee') {
            for (const p of appCheck.preferences || []) {
              const evalRes = await EligibilityService.evaluate(appCheck.studentId, p.hostelId);
              if (!evalRes.eligible) reasons.push(...evalRes.reasons);
            }
          } else if (challan.type === 'FinalAllocationFee') {
            const allocRow = await manager.getRepository(Allocation).findOne({
              where: { applicationId: appCheck.applicationId, isActive: true, isDeleted: false },
              relations: ['bed', 'bed.room', 'bed.room.floor', 'bed.room.floor.block'],
            });
            const hid = allocRow?.bed?.room?.floor?.block?.hostelId;
            if (hid) {
              const evalRes = await EligibilityService.evaluate(appCheck.studentId, hid);
              if (!evalRes.eligible) reasons.push(...evalRes.reasons);
            }
          }
          if (reasons.length > 0) {
            const uniqueReasons = Array.from(new Set(reasons));
            throw {
              status: 403,
              code: 'NOT_ELIGIBLE',
              message: `Verification blocked (now ineligible): ${uniqueReasons[0]}`,
              reasons: uniqueReasons,
            };
          }
        }
      }

      const result = await this.provider.verify({
        challanId: challan.challanId,
        amount: Number(challan.amount ?? 0),
        transactionReference: submission.transactionRef,
        paymentDate: new Date(submission.depositDate),
        verifiedByUserId: actor.userId,
      });

      submission.status = 'Verified';
      submission.verifiedBy = result.verifiedBy;
      submission.verifiedAt = result.verifiedAt;
      submission.paymentMethod = result.paymentMethod;
      submission.gatewayPayload = result.gatewayPayload;
      await subRepo.save(submission);

      challan.status = 'Verified';
      challan.verifiedBy = result.verifiedBy;
      challan.verifiedAt = result.verifiedAt;
      challan.paymentMethod = result.paymentMethod;
      challan.transactionReference = result.transactionReference;
      challan.paymentDate = new Date(submission.depositDate);
      challan.rejectionReason = null;
      await challanRepo.save(challan);

      if (challan.applicationId && challan.type === 'ProcessingFee') {
        const fee = await feeRepo.findOne({ where: { applicationId: challan.applicationId } });
        if (fee) {
          fee.status = 'Verified';
          fee.verifiedBy = result.verifiedBy;
          fee.verifiedAt = result.verifiedAt;
          await feeRepo.save(fee);
        }

        const app = await appRepo.findOne({ where: { applicationId: challan.applicationId } });
        if (
          app &&
          (app.status === ApplicationStatus.PaymentVerificationPending ||
            app.status === ApplicationStatus.ProcessingFeePending ||
            app.status === ApplicationStatus.DetailsConfirmed)
        ) {
          await transition(
            app.applicationId,
            ApplicationStatus.UnderProcess,
            {
              userId: actor.userId,
              role: 'Admin',
              name: actor.name,
              ipAddress: actor.ipAddress,
            },
            `Processing fee challan ${challan.challanNumber} verified (Ref: ${result.transactionReference}).`,
            manager
          );
        }
      } else if (challan.applicationId && challan.type === 'FinalAllocationFee') {
        const allocRepo = manager.getRepository(Allocation);
        const bedRepo = manager.getRepository(Bed);
        const resRepo = manager.getRepository(Resident);

        const alloc = await allocRepo.findOne({
          where: { applicationId: challan.applicationId, isActive: true, isDeleted: false },
        });
        if (!alloc) {
          throw { status: 400, message: 'No active provisional allocation found for this application.' };
        }

        alloc.status = 'Confirmed';
        await allocRepo.save(alloc);

        const bed = await bedRepo.findOne({ where: { bedId: alloc.bedId } });
        if (bed) {
          bed.status = 'Occupied';
          await bedRepo.save(bed);
        }

        let resident = await resRepo.findOne({ where: { allocationId: alloc.allocationId } });
        if (!resident) {
          const todayStr = new Date().toISOString().split('T')[0];
          const cardToken = crypto.randomBytes(32).toString('hex');
          resident = resRepo.create({
            allocationId: alloc.allocationId,
            checkInDate: todayStr,
            isCurrentResident: true,
            cardToken,
          });
          await resRepo.save(resident);
        } else if (!resident.cardToken) {
          resident.cardToken = crypto.randomBytes(32).toString('hex');
          resident.isCurrentResident = true;
          await resRepo.save(resident);
        }

        const app = await appRepo.findOne({ where: { applicationId: challan.applicationId } });
        if (
          app &&
          (app.status === ApplicationStatus.FinalFeeVerificationPending ||
            app.status === ApplicationStatus.RoomAllocatedFeePending)
        ) {
          await transition(
            app.applicationId,
            ApplicationStatus.ResidentActive,
            {
              userId: actor.userId,
              role: 'Admin',
              name: actor.name,
              ipAddress: actor.ipAddress,
            },
            `Final allocation fee challan ${challan.challanNumber} verified (Ref: ${result.transactionReference}). Resident activated.`,
            manager
          );
        }
      }

      // Notify student
      let targetUserId: number | null = null;
      if (challan.studentId) {
        const st = await studentRepo.findOne({ where: { studentId: challan.studentId } });
        targetUserId = st?.userId ?? null;
      }
      if (targetUserId) {
        await notifRepo.save(
          notifRepo.create({
            userId: targetUserId,
            title: 'Payment Verified',
            message: `Your payment for challan ${challan.challanNumber} (PKR ${Number(challan.amount ?? 0).toLocaleString('en-US')}) has been verified.`,
            link: '/student/challans',
            isRead: false,
            sentAt: new Date(),
          })
        );
      }

      await auditRepo.save(
        auditRepo.create({
          tableName: 'Challans',
          recordId: String(challan.challanId),
          action: 'UPDATE',
          oldValues: { status: 'SlipSubmitted' },
          newValues: { status: 'Verified', submissionId: submission.submissionId, transactionRef: result.transactionReference },
          performedByUserId: actor.userId,
          ipAddress: actor.ipAddress || null,
        })
      );

      return { alreadyVerified: false, challan, submission };
    });
  }

  static async verifyApplicationProcessingFee(applicationId: number, actor: PaymentActor) {
    const subRepo = AppDataSource.getRepository(PaymentSubmission);
    const challanRepo = AppDataSource.getRepository(Challan);

    const existingChallan = await challanRepo.findOne({
      where: { applicationId, type: 'ProcessingFee' },
    });

    if (existingChallan) {
      const latestSub = await subRepo.findOne({
        where: { challanId: existingChallan.challanId },
        order: { submissionId: 'DESC' },
      });
      if (latestSub && latestSub.status !== 'Rejected') {
        return this.verifySubmission(latestSub.submissionId, actor);
      }
    }

    // Manual desk verification when no slip submission exists yet
    return AppDataSource.transaction(async (manager) => {
      const appRepo = manager.getRepository(Application);
      const feeRepo = manager.getRepository(ProcessingFee);
      const cRepo = manager.getRepository(Challan);
      const settingsRepo = manager.getRepository(AdminSettings);
      const auditRepo = manager.getRepository(AuditLog);

      const app = await appRepo.findOne({ where: { applicationId } });
      if (!app) {
        throw { status: 404, message: 'Application not found.' };
      }

      let challan = await cRepo.findOne({ where: { applicationId, type: 'ProcessingFee' } });
      if (challan && challan.status === 'Verified') {
        return { alreadyVerified: true, challan, submission: null };
      }

      const now = new Date();
      const settings = await settingsRepo.findOne({ where: {} });
      const feeAmount = Number(settings?.processingFee ?? 100);

      if (!challan) {
        const yearPart = (app.academicYear || String(now.getFullYear())).slice(0, 4);
        challan = cRepo.create({
          studentId: app.studentId,
          applicationId,
          type: 'ProcessingFee',
          academicYear: app.academicYear,
          challanNumber: `PF-${yearPart}-${String(applicationId).padStart(6, '0')}`,
          amount: feeAmount,
          status: 'Verified',
          issuedAt: now,
          dueDate: now.toISOString().split('T')[0],
          dueAt: now,
          paymentMethod: 'Manual',
          verifiedBy: actor.userId,
          verifiedAt: now,
        });
      } else {
        challan.status = 'Verified';
        challan.paymentMethod = 'Manual';
        challan.verifiedBy = actor.userId;
        challan.verifiedAt = now;
      }
      await cRepo.save(challan);

      let fee = await feeRepo.findOne({ where: { applicationId } });
      if (!fee) {
        fee = feeRepo.create({
          applicationId,
          amount: Number(challan.amount ?? feeAmount),
          status: 'Verified',
          dueDate: challan.dueDate,
          verifiedBy: actor.userId,
          verifiedAt: now,
        });
      } else {
        fee.status = 'Verified';
        fee.verifiedBy = actor.userId;
        fee.verifiedAt = now;
      }
      await feeRepo.save(fee);

      if (app.status !== ApplicationStatus.UnderProcess) {
        await transition(
          applicationId,
          ApplicationStatus.UnderProcess,
          {
            userId: actor.userId,
            role: 'Admin',
            name: actor.name,
            ipAddress: actor.ipAddress,
          },
          'Processing fee verified manually by admin.',
          manager
        );
      }

      await auditRepo.save(
        auditRepo.create({
          tableName: 'Challans',
          recordId: String(challan.challanId),
          action: 'UPDATE',
          oldValues: { status: 'Issued' },
          newValues: { status: 'Verified', applicationId },
          performedByUserId: actor.userId,
          ipAddress: actor.ipAddress || null,
        })
      );

      return { alreadyVerified: false, challan, submission: null };
    });
  }

  static async rejectSubmission(submissionId: number, reason: string, actor: PaymentActor) {
    const cleanReason = (reason || '').trim();
    if (!cleanReason) {
      throw { status: 400, message: 'Rejection reason is required.' };
    }

    return AppDataSource.transaction(async (manager) => {
      const subRepo = manager.getRepository(PaymentSubmission);
      const challanRepo = manager.getRepository(Challan);
      const appRepo = manager.getRepository(Application);
      const studentRepo = manager.getRepository(Student);
      const notifRepo = manager.getRepository(Notification);
      const auditRepo = manager.getRepository(AuditLog);

      const submission = await subRepo.findOne({ where: { submissionId } });
      if (!submission) {
        throw { status: 404, message: 'Payment submission not found.' };
      }

      const challan = await challanRepo.findOne({ where: { challanId: submission.challanId } });
      if (!challan) {
        throw { status: 404, message: 'Challan not found.' };
      }

      if (submission.status === 'Verified') {
        throw { status: 400, message: 'Cannot reject a verified payment.' };
      }

      if (submission.status === 'Rejected') {
        return { alreadyRejected: true, challan, submission };
      }

      const now = new Date();
      submission.status = 'Rejected';
      submission.rejectionReason = cleanReason;
      submission.verifiedBy = actor.userId;
      submission.verifiedAt = now;
      await subRepo.save(submission);

      challan.status = 'Issued';
      challan.rejectionReason = cleanReason;
      await challanRepo.save(challan);

      if (challan.applicationId && challan.type === 'ProcessingFee') {
        const app = await appRepo.findOne({ where: { applicationId: challan.applicationId } });
        if (app && app.status === ApplicationStatus.PaymentVerificationPending) {
          await transition(
            app.applicationId,
            ApplicationStatus.ProcessingFeePending,
            {
              userId: actor.userId,
              role: 'Admin',
              name: actor.name,
              ipAddress: actor.ipAddress,
            },
            `Payment slip rejected: ${cleanReason}`,
            manager
          );
        }
      } else if (challan.applicationId && challan.type === 'FinalAllocationFee') {
        const app = await appRepo.findOne({ where: { applicationId: challan.applicationId } });
        if (app && app.status === ApplicationStatus.FinalFeeVerificationPending) {
          await transition(
            app.applicationId,
            ApplicationStatus.RoomAllocatedFeePending,
            {
              userId: actor.userId,
              role: 'Admin',
              name: actor.name,
              ipAddress: actor.ipAddress,
            },
            `Final allocation slip rejected: ${cleanReason}`,
            manager
          );
        }
      }

      let targetUserId: number | null = null;
      if (challan.studentId) {
        const st = await studentRepo.findOne({ where: { studentId: challan.studentId } });
        targetUserId = st?.userId ?? null;
      }
      if (targetUserId) {
        await notifRepo.save(
          notifRepo.create({
            userId: targetUserId,
            title: 'Payment Slip Rejected',
            message: `Your payment slip for challan ${challan.challanNumber} was rejected: ${cleanReason}. Please upload a valid slip.`,
            link: '/student/challans',
            isRead: false,
            sentAt: now,
          })
        );
      }

      await auditRepo.save(
        auditRepo.create({
          tableName: 'Challans',
          recordId: String(challan.challanId),
          action: 'UPDATE',
          oldValues: { status: 'SlipSubmitted' },
          newValues: { status: 'Issued', rejectedSubmissionId: submission.submissionId, reason: cleanReason },
          performedByUserId: actor.userId,
          ipAddress: actor.ipAddress || null,
        })
      );

      return { alreadyRejected: false, challan, submission };
    });
  }
}
