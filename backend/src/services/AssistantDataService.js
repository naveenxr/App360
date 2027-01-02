const mongoose = require('mongoose');
const RoleRepository = require('../repositories/RoleRepository');
const UserRepository = require('../repositories/UserRepository');
const AuditLogRepository = require('../repositories/AuditLogRepository');
const AlarmRepository = require('../repositories/AlarmRepository');
const EventRepository = require('../repositories/EventRepository');
const SiteRepository = require('../repositories/SiteRepository');
const DeviceRepository = require('../repositories/DeviceRepository');
const EventService = require('./EventService');

const MAX_CONTEXT_ITEMS = 15;

const escapeRegex = (val) => String(val).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

class AssistantDataService {
  /**
   * Resolves trusted RBAC permissions from MongoDB for the authenticated user.
   * Never trusts role/permission attributes coming from request body or LLM.
   *
   * @param {Object} user - Authenticated Mongoose User document
   * @returns {Promise<Object>}
   */
  async resolveUserPermissions(user) {
    if (!user || !user.roleId) {
      return {
        roleName: 'UNKNOWN',
        isAdmin: false,
        canReadAlarms: false,
        canReadEvents: false,
        canReadMap: false,
        canReadDashboard: false,
        canReadAudit: false,
        canReadUsers: false,
        canExecuteIncidentActions: false
      };
    }

    const roleId = user.roleId?._id || user.roleId;
    const roleDoc = await RoleRepository.findById(roleId);

    if (!roleDoc) {
      return {
        roleName: 'UNKNOWN',
        isAdmin: false,
        canReadAlarms: false,
        canReadEvents: false,
        canReadMap: false,
        canReadDashboard: false,
        canReadAudit: false,
        canReadUsers: false,
        canExecuteIncidentActions: false
      };
    }

    const isAdmin = roleDoc.name === 'ADMIN';
    const perms = roleDoc.permissions || {};

    return {
      roleName: roleDoc.name,
      isAdmin,
      canReadAlarms: isAdmin || Boolean(perms.alarm?.read),
      canReadEvents: isAdmin || Boolean(perms.alarm?.read) || Boolean(perms.event?.read),
      canReadMap: isAdmin || Boolean(perms.map?.read),
      canReadDashboard: isAdmin || Boolean(perms.dashboard?.read),
      canReadAudit: isAdmin || Boolean(perms.audit?.read),
      canReadRoles: isAdmin || Boolean(perms.role?.read),
      canReadUsers: isAdmin || Boolean(perms.user?.read) || Boolean(perms.api?.read),
      canReadApi: isAdmin || Boolean(perms.api?.read),
      canExecuteIncidentActions: isAdmin || Boolean(perms.alarm?.update)
    };
  }

  /**
   * Enforces module read authorization based on intent before querying collections.
   */
  assertAuthorizedForIntent(permissions, scope) {
    if (scope.intent === 'USER_DIRECTORY_LOOKUP' && !permissions.canReadUsers) {
      const err = new Error(`Access denied. Role [${permissions.roleName}] lacks [user:read] permission.`);
      err.statusCode = 403;
      err.code = 'FORBIDDEN';
      throw err;
    }

    if (scope.intent === 'ROLE_PERMISSION_LOOKUP' && !permissions.canReadRoles) {
      const err = new Error(`Access denied. Role [${permissions.roleName}] lacks [role:read] permission.`);
      err.statusCode = 403;
      err.code = 'FORBIDDEN';
      throw err;
    }

    if (scope.intent === 'AUDIT_LOG_LOOKUP' && !permissions.canReadAudit) {
      const err = new Error(`Access denied. Role [${permissions.roleName}] lacks [audit:read] permission.`);
      err.statusCode = 403;
      err.code = 'FORBIDDEN';
      throw err;
    }

    if (scope.targetsRestrictedAdmin && !permissions.canReadUsers && !permissions.canReadAudit && !permissions.canReadRoles) {
      const err = new Error(
        `Access denied. Role [${permissions.roleName}] is not authorized to access administrative user, role, or audit operations.`
      );
      err.statusCode = 403;
      err.code = 'FORBIDDEN';
      throw err;
    }

    if (scope.intent === 'DEVICE_SITE_LOOKUP' && !permissions.canReadMap && !permissions.canReadAlarms) {
      const err = new Error(`Access denied. Role [${permissions.roleName}] lacks [map:read] permission.`);
      err.statusCode = 403;
      err.code = 'FORBIDDEN';
      throw err;
    }

    if (scope.intent === 'DASHBOARD_METRIC_ANALYSIS' && !permissions.canReadAlarms && !permissions.canReadEvents) {
      const err = new Error(`Access denied. Role [${permissions.roleName}] lacks telemetry read permissions for metric analysis.`);
      err.statusCode = 403;
      err.code = 'FORBIDDEN';
      throw err;
    }

    if (!permissions.canReadAlarms && !permissions.canReadEvents && !permissions.canReadDashboard) {
      const err = new Error(`Access denied. Role [${permissions.roleName}] lacks telemetry read permissions.`);
      err.statusCode = 403;
      err.code = 'FORBIDDEN';
      throw err;
    }
  }

  /**
   * Retrieves compact, parameterized telemetry context strictly scoped to the user's question & RBAC.
   */
  async fetchAuthorizedContext({ user, scope }) {
    const startedAt = Date.now();
    const permissions = await this.resolveUserPermissions(user);
    this.assertAuthorizedForIntent(permissions, scope);

    if (scope.intent === 'RESTRICTED_ADMIN') {
      return {
        permissions,
        hasData: false,
        targetAlarm: null,
        targetEvent: null,
        alarms: [],
        events: [],
        sites: [],
        devices: [],
        stats: null,
        dbLatencyMs: Date.now() - startedAt
      };
    }

    // Parameterized Administrative Lookups (strictly sanitized — never selects passwordHash)
    if (scope.intent === 'USER_DIRECTORY_LOOKUP') {
      const [users, totalUsers, activeUsers, roles] = await Promise.all([
        UserRepository.model
          .find({})
          .select('name email roleId isActive createdAt')
          .populate('roleId', 'name description')
          .sort({ createdAt: -1 })
          .limit(30)
          .lean(),
        UserRepository.model.countDocuments({}),
        UserRepository.model.countDocuments({ isActive: true }),
        RoleRepository.model.find({}).select('name').lean()
      ]);

      return {
        permissions,
        hasData: users.length > 0,
        adminDataType: 'USERS',
        users: users.map((u) => ({
          id: String(u._id),
          name: u.name,
          email: u.email,
          roleName: u.roleId?.name || 'UNASSIGNED',
          isActive: Boolean(u.isActive),
          createdAt: u.createdAt
        })),
        userStats: {
          totalUsers,
          activeUsers,
          inactiveUsers: totalUsers - activeUsers,
          totalRoles: roles.length
        },
        dbLatencyMs: Date.now() - startedAt
      };
    }

    if (scope.intent === 'ROLE_PERMISSION_LOOKUP') {
      const [roles, roleUserCounts] = await Promise.all([
        RoleRepository.model
          .find({})
          .select('name description permissions isSystemRole createdAt')
          .sort({ createdAt: 1 })
          .lean(),
        UserRepository.model.aggregate([
          { $group: { _id: '$roleId', count: { $sum: 1 } } }
        ])
      ]);

      const countMap = new Map(roleUserCounts.map((c) => [String(c._id), c.count]));
      return {
        permissions,
        hasData: roles.length > 0,
        adminDataType: 'ROLES',
        roles: roles.map((r) => ({
          id: String(r._id),
          name: r.name,
          description: r.description || '',
          isSystemRole: Boolean(r.isSystemRole),
          assignedUsers: countMap.get(String(r._id)) || 0,
          permissions: r.permissions || {}
        })),
        dbLatencyMs: Date.now() - startedAt
      };
    }

    if (scope.intent === 'AUDIT_LOG_LOOKUP') {
      const logs = await AuditLogRepository.model
        .find({})
        .select('actorName actorEmail action targetType targetName timestamp')
        .sort({ timestamp: -1 })
        .limit(20)
        .lean();

      return {
        permissions,
        hasData: logs.length > 0,
        adminDataType: 'AUDIT_LOGS',
        auditLogs: logs.map((l) => ({
          id: String(l._id),
          actorName: l.actorName,
          action: l.action,
          targetType: l.targetType,
          targetName: l.targetName || '-',
          timestamp: l.timestamp
        })),
        dbLatencyMs: Date.now() - startedAt
      };
    }

    const { entities, explicitEntityIds, intent } = scope;
    const alarmFilter = {};
    const eventFilter = {};

    if (entities.severity) {
      alarmFilter.severity = entities.severity;
      eventFilter.severity = entities.severity;
    }

    if (entities.status) {
      if (['ACTIVE', 'ACKNOWLEDGED', 'CLEARED'].includes(entities.status)) {
        alarmFilter.status = entities.status;
      }
      if (['OPEN', 'ACKNOWLEDGED', 'RESOLVED'].includes(entities.status)) {
        eventFilter.status = entities.status;
      }
    }

    if (entities.siteId) {
      alarmFilter.siteId = entities.siteId;
      eventFilter.siteId = entities.siteId;
    }

    if (entities.deviceId) {
      alarmFilter.deviceId = entities.deviceId;
      eventFilter.deviceId = entities.deviceId;
    }

    if (entities.todayOnly) {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      alarmFilter.timestamp = { $gte: startOfDay };
      eventFilter.lastOccurredAt = { $gte: startOfDay };
    }

    if (entities.externalAlarmId) {
      alarmFilter.externalAlarmId = { $regex: `^${escapeRegex(entities.externalAlarmId)}`, $options: 'i' };
    }

    if (entities.eventCode) {
      eventFilter.eventId = entities.eventCode;
    }

    // Lookup specific Mongo ID if provided
    let targetAlarm = null;
    let targetEvent = null;

    const idToCheck = entities.mongoId || entities.alarmId || entities.eventId;
    if (idToCheck && mongoose.Types.ObjectId.isValid(idToCheck)) {
      if (permissions.canReadAlarms) {
        targetAlarm = await AlarmRepository.model
          .findById(idToCheck)
          .select('-rawPayload')
          .lean();
      }
      if (permissions.canReadEvents && !targetAlarm) {
        targetEvent = await EventRepository.model
          .findById(idToCheck)
          .populate({
            path: 'alarmIds',
            select: 'sourceId externalAlarmId siteId deviceId alarmType severity message timestamp status repeatCount'
          })
          .lean();
      }
    }

    if (!targetEvent && entities.eventCode && permissions.canReadEvents) {
      targetEvent = await EventRepository.model
        .findOne({ eventId: entities.eventCode })
        .populate({
          path: 'alarmIds',
          select: 'sourceId externalAlarmId siteId deviceId alarmType severity message timestamp status repeatCount'
        })
        .lean();
    }

    // Intent-selective queries: fetch ONLY collections relevant to the user question
    const isTopologyIntent = intent === 'DEVICE_SITE_LOOKUP';
    const isIncidentIntent = intent === 'INCIDENT_SUMMARY';
    const isAlertIntent = intent === 'ALERT_ANALYSIS' || intent === 'ALERT_DESCRIPTION';
    const isMetricIntent = intent === 'DASHBOARD_METRIC_ANALYSIS';
    const isCriticalCard =
      isMetricIntent &&
      (entities.metricContext?.cardId === 'critical-incidents' || entities.severity === 'CRITICAL');

    if (isCriticalCard && !alarmFilter.severity) {
      alarmFilter.severity = 'CRITICAL';
      eventFilter.severity = 'CRITICAL';
    }

    const hasFilterCriteria = Boolean(
      entities.severity || entities.status || entities.siteId || entities.deviceId || entities.todayOnly || entities.externalAlarmId
    );
    const isGlobalCountQuery = Boolean(entities.countOnly && !hasFilterCriteria && !isTopologyIntent && !isIncidentIntent && !isAlertIntent && !isMetricIntent);

    const shouldFetchAlarms =
      permissions.canReadAlarms &&
      !targetAlarm &&
      !isTopologyIntent &&
      !isGlobalCountQuery &&
      (isAlertIntent || isMetricIntent || intent === 'STATUS_QUERY' || intent === 'PREVENTION_RECOMMENDATION' || hasFilterCriteria);

    const shouldFetchEvents =
      permissions.canReadEvents &&
      !targetEvent &&
      !isAlertIntent &&
      !isGlobalCountQuery &&
      (isIncidentIntent || isMetricIntent || intent === 'PREVENTION_RECOMMENDATION' || (intent === 'STATUS_QUERY' && Boolean(entities.siteId || entities.deviceId || entities.severity || entities.status)));

    const scopedSiteId = entities.siteId || targetAlarm?.siteId || targetEvent?.siteId;
    const scopedDeviceId = entities.deviceId || targetAlarm?.deviceId || targetEvent?.deviceId;

    const shouldFetchSites = permissions.canReadMap && (isTopologyIntent || Boolean(scopedSiteId));
    const shouldFetchDevices = permissions.canReadMap && (isTopologyIntent || Boolean(scopedDeviceId || scopedSiteId));

    const alarmLimit = entities.countOnly ? 5 : isAlertIntent ? 5 : isMetricIntent ? 8 : MAX_CONTEXT_ITEMS;

    const [alarms, events, sites, devices, correlationStats, sourceBreakdown] = await Promise.all([
      shouldFetchAlarms
        ? AlarmRepository.model
            .find(alarmFilter)
            .select('sourceId externalAlarmId siteId deviceId alarmType severity message timestamp status repeatCount correlatedEventId')
            .sort({ timestamp: -1 })
            .limit(alarmLimit)
            .lean()
        : Promise.resolve([]),
      shouldFetchEvents
        ? EventRepository.model
            .find(eventFilter)
            .select('eventId siteId deviceId alarmIds correlationRule severity status firstOccurredAt lastOccurredAt notes')
            .sort({ lastOccurredAt: -1 })
            .limit(isIncidentIntent ? 10 : isMetricIntent ? 8 : MAX_CONTEXT_ITEMS)
            .lean()
        : Promise.resolve([]),
      shouldFetchSites
        ? SiteRepository.model
            .find(scopedSiteId ? { siteId: scopedSiteId } : {})
            .select('siteId name region status currentSeverity activeAlarmCount')
            .sort({ activeAlarmCount: -1 })
            .limit(scopedSiteId ? 1 : 15)
            .lean()
        : Promise.resolve([]),
      shouldFetchDevices
        ? DeviceRepository.model
            .find(
              scopedDeviceId
                ? { deviceId: scopedDeviceId }
                : scopedSiteId
                  ? { siteId: scopedSiteId }
                  : {}
            )
            .select('deviceId siteId name type ipAddress status currentSeverity')
            .limit(scopedDeviceId ? 1 : 15)
            .lean()
        : Promise.resolve([]),
      permissions.canReadAlarms ? EventService.getCorrelationStats() : Promise.resolve(null),
      isMetricIntent && permissions.canReadAlarms
        ? AlarmRepository.model.aggregate([
            {
              $group: {
                _id: '$sourceId',
                total: { $sum: 1 },
                active: { $sum: { $cond: [{ $eq: ['$status', 'ACTIVE'] }, 1, 0] } },
                critical: { $sum: { $cond: [{ $eq: ['$severity', 'CRITICAL'] }, 1, 0] } }
              }
            },
            { $sort: { total: -1 } }
          ])
        : Promise.resolve([])
    ]);

    if (!targetAlarm && alarms.length > 0 && isAlertIntent) {
      targetAlarm = alarms[0];
    }

    if (!targetEvent && events.length > 0 && isIncidentIntent) {
      targetEvent = await EventRepository.model
        .findById(events[0]._id)
        .populate({
          path: 'alarmIds',
          select: 'sourceId externalAlarmId siteId deviceId alarmType severity message timestamp status repeatCount'
        })
        .lean();
    }

    // Strict empty-data check for explicit entity lookups, filtered queries, or empty collections
    const explicitFilterUsed =
      explicitEntityIds.hasSite ||
      explicitEntityIds.hasDevice ||
      explicitEntityIds.hasEventCode ||
      explicitEntityIds.hasExternalAlarmId ||
      explicitEntityIds.hasMongoId ||
      Boolean(entities.severity) ||
      Boolean(entities.status) ||
      entities.todayOnly;

    let hasData = true;
    if (explicitEntityIds.hasEventCode && !targetEvent) {
      hasData = false;
    } else if (explicitEntityIds.hasMongoId && !targetAlarm && !targetEvent) {
      hasData = false;
    } else if (intent === 'DEVICE_SITE_LOOKUP' && sites.length === 0 && devices.length === 0 && alarms.length === 0) {
      hasData = false;
    } else if (intent === 'INCIDENT_SUMMARY' && !targetEvent && events.length === 0) {
      hasData = false;
    } else if ((intent === 'ALERT_ANALYSIS' || intent === 'ALERT_DESCRIPTION') && !targetAlarm && alarms.length === 0) {
      hasData = false;
    } else if (isMetricIntent) {
      hasData = Boolean(
        correlationStats && (correlationStats.totalAlarms > 0 || correlationStats.totalEvents > 0)
      );
    } else if (explicitFilterUsed && !targetAlarm && !targetEvent && alarms.length === 0 && events.length === 0 && sites.length === 0 && devices.length === 0) {
      hasData = false;
    } else if (!targetAlarm && !targetEvent && (!correlationStats || (correlationStats.totalAlarms === 0 && correlationStats.totalEvents === 0 && sites.length === 0 && devices.length === 0))) {
      hasData = false;
    }

    // If user asked for a specific entity filter (e.g. CRITICAL alerts or today's incidents) and the matching set is 0
    if (
      !isMetricIntent &&
      entities.severity &&
      alarms.length === 0 &&
      events.length === 0
    ) {
      hasData = false;
    }

    return {
      permissions,
      hasData,
      targetAlarm,
      targetEvent,
      alarms,
      events,
      sites,
      devices,
      metricContext: entities.metricContext || null,
      sourceBreakdown: (sourceBreakdown || []).map((s) => ({
        sourceId: s._id || 'UNKNOWN',
        total: s.total || 0,
        active: s.active || 0,
        critical: s.critical || 0
      })),
      stats: correlationStats,
      dataFingerprint: [
        targetAlarm?._id ? `A:${targetAlarm._id}:${targetAlarm.status}:${targetAlarm.repeatCount || 1}` : '',
        targetEvent?._id ? `E:${targetEvent._id}:${targetEvent.status}:${Array.isArray(targetEvent.alarmIds) ? targetEvent.alarmIds.length : 0}` : '',
        correlationStats ? `S:${correlationStats.totalAlarms}:${correlationStats.activeAlarms}:${correlationStats.openEvents}:${correlationStats.acknowledgedEvents}` : ''
      ]
        .filter(Boolean)
        .join('|'),
      dbLatencyMs: Date.now() - startedAt
    };
  }

  /**
   * Builds deterministic, RBAC-checked datasets for all 6 supported App360 reports.
   */
  async fetchReportDataset({ user, reportType, siteId, deviceId }) {
    const permissions = await this.resolveUserPermissions(user);
    if (!permissions.canReadAlarms && !permissions.canReadEvents) {
      const err = new Error(`Access denied. Role [${permissions.roleName}] lacks [alarm:read] permission for reports.`);
      err.statusCode = 403;
      err.code = 'FORBIDDEN';
      throw err;
    }

    const baseAlarmFilter = {};
    const baseEventFilter = {};
    if (siteId) {
      baseAlarmFilter.siteId = siteId.toUpperCase().trim();
      baseEventFilter.siteId = siteId.toUpperCase().trim();
    }
    if (deviceId) {
      baseAlarmFilter.deviceId = deviceId.toUpperCase().trim();
      baseEventFilter.deviceId = deviceId.toUpperCase().trim();
    }

    const now = new Date();
    const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    if (reportType === 'DAILY_ALERT_SUMMARY') {
      const [recentAlarms, stats] = await Promise.all([
        AlarmRepository.model
          .find({ ...baseAlarmFilter, timestamp: { $gte: last24h } })
          .select('externalAlarmId siteId deviceId alarmType severity status timestamp repeatCount')
          .sort({ timestamp: -1 })
          .limit(25)
          .lean(),
        EventService.getCorrelationStats()
      ]);

      // Fetch fallback historical window ONLY when last 24h returns zero matching alarms
      const activeSet =
        recentAlarms.length > 0
          ? recentAlarms
          : await AlarmRepository.model
              .find(baseAlarmFilter)
              .select('externalAlarmId siteId deviceId alarmType severity status timestamp repeatCount')
              .sort({ timestamp: -1 })
              .limit(25)
              .lean();

      if (activeSet.length === 0) return { permissions, hasData: false };

      return {
        permissions,
        hasData: true,
        reportType,
        scopeSummary: recentAlarms.length > 0 ? 'Last 24 Hours Window' : 'Latest Ingested Telemetry Window',
        stats,
        alarms: activeSet
      };
    }

    if (reportType === 'CRITICAL_ALERT_REPORT') {
      const criticalAlarms = await AlarmRepository.model
        .find({ ...baseAlarmFilter, severity: 'CRITICAL' })
        .select('externalAlarmId siteId deviceId alarmType severity status timestamp message repeatCount')
        .sort({ timestamp: -1 })
        .limit(25)
        .lean();

      if (criticalAlarms.length === 0) return { permissions, hasData: false };

      return {
        permissions,
        hasData: true,
        reportType,
        scopeSummary: siteId ? `Critical Alarms • Site ${siteId.toUpperCase()}` : 'All Critical Alarms',
        alarms: criticalAlarms
      };
    }

    if (reportType === 'SITE_WISE_ALERT_REPORT') {
      const [siteAgg, sites] = await Promise.all([
        AlarmRepository.model.aggregate([
          { $match: baseAlarmFilter },
          {
            $group: {
              _id: '$siteId',
              totalAlarms: { $sum: 1 },
              activeAlarms: { $sum: { $cond: [{ $eq: ['$status', 'ACTIVE'] }, 1, 0] } },
              criticalCount: { $sum: { $cond: [{ $eq: ['$severity', 'CRITICAL'] }, 1, 0] } },
              majorCount: { $sum: { $cond: [{ $eq: ['$severity', 'MAJOR'] }, 1, 0] } }
            }
          },
          { $sort: { criticalCount: -1, totalAlarms: -1 } },
          { $limit: 20 }
        ]),
        permissions.canReadMap
          ? SiteRepository.model.find(siteId ? { siteId: siteId.toUpperCase() } : {}).lean()
          : Promise.resolve([])
      ]);

      if (siteAgg.length === 0) return { permissions, hasData: false };

      return {
        permissions,
        hasData: true,
        reportType,
        scopeSummary: siteId ? `Site ${siteId.toUpperCase()}` : 'All Monitored Sites',
        siteAgg,
        sites
      };
    }

    if (reportType === 'INCIDENT_SUMMARY_REPORT') {
      const [events, stats] = await Promise.all([
        EventRepository.model
          .find(baseEventFilter)
          .select('eventId siteId deviceId alarmIds severity status firstOccurredAt lastOccurredAt correlationRule')
          .sort({ lastOccurredAt: -1 })
          .limit(20)
          .lean(),
        EventService.getCorrelationStats()
      ]);

      if (events.length === 0) return { permissions, hasData: false };

      return {
        permissions,
        hasData: true,
        reportType,
        scopeSummary: siteId ? `Correlated Incidents • Site ${siteId.toUpperCase()}` : 'All Correlated Incidents',
        stats,
        events
      };
    }

    if (reportType === 'ALERT_TREND_SUMMARY') {
      const trendAgg = await AlarmRepository.model.aggregate([
        { $match: baseAlarmFilter },
        {
          $group: {
            _id: {
              day: { $dateToString: { format: '%Y-%m-%d', date: '$timestamp' } },
              severity: '$severity'
            },
            count: { $sum: 1 }
          }
        },
        { $sort: { '_id.day': -1 } },
        { $limit: 30 }
      ]);

      if (trendAgg.length === 0) return { permissions, hasData: false };

      return {
        permissions,
        hasData: true,
        reportType,
        scopeSummary: 'Chronological Severity Trend Breakdown',
        trendAgg
      };
    }

    // DEVICE_WISE_ALERT_ANALYSIS
    const [deviceAgg, devices] = await Promise.all([
      AlarmRepository.model.aggregate([
        { $match: baseAlarmFilter },
        {
          $group: {
            _id: { deviceId: '$deviceId', siteId: '$siteId' },
            totalAlarms: { $sum: 1 },
            activeAlarms: { $sum: { $cond: [{ $eq: ['$status', 'ACTIVE'] }, 1, 0] } },
            criticalCount: { $sum: { $cond: [{ $eq: ['$severity', 'CRITICAL'] }, 1, 0] } },
            topAlarmType: { $first: '$alarmType' }
          }
        },
        { $sort: { criticalCount: -1, totalAlarms: -1 } },
        { $limit: 20 }
      ]),
      permissions.canReadMap
        ? DeviceRepository.model.find(deviceId ? { deviceId: deviceId.toUpperCase() } : {}).lean()
        : Promise.resolve([])
    ]);

    if (deviceAgg.length === 0) return { permissions, hasData: false };

    return {
      permissions,
      hasData: true,
      reportType,
      scopeSummary: deviceId ? `Device ${deviceId.toUpperCase()}` : 'All Monitored Network Devices',
      deviceAgg,
      devices
    };
  }
}

module.exports = new AssistantDataService();
