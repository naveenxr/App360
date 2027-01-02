const crypto = require('crypto');
const ReportRepository = require('../repositories/ReportRepository');
const RoleRepository = require('../repositories/RoleRepository');
const AuditLogService = require('./AuditLogService');
const socketBroadcaster = require('../websocket/socketBroadcaster');
const {
  REPORT_TYPES,
  AFFECTED_MODULES,
  REPORT_PRIORITIES,
  REPORT_STATUSES,
  ALLOWED_ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENT_SIZE_BYTES
} = require('../models/Report');

const sanitizeText = (value, maxLength = 4000) => {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
    .slice(0, maxLength);
};

class ReportService {
  async resolveVerifiedRoleName(user) {
    if (!user?.roleId) return 'UNKNOWN';
    if (typeof user.roleId === 'object' && user.roleId.name) {
      return String(user.roleId.name).toUpperCase();
    }
    const roleDoc = await RoleRepository.findById(user.roleId);
    return roleDoc?.name ? String(roleDoc.name).toUpperCase() : 'UNKNOWN';
  }

  /**
   * Serializes a Report strictly for standard (non-admin) users.
   * Internal adminNotes are NEVER included.
   */
  serializeForUser(reportDoc) {
    if (!reportDoc) return null;
    const raw = reportDoc.toObject ? reportDoc.toObject() : { ...reportDoc };
    const history = Array.isArray(raw.statusHistory)
      ? raw.statusHistory.map((h) => ({
          previousStatus: h.previousStatus || null,
          newStatus: h.newStatus,
          actorName: h.actorName,
          actorRole: h.actorRole,
          notes: h.notes || '',
          changedAt: h.changedAt instanceof Date ? h.changedAt.toISOString() : h.changedAt
        }))
      : [];

    return {
      id: (raw._id || raw.id)?.toString(),
      reportId: raw.reportId,
      reporterId: (raw.reporterId?._id || raw.reporterId)?.toString(),
      reporterName: raw.reporterName,
      reporterRole: raw.reporterRole,
      reportType: raw.reportType,
      title: raw.title,
      description: raw.description,
      affectedModule: raw.affectedModule,
      priority: raw.priority,
      status: raw.status,
      sourceRoute: raw.sourceRoute || '',
      sourceChannel: raw.sourceChannel || 'SETTINGS_UI',
      attachmentReferences: Array.isArray(raw.attachmentReferences)
        ? raw.attachmentReferences.map((att) => ({
            id: att.id,
            fileName: att.fileName,
            mimeType: att.mimeType,
            sizeBytes: att.sizeBytes,
            dataUrl: att.dataUrl
          }))
        : [],
      resolutionNotes: raw.resolutionNotes || '',
      statusHistory: history,
      createdAt: raw.createdAt instanceof Date ? raw.createdAt.toISOString() : raw.createdAt,
      updatedAt: raw.updatedAt instanceof Date ? raw.updatedAt.toISOString() : raw.updatedAt
    };
  }

  /**
   * Serializes a Report for authenticated Admins (includes adminNotes and actor IDs).
   */
  serializeForAdmin(reportDoc) {
    if (!reportDoc) return null;
    const base = this.serializeForUser(reportDoc);
    const raw = reportDoc.toObject ? reportDoc.toObject() : { ...reportDoc };
    const history = Array.isArray(raw.statusHistory)
      ? raw.statusHistory.map((h) => ({
          previousStatus: h.previousStatus || null,
          newStatus: h.newStatus,
          actorId: (h.actorId?._id || h.actorId)?.toString() || null,
          actorName: h.actorName,
          actorRole: h.actorRole,
          notes: h.notes || '',
          changedAt: h.changedAt instanceof Date ? h.changedAt.toISOString() : h.changedAt
        }))
      : [];

    return {
      ...base,
      reporterEmail: raw.reporterEmail || '',
      adminNotes: raw.adminNotes || '',
      statusHistory: history
    };
  }

  sanitizeAttachments(attachments = []) {
    if (!Array.isArray(attachments) || attachments.length === 0) return [];
    const safeList = [];

    for (const att of attachments.slice(0, 2)) {
      if (!ALLOWED_ATTACHMENT_MIME_TYPES.includes(att.mimeType)) {
        const err = new Error('Only PNG, JPEG, or WebP screenshots are allowed.');
        err.statusCode = 400;
        err.code = 'INVALID_ATTACHMENT_TYPE';
        throw err;
      }

      const dataUrl = String(att.dataUrl || '').trim();
      const base64Part = dataUrl.split(',')[1] || '';
      const decodedBytes = Buffer.byteLength(base64Part, 'base64');
      if (decodedBytes <= 0 || decodedBytes > MAX_ATTACHMENT_SIZE_BYTES) {
        const err = new Error('Screenshot size must be under 1.5 MB.');
        err.statusCode = 400;
        err.code = 'ATTACHMENT_TOO_LARGE';
        throw err;
      }

      safeList.push({
        id: sanitizeText(att.id || `att-${crypto.randomBytes(4).toString('hex')}`, 80),
        fileName: sanitizeText(att.fileName || 'screenshot.png', 120),
        mimeType: att.mimeType,
        sizeBytes: decodedBytes,
        dataUrl
      });
    }

    return safeList;
  }

  /**
   * Allows all authenticated non-Admin users (VIEWER, ENGINEER, custom roles)
   * to submit a bug report or feature suggestion.
   */
  async createReport({ user, payload, req = null }) {
    const roleName = await this.resolveVerifiedRoleName(user);
    if (roleName === 'ADMIN') {
      const err = new Error(
        'Administrators manage and resolve reports rather than submitting user feedback reports.'
      );
      err.statusCode = 403;
      err.code = 'ADMIN_CANNOT_SUBMIT_USER_REPORT';
      throw err;
    }

    const reportType = REPORT_TYPES.includes(payload.reportType)
      ? payload.reportType
      : 'BUG';
    const title = sanitizeText(payload.title, 160);
    const description = sanitizeText(payload.description, 4000);
    const affectedModule = AFFECTED_MODULES.includes(payload.affectedModule)
      ? payload.affectedModule
      : 'Other';
    const priority = REPORT_PRIORITIES.includes(payload.priority)
      ? payload.priority
      : 'MEDIUM';
    const sourceRoute = sanitizeText(payload.sourceRoute || '', 200);
    const sourceChannel = ['SETTINGS_UI', 'AI_COPILOT', 'API'].includes(payload.sourceChannel)
      ? payload.sourceChannel
      : 'SETTINGS_UI';

    if (title.length < 3 || description.length < 10) {
      const err = new Error(
        'Title (min 3 characters) and description (min 10 characters) are required.'
      );
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }

    const safeAttachments = this.sanitizeAttachments(payload.attachmentReferences);
    const reportId = await ReportRepository.generateNextReportId(reportType);

    const createdDoc = await ReportRepository.create({
      reportId,
      reporterId: user._id,
      reporterName: user.name,
      reporterEmail: user.email,
      reporterRole: roleName,
      reportType,
      title,
      description,
      affectedModule,
      priority,
      status: 'SUBMITTED',
      sourceRoute,
      sourceChannel,
      attachmentReferences: safeAttachments,
      adminNotes: '',
      resolutionNotes: '',
      statusHistory: [
        {
          previousStatus: null,
          newStatus: 'SUBMITTED',
          actorId: user._id,
          actorName: user.name,
          actorRole: roleName,
          notes: `Submitted via ${sourceChannel === 'AI_COPILOT' ? 'AI Copilot' : 'Settings Portal'}`,
          changedAt: new Date()
        }
      ]
    });

    await AuditLogService.recordLog({
      actor: user,
      action: 'REPORT_CREATED',
      targetType: 'REPORT',
      targetId: createdDoc.reportId,
      targetName: `${createdDoc.reportId}: ${createdDoc.title}`,
      previousValues: null,
      updatedValues: {
        reportType: createdDoc.reportType,
        affectedModule: createdDoc.affectedModule,
        priority: createdDoc.priority,
        status: createdDoc.status,
        sourceChannel: createdDoc.sourceChannel
      },
      req
    });

    const userSerialized = this.serializeForUser(createdDoc);
    socketBroadcaster.broadcastReportCreated?.(userSerialized);

    return userSerialized;
  }

  async listMyReports({ user, query = {} }) {
    const filter = {};
    if (query.reportType && REPORT_TYPES.includes(String(query.reportType).toUpperCase())) {
      filter.reportType = String(query.reportType).toUpperCase();
    }
    if (query.status && REPORT_STATUSES.includes(String(query.status).toUpperCase())) {
      filter.status = String(query.status).toUpperCase();
    }

    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(query.limit, 10) || 20));

    const result = await ReportRepository.findUserReports(user._id, filter, { page, limit });
    return {
      reports: result.reports.map((doc) => this.serializeForUser(doc)),
      total: result.total,
      page: result.page,
      totalPages: result.totalPages
    };
  }

  async getReportDetails({ user, reportId }) {
    const report = await ReportRepository.findByReportId(reportId);
    if (!report) {
      const err = new Error(`Report [${reportId}] not found.`);
      err.statusCode = 404;
      err.code = 'REPORT_NOT_FOUND';
      throw err;
    }

    const roleName = await this.resolveVerifiedRoleName(user);
    const isAdmin = roleName === 'ADMIN';
    const isOwner = String(report.reporterId) === String(user._id);

    if (!isAdmin && !isOwner) {
      const err = new Error('Access denied: You can only view reports submitted by your account.');
      err.statusCode = 403;
      err.code = 'FORBIDDEN';
      throw err;
    }

    return isAdmin ? this.serializeForAdmin(report) : this.serializeForUser(report);
  }

  async adminListReports({ query = {} }) {
    const filter = {};

    if (query.reportType && REPORT_TYPES.includes(String(query.reportType).toUpperCase())) {
      filter.reportType = String(query.reportType).toUpperCase();
    }
    if (query.affectedModule && AFFECTED_MODULES.includes(query.affectedModule)) {
      filter.affectedModule = query.affectedModule;
    }
    if (query.priority && REPORT_PRIORITIES.includes(String(query.priority).toUpperCase())) {
      filter.priority = String(query.priority).toUpperCase();
    }
    if (query.status) {
      const statusStr = String(query.status).toUpperCase();
      if (statusStr === 'PENDING_REVIEW') {
        filter.status = { $in: ['SUBMITTED', 'UNDER_REVIEW'] };
      } else if (REPORT_STATUSES.includes(statusStr)) {
        filter.status = statusStr;
      }
    }
    if (query.search && String(query.search).trim()) {
      const safeRegex = String(query.search)
        .trim()
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { reportId: { $regex: safeRegex, $options: 'i' } },
        { title: { $regex: safeRegex, $options: 'i' } },
        { reporterName: { $regex: safeRegex, $options: 'i' } }
      ];
    }

    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));

    const [listResult, summary] = await Promise.all([
      ReportRepository.findAdminReports(filter, { page, limit }),
      ReportRepository.getAdminSummaryCounts()
    ]);

    return {
      reports: listResult.reports.map((doc) => this.serializeForAdmin(doc)),
      total: listResult.total,
      page: listResult.page,
      totalPages: listResult.totalPages,
      summary
    };
  }

  async adminGetReport({ reportId }) {
    const report = await ReportRepository.findByReportId(reportId);
    if (!report) {
      const err = new Error(`Report [${reportId}] not found.`);
      err.statusCode = 404;
      err.code = 'REPORT_NOT_FOUND';
      throw err;
    }
    return this.serializeForAdmin(report);
  }

  async adminUpdateStatus({ adminUser, reportId, payload, req = null }) {
    const report = await ReportRepository.findByReportId(reportId);
    if (!report) {
      const err = new Error(`Report [${reportId}] not found.`);
      err.statusCode = 404;
      err.code = 'REPORT_NOT_FOUND';
      throw err;
    }

    const previousStatus = report.status;
    const newStatus = payload.status;
    if (!REPORT_STATUSES.includes(newStatus)) {
      const err = new Error(`Invalid status [${newStatus}].`);
      err.statusCode = 400;
      err.code = 'INVALID_STATUS';
      throw err;
    }

    const roleName = await this.resolveVerifiedRoleName(adminUser);
    const cleanResolutionNotes =
      payload.resolutionNotes !== undefined
        ? sanitizeText(payload.resolutionNotes, 4000)
        : report.resolutionNotes;
    const cleanAdminNotes =
      payload.adminNotes !== undefined ? sanitizeText(payload.adminNotes, 4000) : report.adminNotes;
    const publicHistoryNote = sanitizeText(
      payload.notes !== undefined
        ? payload.notes
        : payload.resolutionNotes !== undefined
          ? payload.resolutionNotes
          : `Status updated from ${previousStatus} to ${newStatus}`,
      2000
    );

    report.status = newStatus;
    report.resolutionNotes = cleanResolutionNotes;
    report.adminNotes = cleanAdminNotes;
    report.statusHistory.push({
      previousStatus,
      newStatus,
      actorId: adminUser._id,
      actorName: adminUser.name,
      actorRole: roleName,
      notes: publicHistoryNote,
      changedAt: new Date()
    });

    await report.save();

    await AuditLogService.recordLog({
      actor: adminUser,
      action: 'REPORT_STATUS_UPDATED',
      targetType: 'REPORT',
      targetId: report.reportId,
      targetName: `${report.reportId}: ${report.title}`,
      previousValues: { status: previousStatus },
      updatedValues: {
        status: newStatus,
        resolutionNotes: cleanResolutionNotes
      },
      req
    });

    // Notify reporter in real time WITHOUT exposing internal adminNotes
    const publicUpdate = this.serializeForUser(report);
    socketBroadcaster.broadcastReportStatusUpdated?.({
      ...publicUpdate,
      previousStatus,
      newStatus,
      updatedBy: adminUser.name
    });

    return this.serializeForAdmin(report);
  }

  async adminUpdateNotes({ adminUser, reportId, payload, req = null }) {
    const report = await ReportRepository.findByReportId(reportId);
    if (!report) {
      const err = new Error(`Report [${reportId}] not found.`);
      err.statusCode = 404;
      err.code = 'REPORT_NOT_FOUND';
      throw err;
    }

    const prevValues = {
      hasAdminNotes: Boolean(report.adminNotes),
      resolutionNotes: report.resolutionNotes || ''
    };

    if (payload.adminNotes !== undefined) {
      report.adminNotes = sanitizeText(payload.adminNotes, 4000);
    }
    if (payload.resolutionNotes !== undefined) {
      report.resolutionNotes = sanitizeText(payload.resolutionNotes, 4000);
    }

    await report.save();

    await AuditLogService.recordLog({
      actor: adminUser,
      action: 'REPORT_NOTES_UPDATED',
      targetType: 'REPORT',
      targetId: report.reportId,
      targetName: `${report.reportId}: ${report.title}`,
      previousValues: prevValues,
      updatedValues: {
        hasAdminNotes: Boolean(report.adminNotes),
        resolutionNotes: report.resolutionNotes || ''
      },
      req
    });

    return this.serializeForAdmin(report);
  }
}

module.exports = new ReportService();
