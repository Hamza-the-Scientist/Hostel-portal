import { Router } from 'express';
import { StudentController } from '../controllers/student.controller';
import { authenticateJWT, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateJWT);

router.get('/profile', requireRole('Student'), StudentController.getProfile);
router.put('/profile', requireRole('Student'), StudentController.updateProfile);
router.get('/residency', requireRole('Student'), StudentController.getResidency);
router.get('/application', requireRole('Student'), StudentController.getApplication);
router.get('/merit-result', requireRole('Student'), StudentController.getMeritResult);
router.get('/challans', requireRole('Student'), StudentController.getChallans);

export default router;
