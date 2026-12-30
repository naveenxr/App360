const AssistantService = require('../services/AssistantService');
const AssistantDataService = require('../services/AssistantDataService');
const MistralClientService = require('../services/MistralClientService');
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
      const { message, context, history } = req.body;
      const result = await AssistantService.handleQuery({
        user: req.user,
        message,
        context,
        history
      });
      return sendSuccess(res, result, 'Assistant response generated successfully', 200);
    } catch (error) {
      next(error);
    }
  }

  async generateReport(req, res, next) {
    try {
      const { reportType, siteId, deviceId, context } = req.body;
      const result = await AssistantService.generateReport({
        user: req.user,
        reportType,
        siteId,
        deviceId,
        context
      });
      return sendSuccess(res, result, 'Assistant report generated successfully', 200);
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
}

module.exports = new AssistantController();
