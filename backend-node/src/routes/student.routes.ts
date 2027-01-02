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
router.get('/journey', requireRole('Student'), StudentController.getJourney);
router.get('/eligible-hostels', requireRole('Student'), StudentController.getEligibleHostels);
router.get('/application', requireRole('Student'), StudentController.getApplication);
router.post('/application', requireRole('Student'), StudentController.submitApplication);
router.put('/application/preferences', requireRole('Student'), StudentController.updateApplicationPreferences);
router.post('/application/confirm', requireRole('Student'), StudentController.confirmApplication);
router.get('/notifications', requireRole('Student'), StudentController.getNotifications);
router.put('/notifications/:id/read', requireRole('Student'), StudentController.markNotificationRead);
router.get('/challans', requireRole('Student'), StudentController.getChallans);
router.get('/challans/:id/pdf', requireRole('Student'), StudentController.getChallanPdf);
router.get('/challans/:id/receipt', requireRole('Student'), StudentController.getChallanReceiptPdf);
router.post('/challans/:id/slip', requireRole('Student'), upload.single('file'), StudentController.submitChallanSlip);
router.get('/challans/:id/slip/file', requireRole('Student'), StudentController.getChallanSlipFile);
router.get('/resident-card/pdf', requireRole('Student'), StudentController.getResidentCardPdf);
router.get('/my-hostel', requireRole('Student'), StudentController.getMyHostel);
router.get('/roommates/:studentId/photo', requireRole('Student'), StudentController.getRoommatePhoto);
router.get('/room-change/options', requireRole('Student'), StudentController.getRoomChangeOptions);
router.get('/room-changes', requireRole('Student'), StudentController.getRoomChangeRequests);
router.post('/room-changes', requireRole('Student'), StudentController.createRoomChangeRequest);
router.get('/complaints', requireRole('Student'), StudentController.getComplaints);
router.post('/complaints', requireRole('Student'), StudentController.createComplaint);
router.get('/feedback', requireRole('Student'), StudentController.getMyFeedback);
router.post('/feedback', requireRole('Student'), StudentController.submitFeedback);

export default router;
