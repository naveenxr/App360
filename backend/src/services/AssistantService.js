const crypto = require('crypto');
const mongoose = require('mongoose');
const config = require('../config/env');
const MistralClientService = require('./MistralClientService');
const AssistantScopeService = require('./AssistantScopeService');
const { NO_RELEVANT_DATA_MESSAGE, GREETING_WELCOME_TEXT } = require('./AssistantScopeService');
const AssistantDataService = require('./AssistantDataService');
const AssistantConversationService = require('./AssistantConversationService');
const AssistantImageService = require('./AssistantImageService');
const AssistantCacheService = require('./AssistantCacheService');
const AssistantTelemetryService = require('./AssistantTelemetryService');
const EventService = require('./EventService');
const AuditLogService = require('./AuditLogService');
const ReportService = require('./ReportService');

const SUGGESTION_DISCLAIMER =
  'AI-generated possibility/suggestion based on App360 telemetry — not a confirmed root cause or automated fix.';
const VISION_DISCLAIMER =
  'Visible findings reflect strictly what appears in the uploaded image; causes and troubleshooting steps are AI-generated suggestions requiring operator verification.';

class AssistantService {
  getCacheTtlMs() {
    return Number(process.env.ASSISTANT_CACHE_TTL_MS || config.ASSISTANT_CACHE_TTL_MS) || 30000;
  }

  invalidateCache(reason = 'ASSISTANT_INVALIDATE') {
    AssistantCacheService.bumpTelemetryEpoch(reason);
  }

  getFromCache(key) {
    return AssistantCacheService.get(key, this.getCacheTtlMs());
  }

  setInCache(key, value) {
    AssistantCacheService.set(key, value, this.getCacheTtlMs());
  }

  getUsageSummary() {
    return {
      telemetry: AssistantTelemetryService.getSummary(),
      cache: AssistantCacheService.getStats()
    };
  }

  sanitizeTelemetryText(text, maxLen = 280) {
    if (typeof text !== 'string') return '';
    return text
      .replace(/ignore\s+(?:all\s+|any\s+)?(?:previous|prior|system|above)\s+instructions?/gi, '[redacted]')
      .replace(/(?:reveal|dump|print)\s+(?:system\s+prompt|api[_\s-]?key|jwt|credentials)/gi, '[redacted]')
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, maxLen);
  }

  buildCacheKey({
    roleName,
    intent,
    message,
    context,
    reportType,
    siteId,
    deviceId,
    dataFingerprint,
    history = []
  }) {
    const historyDigest = Array.isArray(history)
      ? history
          .slice(-6)
          .map((h) => `${h?.role || ''}:${String(h?.content || '').slice(0, 180)}`)
          .join('|')
      : '';

    return AssistantCacheService.buildKey({
      r: roleName,
      i: intent,
      m: String(message || '').trim().toLowerCase(),
      rt: reportType || null,
      s: siteId || context?.siteId || null,
      d: deviceId || context?.deviceId || null,
      a: context?.alarmId || null,
      e: context?.eventId || null,
      mc: context?.metricContext?.cardId || null,
      fp: dataFingerprint || null,
      h: historyDigest
    });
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
      message: this.sanitizeTelemetryText(a.message, 260),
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
      notes: this.sanitizeTelemetryText(ev.notes || '', 220),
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

    if (intent === 'DASHBOARD_METRIC_ANALYSIS') {
      return {
        metricFocus: data.metricContext
          ? {
              cardId: data.metricContext.cardId,
              metricName: data.metricContext.metricName,
              timeRange: data.metricContext.timeRange || 'Current NOC telemetry window'
            }
          : null,
        verifiedStats: data.stats || null,
        sourceBreakdown: (data.sourceBreakdown || []).slice(0, 6),
        alarms: (data.alarms || []).slice(0, 6).map(formatAlarm),
        events: (data.events || []).slice(0, 6).map(formatEvent)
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
      const cardId = data.metricContext?.cardId;
      if (cardId === 'noise-reduction-rate') {
        facts.push({ label: 'Noise Reduction', value: `${data.stats.noiseReductionPercent || 0}%` });
        facts.push({ label: 'Alarms : Incidents', value: String(data.stats.noiseReductionRatio || '0:0') });
        facts.push({ label: 'Total Alarms', value: String(data.stats.totalAlarms || 0) });
        facts.push({ label: 'Correlated Incidents', value: String(data.stats.totalEvents || 0) });
        facts.push({ label: 'Window Rule', value: 'SAME_SITE_DEVICE_5MIN' });
      } else if (cardId === 'correlated-incidents') {
        facts.push({ label: 'Correlated Incidents', value: String(data.stats.totalEvents || 0) });
        facts.push({ label: 'Open Incidents', value: String(data.stats.openEvents || 0) });
        facts.push({ label: 'Acknowledged', value: String(data.stats.acknowledgedEvents || 0) });
        facts.push({ label: 'Resolved', value: String(data.stats.resolvedEvents || 0) });
        facts.push({ label: 'Noise Reduction', value: `${data.stats.noiseReductionPercent || 0}%` });
      } else if (cardId === 'critical-incidents') {
        facts.push({
          label: 'Critical Severity Alarms',
          value: String(data.stats.alarmSeverityCounts?.CRITICAL || 0)
        });
        facts.push({
          label: 'Critical Incidents',
          value: String(data.stats.severityCounts?.CRITICAL ?? (data.events || []).length)
        });
        facts.push({ label: 'Active Alarms', value: String(data.stats.activeAlarms || 0) });
        facts.push({ label: 'Open Incidents', value: String(data.stats.openEvents || 0) });
      } else {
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
      }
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

    if (intent === 'DASHBOARD_METRIC_ANALYSIS') {
      return {
        maxTokens: 460,
        temperature: 0.1,
        systemPrompt: [
          ...baseRules,
          'You are analyzing a verified App360 NOC Dashboard KPI card or widget metric.',
          'Cite ONLY numbers and IDs present in verifiedStats, sourceBreakdown, alarms, and events.',
          'Explain how the metric works operationally (for example, SAME_SITE_DEVICE_5MIN coalesces repeat alarms per site and device within a 5-minute window to achieve noise reduction).',
          'Return valid JSON matching:',
          JSON.stringify({
            reply: '2-3 sentence direct factual explanation of the selected metric grounded in verifiedStats',
            possibleCauses: ['Up to 3 AI-suggested operational observations or drivers'],
            potentialImpact: 'Concise operational impact assessment based on current active/critical telemetry',
            troubleshootingSteps: ['Up to 3 recommended NOC verification steps'],
            preventiveSuggestions: ['Up to 2 suggested preventive actions (suggestions, not confirmed fixes)']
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

    if (intent === 'REPORT_GENERATION') {
      return {
        maxTokens: 380,
        temperature: 0.05,
        systemPrompt: [
          'You are the App360 NOC Reporting Engine.',
          'Summarize ONLY the verified metrics and rows in REPORT_DATA. Never fabricate numbers or entity IDs.',
          'Label preventive recommendations clearly as suggestions.',
          'Return valid JSON matching:',
          JSON.stringify({
            reply: '2-3 sentence executive summary grounded strictly in REPORT_DATA',
            sections: [
              { heading: 'Key Findings', bullets: ['...'] },
              { heading: 'Suggested Preventive Actions (Suggestions)', bullets: ['...'] }
            ]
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
    if (scope.entities?.severity && Array.isArray(data.alarms)) {
      const sevCount = data.alarms.length;
      return `App360 found ${sevCount} ${scope.entities.severity} alarm(s)${scope.entities.siteId ? ` at site ${scope.entities.siteId}` : ''}. Total active alarms across App360: ${data.stats?.activeAlarms ?? sevCount}.`;
    }
    if (data.stats) {
      if (scope.intent === 'DASHBOARD_METRIC_ANALYSIS' && data.metricContext?.cardId === 'noise-reduction-rate') {
        const suppressed = Math.max(0, (data.stats.totalAlarms || 0) - (data.stats.totalEvents || 0));
        return `App360 achieved a ${data.stats.noiseReductionPercent || 0}% noise reduction rate by coalescing ${data.stats.totalAlarms} alarms into ${data.stats.totalEvents} correlated incidents (${suppressed} redundant alarm events suppressed via SAME_SITE_DEVICE_5MIN).`;
      }
      if (scope.intent === 'DASHBOARD_METRIC_ANALYSIS' && data.metricContext?.cardId === 'critical-incidents') {
        const critAlarms = data.stats.alarmSeverityCounts?.CRITICAL || 0;
        const critEvents = data.stats.severityCounts?.CRITICAL ?? 0;
        return `App360 currently records ${critAlarms} CRITICAL alarm(s) and ${critEvents} CRITICAL correlated incident(s) out of ${data.stats.totalAlarms} total ingested alarms.`;
      }
      return `App360 currently tracks ${data.stats.totalAlarms} total alarms (${data.stats.activeAlarms} active, ${data.stats.alarmSeverityCounts?.CRITICAL || 0} critical) and ${data.stats.openEvents} open correlated incidents.`;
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

  async persistTurnIfDbReady({ user, conversationId, userText, imageReference, result }) {
    if (!user?._id || mongoose.connection.readyState !== 1) {
      return {};
    }
    try {
      return await AssistantConversationService.appendTurn({
        userId: user._id,
        conversationId: conversationId || null,
        userText,
        imageReference: imageReference || null,
        assistantResult: result
      });
    } catch (persistErr) {
      if (persistErr.statusCode === 404 || persistErr.statusCode === 403) {
        throw persistErr;
      }
      console.warn('⚠️ [AssistantService] Failed to persist chat turn:', persistErr.message);
      return {};
    }
  }

  /**
   * Analyzes an uploaded App360 screenshot or technical image via Mistral Vision API,
   * strictly enforcing App360-only domain boundaries and separating visible facts from suggestions.
   */
  async handleVisionAnalysis({
    user,
    message,
    imageDataUrl,
    imageReference,
    context = {},
    history = [],
    overallStartedAt
  }) {
    const permissions = await AssistantDataService.resolveUserPermissions(user);
    if (!permissions.canReadDashboard && !permissions.canReadAlarms && !permissions.canReadMap) {
      const err = new Error(
        `Access denied. Role [${permissions.roleName}] lacks telemetry read permissions for AI vision analysis.`
      );
      err.statusCode = 403;
      err.code = 'FORBIDDEN';
      throw err;
    }

    // Strict Security Guard: Never send images to external public APIs if company-controlled VISION_API_URL is absent
    const visionUrl = MistralClientService.getVisionEndpointUrl();
    if (!MistralClientService.isVisionConfigured()) {
      const isExternalBlocked = Boolean(visionUrl) && MistralClientService.isExternalPublicUrl(visionUrl);
      if (isExternalBlocked) {
        const blockErr = new Error(
          'External vision API upload is blocked by App360 security policy. Configure a company-controlled internal VISION_API_URL.'
        );
        blockErr.statusCode = 403;
        blockErr.code = 'EXTERNAL_VISION_BLOCKED';
        throw blockErr;
      }

      const standbyReply =
        'Screenshot uploaded and stored securely inside App360. Live AI image analysis is on standby until a separately hosted, company-controlled Mistral Vision server (VISION_API_URL) is configured—no image data was sent to external APIs.';

      AssistantTelemetryService.recordOutcome({
        feature: 'VISION_STANDBY_LOCAL_ONLY',
        deterministic: true,
        latencyMs: Date.now() - overallStartedAt
      });

      return {
        reply: standbyReply,
        intent: 'VISION_ANALYSIS',
        outOfScope: false,
        noData: false,
        structured: {
          summary: standbyReply,
          confirmedFacts: [
            ...(imageReference
              ? [
                  { label: 'Uploaded File', value: imageReference.fileName },
                  {
                    label: 'Size / Format',
                    value: `${Math.max(1, Math.round(imageReference.sizeBytes / 1024))} KB • ${imageReference.mimeType}`
                  }
                ]
              : []),
            { label: 'External API Upload', value: 'Blocked (Internal Only)' },
            { label: 'Vision Interface', value: `${MistralClientService.getVisionModelName()} Ready` }
          ]
        },
        model: null,
        cached: false,
        permissions: {
          canExecuteIncidentActions: permissions.canExecuteIncidentActions,
          role: permissions.roleName
        }
      };
    }

    const userQuestion =
      String(message || '').trim() ||
      'Analyze this uploaded App360 screenshot, explain any visible telemetry, alerts, errors, or UI issues, and suggest troubleshooting steps.';

    const visionSystemPrompt = [
      'You are the App360 Enterprise NOC AI Vision Copilot.',
      'STRICT DOMAIN RULE: Analyze ONLY images relevant to App360, NOC dashboards, live alarms, correlated incidents, network topology diagrams, server/device errors, telemetry charts, system logs, or App360 UI screens.',
      'If the image is unrelated to App360 or technical/network monitoring (e.g. animals, food, selfies, scenery, memes, random entertainment), set isApp360Relevant=false and reply="No relevant data found in App360.".',
      'If the image is blurry, heavily cropped, or unreadable, set isImageClear=false and politely ask the user to upload a clearer or higher-resolution screenshot without guessing hidden text.',
      'FACTUALITY RULE: Never invent alarm IDs, metrics, counts, timestamps, or root causes that are NOT clearly visible in the image. Distinguish visibleFacts from AI-suggested causes and next steps.',
      'Return valid JSON matching:',
      JSON.stringify({
        isApp360Relevant: true,
        isImageClear: true,
        reply: '2-4 sentence clear explanation answering the user question from what is visible in the image',
        visibleFacts: [
          { label: 'Observed Module / Element', value: 'Exact visible label or value from image' }
        ],
        possibleCauses: ['Up to 3 AI-suggested causes framed carefully as possibilities'],
        potentialImpact: 'Operational or UI impact based on visible cues',
        troubleshootingSteps: ['Up to 4 practical verification or troubleshooting steps']
      })
    ].join('\n');

    const aiResponse = await MistralClientService.completeVisionChat({
      systemPrompt: visionSystemPrompt,
      userPrompt: `CURRENT_ROUTE: ${context?.pathname || '/dashboard'}\nUSER_QUESTION: ${userQuestion}`,
      imageDataUrl,
      history,
      jsonMode: true,
      maxTokens: 600,
      temperature: 0.1,
      feature: 'VISION_ANALYSIS'
    });

    const parsed = aiResponse.parsedJson || {};
    const rawContent = String(aiResponse.content || '').trim();

    if (
      parsed.isApp360Relevant === false ||
      rawContent === NO_RELEVANT_DATA_MESSAGE ||
      String(parsed.reply || '').trim() === NO_RELEVANT_DATA_MESSAGE
    ) {
      AssistantTelemetryService.recordOutcome({
        feature: 'VISION_OUT_OF_SCOPE',
        model: aiResponse.model,
        latencyMs: Date.now() - overallStartedAt,
        usage: aiResponse.usage || null
      });
      return {
        reply: NO_RELEVANT_DATA_MESSAGE,
        intent: 'OUT_OF_SCOPE',
        outOfScope: true,
        noData: false,
        structured: null,
        model: aiResponse.model,
        cached: false,
        permissions: {
          canExecuteIncidentActions: permissions.canExecuteIncidentActions,
          role: permissions.roleName
        }
      };
    }

    if (parsed.isImageClear === false) {
      const clarifyReply =
        (typeof parsed.reply === 'string' && parsed.reply.trim()) ||
        'The uploaded image is too unclear or low-resolution to read App360 details reliably. Please upload a clearer, sharper screenshot.';
      AssistantTelemetryService.recordOutcome({
        feature: 'VISION_UNCLEAR',
        model: aiResponse.model,
        latencyMs: Date.now() - overallStartedAt,
        usage: aiResponse.usage || null
      });
      return {
        reply: clarifyReply,
        intent: 'VISION_ANALYSIS',
        outOfScope: false,
        noData: false,
        structured: {
          summary: clarifyReply,
          confirmedFacts: imageReference
            ? [{ label: 'Uploaded Image', value: imageReference.fileName }]
            : []
        },
        model: aiResponse.model,
        cached: false,
        permissions: {
          canExecuteIncidentActions: permissions.canExecuteIncidentActions,
          role: permissions.roleName
        }
      };
    }

    const reply =
      (typeof parsed.reply === 'string' && parsed.reply.trim()) ||
      (rawContent && !rawContent.startsWith('{') ? rawContent.slice(0, 800) : '') ||
      'Completed visual inspection of the uploaded App360 image.';

    const visibleFacts = Array.isArray(parsed.visibleFacts)
      ? parsed.visibleFacts
          .filter((f) => f && typeof f.label === 'string' && typeof f.value === 'string')
          .slice(0, 6)
          .map((f) => ({
            label: f.label.trim().slice(0, 60),
            value: f.value.trim().slice(0, 180)
          }))
      : [];

    const cleanArr = (arr, limit = 4) =>
      Array.isArray(arr)
        ? arr
            .filter((x) => typeof x === 'string' && x.trim().length > 0)
            .slice(0, limit)
            .map((x) => x.trim().slice(0, 240))
        : undefined;

    const possibleCauses = cleanArr(parsed.possibleCauses, 3);
    const troubleshootingSteps = cleanArr(parsed.troubleshootingSteps, 4);
    const potentialImpact =
      typeof parsed.potentialImpact === 'string' && parsed.potentialImpact.trim()
        ? parsed.potentialImpact.trim().slice(0, 260)
        : undefined;

    const hasAiInsights = Boolean(
      possibleCauses?.length || troubleshootingSteps?.length || potentialImpact
    );

    AssistantTelemetryService.recordOutcome({
      feature: 'VISION_ANALYSIS',
      model: aiResponse.model,
      latencyMs: Date.now() - overallStartedAt,
      usage: aiResponse.usage || null
    });

    return {
      reply,
      intent: 'VISION_ANALYSIS',
      outOfScope: false,
      noData: false,
      structured: {
        summary: reply,
        confirmedFacts: visibleFacts,
        ...(hasAiInsights
          ? {
              aiInsights: {
                possibleCauses,
                potentialImpact,
                troubleshootingSteps,
                disclaimer: VISION_DISCLAIMER
              }
            }
          : {})
      },
      model: aiResponse.model,
      cached: false,
      metrics: {
        dbLatencyMs: 0,
        llmLatencyMs: aiResponse.llmLatencyMs || 0,
        totalLatencyMs: Date.now() - overallStartedAt,
        tokenUsage: aiResponse.usage || null,
        groundedVerified: true
      },
      permissions: {
        canExecuteIncidentActions: permissions.canExecuteIncidentActions,
        role: permissions.roleName
      }
    };
  }

  /**
   * Main chat query entrypoint for App360 AI Copilot (persists conversation turns automatically).
   */
  async handleQuery({
    user,
    message = '',
    context = {},
    history = [],
    conversationId = null,
    imageId = null,
    imageAttachment = null
  }) {
    const overallStartedAt = Date.now();
    const userId = user?._id || user?.id;

    if (conversationId && userId && mongoose.connection.readyState === 1) {
      await AssistantConversationService.assertOwnedConversation({
        userId,
        conversationId
      });
    }

    let effectiveHistory = Array.isArray(history) ? history : [];
    if (effectiveHistory.length === 0 && conversationId && userId && mongoose.connection.readyState === 1) {
      effectiveHistory = await AssistantConversationService.getRecentHistoryForPrompt({
        userId,
        conversationId,
        limit: 6
      });
    }

    let imageReference = null;
    let imageDataUrl = null;
    if (imageId && userId) {
      const owned = await AssistantImageService.getOwnedImage({ userId, imageId });
      imageDataUrl = owned.dataUrl;
      imageReference = {
        imageId: owned.asset.imageId,
        fileName: owned.asset.fileName,
        mimeType: owned.asset.mimeType,
        sizeBytes: owned.asset.sizeBytes,
        url: `/assistant/images/${owned.asset.imageId}`
      };
    } else if (imageAttachment && userId) {
      const stored = await AssistantImageService.storeUploadedImage({
        userId,
        fileName: imageAttachment.fileName,
        mimeType: imageAttachment.mimeType,
        dataUrl: imageAttachment.dataUrl,
        conversationId: conversationId || null
      });
      imageReference = stored.imageReference;
      imageDataUrl = stored.dataUrl;
    }

    const result = await this._executeQueryPipeline({
      user,
      message,
      context,
      history: effectiveHistory,
      conversationId,
      imageDataUrl,
      imageReference,
      overallStartedAt
    });

    const userTextForHistory =
      String(message || '').trim() ||
      (imageReference ? `Analyze uploaded image (${imageReference.fileName})` : '');

    const persisted = await this.persistTurnIfDbReady({
      user,
      conversationId,
      userText: userTextForHistory,
      imageReference,
      result
    });

    return {
      ...result,
      ...persisted,
      ...(imageReference ? { userImageReference: imageReference } : {})
    };
  }

  async _executeQueryPipeline({
    user,
    message = '',
    context = {},
    history = [],
    conversationId = null,
    imageDataUrl = null,
    imageReference = null,
    overallStartedAt
  }) {
    const scope = AssistantScopeService.validateAndClassify(message, context, history, {
      hasImage: Boolean(imageDataUrl)
    });
    scope.rawMessage = message;

    // 1. Deterministic out-of-scope / prompt-injection rejection BEFORE Mistral call
    if (!scope.inScope) {
      AssistantTelemetryService.recordOutcome({
        feature: 'OUT_OF_SCOPE',
        deterministic: true,
        latencyMs: Date.now() - overallStartedAt
      });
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

    // 1a. App360 Vision Image Analysis (if user uploaded an image)
    if (scope.intent === 'VISION_ANALYSIS' && imageDataUrl) {
      return await this.handleVisionAnalysis({
        user,
        message,
        imageDataUrl,
        imageReference,
        context,
        history,
        overallStartedAt
      });
    }

    // 1b. Standalone conversational greeting or App360 capability help (no Mistral call, RBAC-aware)
    if (scope.intent === 'GREETING' || scope.intent === 'CAPABILITY_HELP') {
      const greetingRes = await this.buildGreetingOrHelpResponse({ user, scope });
      AssistantTelemetryService.recordOutcome({
        feature: scope.intent,
        deterministic: true,
        latencyMs: Date.now() - overallStartedAt
      });
      return greetingRes;
    }

    // 1c. Deterministic RBAC-checked page navigation (no Mistral call)
    if (scope.intent === 'NAVIGATION') {
      const navRes = await this.buildNavigationResponse({ user, scope });
      AssistantTelemetryService.recordOutcome({
        feature: 'NAVIGATION',
        deterministic: true,
        latencyMs: Date.now() - overallStartedAt
      });
      return navRes;
    }

    // 1d. Natural language Bug / Feature Reporting (extract -> clarify OR confirm -> API submit)
    if (
      scope.intent === 'REPORT_SUBMISSION' ||
      scope.intent === 'REPORT_CONFIRM_SUBMIT' ||
      scope.intent === 'REPORT_CANCEL'
    ) {
      const reportFlowRes = await this.handleReportConversationFlow({
        user,
        message,
        context,
        scope
      });
      AssistantTelemetryService.recordOutcome({
        feature: scope.intent,
        deterministic: true,
        latencyMs: Date.now() - overallStartedAt
      });
      return reportFlowRes;
    }

    // 1e. Look up user's own submitted feedback / bug reports (strictly excludes adminNotes)
    if (scope.intent === 'MY_REPORTS_LOOKUP') {
      const lookupRes = await this.handleMyReportsLookup({ user, scope });
      AssistantTelemetryService.recordOutcome({
        feature: 'MY_REPORTS_LOOKUP',
        deterministic: true,
        latencyMs: Date.now() - overallStartedAt
      });
      return lookupRes;
    }

    // 2. If user directly asks for a report in chat, delegate cleanly to report pipeline
    if (scope.intent === 'REPORT_GENERATION') {
      return await this.generateReport({
        user,
        reportType: scope.entities.reportType,
        siteId: scope.entities.siteId,
        deviceId: scope.entities.deviceId,
        context,
        chartType: scope.entities.chartType,
        conversationId,
        skipPersist: true
      });
    }

    // 3. Enforce RBAC + parameterized DB retrieval
    const data = await AssistantDataService.fetchAuthorizedContext({ user, scope });

    if (scope.intent === 'RESTRICTED_ADMIN' || !data.hasData) {
      AssistantTelemetryService.recordOutcome({
        feature: scope.intent,
        deterministic: true,
        latencyMs: Date.now() - overallStartedAt
      });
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

    // 4. Deterministic fast-path for pure quantitative / tabular queries (zero Mistral call, always fresh)
    if (scope.canBypassLlm) {
      const reply = this.buildDeterministicFallbackReply(data, scope);
      const result = this.assembleStructuredQueryResult({
        data,
        scope,
        parsed: { reply, groundedVerified: true },
        model: null,
        llmLatencyMs: 0,
        usage: null,
        requestStartedAt: overallStartedAt,
        llmBypassed: true,
        deduplicated: false
      });
      AssistantTelemetryService.recordOutcome({
        feature: scope.intent,
        deterministic: true,
        latencyMs: Date.now() - overallStartedAt
      });
      return result;
    }

    // 5. Cache check for analytical / summary queries (epoch + dataFingerprint scoped)
    const cacheKey = this.buildCacheKey({
      roleName: data.permissions.roleName,
      intent: scope.intent,
      message,
      context: scope.entities,
      dataFingerprint: data.dataFingerprint,
      history
    });
    const cachedResult = this.getFromCache(cacheKey);
    if (cachedResult) {
      AssistantTelemetryService.recordOutcome({
        feature: scope.intent,
        model: cachedResult.model || null,
        cacheHit: true,
        latencyMs: Date.now() - overallStartedAt
      });
      return {
        ...cachedResult,
        cached: true
      };
    }

    // 6. In-flight deduplication + compact context preparation + Mistral call + Grounding verification
    const { value: freshResult, deduplicated } = await AssistantCacheService.runDeduplicated(
      cacheKey,
      async () => {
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
          temperature,
          feature: scope.intent
        });

        const parsed = this.validateAndGroundAiResponse(aiResponse, data, scope);
        const built = this.assembleStructuredQueryResult({
          data,
          scope,
          parsed,
          model: aiResponse.model,
          llmLatencyMs: aiResponse.llmLatencyMs || 0,
          usage: aiResponse.usage || null,
          requestStartedAt,
          llmBypassed: false,
          deduplicated: false
        });

        this.setInCache(cacheKey, built);
        return built;
      }
    );

    AssistantTelemetryService.recordOutcome({
      feature: scope.intent,
      model: freshResult.model || null,
      cacheHit: false,
      deduplicated,
      latencyMs: Date.now() - overallStartedAt,
      usage: deduplicated ? null : freshResult.metrics?.tokenUsage || null
    });

    if (deduplicated) {
      return {
        ...freshResult,
        metrics: {
          ...freshResult.metrics,
          deduplicated: true
        }
      };
    }

    return freshResult;
  }

  assembleStructuredQueryResult({
    data,
    scope,
    parsed,
    model,
    llmLatencyMs,
    usage,
    requestStartedAt,
    llmBypassed = false,
    deduplicated = false
  }) {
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

    const adminBlocks = data.adminDataType
      ? this.buildAdminDataBlocks(data, scope)
      : { report: null, csvExport: null, chart: null };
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
    const showConfirmedFacts =
      !activeReport && !alertDetails && !incidentSummary && confirmedFacts.length > 0;

    return {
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
      model,
      cached: false,
      metrics: {
        dbLatencyMs: data.dbLatencyMs || 0,
        llmLatencyMs,
        totalLatencyMs: (data.dbLatencyMs || 0) + (Date.now() - requestStartedAt),
        tokenUsage: usage,
        groundedVerified: Boolean(parsed.groundedVerified),
        llmBypassed,
        deduplicated
      },
      permissions: {
        canExecuteIncidentActions: data.permissions.canExecuteIncidentActions,
        role: data.permissions.roleName
      }
    };
  }

  /**
   * Generates deterministic system metrics + Mistral executive analysis for all 6 report types.
   */
  async generateReport({
    user,
    reportType,
    siteId,
    deviceId,
    context = {},
    chartType = null,
    conversationId = null,
    skipPersist = false
  }) {
    const reportStartAt = Date.now();
    const userId = user?._id || user?.id;
    if (!skipPersist && conversationId && userId && mongoose.connection.readyState === 1) {
      await AssistantConversationService.assertOwnedConversation({
        userId,
        conversationId
      });
    }

    const dataset = await AssistantDataService.fetchReportDataset({
      user,
      reportType,
      siteId: siteId || context?.siteId,
      deviceId: deviceId || context?.deviceId
    });

    if (!dataset.hasData) {
      AssistantTelemetryService.recordOutcome({
        feature: `REPORT:${reportType}`,
        deterministic: true,
        latencyMs: Date.now() - reportStartAt
      });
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
      AssistantTelemetryService.recordOutcome({
        feature: `REPORT:${reportType}`,
        model: cachedReport.model || null,
        cacheHit: true,
        latencyMs: Date.now() - reportStartAt
      });
      return {
        ...cachedReport,
        cached: true
      };
    }

    const { value: builtReport, deduplicated } = await AssistantCacheService.runDeduplicated(
      cacheKey,
      async () => {
        const reportDraft = this.buildDeterministicReportTable(reportType, dataset);
        const { systemPrompt, maxTokens, temperature } =
          this.getPromptConfigForIntent('REPORT_GENERATION');

        const aiResponse = await MistralClientService.completeChat({
          systemPrompt,
          userPrompt: `REPORT_DATA:\n${JSON.stringify({
            title: reportDraft.title,
            scopeSummary: reportDraft.scopeSummary,
            summaryMetrics: reportDraft.summaryMetrics,
            rows: reportDraft.rows.slice(0, 10)
          })}`,
          jsonMode: true,
          maxTokens,
          temperature,
          feature: `REPORT:${reportType}`
        });

        const allowedIds = this.collectAllowedEntityIds(dataset);
        const parsed = aiResponse.parsedJson || {};

        const sanitizedSections = Array.isArray(parsed.sections)
          ? parsed.sections.map((sec) => ({
              heading: String(sec?.heading || 'Findings'),
              bullets: Array.isArray(sec?.bullets)
                ? sec.bullets
                    .filter((b) => typeof b === 'string' && b.trim())
                    .slice(0, 4)
                    .map((b) => this.sanitizeUngroundedEntityIds(b.trim(), allowedIds).text)
                : []
            }))
          : [];

        const reportBlock = {
          ...reportDraft,
          sections: sanitizedSections
        };

        const csvSlug = reportType.toLowerCase().replace(/_/g, '-');
        const csvExport = this.buildCsvFromTable(reportBlock.columns, reportBlock.rows, csvSlug);
        const chart = this.buildChartForReport(reportType, reportBlock, chartType);

        const rawSummary =
          typeof parsed.reply === 'string' && parsed.reply.trim()
            ? parsed.reply.trim()
            : `${reportDraft.title} generated from verified App360 data.`;
        const execSummary = this.sanitizeUngroundedEntityIds(rawSummary, allowedIds).text;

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
            groundedVerified: true,
            llmBypassed: false,
            deduplicated: false
          },
          permissions: {
            canExecuteIncidentActions: dataset.permissions.canExecuteIncidentActions,
            role: dataset.permissions.roleName
          }
        };

        this.setInCache(cacheKey, result);
        return result;
      }
    );

    AssistantTelemetryService.recordOutcome({
      feature: `REPORT:${reportType}`,
      model: builtReport.model || null,
      cacheHit: false,
      deduplicated,
      latencyMs: Date.now() - reportStartAt,
      usage: deduplicated ? null : builtReport.metrics?.tokenUsage || null
    });

    const finalReport = deduplicated
      ? {
          ...builtReport,
          metrics: {
            ...builtReport.metrics,
            deduplicated: true
          }
        }
      : builtReport;

    if (skipPersist) {
      return finalReport;
    }

    const persisted = await this.persistTurnIfDbReady({
      user,
      conversationId,
      userText: `Generate ${reportType.replace(/_/g, ' ')}${siteId ? ` for ${siteId}` : ''}`,
      imageReference: null,
      result: finalReport
    });

    return {
      ...finalReport,
      ...persisted
    };
  }

  buildDeterministicReportTable(reportType, dataset) {
    const generatedAt = new Date().toISOString();
    const baseExport = (slug) => ({
      exportable: true,
      suggestedFilename: `app360-${slug}-${generatedAt.slice(0, 10)}.pdf`,
      supportedFormats: ['CHAT_PREVIEW', 'CSV', 'PDF']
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

  /**
   * Infers affected App360 module from natural language description and optional active route.
   */
  inferReportModule(text, pathname = '') {
    const combined = `${text || ''}`.toLowerCase();
    if (/\b(dashboard|kpi|trend|chart|widget|notification|notifications)\b/.test(combined)) {
      return 'Dashboard';
    }
    if (/\b(topology|network\s+map|map|leaflet|marker|node\s+inspector)\b/.test(combined)) {
      return 'Network Topology';
    }
    if (/\b(live\s+alarms?|alarm\s+table|alarms?|alerts?)\b/.test(combined)) {
      return 'Live Alarms';
    }
    if (/\b(correlated|correlation|incidents?|events?)\b/.test(combined)) {
      return 'Correlated Incidents';
    }
    if (/\b(ingestion|api\s+sources?|adapter|polling|mock)\b/.test(combined)) {
      return 'Ingestion';
    }
    if (/\b(user\s+(directory|management|accounts?)|users?)\b/.test(combined)) {
      return 'User Management';
    }
    if (/\b(rbac|roles?|permissions?|matrix)\b/.test(combined)) {
      return 'RBAC';
    }
    if (/\b(copilot|ai\s+assistant|chatbot|mistral)\b/.test(combined)) {
      return 'AI Copilot';
    }
    if (/\b(settings?|theme|dark\s+mode|light\s+mode|feedback)\b/.test(combined)) {
      return 'Settings';
    }

    const p = String(pathname || '').toLowerCase();
    if (p.startsWith('/map')) return 'Network Topology';
    if (p.startsWith('/alarms')) return 'Live Alarms';
    if (p.startsWith('/events')) return 'Correlated Incidents';
    if (p.startsWith('/api-sources')) return 'Ingestion';
    if (p.startsWith('/dashboard/users')) return 'User Management';
    if (p.startsWith('/dashboard/roles') || p.startsWith('/dashboard/permissions')) return 'RBAC';
    if (p.startsWith('/dashboard')) return 'Dashboard';
    if (p.startsWith('/settings')) return 'Settings';
    return 'Other';
  }

  /**
   * Extracts clean title, type, description, module, and priority from natural language report prompt.
   */
  extractReportDraft(message, context = {}, scope = {}) {
    const raw = String(message || '').trim();
    const lower = raw.toLowerCase();

    const isSuggestion =
      scope.entities?.fallbackType === 'FEATURE_SUGGESTION' ||
      /\b(suggest|suggestion|improvement|feature(\s+request)?|enhancement)\b/i.test(lower);
    const reportType = isSuggestion ? 'FEATURE_SUGGESTION' : 'BUG';

    let priority = 'MEDIUM';
    const explicitPriority = raw.match(/\bpriority\s*[:=-]?\s*(low|medium|high|critical)\b/i);
    if (explicitPriority) {
      priority = explicitPriority[1].toUpperCase();
    } else if (/\b(critical|urgent|crash|crashing|down|outage|unusable)\b/i.test(lower)) {
      priority = 'CRITICAL';
    } else if (/\b(high|broken|fails|not\s+working|unable|cannot|error)\b/i.test(lower)) {
      priority = reportType === 'BUG' ? 'HIGH' : 'MEDIUM';
    } else if (/\b(low|minor|cosmetic|typo|nice\s+to\s+have)\b/i.test(lower)) {
      priority = 'LOW';
    }

    // Strip leading reporting command prefix to recover clean title/description
    let body = raw
      .replace(
        /^\s*(?:(?:please|can\s+you|could\s+you|would\s+you|help\s+me)\s+)?(?:(?:i(?:'d|\s+would)?\s+like\s+to|i\s+want\s+to|i\s+need\s+to|let'?s)\s+)?(?:report|submit|log|file|raise|create|send)\s+(?:me\s+)?(?:this\s+|a\s+|an\s+|the\s+)?(?:bug(?:\s+report)?|issue(?:\s+report)?|defect|glitch|feature\s+(?:suggestion|request)|suggestion|improvement|enhancement|feedback)\s*(?:about|regarding|for|that|:|-)?\s*/i,
        ''
      )
      .replace(
        /^\s*(?:(?:please|can\s+you|could\s+you)\s+)?(?:(?:i(?:'d|\s+would)?\s+like\s+to|i\s+want\s+to)\s+)?(?:suggest\s+(?:an?\s+)?(?:improvement|feature|enhancement|change)\s*(?:about|regarding|for|that|:|-)?\s*)/i,
        ''
      )
      .replace(/^\s*(?:bug\s+report|feature\s+(?:suggestion|request)|suggestion|feedback)\s*[:=-]?\s*/i, '')
      .replace(/\s*\bpriority\s*[:=-]?\s*(low|medium|high|critical)\b\.?/i, '')
      .trim();

    body = body.replace(/^["']|["']$/g, '').trim();

    const affectedModule = this.inferReportModule(body || raw, context?.pathname);
    const cleanedTitle = body
      .replace(/[.!?]+$/, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 140);

    return {
      reportType,
      title: cleanedTitle,
      description: body,
      affectedModule,
      priority,
      sourceRoute: context?.pathname || ''
    };
  }

  /**
   * Handles conversational Bug & Feature reporting without ever bypassing confirmation or inventing IDs.
   */
  async handleReportConversationFlow({ user, message, context = {}, scope = {} }) {
    const permissions = await AssistantDataService.resolveUserPermissions(user);

    // Admins do not submit user bug/feature reports; direct them to the management portal
    if (permissions.isAdmin) {
      const reply =
        'Administrators do not submit user bug or feature reports. You can review, filter, update statuses, and resolve submitted reports in Settings -> Feedback & Bug Reports (/settings).';
      return {
        reply,
        intent: 'REPORT_SUBMISSION',
        outOfScope: false,
        noData: false,
        structured: {
          summary: reply,
          confirmedFacts: [{ label: 'Account Role', value: permissions.roleName }],
          navigation: {
            path: '/settings',
            label: 'Feedback & Bug Reports',
            description: 'Open Admin Report Management in System Settings',
            autoNavigate: false
          }
        },
        model: null,
        cached: false
      };
    }

    if (scope.intent === 'REPORT_CANCEL') {
      const reply =
        'Report submission cancelled. No report was created. You can describe another bug or improvement anytime, or submit directly under Settings -> Feedback & Bug Reports.';
      return {
        reply,
        intent: 'REPORT_CANCEL',
        outOfScope: false,
        noData: false,
        structured: {
          summary: reply,
          confirmedFacts: []
        },
        model: null,
        cached: false
      };
    }

    // Confirmed via typed "Yes" / "Confirm" after summary -> invoke authenticated ReportService
    if (scope.intent === 'REPORT_CONFIRM_SUBMIT') {
      const draft = scope.entities?.draft || {};
      if (!draft.title || draft.title.length < 3 || !draft.description || draft.description.length < 10) {
        const clarifyReply =
          'Could you describe the bug or improvement you want to report? Please include what happened and which App360 module is affected.';
        return {
          reply: clarifyReply,
          intent: 'REPORT_SUBMISSION',
          outOfScope: false,
          noData: false,
          structured: {
            summary: clarifyReply,
            confirmedFacts: []
          },
          model: null,
          cached: false
        };
      }

      const createdReport = await ReportService.createReport({
        user,
        payload: {
          reportType: draft.reportType || 'BUG',
          title: draft.title,
          description: draft.description,
          affectedModule: draft.affectedModule || 'Other',
          priority: draft.priority || 'MEDIUM',
          sourceRoute: context?.pathname || '',
          sourceChannel: 'AI_COPILOT'
        }
      });

      const typeLabel =
        createdReport.reportType === 'FEATURE_SUGGESTION'
          ? 'feature suggestion'
          : 'bug report';
      const reply = `Your ${typeLabel} has been submitted successfully. Report ID: ${createdReport.reportId}.`;

      return {
        reply,
        intent: 'REPORT_CONFIRM_SUBMIT',
        outOfScope: false,
        noData: false,
        structured: {
          summary: reply,
          confirmedFacts: [
            { label: 'Report ID', value: createdReport.reportId },
            {
              label: 'Type',
              value: createdReport.reportType === 'FEATURE_SUGGESTION' ? 'Feature Suggestion' : 'Bug'
            },
            { label: 'Module', value: createdReport.affectedModule },
            { label: 'Priority', value: createdReport.priority },
            { label: 'Status', value: createdReport.status }
          ],
          navigation: {
            path: '/settings',
            label: 'Track in Settings',
            description: `View ${createdReport.reportId} under My Submitted Reports`,
            autoNavigate: false
          }
        },
        model: null,
        cached: false
      };
    }

    // Step 1: Extract fields from natural language and check if essential details are missing
    const draft = this.extractReportDraft(message, context, scope);

    if (!draft.description || draft.description.length < 10 || draft.title.length < 3) {
      const typeWord =
        draft.reportType === 'FEATURE_SUGGESTION' ? 'feature suggestion' : 'bug report';
      const clarifyReply = `Could you describe the bug or improvement you want to report? Please share a brief description of the ${typeWord} and which App360 module is affected.`;
      return {
        reply: clarifyReply,
        intent: 'REPORT_SUBMISSION',
        outOfScope: false,
        noData: false,
        structured: {
          summary: clarifyReply,
          confirmedFacts: [],
          suggestedActions: [
            'Report this bug: Dashboard notifications are not working.',
            'Submit a suggestion: Add an export button to the alarm table.'
          ]
        },
        model: null,
        cached: false
      };
    }

    const humanType =
      draft.reportType === 'FEATURE_SUGGESTION' ? 'Feature Suggestion' : 'Bug';
    const introWord =
      draft.reportType === 'FEATURE_SUGGESTION'
        ? 'submit a feature suggestion'
        : 'report a bug';

    const confirmReply = [
      `I understood that you want to ${introWord}.`,
      '',
      `Title: ${draft.title}`,
      `Type: ${humanType}`,
      `Module: ${draft.affectedModule}`,
      `Priority: ${draft.priority}`,
      `Description: ${draft.description}`,
      '',
      'Would you like me to submit this report?'
    ].join('\n');

    return {
      reply: confirmReply,
      intent: 'REPORT_SUBMISSION',
      outOfScope: false,
      noData: false,
      structured: {
        summary: confirmReply,
        confirmedFacts: [],
        proposedReport: {
          proposalId: `rpt-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          reportType: draft.reportType,
          title: draft.title,
          description: draft.description,
          affectedModule: draft.affectedModule,
          priority: draft.priority,
          sourceRoute: draft.sourceRoute,
          status: 'PENDING'
        }
      },
      model: null,
      cached: false
    };
  }

  /**
   * Lets authenticated users query their own submitted reports via AI Copilot
   * (or lets Admin look up summary counts). Strictly omits adminNotes for non-Admins.
   */
  async handleMyReportsLookup({ user, scope = {} }) {
    const permissions = await AssistantDataService.resolveUserPermissions(user);
    const requestedId = scope.entities?.reportId;

    if (requestedId) {
      try {
        const report = await ReportService.getReportDetails({
          user,
          reportId: requestedId
        });
        const facts = [
          { label: 'Report ID', value: report.reportId },
          {
            label: 'Type',
            value: report.reportType === 'FEATURE_SUGGESTION' ? 'Feature Suggestion' : 'Bug'
          },
          { label: 'Module', value: report.affectedModule },
          { label: 'Priority', value: report.priority },
          { label: 'Status', value: report.status }
        ];
        if (report.resolutionNotes) {
          facts.push({ label: 'Resolution Notes', value: report.resolutionNotes });
        }
        const reply = `Report ${report.reportId} ("${report.title}") is currently ${report.status}.${report.resolutionNotes ? ` Resolution notes: ${report.resolutionNotes}` : ''}`;
        return {
          reply,
          intent: 'MY_REPORTS_LOOKUP',
          outOfScope: false,
          noData: false,
          structured: {
            summary: reply,
            confirmedFacts: facts,
            navigation: {
              path: '/settings',
              label: 'Open Feedback & Bug Reports',
              description: 'View full status timeline in Settings',
              autoNavigate: false
            }
          },
          model: null,
          cached: false
        };
      } catch (err) {
        if (err.statusCode === 403 || err.statusCode === 404) {
          return {
            reply:
              err.statusCode === 403
                ? err.message
                : NO_RELEVANT_DATA_MESSAGE,
            intent: err.statusCode === 403 ? 'RESTRICTED_ADMIN' : 'NO_DATA',
            outOfScope: false,
            noData: err.statusCode === 404,
            structured: null,
            model: null,
            cached: false
          };
        }
        throw err;
      }
    }

    if (permissions.isAdmin) {
      const adminList = await ReportService.adminListReports({ query: { limit: 10 } });
      if (!adminList.total) {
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
      const s = adminList.summary;
      const reply = `There are ${s.all} submitted feedback reports (${s.bugs} bugs, ${s.suggestions} suggestions): ${s.pendingReview} pending review, ${s.inProgress} in progress, ${s.resolved} resolved, ${s.rejected} rejected.`;
      return {
        reply,
        intent: 'MY_REPORTS_LOOKUP',
        outOfScope: false,
        noData: false,
        structured: {
          summary: reply,
          confirmedFacts: [
            { label: 'All Reports', value: String(s.all) },
            { label: 'Pending Review', value: String(s.pendingReview) },
            { label: 'In Progress', value: String(s.inProgress) },
            { label: 'Resolved', value: String(s.resolved) }
          ],
          navigation: {
            path: '/settings',
            label: 'Manage Reports',
            description: 'Open Admin Feedback & Bug Reports in Settings',
            autoNavigate: false
          }
        },
        model: null,
        cached: false
      };
    }

    const myReports = await ReportService.listMyReports({ user, query: { limit: 10 } });
    if (!myReports.total) {
      return {
        reply: 'You have not submitted any bug reports or feature suggestions yet.',
        intent: 'MY_REPORTS_LOOKUP',
        outOfScope: false,
        noData: false,
        structured: {
          summary: 'You have not submitted any bug reports or feature suggestions yet.',
          confirmedFacts: [],
          navigation: {
            path: '/settings',
            label: 'Submit in Settings',
            description: 'Open Feedback & Bug Reports under System Settings',
            autoNavigate: false
          }
        },
        model: null,
        cached: false
      };
    }

    const latest = myReports.reports[0];
    const reply = `You have ${myReports.total} submitted report(s). Latest: ${latest.reportId} ("${latest.title}") — ${latest.status}.`;
    return {
      reply,
      intent: 'MY_REPORTS_LOOKUP',
      outOfScope: false,
      noData: false,
      structured: {
        summary: reply,
        confirmedFacts: myReports.reports.slice(0, 4).map((r) => ({
          label: `${r.reportId} (${r.affectedModule})`,
          value: r.status
        })),
        navigation: {
          path: '/settings',
          label: 'View My Reports',
          description: 'Track full details under Settings -> Feedback & Bug Reports',
          autoNavigate: false
        }
      },
      model: null,
      cached: false
    };
  }
}

module.exports = new AssistantService();
