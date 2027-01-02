import { Request, Response, NextFunction } from 'express';
import { AdminActor, AdminService } from '../services/admin.service';
import { AllocationEngineService } from '../services/allocation-engine.service';
import { CycleResetService, ResetMode } from '../services/cycle-reset.service';
import { MeritPdfService } from '../services/merit-pdf.service';
import { PublishedMeritService } from '../services/published-merit.service';
import { SeatDistributionService } from '../services/seat-distribution.service';
import { HostelImageService } from '../services/hostel-image.service';
import { ManualAllocationService } from '../services/manual-allocation.service';
import { isDemoResetEnabled } from '../utils/allocation-lock';

const adminService = new AdminService();

function actorFromReq(req: Request): AdminActor {
  return {
    userId: req.user?.userId || 1,
    email: req.user?.email,
    firstName: req.user?.firstName,
    lastName: req.user?.lastName,
    ipAddress: req.ip,
  };
}

export class AdminController {
  static async getDashboardStats(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const stats = await adminService.getDashboardStats();
      res.json(stats);
    } catch (error) {
      next(error);
    }
  }

  static async getAllocationStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const status = await adminService.getAllocationStatus();
      res.json(status);
    } catch (error) {
      next(error);
    }
  }

  static async setAllocationStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { open, deadline } = req.body || {};
      if (typeof open !== 'boolean') {
        res.status(400).json({ message: 'Property "open" (boolean) is required.' });
        return;
      }

      const updated = await adminService.setAllocationStatus(open, {
        deadline,
        userId: req.user?.userId || null,
        ipAddress: req.ip,
      });
      res.json(updated);
    } catch (error) {
      next(error);
    }
  }

  static async getStudents(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { name, cnic, rollNumber } = req.query;
      const students = await adminService.getStudents({
        name: name as string,
        cnic: cnic as string,
        rollNumber: rollNumber as string,
      });
      res.json(students);
    } catch (error) {
      next(error);
    }
  }

  static async getHostels(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hostels = await adminService.getHostels();
      res.json(hostels);
    } catch (error) {
      next(error);
    }
  }

  static async createHostel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hostel = await adminService.createHostel(req.body);
      res.status(201).json(hostel);
    } catch (error) {
      next(error);
    }
  }

  static async updateHostel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      const hostel = await adminService.updateHostel(id, req.body);
      res.json(hostel);
    } catch (error) {
      next(error);
    }
  }

  static async deleteHostel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      const result = await adminService.deleteHostel(id);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  static async uploadHostelImages(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      const files = (req.files as Express.Multer.File[]) || [];
      const images = await HostelImageService.uploadImages(id, files, {
        userId: req.user!.userId,
        ipAddress: req.ip || null,
      });
      res.status(201).json({ images });
    } catch (error) {
      next(error);
    }
  }

  static async deleteHostelImage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hostelId = parseInt(req.params.id, 10);
      const imageId = parseInt(req.params.imageId, 10);
      const images = await HostelImageService.deleteImage(hostelId, imageId, {
        userId: req.user!.userId,
        ipAddress: req.ip || null,
      });
      res.json({ images });
    } catch (error) {
      next(error);
    }
  }

  static async reorderHostelImages(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hostelId = parseInt(req.params.id, 10);
      const imageIds = Array.isArray(req.body?.imageIds) ? req.body.imageIds : [];
      const images = await HostelImageService.reorderImages(hostelId, imageIds, {
        userId: req.user!.userId,
        ipAddress: req.ip || null,
      });
      res.json({ images });
    } catch (error) {
      next(error);
    }
  }

  static async getResidents(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { isCurrentResident, hostelId } = req.query;
      const residents = await adminService.getResidents({
        isCurrentResident: isCurrentResident as string | undefined,
        hostelId: hostelId ? parseInt(hostelId as string, 10) : undefined,
      });
      res.json(residents);
    } catch (error) {
      next(error);
    }
  }

  static async getResidentDetails(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const residentId = parseInt(req.params.id, 10);
      if (isNaN(residentId)) {
        res.status(400).json({ message: 'Invalid resident id' });
        return;
      }
      res.json(await adminService.getResidentDetails(residentId));
    } catch (error) {
      next(error);
    }
  }

  static async assignResidentChallan(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const residentId = parseInt(req.params.id, 10);
      if (isNaN(residentId)) {
        res.status(400).json({ message: 'Invalid resident id' });
        return;
      }
      const result = await adminService.assignResidentChallan(residentId, actorFromReq(req));
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  static async previewBulkResidentChallans(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const scope = typeof req.query.scope === 'string' ? req.query.scope : 'all';
      const hostelId = req.query.hostelId ? parseInt(String(req.query.hostelId), 10) : undefined;
      const residentIds =
        typeof req.query.residentIds === 'string'
          ? req.query.residentIds
              .split(',')
              .map((x) => parseInt(x.trim(), 10))
              .filter((x) => !isNaN(x))
          : undefined;
      res.json(await adminService.previewBulkResidentChallans({ scope, hostelId, residentIds }));
    } catch (error) {
      next(error);
    }
  }

  static async assignBulkResidentChallans(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(await adminService.assignBulkResidentChallans(req.body || {}, actorFromReq(req)));
    } catch (error) {
      next(error);
    }
  }

  static async verifyChallan(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const challanId = parseInt(req.params.id, 10);
      if (isNaN(challanId)) {
        res.status(400).json({ message: 'Invalid challan id' });
        return;
      }
      res.json(await adminService.verifyChallan(challanId, req.body || {}, actorFromReq(req)));
    } catch (error) {
      next(error);
    }
  }

  static async rejectChallan(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const challanId = parseInt(req.params.id, 10);
      if (isNaN(challanId)) {
        res.status(400).json({ message: 'Invalid challan id' });
        return;
      }
      res.json(await adminService.rejectChallan(challanId, req.body || {}, actorFromReq(req)));
    } catch (error) {
      next(error);
    }
  }

  static async getApplications(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { status, search } = req.query;
      const applications = await adminService.getApplications({
        status: status as string | undefined,
        search: search as string | undefined,
      });
      res.json(applications);
    } catch (error) {
      next(error);
    }
  }

  static async getApplicationDetails(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) {
        res.status(400).json({ message: 'Invalid application id' });
        return;
      }
      res.json(await adminService.getApplicationDetails(id));
    } catch (error) {
      next(error);
    }
  }

  static async verifyApplicationFee(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) {
        res.status(400).json({ message: 'Invalid application id' });
        return;
      }
      res.json(await adminService.verifyApplicationFee(id, actorFromReq(req)));
    } catch (error) {
      next(error);
    }
  }

  static async updateApplicationStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) {
        res.status(400).json({ message: 'Invalid application id' });
        return;
      }
      res.json(await adminService.updateApplicationStatus(id, req.body || {}, actorFromReq(req)));
    } catch (error) {
      next(error);
    }
  }

  static async addApplicationRemark(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) {
        res.status(400).json({ message: 'Invalid application id' });
        return;
      }
      res.json(await adminService.addApplicationRemark(id, req.body?.remark || '', actorFromReq(req)));
    } catch (error) {
      next(error);
    }
  }

  static async getRooms(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const rawHostel = req.params.id ?? (req.query.hostelId as string | undefined);
      const hostelId = rawHostel ? parseInt(rawHostel, 10) : undefined;
      const { status, block, floor, search } = req.query;
      const rooms = await adminService.getRooms({
        hostelId: hostelId && !isNaN(hostelId) ? hostelId : undefined,
        status: status as string | undefined,
        block: block as string | undefined,
        floor: floor as string | undefined,
        search: search as string | undefined,
      });
      res.json(rooms);
    } catch (error) {
      next(error);
    }
  }

  static async getRoomHostelSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(await adminService.getRoomHostelSummary());
    } catch (error) {
      next(error);
    }
  }

  static async getRoomDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const roomId = parseInt(req.params.roomId, 10);
      if (isNaN(roomId)) {
        res.status(400).json({ message: 'Invalid room id' });
        return;
      }
      res.json(await adminService.getRoomDetail(roomId));
    } catch (error) {
      next(error);
    }
  }

  static async updateRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const roomId = parseInt(req.params.roomId, 10);
      if (isNaN(roomId)) {
        res.status(400).json({ message: 'Invalid room id' });
        return;
      }
      res.json(await adminService.updateRoom(roomId, req.body || {}));
    } catch (error) {
      next(error);
    }
  }

  static async deleteRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const roomId = parseInt(req.params.roomId, 10);
      if (isNaN(roomId)) {
        res.status(400).json({ message: 'Invalid room id' });
        return;
      }
      res.json(await adminService.deleteRoom(roomId));
    } catch (error) {
      next(error);
    }
  }

  static async getStudentDetails(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const studentId = parseInt(req.params.studentId, 10);
      if (isNaN(studentId)) {
        res.status(400).json({ message: 'Invalid student id' });
        return;
      }
      res.json(await adminService.getStudentDetails(studentId));
    } catch (error) {
      next(error);
    }
  }

  static async getStudentDocumentFile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const studentId = parseInt(req.params.studentId, 10);
      if (isNaN(studentId)) {
        res.status(400).json({ message: 'Invalid student id' });
        return;
      }
      await adminService.streamStudentDocument(
        studentId,
        req.params.type as any,
        req.query.size as string | undefined,
        res
      );
    } catch (error) {
      next(error);
    }
  }

  static async getPayments(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(
        await adminService.getPayments(
          req.query.status as string | undefined,
          req.query.type as string | undefined
        )
      );
    } catch (error) {
      next(error);
    }
  }

  static async getPaymentSubmissionSlip(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const submissionId = parseInt(req.params.submissionId, 10);
      if (isNaN(submissionId)) { res.status(400).json({ message: 'Invalid submission id' }); return; }
      await adminService.streamPaymentSubmissionSlip(submissionId, res);
    } catch (error) {
      next(error);
    }
  }

  static async verifyPaymentSubmission(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const submissionId = parseInt(req.params.submissionId, 10);
      if (isNaN(submissionId)) { res.status(400).json({ message: 'Invalid submission id' }); return; }
      res.json(await adminService.verifyPaymentSubmission(submissionId, actorFromReq(req)));
    } catch (error) {
      next(error);
    }
  }

  static async rejectPaymentSubmission(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const submissionId = parseInt(req.params.submissionId, 10);
      if (isNaN(submissionId)) { res.status(400).json({ message: 'Invalid submission id' }); return; }
      res.json(
        await adminService.rejectPaymentSubmission(
          submissionId,
          req.body?.reason || '',
          actorFromReq(req)
        )
      );
    } catch (error) {
      next(error);
    }
  }

  static async getRoomChangeRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(await adminService.getRoomChangeRequests(req.query.status as string | undefined));
    } catch (error) {
      next(error);
    }
  }

  static async getComplaints(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(await adminService.getComplaints(req.query.status as string | undefined));
    } catch (error) {
      next(error);
    }
  }

  static async getAnnouncements(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const announcements = await adminService.getAnnouncements();
      res.json(announcements);
    } catch (error) {
      next(error);
    }
  }

  static async createAnnouncement(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const adminId = (req as any).user?.userId || 1;
      const announcement = await adminService.createAnnouncement(adminId, req.body);
      res.status(201).json(announcement);
    } catch (error) {
      next(error);
    }
  }

  static async deleteAnnouncement(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      const result = await adminService.deleteAnnouncement(id);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  static async getSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const settings = await adminService.getSettings();
      res.json(settings);
    } catch (error) {
      next(error);
    }
  }

  static async updateSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await adminService.updateSettings(req.body, {
        userId: req.user?.userId || null,
        ipAddress: req.ip,
      });
      res.json(updated);
    } catch (error) {
      next(error);
    }
  }

  static async reviewApplicationDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) { res.status(400).json({ message: 'Invalid application id' }); return; }
      res.json(
        await adminService.reviewApplicationDocument(id, req.params.type as any, req.body || {}, actorFromReq(req))
      );
    } catch (error) {
      next(error);
    }
  }

  static async getHostelQuotas(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hostelId = parseInt(req.params.hostelId, 10);
      if (isNaN(hostelId)) { res.status(400).json({ message: 'Invalid hostel id' }); return; }
      res.json(await AllocationEngineService.getDistrictQuotas(hostelId));
    } catch (error) {
      next(error);
    }
  }

  static async saveHostelQuotas(_req: Request, res: Response, _next: NextFunction): Promise<void> {
    res.status(405).json({ message: 'Quotas are calculated automatically.' });
  }

  static async runComplianceCheck(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(await AllocationEngineService.runComplianceCheck());
    } catch (error) {
      next(error);
    }
  }

  static async runEligibilityCheck(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actor = actorFromReq(req);
      const roundNumber = req.body?.roundNumber ? parseInt(String(req.body.roundNumber), 10) : undefined;
      res.json(
        await AllocationEngineService.runEligibilityCheck(
          {
            userId: actor.userId,
            name: actor.email || 'Admin',
            ipAddress: actor.ipAddress,
          },
          roundNumber
        )
      );
    } catch (error) {
      next(error);
    }
  }

  static async getMeritRoundReadiness(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const roundId = parseInt(req.params.roundId, 10);
      res.json(await SeatDistributionService.getRoundReadiness(roundId));
    } catch (error) {
      next(error);
    }
  }

  static async previewStartNextRound(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const roundId = parseInt(req.params.roundId, 10);
      res.json(await AllocationEngineService.previewStartNextRound(roundId));
    } catch (error) {
      next(error);
    }
  }

  static async startNextRound(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const roundId = parseInt(req.params.roundId, 10);
      if (req.body?.confirm !== true) {
        res.status(400).json({ message: 'Confirmation (confirm: true) is required to close this round and start the next.' });
        return;
      }
      const actor = actorFromReq(req);
      res.json(
        await AllocationEngineService.closeRoundAndOpenNext(roundId, 'Manual', {
          userId: actor.userId,
          name: actor.email || 'Admin',
          ipAddress: actor.ipAddress,
        })
      );
    } catch (error) {
      next(error);
    }
  }

  static async generateMeritList(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actor = actorFromReq(req);
      const roundNumber = req.body?.roundNumber ? parseInt(String(req.body.roundNumber), 10) : undefined;
      res.json(
        await AllocationEngineService.generateMeritList(
          {
            userId: actor.userId,
            name: actor.email || 'Admin',
            ipAddress: actor.ipAddress,
          },
          roundNumber
        )
      );
    } catch (error) {
      next(error);
    }
  }

  static async allocateRooms(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actor = actorFromReq(req);
      const roundNumber = req.body?.roundNumber ? parseInt(String(req.body.roundNumber), 10) : undefined;
      res.json(
        await AllocationEngineService.allocateRooms(
          { userId: actor.userId, name: actor.email || 'Admin', ipAddress: actor.ipAddress },
          roundNumber
        )
      );
    } catch (error) {
      next(error);
    }
  }

  static async getMeritResults(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(
        await AllocationEngineService.getMeritOverview({
          roundNumber: req.query.roundNumber ? parseInt(String(req.query.roundNumber), 10) : undefined,
          gender: req.query.gender as string | undefined,
          department: req.query.department as string | undefined,
          district: req.query.district as string | undefined,
          hostelId: req.query.hostelId ? parseInt(req.query.hostelId as string, 10) : undefined,
          status: req.query.status as string | undefined,
          search: req.query.search as string | undefined,
          page: req.query.page ? parseInt(String(req.query.page), 10) : undefined,
          pageSize: req.query.pageSize ? parseInt(String(req.query.pageSize), 10) : undefined,
        })
      );
    } catch (error) {
      next(error);
    }
  }

  static async downloadMeritRoundPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const roundId = parseInt(req.params.roundId, 10);
      if (isNaN(roundId)) {
        res.status(400).json({ message: 'Invalid roundId' });
        return;
      }
      const actor = actorFromReq(req);
      const adminName = `${actor.firstName || ''} ${actor.lastName || ''}`.trim() || actor.email || 'Admin';
      const { buffer, filename } = await MeritPdfService.generatePdf(roundId, adminName);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buffer);
    } catch (error) {
      next(error);
    }
  }

  static async getPublishPreview(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const roundId = parseInt(req.params.roundId, 10);
      if (isNaN(roundId)) { res.status(400).json({ message: 'Invalid roundId' }); return; }
      const maskCnic = req.query.maskCnic !== 'false';
      res.json(await PublishedMeritService.getPublishPreview(roundId, maskCnic));
    } catch (error) {
      next(error);
    }
  }

  static async publishMeritRound(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const roundId = parseInt(req.params.roundId, 10);
      if (isNaN(roundId)) { res.status(400).json({ message: 'Invalid roundId' }); return; }
      const maskCnic = req.body?.maskCnic !== false;
      const actor = actorFromReq(req);
      res.json(await PublishedMeritService.publishRound(roundId, maskCnic, { userId: actor.userId, ipAddress: actor.ipAddress }));
    } catch (error) {
      next(error);
    }
  }

  static async unpublishMeritRound(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const roundId = parseInt(req.params.roundId, 10);
      if (isNaN(roundId)) { res.status(400).json({ message: 'Invalid roundId' }); return; }
      const actor = actorFromReq(req);
      res.json(await PublishedMeritService.unpublishRound(roundId, { userId: actor.userId, ipAddress: actor.ipAddress }));
    } catch (error) {
      next(error);
    }
  }

  static async extendAllocationDeadline(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) { res.status(400).json({ message: 'Invalid application id' }); return; }
      const actor = actorFromReq(req);
      res.json(
        await AllocationEngineService.extendAllocationDeadline(
          id,
          Number(req.body?.days),
          req.body?.reason || '',
          { userId: actor.userId, name: actor.email || 'Admin', ipAddress: actor.ipAddress }
        )
      );
    } catch (error) {
      next(error);
    }
  }

  static async requeueExpiredToWaitlist(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) { res.status(400).json({ message: 'Invalid application id' }); return; }
      const actor = actorFromReq(req);
      res.json(
        await AllocationEngineService.requeueExpiredToWaitlist(
          id,
          req.body?.reason || '',
          { userId: actor.userId, name: actor.email || 'Admin', ipAddress: actor.ipAddress }
        )
      );
    } catch (error) {
      next(error);
    }
  }

  static async regenerateResidentCard(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) { res.status(400).json({ message: 'Invalid resident id' }); return; }
      res.json(await adminService.regenerateResidentCard(id, actorFromReq(req)));
    } catch (error) {
      next(error);
    }
  }

  static async getResidentCardPreview(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) { res.status(400).json({ message: 'Invalid resident id' }); return; }
      res.json(await adminService.getResidentCardPreview(id));
    } catch (error) {
      next(error);
    }
  }

  static async downloadResidentCardPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) { res.status(400).json({ message: 'Invalid resident id' }); return; }
      const { buffer, filename } = await adminService.getResidentCardPdf(id);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buffer);
    } catch (error) {
      next(error);
    }
  }

  static async getSeatDistributionSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const academicYear = typeof req.query.academicYear === 'string' ? req.query.academicYear : undefined;
      const roundNumber = req.query.roundNumber ? parseInt(String(req.query.roundNumber), 10) : undefined;
      res.json(await SeatDistributionService.getSummary(academicYear, roundNumber));
    } catch (error) {
      next(error);
    }
  }

  static async getSeatDistributionPreview(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hostelId = parseInt(String(req.query.hostelId || ''), 10);
      if (isNaN(hostelId)) {
        res.status(400).json({ message: 'Invalid hostelId' });
        return;
      }
      const academicYear = typeof req.query.academicYear === 'string' ? req.query.academicYear : undefined;
      const roundNumber = req.query.roundNumber ? parseInt(String(req.query.roundNumber), 10) : undefined;
      res.json(await SeatDistributionService.getPreview(hostelId, academicYear, roundNumber));
    } catch (error) {
      next(error);
    }
  }

  static async distributeSeats(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actor = actorFromReq(req);
      const result = await SeatDistributionService.distribute(
        {
          hostelId: req.body?.hostelId ? parseInt(String(req.body.hostelId), 10) : undefined,
          all: Boolean(req.body?.all),
          academicYear: typeof req.body?.academicYear === 'string' ? req.body.academicYear : undefined,
          roundNumber: req.body?.roundNumber ? parseInt(String(req.body.roundNumber), 10) : undefined,
        },
        { userId: actor.userId, ipAddress: actor.ipAddress }
      );
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  static async getAdminConfig(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json({ demoResetEnabled: isDemoResetEnabled() });
    } catch (error) {
      next(error);
    }
  }

  static async previewCycleReset(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const mode: ResetMode = req.query.mode === 'new_applicants_all' ? 'new_applicants_all' : 'merit_only';
      res.json(await CycleResetService.preview(mode));
    } catch (error) {
      next(error);
    }
  }

  static async executeCycleReset(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actor = actorFromReq(req);
      const mode: ResetMode = req.body?.mode === 'new_applicants_all' ? 'new_applicants_all' : 'merit_only';
      const confirmText = typeof req.body?.confirmText === 'string' ? req.body.confirmText : '';
      res.json(
        await CycleResetService.executeReset(
          { mode, confirmText },
          { userId: actor.userId, ipAddress: actor.ipAddress }
        )
      );
    } catch (error) {
      next(error);
    }
  }

  static async getAssignRoomOptions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      res.json(await ManualAllocationService.getAssignRoomOptions(id));
    } catch (error) {
      next(error);
    }
  }

  static async assignRoomManually(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      const bedId = Number(req.body?.bedId);
      const reason = String(req.body?.reason || '');
      res.status(201).json(await ManualAllocationService.assignRoomManually(id, bedId, reason, actorFromReq(req)));
    } catch (error) {
      next(error);
    }
  }

  static async removeManualAssignment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      const reason = String(req.body?.reason || '');
      res.json(await ManualAllocationService.removeManualAssignment(id, reason, actorFromReq(req)));
    } catch (error) {
      next(error);
    }
  }

  static async getEligibleApplicantsForBed(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const bedId = parseInt(req.params.bedId, 10);
      res.json(await ManualAllocationService.getEligibleApplicantsForBed(bedId));
    } catch (error) {
      next(error);
    }
  }

  static async getAvailableBedsForRoomChange(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const residentId = parseInt(String(req.query.residentId || ''), 10);
      if (isNaN(residentId)) {
        res.status(400).json({ message: 'Valid residentId is required.' });
        return;
      }
      res.json(await adminService.getAvailableBedsForResident(residentId));
    } catch (error) {
      next(error);
    }
  }

  static async updateRoomChangeStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      const actor = actorFromReq(req);
      res.json(await adminService.updateRoomChangeStatus(id, req.body || {}, actor));
    } catch (error) {
      next(error);
    }
  }

  static async updateComplaintStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      const actor = actorFromReq(req);
      res.json(await adminService.updateComplaintStatus(id, req.body || {}, actor));
    } catch (error) {
      next(error);
    }
  }

  static async getComplaintAttachment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      await adminService.streamComplaintAttachment(id, res);
    } catch (error) {
      next(error);
    }
  }

  static async getNewsBar(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(await adminService.getAdminNewsBar());
    } catch (error) {
      next(error);
    }
  }

  static async updateNewsBar(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actor = actorFromReq(req);
      res.json(await adminService.updateAdminNewsBar(req.body || {}, actor));
    } catch (error) {
      next(error);
    }
  }

  static async getFeedbackList(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(
        await adminService.getFeedbackList({
          type: typeof req.query.type === 'string' ? req.query.type : undefined,
          hostelId: req.query.hostelId ? parseInt(String(req.query.hostelId), 10) : undefined,
          status: typeof req.query.status === 'string' ? req.query.status : undefined,
          from: typeof req.query.from === 'string' ? req.query.from : undefined,
          to: typeof req.query.to === 'string' ? req.query.to : undefined,
          search: typeof req.query.search === 'string' ? req.query.search : undefined,
        })
      );
    } catch (error) {
      next(error);
    }
  }

  static async getFeedbackDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) { res.status(400).json({ message: 'Invalid feedback id' }); return; }
      res.json(await adminService.getFeedbackDetail(id, actorFromReq(req)));
    } catch (error) {
      next(error);
    }
  }

  static async updateFeedbackStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) { res.status(400).json({ message: 'Invalid feedback id' }); return; }
      res.json(await adminService.updateFeedbackStatus(id, req.body || {}, actorFromReq(req)));
    } catch (error) {
      next(error);
    }
  }
}
