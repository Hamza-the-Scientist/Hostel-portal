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

router.get('/residents', AdminController.getResidents);
router.post('/residents/:id/challan', AdminController.assignResidentChallan);

router.get('/applications', AdminController.getApplications);

router.get('/hostels', AdminController.getHostels);
router.post('/hostels', AdminController.createHostel);
router.put('/hostels/:id', AdminController.updateHostel);
router.delete('/hostels/:id', AdminController.deleteHostel);

router.get('/rooms', AdminController.getRooms);
router.get('/hostels/:id/rooms', AdminController.getRooms);

router.get('/announcements', AdminController.getAnnouncements);
router.post('/announcements', AdminController.createAnnouncement);
router.delete('/announcements/:id', AdminController.deleteAnnouncement);

router.get('/settings', AdminController.getSettings);
router.put('/settings', AdminController.updateSettings);

export default router;
