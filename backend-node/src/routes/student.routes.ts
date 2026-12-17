import { Router } from 'express';
import multer from 'multer';
import { StudentController } from '../controllers/student.controller';
import { authenticateJWT, requireRole } from '../middleware/auth';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

router.use(authenticateJWT);

router.get('/profile', requireRole('Student'), StudentController.getProfile);
router.put('/profile', requireRole('Student'), StudentController.updateProfile);
router.put('/hostel-form', requireRole('Student'), StudentController.saveHostelFormDraft);
router.post('/hostel-form/submit', requireRole('Student'), StudentController.submitHostelForm);

router.post('/documents/:type', requireRole('Student'), upload.single('file'), StudentController.uploadDocument);
router.get('/documents/:type/file', requireRole('Student'), StudentController.getOwnDocumentFile);
router.get('/:studentId/documents/:type/file', requireRole('Student'), StudentController.getStudentDocumentFileChecked);

router.get('/residency', requireRole('Student'), StudentController.getResidency);
router.get('/application', requireRole('Student'), StudentController.getApplication);
router.get('/merit-result', requireRole('Student'), StudentController.getMeritResult);
router.get('/challans', requireRole('Student'), StudentController.getChallans);

export default router;
