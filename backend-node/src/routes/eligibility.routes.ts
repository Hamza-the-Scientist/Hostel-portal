import { Router } from 'express';
import { EligibilityController } from '../controllers/eligibility.controller';
import { authenticateJWT, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateJWT);
router.use(requireRole('Admin', 'SuperAdmin'));

router.get('/districts', EligibilityController.getDistricts);
router.get('/district-objects', EligibilityController.getDistrictObjects);

router.get('/district-rules', EligibilityController.getDistrictRules);
router.post('/district-rules', EligibilityController.createDistrictRules);
router.put('/district-rules/:id', EligibilityController.updateDistrictRule);
router.delete('/district-rules/:id', EligibilityController.deleteDistrictRule);

router.get('/category-rules', EligibilityController.getCategoryRules);
router.put('/category-rules', EligibilityController.upsertCategoryRule);
router.delete('/category-rules/:id', EligibilityController.deleteCategoryRule);

router.get('/hostel/:hostelId/effective-rules', EligibilityController.getEffectiveRules);
router.get('/hostel/:hostelId/effective-district-rules', EligibilityController.getEffectiveDistrictRules);

router.post('/impact-preview', EligibilityController.impactPreview);
router.post('/run-check', EligibilityController.runEligibilityCheck);

export default router;
