const AssistantService = require('../services/AssistantService');
const AssistantDataService = require('../services/AssistantDataService');
const AssistantConversationService = require('../services/AssistantConversationService');
const AssistantImageService = require('../services/AssistantImageService');
const MistralClientService = require('../services/MistralClientService');
const {
  ALLOWED_COPILOT_IMAGE_TYPES,
  MAX_COPILOT_IMAGE_BYTES
} = require('../models/AssistantMessage');
const { sendSuccess } = require('../utils/response');

const SUPPORTED_REPORTS = [
  { type: 'DAILY_ALERT_SUMMARY', label: 'Daily Alert Summary' },
  { type: 'CRITICAL_ALERT_REPORT', label: 'Critical Alert Report' },
  { type: 'SITE_WISE_ALERT_REPORT', label: 'Site-Wise Alert Report' },
  { type: 'INCIDENT_SUMMARY_REPORT', label: 'Incident Summary Report' },
  { type: 'ALERT_TREND_SUMMARY', label: 'Alert Trend Summary' },
  { type: 'DEVICE_WISE_ALERT_ANALYSIS', label: 'Device-Wise Alert Analysis' }
];

class AssistantController {
  async query(req, res, next) {
    try {
      const { message, context, history, conversationId, imageId, imageAttachment } = req.body;
      const result = await AssistantService.handleQuery({
        user: req.user,
        message,
        context,
        history,
        conversationId,
        imageId,
        imageAttachment
      });
      return sendSuccess(res, result, 'Assistant response generated successfully', 200);
    } catch (error) {
      next(error);
    }
  }

  async generateReport(req, res, next) {
    try {
      const { reportType, siteId, deviceId, context, conversationId } = req.body;
      const result = await AssistantService.generateReport({
        user: req.user,
        reportType,
        siteId,
        deviceId,
        context,
        conversationId
      });
      return sendSuccess(res, result, 'Assistant report generated successfully', 200);
    } catch (error) {
      next(error);
    }
  }

  async listConversations(req, res, next) {
    try {
      const userId = req.user._id;
      const conversations = await AssistantConversationService.listConversations({
        userId,
        search: req.query.search || '',
        limit: req.query.limit || 30
      });
      return sendSuccess(res, conversations, 'Conversations retrieved successfully', 200);
    } catch (error) {
      next(error);
    }
  }

  async createConversation(req, res, next) {
    try {
      const userId = req.user._id;
      const conversation = await AssistantConversationService.createConversation({
        userId,
        title: req.body?.title
      });
      return sendSuccess(res, conversation, 'Conversation created successfully', 201);
    } catch (error) {
      next(error);
    }
  }

  async getConversation(req, res, next) {
    try {
      const userId = req.user._id;
      const data = await AssistantConversationService.getConversationWithMessages({
        userId,
        conversationId: req.params.conversationId
      });
      return sendSuccess(res, data, 'Conversation retrieved successfully', 200);
    } catch (error) {
      next(error);
    }
  }

  async renameConversation(req, res, next) {
    try {
      const userId = req.user._id;
      const updated = await AssistantConversationService.renameConversation({
        userId,
        conversationId: req.params.conversationId,
        title: req.body.title
      });
      return sendSuccess(res, updated, 'Conversation renamed successfully', 200);
    } catch (error) {
      next(error);
    }
  }

  async deleteConversation(req, res, next) {
    try {
      const userId = req.user._id;
      const result = await AssistantConversationService.deleteConversation({
        userId,
        conversationId: req.params.conversationId
      });
      return sendSuccess(res, result, 'Conversation deleted successfully', 200);
    } catch (error) {
      next(error);
    }
  }

  async uploadImage(req, res, next) {
    try {
      const userId = req.user._id;
      const { fileName, mimeType, dataUrl, conversationId } = req.body;

      if (conversationId) {
        await AssistantConversationService.assertOwnedConversation({
          userId,
          conversationId
        });
      }

      const stored = await AssistantImageService.storeUploadedImage({
        userId,
        fileName,
        mimeType,
        dataUrl,
        conversationId: conversationId || null
      });

      return sendSuccess(res, stored.imageReference, 'Image uploaded successfully', 201);
    } catch (error) {
      next(error);
    }
  }

  async serveImage(req, res, next) {
    try {
      const userId = req.user._id;
      const { asset, buffer } = await AssistantImageService.getOwnedImage({
        userId,
        imageId: req.params.imageId
      });

      res.setHeader('Content-Type', asset.mimeType);
      res.setHeader('Content-Length', buffer.length);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      return res.status(200).send(buffer);
    } catch (error) {
      next(error);
    }
  }

  async submitActionDecision(req, res, next) {
    try {
      const { proposalId, decision, actionType, targetId, targetLabel, notes } = req.body;
      const result = await AssistantService.processActionDecision({
        actor: req.user,
        req,
        proposalId,
        decision,
        actionType,
        targetId,
        targetLabel,
        notes
      });
      return sendSuccess(res, result, result.message, 200);
    } catch (error) {
      next(error);
    }
  }

  async getCapabilities(req, res, next) {
    try {
      const permissions = await AssistantDataService.resolveUserPermissions(req.user);
      return sendSuccess(
        res,
        {
          assistantName: 'App360 AI Copilot',
          strictScope: true,
          mistralConfigured: MistralClientService.isConfigured(),
          model: MistralClientService.getModelName(),
          visionSupported: true,
          visionConfigured: MistralClientService.isVisionConfigured(),
          visionProvider: 'COMPANY_CONTROLLED_MISTRAL_VISION',
          externalImageUploadBlocked: true,
          visionModel: MistralClientService.getVisionModelName(),
          allowedImageTypes: ALLOWED_COPILOT_IMAGE_TYPES,
          maxImageSizeBytes: MAX_COPILOT_IMAGE_BYTES,
          role: permissions.roleName,
          canReadAlarms: permissions.canReadAlarms,
          canReadMap: permissions.canReadMap,
          canExecuteIncidentActions: permissions.canExecuteIncidentActions,
          supportedReports: SUPPORTED_REPORTS
        },
        'Assistant capabilities retrieved successfully',
        200
      );
    } catch (error) {
      next(error);
    }
  }

  async getUsageSummary(req, res, next) {
    try {
      const summary = AssistantService.getUsageSummary();
      return sendSuccess(res, summary, 'Assistant usage telemetry retrieved successfully', 200);
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new AssistantController();
