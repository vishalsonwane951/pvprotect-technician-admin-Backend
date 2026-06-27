import { Router } from 'express';
import multer from 'multer';
import {
  saveSectionHandler,
  saveReportHandler,
  getReportHandler,
  getApprovedReportHandler,
  getSectionsHandler,
  listReportsHandler,
  deleteReportHandler,
  presignUploadHandler,
  getPhotoViewUrlsHandler,
  deletePhotoHandler,
  submitReportHandler,
  patchReportHandler,
  approveReportHandler,
  uploadPdfHandler,
  saveApprovedRecordHandler,
  listApprovedRecordsHandler,
  getApprovedRecordHandler,
  getPdfViewUrlHandler,
  rejectReportHandler,
  updateReviewerHandler,
  finalizeReportHandler,
} from '../controllers/reportController.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage() });

// Report Sections
router.post('/reports/:reportId/sections/:sectionIndex', saveSectionHandler);

// Reports CRUD
router.post('/reports/:reportId/', saveReportHandler);
router.get('/reports/:reportId', getReportHandler);
router.get('/reports/:reportId/approved', getApprovedReportHandler);
router.get('/reports/:reportId/sections', getSectionsHandler);
router.get('/reports', listReportsHandler);
router.delete('/reports/:reportId', deleteReportHandler);
router.patch('/reports/:reportId', patchReportHandler);

// Report Workflow
router.patch('/reports/:reportId/submit', submitReportHandler);
router.patch('/reports/:reportId/approve', approveReportHandler);
router.patch('/reports/:reportId/reject', rejectReportHandler);
router.patch('/reports/:reportId/reviewer', updateReviewerHandler);
router.patch('/reports/:reportId/finalize', finalizeReportHandler);

// Photos
router.post('/reports/:reportId/photos/presign-upload', presignUploadHandler);
router.post('/reports/:reportId/photos/view-urls', getPhotoViewUrlsHandler);
router.delete('/reports/:reportId/photos', deletePhotoHandler);

// PDF
router.post('/reports/:reportId/upload-pdf', upload.single('pdf'), uploadPdfHandler);
router.post('/reports/:reportId/approved-record', saveApprovedRecordHandler);

// Approved Reports
router.get('/approved-reports', listApprovedRecordsHandler);
router.get('/approved-reports/:reportId', getApprovedRecordHandler);
router.get('/approved-reports/:reportId/pdf-url', getPdfViewUrlHandler);

export default router;