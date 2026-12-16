import { Request, Response, NextFunction } from 'express';
import { StudentService } from '../services/student.service';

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

  // New endpoint: Get merit result (e.g., CGPA and semester) for the logged-in student
  static async getMeritResult(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }
      const merit = await studentService.getMeritResult(userId);
      res.json(merit);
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
}
