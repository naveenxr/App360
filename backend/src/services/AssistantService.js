const crypto = require('crypto');
const config = require('../config/env');
const MistralClientService = require('./MistralClientService');
const AssistantScopeService = require('./AssistantScopeService');
const { NO_RELEVANT_DATA_MESSAGE, GREETING_WELCOME_TEXT } = require('./AssistantScopeService');
const AssistantDataService = require('./AssistantDataService');
const EventService = require('./EventService');
const AuditLogService = require('./AuditLogService');

const SUGGESTION_DISCLAIMER =
  'AI-generated possibility/suggestion based on App360 telemetry — not a confirmed root cause or automated fix.';

class AssistantService {
  constructor() {
    this.cache = new Map();
    this.MAX_CACHE_ENTRIES = 100;
  }

  getCacheTtlMs() {
    return Number(process.env.ASSISTANT_CACHE_TTL_MS || config.ASSISTANT_CACHE_TTL_MS) || 30000;
  }

  invalidateCache() {
    this.cache.clear();
  }

  getFromCache(key) {
    const ttl = this.getCacheTtlMs();
    if (ttl <= 0) return null;

    const entry = this.cache.get(key);
    if (!entry) return null;

    if (Date.now() - entry.createdAt > ttl) {
      this.cache.delete(key);
      return null;
    }
    return entry.value;
  }

  setInCache(key, value) {
    const ttl = this.getCacheTtlMs();
    if (ttl <= 0) return;

    if (this.cache.size >= this.MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }

    this.cache.set(key, { createdAt: Date.now(), value });
  }

  buildCacheKey({ roleName, intent, message, context, reportType, siteId, deviceId, history = [] }) {
    const historyDigest = Array.isArray(history)
      ? history
          .slice(-4)
          .map((h) => `${h?.role || ''}:${String(h?.content || '').slice(0, 180)}`)
          .join('|')
      : '';

    const raw = JSON.stringify({
      r: roleName,
      i: intent,
      m: String(message || '').trim().toLowerCase(),
      rt: reportType || null,
      s: siteId || context?.siteId || null,
      d: deviceId || context?.deviceId || null,
      a: context?.alarmId || null,
      e: context?.eventId || null,
      h: historyDigest
    });
    return crypto.createHash('sha256').update(raw).digest('hex');
  }

  /**
   * Sanitizes and compacts ONLY the records required for the current intent
   * so token usage stays minimal and Mistral stays strictly focused.
   */
  buildCompactContextPayload(data, scope = {}) {
    const intent = scope.intent || 'STATUS_QUERY';
    const siteMap = new Map((data.sites || []).map((s) => [s.siteId, s]));
    const deviceMap = new Map((data.devices || []).map((d) => [d.deviceId, d]));

    const formatAlarm = (a) => ({
      externalAlarmId: a.externalAlarmId,
      sourceId: a.sourceId,
      siteId: a.siteId,
      siteName: siteMap.get(a.siteId)?.name,
      deviceId: a.deviceId,
      deviceName: deviceMap.get(a.deviceId)?.name,
      deviceType: deviceMap.get(a.deviceId)?.type,
      alarmType: a.alarmType,
      severity: a.severity,
      status: a.status,
      message: a.message,
      timestamp: a.timestamp,
      repeatCount: a.repeatCount || 1
    });

    const formatEvent = (ev) => ({
      eventId: ev.eventId,
      siteId: ev.siteId,
      deviceId: ev.deviceId,
      severity: ev.severity,
      status: ev.status,
      correlationRule: ev.correlationRule,
      alarmCount: Array.isArray(ev.alarmIds) ? ev.alarmIds.length : 0,
      firstOccurredAt: ev.firstOccurredAt,
      lastOccurredAt: ev.lastOccurredAt,
      notes: ev.notes || '',
      constituentAlarms: Array.isArray(ev.alarmIds)
        ? ev.alarmIds
            .filter((item) => item && typeof item === 'object' && item.alarmType)
            .slice(0, 8)
            .map(formatAlarm)
        : undefined
    });

    if (data.adminDataType === 'USERS') {
      return { userStats: data.userStats, users: (data.users || []).slice(0, 20) };
    }
    if (data.adminDataType === 'ROLES') {
      return { roles: data.roles || [] };
    }
    if (data.adminDataType === 'AUDIT_LOGS') {
      return { auditLogs: (data.auditLogs || []).slice(0, 15) };
    }

    if (intent === 'DEVICE_SITE_LOOKUP') {
      return {
        sites: (data.sites || []).slice(0, 15).map((s) => ({
          siteId: s.siteId,
          name: s.name,
          region: s.region,
          status: s.status,
          currentSeverity: s.currentSeverity,
          activeAlarmCount: s.activeAlarmCount
        })),
        devices: (data.devices || []).slice(0, 15).map((d) => ({
          deviceId: d.deviceId,
          siteId: d.siteId,
          name: d.name,
          type: d.type,
          status: d.status,
          currentSeverity: d.currentSeverity
        })),
        stats: data.stats || null
      };
    }

    if (intent === 'ALERT_ANALYSIS' || intent === 'ALERT_DESCRIPTION') {
      return {
        targetAlarm: data.targetAlarm ? formatAlarm(data.targetAlarm) : null,
        alarms: !data.targetAlarm ? (data.alarms || []).slice(0, 5).map(formatAlarm) : undefined
      };
    }

    if (intent === 'INCIDENT_SUMMARY') {
      return {
        targetEvent: data.targetEvent ? formatEvent(data.targetEvent) : null,
        events: !data.targetEvent ? (data.events || []).slice(0, 6).map(formatEvent) : undefined,
        stats: data.stats || null
      };
    }

    return {
      stats: data.stats || null,
      ...(data.alarms?.length ? { alarms: data.alarms.slice(0, 8).map(formatAlarm) } : {}),
      ...(data.events?.length ? { events: data.events.slice(0, 6).map(formatEvent) } : {})
    };
  }

  /**
   * Builds structured tabular preview & chart for authorized User Directory, Roles, and Audit queries.
   */
  buildAdminDataBlocks(data, scope) {
    const generatedAt = new Date().toISOString();
    const chartType = scope.entities?.chartType || 'BOTH';
    const palette = ['#2563EB', '#16A36A', '#D97706', '#7C3AED', '#DC4545', '#0284C7'];

    if (data.adminDataType === 'USERS') {
      const users = data.users || [];
      const stats = data.userStats || {};
      const roleCounts = {};
      for (const u of users) {
        roleCounts[u.roleName] = (roleCounts[u.roleName] || 0) + 1;
      }

      const columns = ['Name', 'Email', 'Assigned Role', 'Status'];
      const rows = users.slice(0, 15).map((u) => ({
        Name: u.name,
        Email: u.email,
        'Assigned Role': u.roleName,
        Status: u.isActive ? 'ACTIVE' : 'INACTIVE'
      }));

      const report = {
        reportType: 'DAILY_ALERT_SUMMARY',
        title: 'User Account Directory Details',
        generatedAt,
        scopeSummary: `${stats.totalUsers || users.length} total accounts (${stats.activeUsers || 0} active)`,
        summaryMetrics: [
          { label: 'Total Users', value: stats.totalUsers ?? users.length, tone: 'info' },
          { label: 'Active Accounts', value: stats.activeUsers ?? 0, tone: 'success' },
          { label: 'Inactive Accounts', value: stats.inactiveUsers ?? 0, tone: 'warning' },
          { label: 'Roles Defined', value: stats.totalRoles ?? Object.keys(roleCounts).length, tone: 'default' }
        ],
        columns,
        rows,
        sections: []
      };

      const csvExport = this.buildCsvFromTable(columns, rows, 'user-directory');
      const chart = scope.entities?.wantsChart
        ? {
            title: 'Users by Assigned Role',
            subtitle: `${users.length} accounts shown`,
            chartType,
            valueLabel: 'users',
            data: Object.entries(roleCounts).map(([name, value], idx) => ({
              name,
              value,
              color: palette[idx % palette.length]
            }))
          }
        : null;

      return { report, csvExport, chart };
    }

    if (data.adminDataType === 'ROLES') {
      const roles = data.roles || [];
      const columns = ['Role Name', 'Type', 'Assigned Users', 'Read Modules', 'Write Modules'];
      const rows = roles.map((r) => {
        const mods = Object.entries(r.permissions || {});
        const readCount = mods.filter(([, p]) => p && p.read).length;
        const writeCount = mods.filter(([, p]) => p && (p.create || p.update || p.delete)).length;
        return {
          'Role Name': r.name,
          Type: r.isSystemRole ? 'System' : 'Custom',
          'Assigned Users': r.assignedUsers,
          'Read Modules': `${readCount}/${mods.length}`,
          'Write Modules': `${writeCount}/${mods.length}`
        };
      });

      const report = {
        reportType: 'DAILY_ALERT_SUMMARY',
        title: 'Dynamic Roles & RBAC Summary',
        generatedAt,
        scopeSummary: `${roles.length} configured roles across App360 modules`,
        summaryMetrics: [
          { label: 'Total Roles', value: roles.length, tone: 'info' },
          { label: 'System Roles', value: roles.filter((r) => r.isSystemRole).length, tone: 'default' },
          { label: 'Custom Roles', value: roles.filter((r) => !r.isSystemRole).length, tone: 'success' }
        ],
        columns,
        rows,
        sections: []
      };

      const csvExport = this.buildCsvFromTable(columns, rows, 'dynamic-roles');
      const chart = scope.entities?.wantsChart
        ? {
            title: 'Users per Dynamic Role',
            subtitle: `${roles.length} roles`,
            chartType,
            valueLabel: 'users',
            data: roles.map((r, idx) => ({
              name: r.name,
              value: r.assignedUsers,
              color: palette[idx % palette.length]
            }))
          }
        : null;

      return { report, csvExport, chart };
    }

    if (data.adminDataType === 'AUDIT_LOGS') {
      const logs = data.auditLogs || [];
      const columns = ['Actor', 'Action', 'Target Type', 'Target', 'Timestamp'];
      const rows = logs.slice(0, 15).map((l) => ({
        Actor: l.actorName,
        Action: l.action,
        'Target Type': l.targetType,
        Target: l.targetName,
        Timestamp: new Date(l.timestamp).toISOString().slice(0, 19).replace('T', ' ')
      }));

      const report = {
        reportType: 'DAILY_ALERT_SUMMARY',
        title: 'Administrative Audit Trail Summary',
        generatedAt,
        scopeSummary: `Latest ${logs.length} immutable audit records`,
        summaryMetrics: [
          { label: 'Audit Entries Shown', value: logs.length, tone: 'info' }
        ],
        columns,
        rows,
        sections: []
      };

      const csvExport = this.buildCsvFromTable(columns, rows, 'audit-logs');
      return { report, csvExport, chart: null };
    }

    return { report: null, csvExport: null, chart: null };
  }

  /**
   * Builds deterministic confirmed facts directly from MongoDB entities.
   */
  extractConfirmedFacts(data, scope) {
    const facts = [];

    if (data.targetAlarm) {
      const a = data.targetAlarm;
      facts.push({ label: 'Alarm Type', value: a.alarmType });
      facts.push({ label: 'External ID', value: a.externalAlarmId });
      facts.push({ label: 'Severity / Status', value: `${a.severity} (${a.status})` });
      facts.push({ label: 'Site / Device', value: `${a.siteId} / ${a.deviceId}` });
      facts.push({ label: 'Repeat Count', value: String(a.repeatCount || 1) });
      facts.push({ label: 'Timestamp', value: new Date(a.timestamp).toISOString() });
    } else if (data.targetEvent) {
      const ev = data.targetEvent;
      facts.push({ label: 'Event ID', value: ev.eventId });
      facts.push({ label: 'Severity / Status', value: `${ev.severity} (${ev.status})` });
      facts.push({ label: 'Site / Device', value: `${ev.siteId} / ${ev.deviceId}` });
      facts.push({
        label: 'Correlated Alerts',
        value: String(Array.isArray(ev.alarmIds) ? ev.alarmIds.length : 0)
      });
    } else if (data.adminDataType === 'USERS' && data.userStats) {
      facts.push({ label: 'Total Users', value: String(data.userStats.totalUsers) });
      facts.push({ label: 'Active Users', value: String(data.userStats.activeUsers) });
      facts.push({ label: 'Inactive Users', value: String(data.userStats.inactiveUsers) });
      facts.push({ label: 'Roles Defined', value: String(data.userStats.totalRoles) });
    } else if (data.adminDataType === 'ROLES' && Array.isArray(data.roles)) {
      facts.push({ label: 'Total Roles', value: String(data.roles.length) });
      facts.push({
        label: 'System Roles',
        value: String(data.roles.filter((r) => r.isSystemRole).length)
      });
      facts.push({
        label: 'Custom Roles',
        value: String(data.roles.filter((r) => !r.isSystemRole).length)
      });
    } else if (data.adminDataType === 'AUDIT_LOGS' && Array.isArray(data.auditLogs)) {
      facts.push({ label: 'Audit Logs Retrieved', value: String(data.auditLogs.length) });
    } else if (data.stats) {
      facts.push({ label: 'Total Alarms', value: String(data.stats.totalAlarms) });
      facts.push({ label: 'Active Alarms', value: String(data.stats.activeAlarms) });
      facts.push({
        label: 'Critical Alarms',
        value: String(data.stats.alarmSeverityCounts?.CRITICAL || 0)
      });
      facts.push({
        label: 'Open / Ack Incidents',
        value: String((data.stats.openEvents || 0) + (data.stats.acknowledgedEvents || 0))
      });
      facts.push({
        label: 'Noise Reduction',
        value: `${data.stats.noiseReductionPercent || 0}% (${data.stats.noiseReductionRatio || '0:0'})`
      });
      if (scope.entities?.siteId) {
        facts.push({ label: 'Filtered Site', value: scope.entities.siteId });
      }
    }

    return facts.slice(0, 6);
  }

  /**
   * Computes deterministic IncidentSummary metadata from populated Event alarms.
   */
  buildDeterministicIncidentSummary(eventDoc) {
    if (!eventDoc) return null;
    const populatedAlarms = Array.isArray(eventDoc.alarmIds)
      ? eventDoc.alarmIds.filter((a) => a && typeof a === 'object' && a.severity)
      : [];

    const severityDistribution = {};
    for (const alarm of populatedAlarms) {
      severityDistribution[alarm.severity] = (severityDistribution[alarm.severity] || 0) + 1;
    }

    return {
      eventId: eventDoc.eventId,
      relatedAlertCount: Array.isArray(eventDoc.alarmIds) ? eventDoc.alarmIds.length : 0,
      commonSite: eventDoc.siteId,
      commonDevice: eventDoc.deviceId,
      severityDistribution,
      incidentStatus: eventDoc.status
    };
  }

  /**
   * Builds Human-in-the-Loop action proposals ONLY when authorized (alarm:update).
   */
  buildProposedActions(data, scope, permissions) {
    if (!permissions.canExecuteIncidentActions) {
      return [];
    }

    const candidateEvent =
      data.targetEvent ||
      (data.events || []).find((ev) => ev.status === 'OPEN' || ev.status === 'ACKNOWLEDGED');

    if (!candidateEvent || !candidateEvent._id) {
      return [];
    }

    const wantsResolve = /\bresolv(e|ed|ing)\b/i.test(scope.rawMessage || '');
    const wantsReopen = /\breopen\b/i.test(scope.rawMessage || '');

    let actionType = null;
    let reason = '';
    let suggestedNotes = '';

    if (candidateEvent.status === 'OPEN') {
      actionType = wantsResolve ? 'RESOLVE_EVENT' : 'ACKNOWLEDGE_EVENT';
      reason = wantsResolve
        ? `Incident ${candidateEvent.eventId} is currently OPEN on ${candidateEvent.deviceId}. Human confirmation is required before resolving and clearing constituent alarms.`
        : `Incident ${candidateEvent.eventId} is currently OPEN with ${candidateEvent.severity} severity. Acknowledging marks ownership in the NOC timeline.`;
      suggestedNotes =
        actionType === 'RESOLVE_EVENT'
          ? `Resolved via App360 AI Copilot approval for ${candidateEvent.deviceId} at ${candidateEvent.siteId}`
          : `Acknowledged via App360 AI Copilot during ${candidateEvent.severity} triage on ${candidateEvent.deviceId}`;
    } else if (candidateEvent.status === 'ACKNOWLEDGED') {
      actionType = 'RESOLVE_EVENT';
      reason = `Incident ${candidateEvent.eventId} is ACKNOWLEDGED. Human approval is required to resolve it and clear linked alarms.`;
      suggestedNotes = `Resolved and verified via App360 AI Copilot review for ${candidateEvent.deviceId}`;
    } else if (candidateEvent.status === 'RESOLVED' && wantsReopen) {
      actionType = 'REOPEN_EVENT';
      reason = `Incident ${candidateEvent.eventId} is currently RESOLVED. Human confirmation is required to reopen it and reactivate linked alarms.`;
      suggestedNotes = `Reopened via App360 AI Copilot review for further investigation on ${candidateEvent.deviceId}`;
    }

    if (!actionType) return [];

    return [
      {
        proposalId: `HITL-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        actionType,
        targetType: 'EVENT',
        targetId: String(candidateEvent._id),
        targetLabel: candidateEvent.eventId,
        siteId: candidateEvent.siteId,
        deviceId: candidateEvent.deviceId,
        severity: candidateEvent.severity,
        currentStatus: candidateEvent.status,
        suggestedNotes,
        reason,
        requiresConfirmation: true,
        status: 'PENDING'
      }
    ];
  }

  getPromptConfigForIntent(intent) {
    const baseRules = [
      'You are the App360 Enterprise NOC AI Copilot.',
      'RULES: Answer directly using ONLY facts in SYSTEM_CONTEXT. Never invent IDs, metrics, counts, timestamps, or events.',
      'Distinguish confirmed telemetry facts from suggested causes or preventive advice.'
    ];

    if (
      intent === 'STATUS_QUERY' ||
      intent === 'DEVICE_SITE_LOOKUP' ||
      intent === 'USER_DIRECTORY_LOOKUP' ||
      intent === 'ROLE_PERMISSION_LOOKUP' ||
      intent === 'AUDIT_LOG_LOOKUP'
    ) {
      return {
        maxTokens: 200,
        temperature: 0.05,
        systemPrompt: [
          ...baseRules,
          'Return compact JSON with ONLY the direct factual answer first (1-2 clear sentences):',
          JSON.stringify({ reply: 'Direct concise factual answer grounded in SYSTEM_CONTEXT' })
        ].join('\n')
      };
    }

    if (intent === 'ALERT_DESCRIPTION') {
      return {
        maxTokens: 320,
        temperature: 0.05,
        systemPrompt: [
          ...baseRules,
          'Return valid JSON matching:',
          JSON.stringify({
            reply: '1-2 sentence summary of the alert',
            technicalDescription: 'Technical summary based on SYSTEM_CONTEXT',
            simplifiedExplanation: 'Plain-language operational explanation'
          })
        ].join('\n')
      };
    }

    if (intent === 'ALERT_ANALYSIS') {
      return {
        maxTokens: 480,
        temperature: 0.1,
        systemPrompt: [
          ...baseRules,
          'Return valid JSON matching:',
          JSON.stringify({
            reply: 'Direct summary of what is confirmed about the alert',
            possibleCauses: ['Up to 3 possible causes framed as possibilities'],
            potentialImpact: 'Concise operational impact',
            troubleshootingSteps: ['Up to 4 verification steps']
          })
        ].join('\n')
      };
    }

    if (intent === 'INCIDENT_SUMMARY') {
      return {
        maxTokens: 420,
        temperature: 0.1,
        systemPrompt: [
          ...baseRules,
          'Return valid JSON matching:',
          JSON.stringify({
            reply: 'Direct factual incident summary',
            incidentAnalysis: {
              possibleCommonRootCause: 'Brief hypothesis grounded in linked alarm messages',
              potentialImpact: 'Operational impact on affected site/device',
              recommendedNextSteps: ['Up to 3 suggested NOC next steps']
            }
          })
        ].join('\n')
      };
    }

    if (intent === 'PREVENTION_RECOMMENDATION') {
      return {
        maxTokens: 360,
        temperature: 0.1,
        systemPrompt: [
          ...baseRules,
          'Return valid JSON matching:',
          JSON.stringify({
            reply: 'Concise summary of preventive focus areas based on observed telemetry',
            preventiveSuggestions: ['Up to 3 suggested preventive actions (suggestions, not confirmed fixes)']
          })
        ].join('\n')
      };
    }

    return {
      maxTokens: 380,
      temperature: 0.1,
      systemPrompt: [
        ...baseRules,
        'Return valid JSON matching:',
        JSON.stringify({ reply: 'Concise factual answer grounded in SYSTEM_CONTEXT' })
      ].join('\n')
    };
  }

  /**
   * Collects every confirmed App360 entity identifier retrieved from MongoDB
   * for post-LLM hallucination checking.
   */
  collectAllowedEntityIds(data) {
    const allowed = new Set();
    const add = (val) => {
      if (val && typeof val === 'string') allowed.add(val.trim().toUpperCase());
    };

    const addAlarm = (a) => {
      if (!a) return;
      add(a.externalAlarmId);
      add(a.siteId);
      add(a.deviceId);
      add(a.sourceId);
    };

    const addEvent = (ev) => {
      if (!ev) return;
      add(ev.eventId);
      add(ev.siteId);
      add(ev.deviceId);
      if (Array.isArray(ev.alarmIds)) {
        ev.alarmIds.forEach((item) => {
          if (item && typeof item === 'object') addAlarm(item);
        });
      }
    };

    addAlarm(data.targetAlarm);
    addEvent(data.targetEvent);
    (data.alarms || []).forEach(addAlarm);
    (data.events || []).forEach(addEvent);
    (data.sites || []).forEach((s) => add(s.siteId));
    (data.devices || []).forEach((d) => {
      add(d.deviceId);
      add(d.siteId);
    });
    return allowed;
  }

  buildDeterministicFallbackReply(data, scope) {
    if (data.adminDataType === 'USERS' && data.userStats) {
      return `Found ${data.userStats.totalUsers} App360 user accounts (${data.userStats.activeUsers} active, ${data.userStats.inactiveUsers} inactive) across ${data.userStats.totalRoles} roles.`;
    }
    if (data.adminDataType === 'ROLES' && data.roles) {
      return `Found ${data.roles.length} RBAC roles configured in App360.`;
    }
    if (data.adminDataType === 'AUDIT_LOGS' && data.auditLogs) {
      return `Retrieved the latest ${data.auditLogs.length} administrative audit log entries from App360.`;
    }
    if (scope.intent === 'DEVICE_SITE_LOOKUP') {
      return `Retrieved ${(data.sites || []).length} monitored site(s) and ${(data.devices || []).length} network device(s) from App360 topology.`;
    }
    if (data.targetEvent) {
      const ev = data.targetEvent;
      return `Incident ${ev.eventId} on ${ev.deviceId} (${ev.siteId}) is currently ${ev.status} with ${ev.severity} severity and ${Array.isArray(ev.alarmIds) ? ev.alarmIds.length : 0} correlated alarm(s).`;
    }
    if (data.targetAlarm) {
      const a = data.targetAlarm;
      return `Alarm ${a.externalAlarmId} (${a.alarmType}) on ${a.deviceId} at ${a.siteId} is ${a.status} with ${a.severity} severity.`;
    }
    if (data.stats) {
      return `App360 currently tracks ${data.stats.totalAlarms} total alarms (${data.stats.activeAlarms} active) and ${data.stats.openEvents} open correlated incidents.`;
    }
    return 'Retrieved verified telemetry records from App360.';
  }

  sanitizeUngroundedEntityIds(text, allowedIds) {
    if (typeof text !== 'string' || !text.trim()) return { text, stripped: [] };
    const idPattern =
      /\b(?:EVT-\d+-[A-Z0-9]+|SITE-[A-Z0-9_-]+|DEV-[A-Z0-9_-]+|(?:ALM|EXT|SRC[ABC])-[A-Z0-9_-]+|(?:CHN|MUM|DEL|BLR|HYD|PUN|TRY|KOL)\d{2,4}|(?:RTR|SW|FW|BS|PSU)\d{2,4})\b/gi;

    const stripped = [];
    const cleaned = text.replace(idPattern, (match) => {
      const upper = match.toUpperCase();
      if (allowedIds.has(upper)) {
        return match;
      }
      stripped.push(upper);
      return '[unverified-id-removed]';
    });

    return { text: cleaned, stripped };
  }

  /**
   * Validates LLM JSON parsing, ensures concise non-raw replies, and strips any hallucinated IDs
   * not present in the MongoDB dataset.
   */
  validateAndGroundAiResponse(aiResponse, data, scope) {
    const parsed = aiResponse.parsedJson;
    const allowedIds = this.collectAllowedEntityIds(data);

    let reply =
      parsed && typeof parsed.reply === 'string' && parsed.reply.trim().length > 0
        ? parsed.reply.trim()
        : this.buildDeterministicFallbackReply(data, scope);

    const { text: groundedReply, stripped } = this.sanitizeUngroundedEntityIds(reply, allowedIds);
    reply = groundedReply;

    if (stripped.length > 0 && reply.includes('[unverified-id-removed]')) {
      reply = this.buildDeterministicFallbackReply(data, scope);
    }

    const cleanArray = (arr) =>
      Array.isArray(arr)
        ? arr
            .filter((x) => typeof x === 'string' && x.trim().length > 0)
            .slice(0, 4)
            .map((x) => this.sanitizeUngroundedEntityIds(x.trim(), allowedIds).text)
        : undefined;

    const cleanStr = (val) =>
      typeof val === 'string' && val.trim().length > 0
        ? this.sanitizeUngroundedEntityIds(val.trim(), allowedIds).text
        : undefined;

    return {
      reply,
      technicalDescription: cleanStr(parsed?.technicalDescription),
      simplifiedExplanation: cleanStr(parsed?.simplifiedExplanation),
      possibleCauses: cleanArray(parsed?.possibleCauses),
      potentialImpact: cleanStr(parsed?.potentialImpact),
      troubleshootingSteps: cleanArray(parsed?.troubleshootingSteps),
      preventiveSuggestions: cleanArray(parsed?.preventiveSuggestions),
      incidentAnalysis: parsed?.incidentAnalysis
        ? {
            possibleCommonRootCause: cleanStr(parsed.incidentAnalysis.possibleCommonRootCause),
            potentialImpact: cleanStr(parsed.incidentAnalysis.potentialImpact),
            recommendedNextSteps: cleanArray(parsed.incidentAnalysis.recommendedNextSteps)
          }
        : undefined,
      groundedVerified: true
    };
  }

  buildCsvFromTable(columns = [], rows = [], slug = 'app360-export') {
    if (!Array.isArray(columns) || columns.length === 0 || !Array.isArray(rows) || rows.length === 0) {
      return null;
    }

    const escapeCell = (val) => {
      let str = val === null || val === undefined ? '' : String(val);
      // Neutralize spreadsheet formula triggers on leading =, +, -
      if (/^[=+\-@]/.test(str)) {
        str = `'${str}`;
      }
      if (/[",\r\n]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const headerLine = columns.map(escapeCell).join(',');
    const bodyLines = rows.map((row) => columns.map((col) => escapeCell(row[col])).join(','));
    const csvContent = [headerLine, ...bodyLines].join('\n');
    const dateStamp = new Date().toISOString().slice(0, 10);

    return {
      filename: `app360-${slug}-${dateStamp}.csv`,
      headers: columns,
      rowCount: rows.length,
      csvContent
    };
  }

  buildCsvForTelemetryContext(data, scope) {
    if (data.targetEvent) {
      const constituent = Array.isArray(data.targetEvent.alarmIds)
        ? data.targetEvent.alarmIds.filter((a) => a && typeof a === 'object' && a.alarmType)
        : [];

      if (constituent.length > 0) {
        const cols = ['Event ID', 'Alarm ID', 'Site', 'Device', 'Type', 'Severity', 'Status', 'Timestamp', 'Message'];
        const rows = constituent.map((a) => ({
          'Event ID': data.targetEvent.eventId,
          'Alarm ID': a.externalAlarmId,
          Site: a.siteId,
          Device: a.deviceId,
          Type: a.alarmType,
          Severity: a.severity,
          Status: a.status,
          Timestamp: a.timestamp ? new Date(a.timestamp).toISOString() : '',
          Message: a.message
        }));
        return this.buildCsvFromTable(cols, rows, `incident-${data.targetEvent.eventId.toLowerCase()}`);
      }
    }

    if (Array.isArray(data.alarms) && data.alarms.length > 0) {
      const cols = ['Alarm ID', 'Source', 'Site', 'Device', 'Type', 'Severity', 'Status', 'Repeat Count', 'Timestamp', 'Message'];
      const rows = data.alarms.map((a) => ({
        'Alarm ID': a.externalAlarmId,
        Source: a.sourceId,
        Site: a.siteId,
        Device: a.deviceId,
        Type: a.alarmType,
        Severity: a.severity,
        Status: a.status,
        'Repeat Count': a.repeatCount || 1,
        Timestamp: a.timestamp ? new Date(a.timestamp).toISOString() : '',
        Message: a.message
      }));
      return this.buildCsvFromTable(cols, rows, 'alarms');
    }

    if (Array.isArray(data.events) && data.events.length > 0) {
      const cols = ['Event ID', 'Site', 'Device', 'Severity', 'Status', 'Correlated Alarms', 'First Occurred', 'Last Occurred'];
      const rows = data.events.map((ev) => ({
        'Event ID': ev.eventId,
        Site: ev.siteId,
        Device: ev.deviceId,
        Severity: ev.severity,
        Status: ev.status,
        'Correlated Alarms': Array.isArray(ev.alarmIds) ? ev.alarmIds.length : 0,
        'First Occurred': ev.firstOccurredAt ? new Date(ev.firstOccurredAt).toISOString() : '',
        'Last Occurred': ev.lastOccurredAt ? new Date(ev.lastOccurredAt).toISOString() : ''
      }));
      return this.buildCsvFromTable(cols, rows, 'incidents');
    }

    return null;
  }

  buildChartForContext(data, scope) {
    const requestedType = scope.entities?.chartType || 'BOTH';
    const sevColors = {
      CRITICAL: '#DC4545',
      MAJOR: '#EA580C',
      MINOR: '#D97706',
      WARNING: '#CA8A04',
      INFO: '#2563EB'
    };
    const palette = ['#2563EB', '#DC4545', '#EA580C', '#D97706', '#16A36A', '#7C3AED', '#0284C7'];

    // 1. Incident constituent alarm severity breakdown
    if (data.targetEvent) {
      const constituent = Array.isArray(data.targetEvent.alarmIds)
        ? data.targetEvent.alarmIds.filter((a) => a && typeof a === 'object' && a.severity)
        : [];
      const counts = {};
      for (const a of constituent) {
        counts[a.severity] = (counts[a.severity] || 0) + 1;
      }
      const chartData = Object.entries(counts)
        .filter(([, v]) => v > 0)
        .map(([name, value]) => ({
          name,
          value,
          color: sevColors[name] || '#2563EB'
        }));

      if (chartData.length > 0) {
        return {
          title: `Incident ${data.targetEvent.eventId} Severity Breakdown`,
          subtitle: `${data.targetEvent.siteId} • ${data.targetEvent.deviceId}`,
          chartType: requestedType,
          valueLabel: 'alarms',
          data: chartData
        };
      }
    }

    // 2. Site-wise alarm distribution if site/map query mentions sites
    if (Array.isArray(data.sites) && data.sites.length > 1 && /\bsite/i.test(scope.rawMessage || '')) {
      const chartData = data.sites
        .filter((s) => (s.activeAlarmCount || 0) > 0)
        .slice(0, 8)
        .map((s, idx) => ({
          name: s.siteId,
          value: s.activeAlarmCount || 0,
          color: sevColors[s.currentSeverity] || palette[idx % palette.length]
        }));
      if (chartData.length > 0) {
        return {
          title: 'Active Alarms by Site',
          subtitle: 'Live topology distribution',
          chartType: requestedType,
          valueLabel: 'alarms',
          data: chartData
        };
      }
    }

    // 3. Global alarm severity counts from correlationStats
    const sevCounts = data.stats?.alarmSeverityCounts;
    if (sevCounts) {
      const chartData = Object.entries(sevCounts)
        .filter(([, count]) => count > 0)
        .map(([name, value]) => ({
          name,
          value,
          color: sevColors[name] || '#2563EB'
        }));
      if (chartData.length > 0) {
        return {
          title: 'App360 Alarms by Severity',
          subtitle: `${data.stats.totalAlarms || 0} total • ${data.stats.activeAlarms || 0} active`,
          chartType: requestedType,
          valueLabel: 'alarms',
          data: chartData
        };
      }
    }

    return null;
  }

  buildChartForReport(reportType, reportBlock, requestedChartType = null) {
    const chartType = requestedChartType || 'BOTH';
    const palette = ['#2563EB', '#DC4545', '#EA580C', '#D97706', '#16A36A', '#7C3AED', '#0284C7'];
    const sevColors = {
      CRITICAL: '#DC4545',
      MAJOR: '#EA580C',
      MINOR: '#D97706',
      WARNING: '#CA8A04',
      INFO: '#2563EB'
    };

    const rows = reportBlock?.rows || [];
    if (rows.length === 0) return null;

    if (reportType === 'SITE_WISE_ALERT_REPORT') {
      return {
        title: 'Alerts by Site',
        subtitle: reportBlock.scopeSummary,
        chartType,
        valueLabel: 'alarms',
        data: rows.slice(0, 8).map((r, idx) => ({
          name: String(r['Site ID'] || `Site-${idx + 1}`),
          value: Number(r['Total Alarms'] || 0),
          color: palette[idx % palette.length]
        }))
      };
    }

    if (reportType === 'DEVICE_WISE_ALERT_ANALYSIS') {
      return {
        title: 'Alerts by Device',
        subtitle: reportBlock.scopeSummary,
        chartType,
        valueLabel: 'alarms',
        data: rows.slice(0, 8).map((r, idx) => ({
          name: String(r['Device ID'] || `Device-${idx + 1}`),
          value: Number(r['Total Alarms'] || 0),
          color: palette[idx % palette.length]
        }))
      };
    }

    if (reportType === 'INCIDENT_SUMMARY_REPORT') {
      const counts = {};
      for (const r of rows) {
        const sev = String(r.Severity || 'INFO');
        counts[sev] = (counts[sev] || 0) + 1;
      }
      return {
        title: 'Correlated Incidents by Severity',
        subtitle: reportBlock.scopeSummary,
        chartType,
        valueLabel: 'incidents',
        data: Object.entries(counts).map(([name, value]) => ({
          name,
          value,
          color: sevColors[name] || '#2563EB'
        }))
      };
    }

    if (reportType === 'CRITICAL_ALERT_REPORT') {
      const siteCounts = {};
      for (const r of rows) {
        const site = String(r.Site || 'UNKNOWN');
        siteCounts[site] = (siteCounts[site] || 0) + 1;
      }
      return {
        title: 'Critical Alerts by Site',
        subtitle: reportBlock.scopeSummary,
        chartType,
        valueLabel: 'critical alarms',
        data: Object.entries(siteCounts).map(([name, value], idx) => ({
          name,
          value,
          color: palette[idx % palette.length]
        }))
      };
    }

    // DAILY_ALERT_SUMMARY / ALERT_TREND_SUMMARY -> severity breakdown
    const counts = {};
    for (const r of rows) {
      const sev = String(r.Severity || 'CRITICAL');
      const inc = Number(r['Alarm Count'] || 1);
      counts[sev] = (counts[sev] || 0) + inc;
    }
    return {
      title: `${reportBlock.title} Breakdown`,
      subtitle: reportBlock.scopeSummary,
      chartType,
      valueLabel: 'alarms',
      data: Object.entries(counts).map(([name, value]) => ({
        name,
        value,
        color: sevColors[name] || '#2563EB'
      }))
    };
  }

  async buildGreetingOrHelpResponse({ user, scope }) {
    const permissions = await AssistantDataService.resolveUserPermissions(user);

    const suggestedActions = [];
    if (permissions.canReadAlarms) {
      suggestedActions.push(
        'Check active alerts',
        'Review critical incidents',
        'Analyze alarm correlations',
        'Generate incident reports'
      );
    }
    if (permissions.canReadMap) {
      suggestedActions.push('Monitor network topology', 'View site and device status');
    }
    if (permissions.canReadUsers) {
      suggestedActions.push('User account directory details');
    }
    if (permissions.canReadRoles) {
      suggestedActions.push('Dynamic roles details');
    }

    const reply =
      scope.intent === 'CAPABILITY_HELP'
        ? 'I am App360 AI Copilot. Based on your role permissions, I can help you inspect live alarms, analyze correlated incidents, review network topology, generate operational reports, export CSVs, and render charts—strictly from verified App360 data.'
        : scope.isHowAreYou
          ? `Doing well, thank you! ${GREETING_WELCOME_TEXT}`
          : GREETING_WELCOME_TEXT;

    return {
      reply,
      intent: scope.intent,
      outOfScope: false,
      noData: false,
      structured: {
        summary: reply,
        confirmedFacts: [],
        suggestedActions
      },
      model: null,
      cached: false,
      permissions: {
        canExecuteIncidentActions: permissions.canExecuteIncidentActions,
        role: permissions.roleName
      }
    };
  }

  async buildNavigationResponse({ user, scope }) {
    const permissions = await AssistantDataService.resolveUserPermissions(user);
    const target = scope.navigationTarget;

    if (!target) {
      return {
        reply: NO_RELEVANT_DATA_MESSAGE,
        intent: 'NO_DATA',
        outOfScope: false,
        noData: true,
        structured: null,
        model: null,
        cached: false
      };
    }

    const isAllowed =
      target.permission === 'authenticated' || Boolean(permissions[target.permission]);

    if (!isAllowed) {
      const err = new Error(
        `Access denied. Role [${permissions.roleName}] lacks permission to open ${target.label}.`
      );
      err.statusCode = 403;
      err.code = 'FORBIDDEN';
      throw err;
    }

    const reply = `Navigating to ${target.label} (${target.path}).`;
    return {
      reply,
      intent: 'NAVIGATION',
      outOfScope: false,
      noData: false,
      structured: {
        summary: reply,
        confirmedFacts: [
          { label: 'Destination', value: target.label },
          { label: 'Route', value: target.path }
        ],
        navigation: {
          path: target.path,
          label: target.label,
          description: target.description,
          autoNavigate: true
        }
      },
      model: null,
      cached: false,
      permissions: {
        canExecuteIncidentActions: permissions.canExecuteIncidentActions,
        role: permissions.roleName
      }
    };
  }

  /**
   * Main chat query entrypoint for App360 AI Copilot.
   */
  async handleQuery({ user, message, context = {}, history = [] }) {
    const scope = AssistantScopeService.validateAndClassify(message, context, history);
    scope.rawMessage = message;

    // 1. Deterministic out-of-scope / prompt-injection rejection BEFORE Mistral call
    if (!scope.inScope) {
      return {
        reply: NO_RELEVANT_DATA_MESSAGE,
        intent: 'OUT_OF_SCOPE',
        outOfScope: true,
        noData: false,
        structured: null,
        model: null,
        cached: false
      };
    }

    // 1b. Standalone conversational greeting or App360 capability help (no Mistral call, RBAC-aware)
    if (scope.intent === 'GREETING' || scope.intent === 'CAPABILITY_HELP') {
      return await this.buildGreetingOrHelpResponse({ user, scope });
    }

    // 1c. Deterministic RBAC-checked page navigation (no Mistral call)
    if (scope.intent === 'NAVIGATION') {
      return await this.buildNavigationResponse({ user, scope });
    }

    // 2. If user directly asks for a report in chat, delegate cleanly to report pipeline
    if (scope.intent === 'REPORT_GENERATION') {
      return await this.generateReport({
        user,
        reportType: scope.entities.reportType,
        siteId: scope.entities.siteId,
        deviceId: scope.entities.deviceId,
        context,
        chartType: scope.entities.chartType
      });
    }

    // 3. Enforce RBAC + parameterized DB retrieval
    const data = await AssistantDataService.fetchAuthorizedContext({ user, scope });

    if (scope.intent === 'RESTRICTED_ADMIN') {
      return {
        reply: NO_RELEVANT_DATA_MESSAGE,
        intent: 'NO_DATA',
        outOfScope: false,
        noData: true,
        structured: null,
        model: null,
        cached: false,
        permissions: {
          canExecuteIncidentActions: data.permissions.canExecuteIncidentActions,
          role: data.permissions.roleName
        }
      };
    }

    // 4. Empty result check BEFORE Mistral call
    if (!data.hasData) {
      return {
        reply: NO_RELEVANT_DATA_MESSAGE,
        intent: 'NO_DATA',
        outOfScope: false,
        noData: true,
        structured: null,
        model: null,
        cached: false,
        permissions: {
          canExecuteIncidentActions: data.permissions.canExecuteIncidentActions,
          role: data.permissions.roleName
        }
      };
    }

    // 5. Cache check (role + intent + context + recent history scoped)
    const cacheKey = this.buildCacheKey({
      roleName: data.permissions.roleName,
      intent: scope.intent,
      message,
      context: scope.entities,
      history
    });
    const cachedResult = this.getFromCache(cacheKey);
    if (cachedResult) {
      return {
        ...cachedResult,
        cached: true
      };
    }

    // 6. Build compact intent-specific context and invoke Mistral API
    const requestStartedAt = Date.now();
    const compactContext = this.buildCompactContextPayload(data, scope);
    const { systemPrompt, maxTokens, temperature } = this.getPromptConfigForIntent(scope.intent);
    const userPrompt = `USER_QUESTION: ${message}\n\nSYSTEM_CONTEXT:\n${JSON.stringify(compactContext)}`;

    const aiResponse = await MistralClientService.completeChat({
      systemPrompt,
      userPrompt,
      history,
      jsonMode: true,
      maxTokens,
      temperature
    });

    const parsed = this.validateAndGroundAiResponse(aiResponse, data, scope);
    const confirmedFacts = this.extractConfirmedFacts(data, scope);
    const proposedActions = this.buildProposedActions(data, scope, data.permissions);

    // Build intent-specific structured blocks backed strictly by MongoDB entities
    let alertDetails = undefined;
    if (data.targetAlarm && (scope.intent === 'ALERT_DESCRIPTION' || scope.intent === 'ALERT_ANALYSIS')) {
      const a = data.targetAlarm;
      const dev = (data.devices || []).find((d) => d.deviceId === a.deviceId);
      const site = (data.sites || []).find((s) => s.siteId === a.siteId);

      alertDetails = {
        alarmId: String(a._id),
        alarmName: a.alarmType,
        externalAlarmId: a.externalAlarmId,
        deviceInfo: dev ? `${dev.name} (${a.deviceId} • ${dev.type})` : a.deviceId,
        siteInfo: site ? `${site.name} (${a.siteId} • ${site.region})` : a.siteId,
        severity: a.severity,
        status: a.status,
        timestamp: new Date(a.timestamp).toISOString(),
        technicalDescription: parsed.technicalDescription || a.message,
        simplifiedExplanation:
          parsed.simplifiedExplanation ||
          parsed.reply ||
          `Alarm ${a.alarmType} on device ${a.deviceId} at site ${a.siteId} reported severity ${a.severity}.`
      };
    }

    let incidentSummary = undefined;
    if (data.targetEvent && scope.intent === 'INCIDENT_SUMMARY') {
      const baseSummary = this.buildDeterministicIncidentSummary(data.targetEvent);
      incidentSummary = {
        ...baseSummary,
        possibleCommonRootCause:
          parsed.incidentAnalysis?.possibleCommonRootCause || parsed.possibleCauses?.[0],
        potentialImpact: parsed.incidentAnalysis?.potentialImpact || parsed.potentialImpact,
        recommendedNextSteps: Array.isArray(parsed.incidentAnalysis?.recommendedNextSteps)
          ? parsed.incidentAnalysis.recommendedNextSteps
          : Array.isArray(parsed.troubleshootingSteps)
            ? parsed.troubleshootingSteps
            : []
      };
    }

    const hasAiInsightContent = Boolean(
      parsed.possibleCauses?.length ||
        parsed.troubleshootingSteps?.length ||
        parsed.preventiveSuggestions?.length ||
        (parsed.potentialImpact && !incidentSummary)
    );

    const aiInsights = hasAiInsightContent
      ? {
          possibleCauses: parsed.possibleCauses,
          potentialImpact: !incidentSummary ? parsed.potentialImpact : undefined,
          troubleshootingSteps: parsed.troubleshootingSteps,
          preventiveSuggestions: parsed.preventiveSuggestions,
          disclaimer: SUGGESTION_DISCLAIMER
        }
      : undefined;

    const adminBlocks = data.adminDataType ? this.buildAdminDataBlocks(data, scope) : { report: null, csvExport: null, chart: null };
    const topologyBlocks =
      !data.adminDataType && scope.intent === 'DEVICE_SITE_LOOKUP'
        ? this.buildTopologyDataBlocks(data, scope)
        : { report: null, csvExport: null };

    const activeReport = adminBlocks.report || topologyBlocks.report;

    const csvExport =
      adminBlocks.csvExport ||
      topologyBlocks.csvExport ||
      (scope.entities?.wantsCsv ? this.buildCsvForTelemetryContext(data, scope) : null);

    const chart =
      adminBlocks.chart ||
      (scope.entities?.wantsChart ? this.buildChartForContext(data, scope) : null);

    // Avoid repeating confirmedFacts when dedicated detail/report card already displays them
    const showConfirmedFacts = !activeReport && !alertDetails && !incidentSummary && confirmedFacts.length > 0;

    const result = {
      reply: parsed.reply,
      intent: scope.intent,
      outOfScope: false,
      noData: false,
      structured: {
        summary: parsed.reply,
        confirmedFacts: showConfirmedFacts ? confirmedFacts : [],
        ...(alertDetails ? { alertDetails } : {}),
        ...(incidentSummary ? { incidentSummary } : {}),
        ...(activeReport ? { report: activeReport } : {}),
        ...(aiInsights && !data.adminDataType ? { aiInsights } : {}),
        ...(chart ? { chart } : {}),
        ...(csvExport ? { csvExport } : {}),
        ...(proposedActions.length > 0 ? { proposedActions } : {})
      },
      model: aiResponse.model,
      cached: false,
      metrics: {
        dbLatencyMs: data.dbLatencyMs || 0,
        llmLatencyMs: aiResponse.llmLatencyMs || 0,
        totalLatencyMs: (data.dbLatencyMs || 0) + (Date.now() - requestStartedAt),
        tokenUsage: aiResponse.usage || null,
        groundedVerified: parsed.groundedVerified
      },
      permissions: {
        canExecuteIncidentActions: data.permissions.canExecuteIncidentActions,
        role: data.permissions.roleName
      }
    };

    this.setInCache(cacheKey, result);
    return result;
  }

  /**
   * Generates deterministic system metrics + Mistral executive analysis for all 6 report types.
   */
  async generateReport({ user, reportType, siteId, deviceId, context = {}, chartType = null }) {
    const dataset = await AssistantDataService.fetchReportDataset({
      user,
      reportType,
      siteId: siteId || context?.siteId,
      deviceId: deviceId || context?.deviceId
    });

    if (!dataset.hasData) {
      return {
        reply: NO_RELEVANT_DATA_MESSAGE,
        intent: 'NO_DATA',
        outOfScope: false,
        noData: true,
        structured: null,
        model: null,
        cached: false
      };
    }

    const cacheKey = this.buildCacheKey({
      roleName: dataset.permissions.roleName,
      intent: 'REPORT_GENERATION',
      message: `${reportType}:${chartType || 'BOTH'}`,
      reportType,
      siteId: siteId || context?.siteId,
      deviceId: deviceId || context?.deviceId
    });

    const cachedReport = this.getFromCache(cacheKey);
    if (cachedReport) {
      return {
        ...cachedReport,
        cached: true
      };
    }

    const reportDraft = this.buildDeterministicReportTable(reportType, dataset);

    const systemPrompt = [
      'You are the App360 NOC Reporting Engine.',
      'Summarize ONLY the provided verified metrics and table rows in REPORT_DATA.',
      'Do not fabricate numbers or entities. Label preventive recommendations clearly as suggestions.',
      'Return valid JSON with fields:',
      JSON.stringify({
        reply: '2-3 sentence executive summary of the report grounded strictly in REPORT_DATA',
        sections: [
          { heading: 'Key Findings', bullets: ['...'] },
          { heading: 'Suggested Preventive Actions (Suggestions)', bullets: ['...'] }
        ]
      })
    ].join('\n');

    const reportStartAt = Date.now();
    const aiResponse = await MistralClientService.completeChat({
      systemPrompt,
      userPrompt: `REPORT_DATA:\n${JSON.stringify({
        title: reportDraft.title,
        scopeSummary: reportDraft.scopeSummary,
        summaryMetrics: reportDraft.summaryMetrics,
        rows: reportDraft.rows.slice(0, 10)
      })}`,
      jsonMode: true,
      maxTokens: 420,
      temperature: 0.05
    });

    const parsed = aiResponse.parsedJson || {};
    const reportBlock = {
      ...reportDraft,
      sections: Array.isArray(parsed.sections) ? parsed.sections : []
    };

    const csvSlug = reportType.toLowerCase().replace(/_/g, '-');
    const csvExport = this.buildCsvFromTable(reportBlock.columns, reportBlock.rows, csvSlug);
    const chart = this.buildChartForReport(reportType, reportBlock, chartType);
    const execSummary =
      typeof parsed.reply === 'string' && parsed.reply.trim()
        ? parsed.reply.trim()
        : `${reportDraft.title} generated from verified App360 data.`;

    const result = {
      reply: execSummary,
      intent: 'REPORT_GENERATION',
      outOfScope: false,
      noData: false,
      structured: {
        summary: execSummary,
        confirmedFacts: [],
        report: reportBlock,
        ...(chart ? { chart } : {}),
        ...(csvExport ? { csvExport } : {})
      },
      model: aiResponse.model,
      cached: false,
      metrics: {
        dbLatencyMs: 0,
        llmLatencyMs: aiResponse.llmLatencyMs || 0,
        totalLatencyMs: Date.now() - reportStartAt,
        tokenUsage: aiResponse.usage || null,
        groundedVerified: true
      },
      permissions: {
        canExecuteIncidentActions: dataset.permissions.canExecuteIncidentActions,
        role: dataset.permissions.roleName
      }
    };

    this.setInCache(cacheKey, result);
    return result;
  }

  buildDeterministicReportTable(reportType, dataset) {
    const generatedAt = new Date().toISOString();
    const baseExport = (slug) => ({
      exportable: true,
      suggestedFilename: `app360-${slug}-${generatedAt.slice(0, 10)}.pdf`,
      supportedFormats: ['CHAT_PREVIEW', 'PDF_READY']
    });

    if (reportType === 'DAILY_ALERT_SUMMARY') {
      const alarms = dataset.alarms || [];
      const stats = dataset.stats || {};
      return {
        reportType,
        title: 'Daily Alert Summary Report',
        generatedAt,
        scopeSummary: dataset.scopeSummary,
        summaryMetrics: [
          { label: 'Total Alarms', value: stats.totalAlarms ?? alarms.length, tone: 'info' },
          { label: 'Active Alarms', value: stats.activeAlarms ?? 0, tone: 'warning' },
          { label: 'Critical Severity', value: stats.alarmSeverityCounts?.CRITICAL ?? 0, tone: 'critical' },
          { label: 'Noise Reduction', value: `${stats.noiseReductionPercent ?? 0}%`, tone: 'success' }
        ],
        columns: ['Alarm ID', 'Site', 'Device', 'Type', 'Severity', 'Status'],
        rows: alarms.slice(0, 12).map((a) => ({
          'Alarm ID': a.externalAlarmId,
          Site: a.siteId,
          Device: a.deviceId,
          Type: a.alarmType,
          Severity: a.severity,
          Status: a.status
        })),
        exportMetadata: baseExport('daily-alert-summary')
      };
    }

    if (reportType === 'CRITICAL_ALERT_REPORT') {
      const alarms = dataset.alarms || [];
      const activeCritical = alarms.filter((a) => a.status === 'ACTIVE').length;
      const impactedSites = new Set(alarms.map((a) => a.siteId)).size;
      return {
        reportType,
        title: 'Critical Alert Report',
        generatedAt,
        scopeSummary: dataset.scopeSummary,
        summaryMetrics: [
          { label: 'Critical Alarms', value: alarms.length, tone: 'critical' },
          { label: 'Active Critical', value: activeCritical, tone: 'critical' },
          { label: 'Impacted Sites', value: impactedSites, tone: 'major' },
          { label: 'Cleared Critical', value: alarms.length - activeCritical, tone: 'success' }
        ],
        columns: ['Alarm ID', 'Site', 'Device', 'Type', 'Status', 'Timestamp'],
        rows: alarms.slice(0, 12).map((a) => ({
          'Alarm ID': a.externalAlarmId,
          Site: a.siteId,
          Device: a.deviceId,
          Type: a.alarmType,
          Status: a.status,
          Timestamp: new Date(a.timestamp).toISOString().slice(0, 19).replace('T', ' ')
        })),
        exportMetadata: baseExport('critical-alert-report')
      };
    }

    if (reportType === 'SITE_WISE_ALERT_REPORT') {
      const siteAgg = dataset.siteAgg || [];
      const totalAlarms = siteAgg.reduce((sum, s) => sum + s.totalAlarms, 0);
      const totalCritical = siteAgg.reduce((sum, s) => sum + s.criticalCount, 0);
      return {
        reportType,
        title: 'Site-Wise Alert Report',
        generatedAt,
        scopeSummary: dataset.scopeSummary,
        summaryMetrics: [
          { label: 'Sites with Alarms', value: siteAgg.length, tone: 'info' },
          { label: 'Total Site Alarms', value: totalAlarms, tone: 'default' },
          { label: 'Total Critical', value: totalCritical, tone: 'critical' },
          { label: 'Top Site', value: siteAgg[0]?._id || '-', tone: 'major' }
        ],
        columns: ['Site ID', 'Total Alarms', 'Active', 'Critical', 'Major'],
        rows: siteAgg.map((s) => ({
          'Site ID': s._id,
          'Total Alarms': s.totalAlarms,
          Active: s.activeAlarms,
          Critical: s.criticalCount,
          Major: s.majorCount
        })),
        exportMetadata: baseExport('site-wise-alert-report')
      };
    }

    if (reportType === 'INCIDENT_SUMMARY_REPORT') {
      const events = dataset.events || [];
      const stats = dataset.stats || {};
      return {
        reportType,
        title: 'Correlated Incident Summary Report',
        generatedAt,
        scopeSummary: dataset.scopeSummary,
        summaryMetrics: [
          { label: 'Total Incidents', value: stats.totalEvents ?? events.length, tone: 'info' },
          { label: 'Open Incidents', value: stats.openEvents ?? 0, tone: 'critical' },
          { label: 'Acknowledged', value: stats.acknowledgedEvents ?? 0, tone: 'warning' },
          { label: 'Noise Reduction', value: `${stats.noiseReductionPercent ?? 0}%`, tone: 'success' }
        ],
        columns: ['Event ID', 'Site', 'Device', 'Alerts', 'Severity', 'Status'],
        rows: events.slice(0, 12).map((ev) => ({
          'Event ID': ev.eventId,
          Site: ev.siteId,
          Device: ev.deviceId,
          Alerts: Array.isArray(ev.alarmIds) ? ev.alarmIds.length : 0,
          Severity: ev.severity,
          Status: ev.status
        })),
        exportMetadata: baseExport('incident-summary-report')
      };
    }

    if (reportType === 'ALERT_TREND_SUMMARY') {
      const trendAgg = dataset.trendAgg || [];
      const totalCount = trendAgg.reduce((sum, t) => sum + t.count, 0);
      return {
        reportType,
        title: 'Alert Trend Summary Report',
        generatedAt,
        scopeSummary: dataset.scopeSummary,
        summaryMetrics: [
          { label: 'Buckets Analyzed', value: trendAgg.length, tone: 'info' },
          { label: 'Total Alarms in Trend', value: totalCount, tone: 'default' }
        ],
        columns: ['Date', 'Severity', 'Alarm Count'],
        rows: trendAgg.map((t) => ({
          Date: t._id.day,
          Severity: t._id.severity,
          'Alarm Count': t.count
        })),
        exportMetadata: baseExport('alert-trend-summary')
      };
    }

    // DEVICE_WISE_ALERT_ANALYSIS
    const deviceAgg = dataset.deviceAgg || [];
    const totalAlarms = deviceAgg.reduce((sum, d) => sum + d.totalAlarms, 0);
    return {
      reportType,
      title: 'Device-Wise Alert Analysis Report',
      generatedAt,
      scopeSummary: dataset.scopeSummary,
      summaryMetrics: [
        { label: 'Devices Analyzed', value: deviceAgg.length, tone: 'info' },
        { label: 'Total Device Alarms', value: totalAlarms, tone: 'default' },
        { label: 'Highest Volume Device', value: deviceAgg[0]?._id?.deviceId || '-', tone: 'major' }
      ],
      columns: ['Device ID', 'Site', 'Total Alarms', 'Active', 'Critical', 'Sample Type'],
      rows: deviceAgg.map((d) => ({
        'Device ID': d._id.deviceId,
        Site: d._id.siteId,
        'Total Alarms': d.totalAlarms,
        Active: d.activeAlarms,
        Critical: d.criticalCount,
        'Sample Type': d.topAlarmType
      })),
      exportMetadata: baseExport('device-wise-alert-analysis')
    };
  }

  buildTopologyDataBlocks(data, scope) {
    const sites = data.sites || [];
    const devices = data.devices || [];
    if (sites.length === 0 && devices.length === 0) {
      return { report: null, csvExport: null };
    }

    const generatedAt = new Date().toISOString();

    // Show devices table when inspecting a specific site or device; otherwise show sites + device rollups
    if (devices.length > 0 && (scope.entities?.deviceId || scope.entities?.siteId)) {
      const columns = ['Device ID', 'Site', 'Name', 'Type', 'IP Address', 'Status', 'Severity'];
      const rows = devices.slice(0, 15).map((d) => ({
        'Device ID': d.deviceId,
        Site: d.siteId,
        Name: d.name,
        Type: d.type,
        'IP Address': d.ipAddress,
        Status: d.status,
        Severity: d.currentSeverity || 'CLEAR'
      }));

      const report = {
        reportType: 'DAILY_ALERT_SUMMARY',
        title: scope.entities?.deviceId
          ? `Device Topology Status — ${scope.entities.deviceId}`
          : `Site & Hardware Status — ${scope.entities.siteId}`,
        generatedAt,
        scopeSummary: `${sites.length} site(s) • ${devices.length} device(s) • ${(data.alarms || []).length} matching alarm(s)`,
        summaryMetrics: [
          { label: 'Sites', value: sites.length, tone: 'info' },
          { label: 'Devices', value: devices.length, tone: 'default' },
          { label: 'Online Devices', value: devices.filter((d) => d.status === 'ONLINE').length, tone: 'success' },
          { label: 'Degraded / Offline', value: devices.filter((d) => d.status !== 'ONLINE').length, tone: 'warning' }
        ],
        columns,
        rows,
        sections: []
      };
      return {
        report,
        csvExport: this.buildCsvFromTable(columns, rows, 'topology-devices')
      };
    }

    const columns = ['Site ID', 'Site Name', 'Region', 'Status', 'Severity', 'Active Alarms'];
    const rows = sites.slice(0, 15).map((s) => ({
      'Site ID': s.siteId,
      'Site Name': s.name,
      Region: s.region,
      Status: s.status,
      Severity: s.currentSeverity || 'CLEAR',
      'Active Alarms': s.activeAlarmCount || 0
    }));

    const report = {
      reportType: 'SITE_WISE_ALERT_REPORT',
      title: 'Network Topology — Site & Device Status',
      generatedAt,
      scopeSummary: `${sites.length} monitored sites • ${devices.length} hardware devices`,
      summaryMetrics: [
        { label: 'Monitored Sites', value: sites.length, tone: 'info' },
        { label: 'Total Devices', value: devices.length, tone: 'default' },
        { label: 'Online Devices', value: devices.filter((d) => d.status === 'ONLINE').length, tone: 'success' },
        {
          label: 'Impacted Sites',
          value: sites.filter((s) => s.currentSeverity && s.currentSeverity !== 'CLEAR').length,
          tone: 'warning'
        }
      ],
      columns,
      rows,
      sections: []
    };

    return {
      report,
      csvExport: this.buildCsvFromTable(columns, rows, 'topology-sites')
    };
  }

  /**
   * Executes or rejects a Human-in-the-Loop proposal strictly after RBAC check & confirmation.
   */
  async processActionDecision({
    actor,
    req,
    proposalId,
    decision,
    actionType,
    targetId,
    targetLabel,
    notes
  }) {
    const permissions = await AssistantDataService.resolveUserPermissions(actor);

    if (!permissions.canExecuteIncidentActions) {
      const err = new Error(
        `Access denied. Role [${permissions.roleName}] lacks [alarm:update] permission to approve or execute incident actions.`
      );
      err.statusCode = 403;
      err.code = 'FORBIDDEN';
      throw err;
    }

    const existingEvent = await EventService.getEventById(targetId);
    const resolvedLabel = targetLabel || existingEvent.eventId;

    if (decision === 'REJECT') {
      await AuditLogService.recordLog({
        actor,
        action: 'AI_ACTION_REJECTED',
        targetType: 'EVENT',
        targetId: String(existingEvent._id),
        targetName: resolvedLabel,
        previousValues: { status: existingEvent.status, proposalId, actionType },
        updatedValues: { decision: 'REJECTED', notes: notes || '' },
        req
      });

      return {
        proposalId,
        decision: 'REJECT',
        status: 'REJECTED',
        message: `Recommendation rejected for incident ${resolvedLabel}. No system changes were applied.`,
        updatedEvent: null
      };
    }

    // Record human approval before execution
    await AuditLogService.recordLog({
      actor,
      action: 'AI_ACTION_APPROVED',
      targetType: 'EVENT',
      targetId: String(existingEvent._id),
      targetName: resolvedLabel,
      previousValues: { status: existingEvent.status, proposalId, actionType },
      updatedValues: { decision: 'APPROVED', notes: notes || '' },
      req
    });

    const userId = actor._id || actor.id;
    const prevStatus = existingEvent.status;
    let updatedEvent;

    if (actionType === 'ACKNOWLEDGE_EVENT') {
      updatedEvent = await EventService.acknowledgeEvent(targetId, userId, notes || '');
    } else if (actionType === 'RESOLVE_EVENT') {
      updatedEvent = await EventService.resolveEvent(targetId, userId, notes || '');
    } else if (actionType === 'REOPEN_EVENT') {
      updatedEvent = await EventService.reopenEvent(targetId, userId, notes || '');
    } else {
      const err = new Error(`Unsupported HITL action type: ${actionType}`);
      err.statusCode = 400;
      err.code = 'INVALID_ACTION';
      throw err;
    }

    await AuditLogService.recordLog({
      actor,
      action: 'AI_ACTION_EXECUTED',
      targetType: 'EVENT',
      targetId: String(updatedEvent._id),
      targetName: updatedEvent.eventId,
      previousValues: { status: prevStatus, proposalId, actionType },
      updatedValues: { status: updatedEvent.status, notes: notes || '' },
      req
    });

    // Clear cached assistant responses so subsequent queries reflect the updated incident state
    this.invalidateCache();

    return {
      proposalId,
      decision: 'APPROVE',
      status: 'EXECUTED',
      message: `Approved & executed ${actionType.replace('_EVENT', '').toLowerCase()} on incident ${updatedEvent.eventId} (status is now ${updatedEvent.status}).`,
      updatedEvent
    };
  }
}

module.exports = new AssistantService();
