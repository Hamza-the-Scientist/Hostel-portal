import { Request, Response, NextFunction } from 'express';
import { StudentService } from '../services/student.service';
import { StudentDocumentType } from '../entities/StudentDocument';

const studentService = new StudentService();

export class StudentController {
  static async getProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }

      const profile = await studentService.getProfile(userId);
      res.json(profile);
    } catch (error) {
      next(error);
    }
  }

  static async updateProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }

      const updatedProfile = await studentService.updateProfile(userId, req.body);
      res.json(updatedProfile);
    } catch (error) {
      next(error);
    }
  }

  // New endpoint: Get active residency information for the logged-in student
  static async getResidency(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }
      const residency = await studentService.getResidency(userId);
      res.json(residency);
    } catch (error) {
      next(error);
    }
  }

  // New endpoint: Get the latest application details for the logged-in student
  static async getApplication(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }
      const application = await studentService.getApplication(userId);
      res.json(application);
    } catch (error) {
      next(error);
    }
  }

  static async getChallans(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }
      res.json(await studentService.getChallans(userId));
    } catch (error) {
      next(error);
    }
  }

  static async saveHostelFormDraft(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }
      res.json(await studentService.saveHostelFormDraft(userId, req.body));
    } catch (error) {
      next(error);
    }
  }

  static async submitHostelForm(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }
      res.json(await studentService.submitHostelForm(userId, req.body));
    } catch (error) {
      next(error);
    }
  }

  static async uploadDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ message: 'No file uploaded. Expected multipart field "file".' });
        return;
      }
      const docType = req.params.type as StudentDocumentType;
      res.json(await studentService.uploadDocument(userId, docType, req.file));
    } catch (error) {
      next(error);
    }
  }

  static async getOwnDocumentFile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }
      const docType = req.params.type as StudentDocumentType;
      const size = req.query.size as string | undefined;
      await studentService.streamOwnDocument(userId, docType, size, res);
    } catch (error) {
      next(error);
    }
  }

  static async getStudentDocumentFileChecked(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }
      const targetStudentId = parseInt(req.params.studentId, 10);
      if (isNaN(targetStudentId)) {
        res.status(400).json({ message: 'Invalid student id' });
        return;
      }
      const docType = req.params.type as StudentDocumentType;
      const size = req.query.size as string | undefined;
      await studentService.streamDocumentChecked(userId, targetStudentId, docType, size, res);
    } catch (error) {
      next(error);
    }
  }

  static async getJourney(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) { res.status(401).json({ message: 'Unauthorized' }); return; }
      res.json(await studentService.getJourney(userId));
    } catch (error) {
      next(error);
    }
  }

  static async getEligibleHostels(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) { res.status(401).json({ message: 'Unauthorized' }); return; }
      res.json(await studentService.getEligibleHostels(userId));
    } catch (error) {
      next(error);
    }
  }

  static async submitApplication(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) { res.status(401).json({ message: 'Unauthorized' }); return; }
      res.status(201).json(await studentService.submitApplication(userId, req.body || {}));
    } catch (error) {
      next(error);
    }
  }

  static async updateApplicationPreferences(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) { res.status(401).json({ message: 'Unauthorized' }); return; }
      res.json(await studentService.updateApplicationPreferences(userId, req.body || {}));
    } catch (error) {
      next(error);
    }
  }

  static async confirmApplication(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) { res.status(401).json({ message: 'Unauthorized' }); return; }
      res.json(await studentService.confirmApplication(userId, req.body || {}));
    } catch (error) {
      next(error);
    }
  }

  static async getNotifications(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) { res.status(401).json({ message: 'Unauthorized' }); return; }
      res.json(await studentService.getNotifications(userId));
    } catch (error) {
      next(error);
    }
  }

  static async markNotificationRead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) { res.status(401).json({ message: 'Unauthorized' }); return; }
      const notifId = parseInt(req.params.id, 10);
      if (isNaN(notifId)) { res.status(400).json({ message: 'Invalid notification id' }); return; }
      res.json(await studentService.markNotificationRead(userId, notifId));
    } catch (error) {
      next(error);
    }
  }

  static async getChallanPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) { res.status(401).json({ message: 'Unauthorized' }); return; }
      const challanId = parseInt(req.params.id, 10);
      if (isNaN(challanId)) { res.status(400).json({ message: 'Invalid challan id' }); return; }
      await studentService.streamChallanPdf(userId, challanId, res);
    } catch (error) {
      next(error);
    }
  }

  static async getChallanReceiptPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) { res.status(401).json({ message: 'Unauthorized' }); return; }
      const challanId = parseInt(req.params.id, 10);
      if (isNaN(challanId)) { res.status(400).json({ message: 'Invalid challan id' }); return; }
      await studentService.streamChallanReceiptPdf(userId, challanId, res);
    } catch (error) {
      next(error);
    }
  }

  static async submitChallanSlip(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) { res.status(401).json({ message: 'Unauthorized' }); return; }
      const challanId = parseInt(req.params.id, 10);
      if (isNaN(challanId)) { res.status(400).json({ message: 'Invalid challan id' }); return; }
      if (!req.file) { res.status(400).json({ message: 'Deposit slip file is required.' }); return; }
      res.status(201).json(await studentService.submitChallanSlip(userId, challanId, req.body || {}, req.file));
    } catch (error) {
      next(error);
    }
  }

  static async getChallanSlipFile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) { res.status(401).json({ message: 'Unauthorized' }); return; }
      const challanId = parseInt(req.params.id, 10);
      if (isNaN(challanId)) { res.status(400).json({ message: 'Invalid challan id' }); return; }
      await studentService.streamOwnChallanSlipFile(userId, challanId, res);
    } catch (error) {
      next(error);
    }
  }

  static async getResidentCardPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) { res.status(401).json({ message: 'Unauthorized' }); return; }
      await studentService.streamResidentCardPdf(userId, res);
    } catch (error) {
      next(error);
    }
  }

  static async getMyHostel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) { res.status(401).json({ message: 'Unauthorized' }); return; }
      res.json(await studentService.getMyHostel(userId));
    } catch (error) {
      next(error);
    }
  }

  static async getRoommatePhoto(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) { res.status(401).json({ message: 'Unauthorized' }); return; }
      const sid = parseInt(req.params.studentId, 10);
      if (isNaN(sid)) { res.status(400).json({ message: 'Invalid studentId' }); return; }
      await studentService.getRoommatePhoto(userId, sid, res);
    } catch (error) {
      next(error);
    }
  }

  static async getRoomChangeOptions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) { res.status(401).json({ message: 'Unauthorized' }); return; }
      res.json(await studentService.getRoomChangeOptions(userId));
    } catch (error) {
      next(error);
    }
  }

  static async getRoomChangeRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) { res.status(401).json({ message: 'Unauthorized' }); return; }
      res.json(await studentService.getRoomChangeRequests(userId));
    } catch (error) {
      next(error);
    }
  }

  static async createRoomChangeRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) { res.status(401).json({ message: 'Unauthorized' }); return; }
      res.status(201).json(await studentService.createRoomChangeRequest(userId, req.body));
    } catch (error) {
      next(error);
    }
  }

  static async getComplaints(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) { res.status(401).json({ message: 'Unauthorized' }); return; }
      res.json(await studentService.getComplaints(userId));
    } catch (error) {
      next(error);
    }
  }

  static async createComplaint(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) { res.status(401).json({ message: 'Unauthorized' }); return; }
      res.status(201).json(await studentService.createComplaint(userId, req.body));
    } catch (error) {
      next(error);
    }
  }

  static async getMyFeedback(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) { res.status(401).json({ message: 'Unauthorized' }); return; }
      res.json(await studentService.getMyFeedback(userId));
    } catch (error) {
      next(error);
    }
  }

  static async submitFeedback(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) { res.status(401).json({ message: 'Unauthorized' }); return; }
      res.status(201).json(await studentService.submitFeedback(userId, req.body || {}));
    } catch (error) {
      next(error);
    }
  }
}
