const express = require('express');
const rateLimit = require('express-rate-limit');
const AssistantController = require('../controllers/AssistantController');
const authenticate = require('../middleware/auth.middleware');
const { requirePermission } = require('../middleware/rbac.middleware');
const validate = require('../middleware/validate.middleware');
const {
  assistantQuerySchema,
  assistantReportSchema,
  assistantActionDecisionSchema,
  uploadImageSchema,
  createConversationSchema,
  renameConversationSchema
} = require('../validators/assistant.validator');

const config = require('../config/env');

const router = express.Router();

// Dedicated rate limiter for AI endpoints to protect Mistral quota without impacting dashboard APIs
const aiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: config.NODE_ENV === 'test' ? 500 : 45,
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

// GET /api/assistant/capabilities - Inspect role-aware AI & Vision capabilities
router.get('/capabilities', (req, res, next) => AssistantController.getCapabilities(req, res, next));

// GET /api/assistant/usage - Admin/Audit AI API usage & optimization telemetry
router.get(
  '/usage',
  requirePermission('audit', 'read'),
  (req, res, next) => AssistantController.getUsageSummary(req, res, next)
);

// Conversation History endpoints (strictly isolated per authenticated req.user._id)
router.get('/conversations', (req, res, next) =>
  AssistantController.listConversations(req, res, next)
);
router.post('/conversations', validate(createConversationSchema), (req, res, next) =>
  AssistantController.createConversation(req, res, next)
);
router.get('/conversations/:conversationId', (req, res, next) =>
  AssistantController.getConversation(req, res, next)
);
router.patch('/conversations/:conversationId', validate(renameConversationSchema), (req, res, next) =>
  AssistantController.renameConversation(req, res, next)
);
router.delete('/conversations/:conversationId', (req, res, next) =>
  AssistantController.deleteConversation(req, res, next)
);

// Image Upload & Authenticated Retrieval endpoints
router.post('/images', aiRateLimiter, validate(uploadImageSchema), (req, res, next) =>
  AssistantController.uploadImage(req, res, next)
);
router.get('/images/:imageId', (req, res, next) =>
  AssistantController.serveImage(req, res, next)
);

// POST /api/assistant/query - Strict App360-only AI & Vision query endpoint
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
