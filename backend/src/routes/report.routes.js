const express = require('express');
const ReportController = require('../controllers/ReportController');
const authenticate = require('../middleware/auth.middleware');
const validate = require('../middleware/validate.middleware');
const { createReportSchema } = require('../validators/report.validator');

const router = express.Router();

// All user report endpoints require verified JWT authentication
router.use(authenticate);

// POST /api/reports - Submit a bug report or feature suggestion (non-Admin authenticated users)
router.post(
  '/',
  validate(createReportSchema),
  (req, res, next) => ReportController.createReport(req, res, next)
);

// GET /api/reports/my - List reports submitted by the authenticated user
router.get('/my', (req, res, next) => ReportController.listMyReports(req, res, next));

// GET /api/reports/:reportId - View report details (strictly owner or Admin)
router.get('/:reportId', (req, res, next) => ReportController.getReportById(req, res, next));

module.exports = router;
