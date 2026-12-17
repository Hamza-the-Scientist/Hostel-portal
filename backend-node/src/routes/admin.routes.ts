import { Router } from 'express';
import { AdminController } from '../controllers/admin.controller';
import { authenticateJWT, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateJWT);
router.use(requireRole('Admin', 'SuperAdmin'));

router.get('/dashboard', AdminController.getDashboardStats);
router.get('/allocation/status', AdminController.getAllocationStatus);
router.put('/allocation/status', AdminController.setAllocationStatus);
router.get('/students', AdminController.getStudents);
router.get('/students/:studentId/details', AdminController.getStudentDetails);
router.get('/students/:studentId/documents/:type/file', AdminController.getStudentDocumentFile);

router.get('/residents', AdminController.getResidents);
router.get('/residents/:id/details', AdminController.getResidentDetails);
router.post('/residents/:id/challan', AdminController.assignResidentChallan);

router.post('/challans/:id/verify', AdminController.verifyChallan);
router.post('/challans/:id/reject', AdminController.rejectChallan);

router.get('/applications', AdminController.getApplications);
router.get('/applications/:id/details', AdminController.getApplicationDetails);
router.post('/applications/:id/verify-fee', AdminController.verifyApplicationFee);
router.put('/applications/:id/status', AdminController.updateApplicationStatus);
router.post('/applications/:id/remarks', AdminController.addApplicationRemark);

router.get('/hostels', AdminController.getHostels);
router.post('/hostels', AdminController.createHostel);
router.put('/hostels/:id', AdminController.updateHostel);
router.delete('/hostels/:id', AdminController.deleteHostel);

// NOTE: '/rooms/hostels' must be registered before '/rooms/:roomId'
router.get('/rooms/hostels', AdminController.getRoomHostelSummary);
router.get('/rooms', AdminController.getRooms);
router.get('/rooms/:roomId', AdminController.getRoomDetail);
router.put('/rooms/:roomId', AdminController.updateRoom);
router.delete('/rooms/:roomId', AdminController.deleteRoom);
router.get('/hostels/:id/rooms', AdminController.getRooms);
router.put('/hostels/:id/rooms/:roomId', AdminController.updateRoom);
router.delete('/hostels/:id/rooms/:roomId', AdminController.deleteRoom);

router.get('/payments', AdminController.getPayments);
router.get('/room-changes', AdminController.getRoomChangeRequests);
router.get('/complaints', AdminController.getComplaints);

router.get('/announcements', AdminController.getAnnouncements);
router.post('/announcements', AdminController.createAnnouncement);
router.delete('/announcements/:id', AdminController.deleteAnnouncement);

router.get('/settings', AdminController.getSettings);
router.put('/settings', AdminController.updateSettings);

export default router;
