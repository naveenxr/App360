const ReportService = require('../services/ReportService');
const { sendSuccess } = require('../utils/response');

class ReportController {
  async createReport(req, res, next) {
    try {
      const created = await ReportService.createReport({
        user: req.user,
        payload: req.body,
        req
      });
      return sendSuccess(
        res,
        { report: created },
        `Report ${created.reportId} submitted successfully`,
        201
      );
    } catch (error) {
      next(error);
    }
  }

  async listMyReports(req, res, next) {
    try {
      const result = await ReportService.listMyReports({
        user: req.user,
        query: req.query
      });
      return sendSuccess(res, result, 'Submitted reports retrieved successfully', 200);
    } catch (error) {
      next(error);
    }
  }

  async getReportById(req, res, next) {
    try {
      const report = await ReportService.getReportDetails({
        user: req.user,
        reportId: req.params.reportId
      });
      return sendSuccess(res, { report }, 'Report details retrieved successfully', 200);
    } catch (error) {
      next(error);
    }
  }

  async adminListReports(req, res, next) {
    try {
      const result = await ReportService.adminListReports({
        query: req.query
      });
      return sendSuccess(res, result, 'All reports retrieved successfully', 200);
    } catch (error) {
      next(error);
    }
  }

  async adminGetReportById(req, res, next) {
    try {
      const report = await ReportService.adminGetReport({
        reportId: req.params.reportId
      });
      return sendSuccess(res, { report }, 'Admin report details retrieved successfully', 200);
    } catch (error) {
      next(error);
    }
  }

  async adminUpdateStatus(req, res, next) {
    try {
      const report = await ReportService.adminUpdateStatus({
        adminUser: req.user,
        reportId: req.params.reportId,
        payload: req.body,
        req
      });
      return sendSuccess(
        res,
        { report },
        `Report ${report.reportId} status updated to ${report.status}`,
        200
      );
    } catch (error) {
      next(error);
    }
  }

  async adminUpdateNotes(req, res, next) {
    try {
      const report = await ReportService.adminUpdateNotes({
        adminUser: req.user,
        reportId: req.params.reportId,
        payload: req.body,
        req
      });
      return sendSuccess(
        res,
        { report },
        `Notes updated for report ${report.reportId}`,
        200
      );
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new ReportController();
