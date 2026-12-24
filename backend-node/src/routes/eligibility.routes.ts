import { Router } from 'express';
import { EligibilityController } from '../controllers/eligibility.controller';
import { authenticateJWT, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateJWT);
router.use(requireRole('Admin', 'SuperAdmin'));

router.get('/districts', EligibilityController.getDistricts);
router.get('/district-objects', EligibilityController.getDistrictObjects);
router.get('/campuses', EligibilityController.getCampuses);

router.get('/district-rules', EligibilityController.getDistrictRules);
router.post('/district-rules', EligibilityController.createDistrictRules);
router.put('/district-rules/:id', EligibilityController.updateDistrictRule);
router.delete('/district-rules/:id', EligibilityController.deleteDistrictRule);
router.get('/hostel/:hostelId/effective-district-rules', EligibilityController.getEffectiveDistrictRules);

router.get('/category-rules', EligibilityController.getCategoryRules);
router.put('/category-rules', EligibilityController.upsertCategoryRule);

router.post('/impact-preview', EligibilityController.impactPreview);
router.get('/check-student/:studentId', EligibilityController.checkStudent);
router.post('/run-check', EligibilityController.runEligibilityCheck);

router.get('/hostel/:hostelId', EligibilityController.getRulesByHostel);
router.post('/', EligibilityController.createRule);
router.put('/:id', EligibilityController.updateRule);
router.delete('/:id', EligibilityController.deleteRule);

export default router;
