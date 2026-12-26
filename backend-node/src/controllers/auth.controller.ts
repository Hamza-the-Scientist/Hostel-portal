import { Request, Response, NextFunction } from 'express';
import { validationResult } from 'express-validator';
import { AuthService } from '../services/auth.service';

const authService = new AuthService();

function sendValidationErrorsIfAny(req: Request, res: Response): boolean {
  const result = validationResult(req);
  if (result.isEmpty()) return false;

  const grouped: Record<string, string[]> = {};
  const allMessages: string[] = [];
  for (const err of result.array()) {
    const field = (err as any).path || 'general';
    if (!grouped[field]) grouped[field] = [];
    grouped[field].push(err.msg);
    allMessages.push(err.msg);
  }
  res.status(400).json({
    code: 'VALIDATION_ERROR',
    message: allMessages[0] || 'Validation failed.',
    errors: grouped,
  });
  return true;
}

export class AuthController {
  static async studentLogin(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (sendValidationErrorsIfAny(req, res)) return;

      const { cnic, password } = req.body;
      if (!cnic || !password) {
        res.status(400).json({ code: 'VALIDATION_ERROR', message: 'CNIC and password are required.' });
        return;
      }

      const result = await authService.loginStudent(cnic, password);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  static async adminLogin(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (sendValidationErrorsIfAny(req, res)) return;

      const { email, password } = req.body;
      if (!email || !password) {
        res.status(400).json({ code: 'VALIDATION_ERROR', message: 'Email and password are required.' });
        return;
      }

      const result = await authService.loginAdmin(email, password);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  static async registerStudent(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (sendValidationErrorsIfAny(req, res)) return;

      const { cnic, registrationNumber, email, password } = req.body;
      if (!cnic || !registrationNumber || !email || !password) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          message: 'CNIC, Registration Number, Email, and Password are required.',
        });
        return;
      }

      const result = await authService.registerStudent(req.body);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  }
}
