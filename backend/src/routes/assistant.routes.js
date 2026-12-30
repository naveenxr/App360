const express = require('express');
const rateLimit = require('express-rate-limit');
const AssistantController = require('../controllers/AssistantController');
const authenticate = require('../middleware/auth.middleware');
const { requirePermission } = require('../middleware/rbac.middleware');
const validate = require('../middleware/validate.middleware');
const {
  assistantQuerySchema,
  assistantReportSchema,
  assistantActionDecisionSchema
} = require('../validators/assistant.validator');

const router = express.Router();

// Dedicated rate limiter for AI endpoints to protect Mistral quota without impacting dashboard APIs
const aiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req.user?._id ? String(req.user._id) : req.ip),
  message: {
    success: false,
    error: {
      code: 'AI_RATE_LIMIT_EXCEEDED',
      message: 'Too many AI assistant requests. Please wait a minute before trying again.',
      timestamp: new Date().toISOString()
    }
  }
});

// All AI assistant endpoints strictly require valid authentication
router.use(authenticate);

// GET /api/assistant/capabilities - Inspect role-aware AI capabilities
router.get('/capabilities', (req, res, next) => AssistantController.getCapabilities(req, res, next));

// POST /api/assistant/query - Strict App360-only AI query endpoint
router.post(
  '/query',
  aiRateLimiter,
  validate(assistantQuerySchema),
  (req, res, next) => AssistantController.query(req, res, next)
);

// POST /api/assistant/report - Structured AI report generation
router.post(
  '/report',
  aiRateLimiter,
  requirePermission('alarm', 'read'),
  validate(assistantReportSchema),
  (req, res, next) => AssistantController.generateReport(req, res, next)
);

// POST /api/assistant/actions/decision - Human-in-the-Loop approval/rejection endpoint
router.post(
  '/actions/decision',
  requirePermission('alarm', 'update'),
  validate(assistantActionDecisionSchema),
  (req, res, next) => AssistantController.submitActionDecision(req, res, next)
);

module.exports = router;
