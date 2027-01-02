import { Router } from 'express';
import multer from 'multer';
import { AdminController } from '../controllers/admin.controller';
import { authenticateJWT, requireRole } from '../middleware/auth';

const hostelImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB per image
    files: 10,
  },
});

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
router.get('/residents/challans/bulk/preview', AdminController.previewBulkResidentChallans);
router.post('/residents/challans/bulk', AdminController.assignBulkResidentChallans);
router.get('/residents/:id/details', AdminController.getResidentDetails);
router.post('/residents/:id/challan', AdminController.assignResidentChallan);
router.post('/residents/:id/regenerate-card', AdminController.regenerateResidentCard);
router.get('/residents/:id/card/preview', AdminController.getResidentCardPreview);
router.get('/residents/:id/card/pdf', AdminController.downloadResidentCardPdf);

router.post('/challans/:id/verify', AdminController.verifyChallan);
router.post('/challans/:id/reject', AdminController.rejectChallan);

router.get('/applications', AdminController.getApplications);
router.get('/applications/:id/details', AdminController.getApplicationDetails);
router.get('/applications/:id/assign-room/options', AdminController.getAssignRoomOptions);
router.post('/applications/:id/assign-room', AdminController.assignRoomManually);
router.post('/applications/:id/remove-assignment', AdminController.removeManualAssignment);
router.post('/applications/:id/verify-fee', AdminController.verifyApplicationFee);
router.put('/applications/:id/status', AdminController.updateApplicationStatus);
router.post('/applications/:id/remarks', AdminController.addApplicationRemark);
router.post('/applications/:id/documents/:type/review', AdminController.reviewApplicationDocument);
router.post('/applications/:id/extend-deadline', AdminController.extendAllocationDeadline);
router.post('/applications/:id/requeue-waitlist', AdminController.requeueExpiredToWaitlist);

router.get('/hostels', AdminController.getHostels);
router.get('/hostels/:hostelId/quotas', AdminController.getHostelQuotas);
router.put('/hostels/:hostelId/quotas', AdminController.saveHostelQuotas);
router.post('/hostels', AdminController.createHostel);
router.put('/hostels/:id', AdminController.updateHostel);
router.delete('/hostels/:id', AdminController.deleteHostel);
router.post('/hostels/:id/images', hostelImageUpload.array('files', 10), AdminController.uploadHostelImages);
router.put('/hostels/:id/images/order', AdminController.reorderHostelImages);
router.delete('/hostels/:id/images/:imageId', AdminController.deleteHostelImage);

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
router.get('/payments/:submissionId/slip', AdminController.getPaymentSubmissionSlip);
router.post('/payments/:submissionId/verify', AdminController.verifyPaymentSubmission);
router.post('/payments/:submissionId/reject', AdminController.rejectPaymentSubmission);
router.get('/room-changes', AdminController.getRoomChangeRequests);
router.get('/beds/:bedId/eligible-applicants', AdminController.getEligibleApplicantsForBed);
router.get('/room-changes/available-beds', AdminController.getAvailableBedsForRoomChange);
router.put('/room-changes/:id/status', AdminController.updateRoomChangeStatus);
router.get('/complaints', AdminController.getComplaints);
router.put('/complaints/:id/status', AdminController.updateComplaintStatus);
router.get('/complaints/:id/attachment', AdminController.getComplaintAttachment);

router.get('/feedback', AdminController.getFeedbackList);
router.get('/feedback/:id', AdminController.getFeedbackDetail);
router.put('/feedback/:id/status', AdminController.updateFeedbackStatus);

router.get('/announcements', AdminController.getAnnouncements);
router.post('/announcements', AdminController.createAnnouncement);
router.delete('/announcements/:id', AdminController.deleteAnnouncement);

router.get('/settings', AdminController.getSettings);
router.put('/settings', AdminController.updateSettings);
router.get('/news-bar', AdminController.getNewsBar);
router.put('/news-bar', AdminController.updateNewsBar);

router.post('/merit/run-eligibility', AdminController.runEligibilityCheck);
router.get('/merit/rounds/:roundId/readiness', AdminController.getMeritRoundReadiness);
router.get('/merit/rounds/:roundId/start-next/preview', AdminController.previewStartNextRound);
router.post('/merit/rounds/:roundId/start-next', AdminController.startNextRound);
router.post('/merit/generate', AdminController.generateMeritList);
router.post('/merit/allocate', AdminController.allocateRooms);
router.get('/merit/results', AdminController.getMeritResults);
router.get('/merit/rounds/:roundId/pdf', AdminController.downloadMeritRoundPdf);
router.get('/merit/rounds/:roundId/publish-preview', AdminController.getPublishPreview);
router.post('/merit/rounds/:roundId/publish', AdminController.publishMeritRound);
router.post('/merit/rounds/:roundId/unpublish', AdminController.unpublishMeritRound);
router.get('/allocation/compliance-check', AdminController.runComplianceCheck);

router.get('/config', AdminController.getAdminConfig);
router.get('/merit/reset/preview', AdminController.previewCycleReset);
router.post('/merit/reset', AdminController.executeCycleReset);

router.get('/seat-distribution/summary', AdminController.getSeatDistributionSummary);
router.get('/seat-distribution/preview', AdminController.getSeatDistributionPreview);
router.post('/seat-distribution/distribute', AdminController.distributeSeats);

export default router;
