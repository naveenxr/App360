const express = require('express');
const ReportController = require('../controllers/ReportController');
const authenticate = require('../middleware/auth.middleware');
const { requireAdmin } = require('../middleware/rbac.middleware');
const validate = require('../middleware/validate.middleware');
const {
  updateReportStatusSchema,
  updateReportNotesSchema
} = require('../validators/report.validator');

const router = express.Router();

// Every admin report endpoint strictly requires JWT auth AND verified ADMIN role
router.use(authenticate, requireAdmin);

// GET /api/admin/reports - List & filter all reports with summary counts
router.get('/', (req, res, next) => ReportController.adminListReports(req, res, next));

// GET /api/admin/reports/:reportId - Inspect full admin report details (including internal notes)
router.get('/:reportId', (req, res, next) => ReportController.adminGetReportById(req, res, next));

// PATCH /api/admin/reports/:reportId/status - Transition lifecycle status & record history
router.patch(
  '/:reportId/status',
  validate(updateReportStatusSchema),
  (req, res, next) => ReportController.adminUpdateStatus(req, res, next)
);

// PATCH /api/admin/reports/:reportId/notes - Update internal investigation & resolution notes
router.patch(
  '/:reportId/notes',
  validate(updateReportNotesSchema),
  (req, res, next) => ReportController.adminUpdateNotes(req, res, next)
);

module.exports = router;
