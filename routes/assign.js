// routes/assignRoutes.js
import { Router } from 'express';
import {
  assignReportHandler,
  getAllAssignedHandler,
  submitDraftHandler,
  getTechnicianReportsHandler,
  getDraftReportHandler,
  debugScanHandler,
} from '../controllers/assignController.js';

const router = Router();

// Assign
router.post('/assign', assignReportHandler);

// Listing & Filtering
router.get('/assign/all', getAllAssignedHandler);
router.get('/assign/technician-all/:technicianId', getTechnicianReportsHandler);

// Draft Workflow
router.patch('/assign/:reportId/submit', submitDraftHandler);

// Single Draft
router.get('/assign/:reportId', getDraftReportHandler);

// Debug (dev-only)
router.get('/debug/scan', debugScanHandler);

export default router;