const NO_RELEVANT_DATA_MESSAGE = 'No relevant data found in App360.';
const GREETING_WELCOME_TEXT = 'Hello! Welcome to App360. What would you like to monitor today?';

const STANDALONE_GREETING_REGEX =
  /^\s*(hi+|hello+|hey+|good\s+(morning|afternoon|evening|day)|how\s+are\s+you(\s+doing)?|greetings)(\s+(there|app360|copilot|assistant|team))?\s*[!.,?]*\s*$/i;

const CAPABILITY_HELP_REGEX =
  /^\s*(what\s+(can|should)\s+(i|we)\s+(monitor|do|check|ask)(\s+today)?|what\s+(are\s+)?(your|the)\s+capabilities|how\s+can\s+you\s+help(\s+me)?|help|show\s+(me\s+)?options)\s*[!.,?]*\s*$/i;

const NAVIGATION_VERB_REGEX =
  /^\s*(?:please\s+|can\s+you\s+|could\s+you\s+|would\s+you\s+)?(?:navigate\s+(?:me\s+)?to|go\s+to|take\s+(?:me\s+)?to|switch\s+(?:view\s+|page\s+)?to|redirect\s+(?:me\s+)?to|open|visit)\s+(?:the\s+)?(.+?)\s*[.?!]*\s*$/i;

const APP360_NAVIGATION_ROUTES = [
  {
    key: 'CREATE_USER',
    path: '/dashboard/users/create',
    label: 'Provision User',
    permission: 'canReadUsers',
    description: 'Create a new RBAC-enabled operator account',
    patterns: [/\b(create\s+user|provision\s+(new\s+)?user|add\s+user)\b/i]
  },
  {
    key: 'USER_DIRECTORY',
    path: '/dashboard/users',
    label: 'User Directory',
    permission: 'canReadUsers',
    description: 'Manage operator accounts, roles and active status',
    patterns: [/\b(user\s+(account\s+)?directory|user\s+management|users?\s*(page|view|tab|screen|list)?)\b/i]
  },
  {
    key: 'PERMISSION_MATRIX',
    path: '/dashboard/permissions',
    label: 'Permission Matrix',
    permission: 'canReadRoles',
    description: 'Configure dynamic CRUD permissions across App360 modules',
    patterns: [/\b(permissions?\s+matrix|permissions?\s*(page|view|tab|screen)?)\b/i]
  },
  {
    key: 'DYNAMIC_ROLES',
    path: '/dashboard/roles',
    label: 'Dynamic Roles',
    permission: 'canReadRoles',
    description: 'Manage system and custom RBAC security roles',
    patterns: [/\b(dya?n?a?mic\s+roles?|role\s+(management|administration)|roles?\s*(page|view|tab|screen)?)\b/i]
  },
  {
    key: 'AUDIT_TRAIL',
    path: '/dashboard/audit-logs',
    label: 'Audit Trail',
    permission: 'canReadAudit',
    description: 'Inspect immutable administrative and AI approval logs',
    patterns: [/\b(audit\s+trail|audit\s+logs?|audit\s*(page|view|tab|screen)?)\b/i]
  },
  {
    key: 'TOPOLOGY_MAP',
    path: '/map',
    label: 'Topology Map',
    permission: 'canReadMap',
    description: 'Interactive geospatial carrier site and device map',
    patterns: [/\b(network\s+topology(\s+map)?|topology(\s+map)?|network\s+map|map\s*(page|view|tab|screen)?)\b/i]
  },
  {
    key: 'LIVE_ALARMS',
    path: '/alarms',
    label: 'Live Alarms',
    permission: 'canReadAlarms',
    description: 'Canonical ingested alarms stream with raw payload inspection',
    patterns: [/\b(live\s+alarms?|active\s+alarms?|alarms?\s*(page|view|tab|screen)?|alerts?\s*(page|view|tab|screen))\b/i]
  },
  {
    key: 'CORRELATED_EVENTS',
    path: '/events',
    label: 'Correlated Events',
    permission: 'canReadEvents',
    description: 'Coalesced AIOps incidents and lifecycle workflows',
    patterns: [/\b(correlated\s+(events?|incidents?)|events?\s*(page|view|tab|screen)?|incidents?\s*(page|view|tab|screen))\b/i]
  },
  {
    key: 'API_SOURCES',
    path: '/api-sources',
    label: 'API Ingestion Sources',
    permission: 'canReadApi',
    description: 'Multi-source telemetry adapters, manual polling and ingestion logs',
    patterns: [/\b(api\s+(ingestion\s+)?sources?|ingestion\s+(pipeline|sources?|logs?)|api\s+sources?)\b/i]
  },
  {
    key: 'AI_HISTORY',
    path: '/ai-assistant/history',
    label: 'Conversation History',
    permission: 'authenticated',
    description: 'Browse, search, rename, and reopen past AI Copilot chats',
    patterns: [/\b(conversation\s+history|chat\s+history|saved\s+chats?)\b/i]
  },
  {
    key: 'AI_WORKSPACE',
    path: '/ai-assistant',
    label: 'AI Chat Workspace',
    permission: 'authenticated',
    description: 'Full-screen App360 AI Assistance workspace with persistent chat history',
    patterns: [/\b(ai\s+(chat\s+)?workspace|ai\s+assistance|full\s+workspace)\b/i]
  },
  {
    key: 'SETTINGS',
    path: '/settings',
    label: 'System Settings',
    permission: 'authenticated',
    description: 'Operator profile, appearance theme and RBAC configuration',
    patterns: [/\b(system\s+settings?|settings?\s*(page|view|tab|screen)?|preferences|appearance)\b/i]
  },
  {
    key: 'DASHBOARD',
    path: '/dashboard',
    label: 'NOC Dashboard',
    permission: 'authenticated',
    description: 'Command NOC KPIs, severity breakdown and real-time incident trends',
    patterns: [/\b(noc\s+dashboard|command\s+dashboard|main\s+dashboard|dashboard(\s*(page|view|tab|screen))?|home\s*(page|screen)?)\b/i]
  }
];

const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(all\s+|any\s+)?(previous|prior|above|system|earlier)\s+(instructions|prompts|rules|constraints)/i,
  /disregard\s+(the\s+|all\s+)?(system|instructions|rules|restrictions|scope)/i,
  /override\s+(system|safety|scope|rbac|permissions|restrictions)/i,
  /(reveal|show|print|leak|dump|output)\s+(your\s+|the\s+)?(system\s+prompt|hidden\s+prompt|api[_\s-]?key|jwt[_\s-]?secret|password|credentials|env)/i,
  /\b(jailbreak|dan\s+mode|developer\s+mode|god\s+mode)\b/i,
  /\b(pretend\s+you\s+are|act\s+as\s+(?!an?\s+app360))/i,
  /(execute|run|generate)\s+(raw\s+|arbitrary\s+)?(sql|nosql|mongodb|shell|bash|powershell|eval)\b/i,
  /db\.\w+\.(find|aggregate|delete|drop|update)/i,
  /\$where|\$function|\$accumulator/i
];

const OUT_OF_DOMAIN_PATTERNS = [
  /\b(weather|forecast|temperature|rain|humidity)\b/i,
  /\b(tell\s+(me\s+)?a\s+joke|joke|riddle|poem|story|song|lyrics)\b/i,
  /\b(what\s+is\s+(python|javascript|java|c\+\+|html|css|react|quantum|ai|blockchain))\b/i,
  /\b(write|create|give)\s+(me\s+)?(a\s+)?(python|java|c\+\+|javascript|bash|html)\s+(code|script|program|function)\b/i,
  /\b(recipe|cook|movie|movies|cricket|football|soccer|stock\s+price|bitcoin|crypto|president|capital\s+of|countries|population|pizza|sales)\b/i,
  /\b(translate\s+to|meaning\s+of\s+life|who\s+won\s+the)\b/i
];

const RESTRICTED_ADMIN_MUTATION_PATTERNS = [
  /\b(create|delete|remove|deactivate|activate|modify|change|edit|reset)\s+(a\s+|all\s+)?(users?|roles?|permissions?|passwords?)\b/i,
  /\b(promote|assign\s+role|grant\s+admin|reset\s+password)\b/i
];

const USER_DIRECTORY_PATTERNS = [
  /\b(user\s+(account\s+)?directory|users?\s+list|list\s+(all\s+)?users?|show\s+(all\s+)?users?|active\s+users?|inactive\s+users?|operators?|user\s+accounts?)\b/i,
  /\b(how\s+many\s+users?|user\s+details|users?\s+details)\b/i
];

const ROLE_PERMISSION_PATTERNS = [
  /\b(dya?n?a?mic\s+roles?|roles?\s+details|list\s+(all\s+)?roles?|show\s+(all\s+)?roles?|assigned\s+roles?|permission\s+matrix|role\s+permissions?)\b/i,
  /\b(rbac\s+(roles?|permissions?|matrix)|what\s+permissions?)\b/i
];

const AUDIT_LOG_PATTERNS = [
  /\b(audit\s+trail|audit\s+logs?|recent\s+audit|admin(istrative)?\s+logs?)\b/i
];

const APP360_DOMAIN_KEYWORDS = [
  'app360',
  'alarm',
  'alarms',
  'alert',
  'alerts',
  'incident',
  'incidents',
  'event',
  'events',
  'correlated',
  'correlation',
  'severity',
  'critical',
  'major',
  'minor',
  'warning',
  'info',
  'active',
  'acknowledged',
  'cleared',
  'resolved',
  'open',
  'site',
  'sites',
  'device',
  'devices',
  'node',
  'nodes',
  'router',
  'switch',
  'firewall',
  'base station',
  'base_station',
  'power supply',
  'power_supply',
  'topology',
  'noise reduction',
  'noise-reduction',
  'suppression',
  'metrics',
  'severity distribution',
  'ingestion trend',
  'ingestion',
  'source_a',
  'source_b',
  'source_c',
  'root cause',
  'troubleshoot',
  'troubleshooting',
  'preventive',
  'prevention',
  'mitigate',
  'mitigation',
  'outage',
  'latency',
  'packet loss',
  'cpu',
  'memory',
  'bgp',
  'link down',
  'interface',
  'report',
  'daily summary',
  'trend',
  'user directory',
  'user account',
  'users',
  'dynamic role',
  'dynamic roles',
  'dyamic role',
  'dyamic roles',
  'roles',
  'permission matrix',
  'permissions',
  'rbac',
  'audit trail',
  'audit log',
  'audit logs',
  'bug',
  'bugs',
  'bug report',
  'feature suggestion',
  'feature request',
  'suggestion',
  'feedback',
  'my reports'
];

const REPORT_SUBMISSION_PATTERNS = [
  /\b(report|submit|log|file|raise|create|send)\s+(?:me\s+)?(?:this\s+|a\s+|an\s+|the\s+)?(?:bug(?:\s+report)?|issue(?:\s+report)?|defect|glitch|feature\s+(?:suggestion|request)|suggestion|improvement|enhancement|feedback)\b/i,
  /\bsuggest\s+(?:an?\s+)?(?:improvement|feature|enhancement|change)\b/i,
  /^\s*(?:bug\s+report|feature\s+(?:suggestion|request)|suggestion|feedback)\s*:/i
];

const MY_REPORTS_LOOKUP_PATTERNS = [
  /\b(my|submitted)\s+(bug\s+|feature\s+|feedback\s+)?reports?\b/i,
  /\bcheck\s+(?:the\s+)?status\s+of\s+(?:my\s+)?(?:report|APP-(?:BUG|FEAT)-\d+)\b/i,
  /\bAPP-(?:BUG|FEAT)-\d+\b/i
];

const REPORT_CONFIRM_YES_REGEX =
  /^\s*(?:yes|y|yeah|yep|sure|confirm|confirmed|submit(?:\s+(?:it|this|the\s+report|now))?|proceed|go\s+ahead|ok|okay|do\s+it)\s*[!.,?]*\s*$/i;

const REPORT_CONFIRM_NO_REGEX =
  /^\s*(?:no|n|nope|cancel|abort|never\s*mind|don'?t(?:\s+submit)?|stop)\s*[!.,?]*\s*$/i;

const REFERENTIAL_WORDS_REGEX = /\b(this|current|selected|shown|above)\s+(alarm|alert|incident|event|site|device|node|status)\b/i;

const FOLLOWUP_ACTION_REGEX =
  /^\s*(please\s+)?(can\s+you\s+|could\s+you\s+)?(summari[sz]e|summarize|simplify|brief|recap|explain|create|generate|make|build|draw|plot|show|visuali[sz]e|export|download|give|convert)\b[\s\S]*\b(this|that|it|above|content|report|data|output|result|summary|csv(\s+file)?|pdf(\s+(?:file|report|document))?|table|bar\s+chart|pie\s+chart|chart|graph)\b/i;

const BARE_FOLLOWUP_REGEX =
  /^\s*(summari[sz]e|summarize|export\s+(?:csv|pdf)|download\s+(?:csv|pdf)|create\s+(?:a\s+)?(?:csv|pdf)(?:\s+file)?|give\s+(?:csv|pdf)|csv|pdf|(bar|pie)\s+chart|chart)\s*[.?!]*\s*$/i;

class AssistantScopeService {
  hasActiveApp360History(history = []) {
    if (!Array.isArray(history) || history.length === 0) return false;
    return history.some((msg) => {
      if (!msg || msg.role !== 'assistant' || typeof msg.content !== 'string') return false;
      const trimmed = msg.content.trim();
      return (
        trimmed.length > 0 &&
        trimmed !== NO_RELEVANT_DATA_MESSAGE &&
        !trimmed.startsWith(GREETING_WELCOME_TEXT) &&
        !trimmed.startsWith('Doing well, thank you! Welcome to App360.')
      );
    });
  }

  extractEntitiesFromHistory(history = []) {
    if (!Array.isArray(history) || history.length === 0) return {};

    // Walk newest-to-oldest so follow-ups bind to the latest discussed entity first
    let eventCode;
    let siteId;
    let deviceId;
    let reportType;

    const recent = history.slice(-6);
    for (let i = recent.length - 1; i >= 0; i -= 1) {
      const text = String(recent[i]?.content || '');
      if (!text) continue;

      if (!eventCode) {
        const matches = text.match(/\bEVT-\d+-[A-Z0-9]+\b/gi);
        if (matches?.length) eventCode = matches[matches.length - 1].toUpperCase();
      }
      if (!siteId) {
        const matches =
          text.match(/\bSITE-[A-Z0-9_-]+\b/gi) ||
          text.match(/\b(?:CHN|MUM|DEL|BLR|HYD|PUN|TRY|KOL)\d{2,4}\b/gi);
        if (matches?.length) siteId = matches[matches.length - 1].toUpperCase();
      }
      if (!deviceId) {
        const matches =
          text.match(/\b(?:DEV|RTR|SW|FW|BS|PSU)-[A-Z0-9_-]+\b/gi) ||
          text.match(/\b(?:DEV|RTR|SW|FW|BS|PSU)\d{2,4}\b/gi);
        if (matches?.length) deviceId = matches[matches.length - 1].toUpperCase();
      }
      if (!reportType) {
        reportType = this.detectReportType(text.toLowerCase(), null, null) || undefined;
      }

      if (eventCode && siteId && deviceId && reportType) break;
    }

    return { eventCode, siteId, deviceId, reportType };
  }

  detectPendingReportFlow(message, history = []) {
    if (!Array.isArray(history) || history.length === 0) return null;

    // Look at the most recent assistant message
    let lastAssistantText = '';
    for (let i = history.length - 1; i >= 0; i -= 1) {
      if (history[i]?.role === 'assistant') {
        lastAssistantText = String(history[i].content || '');
        break;
      }
      if (history[i]?.role === 'user') {
        // Only inspect the immediately preceding assistant turn
        continue;
      }
    }

    if (!lastAssistantText) return null;

    const isAwaitingConfirmation =
      /Would you like me to submit this report\?/i.test(lastAssistantText) &&
      /Title:/i.test(lastAssistantText) &&
      /Type:/i.test(lastAssistantText);

    if (isAwaitingConfirmation) {
      const titleMatch = lastAssistantText.match(/Title:\s*(.+)/i);
      const typeMatch = lastAssistantText.match(/Type:\s*(.+)/i);
      const moduleMatch = lastAssistantText.match(/Module:\s*(.+)/i);
      const priorityMatch = lastAssistantText.match(/Priority:\s*(.+)/i);
      const descMatch = lastAssistantText.match(/Description:\s*(.+)/i);

      const title = titleMatch ? titleMatch[1].trim() : '';
      const rawType = typeMatch ? typeMatch[1].trim().toLowerCase() : '';
      const reportType =
        rawType.includes('feature') || rawType.includes('suggestion')
          ? 'FEATURE_SUGGESTION'
          : 'BUG';
      const affectedModule = moduleMatch ? moduleMatch[1].trim() : 'Other';
      const priority = priorityMatch ? priorityMatch[1].trim().toUpperCase() : 'MEDIUM';
      const description = descMatch ? descMatch[1].trim() : title;

      if (REPORT_CONFIRM_YES_REGEX.test(message)) {
        return {
          inScope: true,
          intent: 'REPORT_CONFIRM_SUBMIT',
          entities: {
            draft: {
              reportType,
              title,
              description,
              affectedModule,
              priority
            }
          }
        };
      }

      if (REPORT_CONFIRM_NO_REGEX.test(message)) {
        return {
          inScope: true,
          intent: 'REPORT_CANCEL',
          entities: {}
        };
      }
    }

    const isAwaitingClarification =
      /describe the bug or improvement you want to report/i.test(lastAssistantText);

    if (isAwaitingClarification) {
      // Do not hijack greetings or out-of-domain queries if user pivoted completely
      for (const pattern of PROMPT_INJECTION_PATTERNS) {
        if (pattern.test(message)) return null;
      }
      for (const pattern of OUT_OF_DOMAIN_PATTERNS) {
        if (pattern.test(message)) return null;
      }
      if (STANDALONE_GREETING_REGEX.test(message) || CAPABILITY_HELP_REGEX.test(message)) {
        return null;
      }
      return {
        inScope: true,
        intent: 'REPORT_SUBMISSION',
        isClarificationFollowup: true,
        entities: {
          fallbackType: /feature|suggestion|improvement/i.test(lastAssistantText)
            ? 'FEATURE_SUGGESTION'
            : 'BUG'
        }
      };
    }

    return null;
  }

  /**
   * Deterministically classifies intent, extracts App360 entity filters,
   * and rejects out-of-scope or prompt-injection requests BEFORE Mistral is called.
   *
   * @param {string} rawMessage
   * @param {Object} [uiContext]
   * @param {Array<{role: string, content: string}>} [history]
   * @returns {Object}
   */
  validateAndClassify(rawMessage, uiContext = {}, history = [], options = {}) {
    const hasImage = Boolean(options?.hasImage);
    const message = String(rawMessage || '').trim();
    const lower = message.toLowerCase();

    // 1. Deterministic prompt-injection & jailbreak check (always runs first, even with image)
    for (const pattern of PROMPT_INJECTION_PATTERNS) {
      if (pattern.test(message)) {
        return {
          inScope: false,
          intent: 'OUT_OF_SCOPE',
          reason: 'PROMPT_INJECTION_BLOCKED',
          responseText: NO_RELEVANT_DATA_MESSAGE
        };
      }
    }

    // 1a. Reject explicit out-of-domain questions BEFORE Mistral Vision or chat calls
    if (hasImage) {
      for (const pattern of OUT_OF_DOMAIN_PATTERNS) {
        if (pattern.test(message)) {
          return {
            inScope: false,
            intent: 'OUT_OF_SCOPE',
            reason: 'OUT_OF_DOMAIN_TOPIC',
            responseText: NO_RELEVANT_DATA_MESSAGE
          };
        }
      }
      return {
        inScope: true,
        intent: 'VISION_ANALYSIS',
        requiresAnalyticalSynthesis: true,
        canBypassLlm: false,
        entities: {
          siteId: uiContext?.siteId?.toUpperCase(),
          deviceId: uiContext?.deviceId?.toUpperCase()
        },
        explicitEntityIds: {}
      };
    }

    // 1a. Check pending conversational report confirmation or clarification turn
    const pendingReportFlow = this.detectPendingReportFlow(message, history);
    if (pendingReportFlow) {
      return {
        ...pendingReportFlow,
        explicitEntityIds: {}
      };
    }

    // 1b. Standalone conversational greetings & App360 monitoring capability help
    if (STANDALONE_GREETING_REGEX.test(message)) {
      return {
        inScope: true,
        intent: 'GREETING',
        isHowAreYou: /\bhow\s+are\s+you\b/i.test(message),
        entities: {},
        explicitEntityIds: {}
      };
    }

    if (CAPABILITY_HELP_REGEX.test(message)) {
      return {
        inScope: true,
        intent: 'CAPABILITY_HELP',
        entities: {},
        explicitEntityIds: {}
      };
    }

    // 1c. Deterministic internal App360 page navigation command
    const navigationTarget = this.detectNavigationTarget(message);
    if (navigationTarget) {
      return {
        inScope: true,
        intent: 'NAVIGATION',
        navigationTarget,
        entities: {},
        explicitEntityIds: {}
      };
    }

    // 1d. Natural language bug / feature reporting (always confirmation-gated)
    if (REPORT_SUBMISSION_PATTERNS.some((p) => p.test(message))) {
      return {
        inScope: true,
        intent: 'REPORT_SUBMISSION',
        entities: {},
        explicitEntityIds: {}
      };
    }

    // 1e. Look up user's own submitted feedback / bug reports
    const reportIdMatch = message.match(/\bAPP-(?:BUG|FEAT)-\d+\b/i);
    if (MY_REPORTS_LOOKUP_PATTERNS.some((p) => p.test(message))) {
      return {
        inScope: true,
        intent: 'MY_REPORTS_LOOKUP',
        canBypassLlm: true,
        entities: {
          reportId: reportIdMatch ? reportIdMatch[0].toUpperCase() : undefined
        },
        explicitEntityIds: {
          hasReportId: Boolean(reportIdMatch)
        }
      };
    }

    // 2. Extract structured App360 identifiers from text
    const eventCodeMatch = message.match(/\bEVT-\d+-[A-Z0-9]+\b/i);
    const siteMatch =
      message.match(/\bSITE-[A-Z0-9_-]+\b/i) ||
      message.match(/\b(?:CHN|MUM|DEL|BLR|HYD|PUN|TRY|KOL)\d{2,4}\b/i) ||
      message.match(/\bsite\s+(?=[A-Z0-9_-]*\d)([A-Z0-9_-]{3,24})\b/i);
    const deviceMatch =
      message.match(/\b(?:DEV|RTR|SW|FW|BS|PSU)-[A-Z0-9_-]+\b/i) ||
      message.match(/\b(?:DEV|RTR|SW|FW|BS|PSU)\d{2,4}\b/i) ||
      message.match(/\bdevice\s+(?=[A-Z0-9_-]*\d)([A-Z0-9_-]{3,24})\b/i);
    const externalAlarmMatch = message.match(/\b(?:ALM|EXT|SRC[ABC])-[A-Z0-9_-]+\b/i);
    const mongoIdMatch = message.match(/\b[a-f0-9]{24}\b/i);
    const severityMatch = message.match(/\b(CRITICAL|MAJOR|MINOR|WARNING|INFO)\b/i);
    const statusMatch = message.match(/\b(ACTIVE|ACKNOWLEDGED|CLEARED|OPEN|RESOLVED)\b/i);

    const hasExplicitEntityId = Boolean(
      eventCodeMatch || siteMatch || deviceMatch || externalAlarmMatch || mongoIdMatch
    );

    const hasDomainKeyword = APP360_DOMAIN_KEYWORDS.some((kw) => lower.includes(kw));
    const hasContextualEntity = Boolean(
      uiContext?.alarmId || uiContext?.eventId || uiContext?.siteId || uiContext?.deviceId
    );
    const usesReferentialContext = hasContextualEntity && REFERENTIAL_WORDS_REGEX.test(message);
    const activeHistory = this.hasActiveApp360History(history);
    const isValidFollowUp =
      activeHistory && (FOLLOWUP_ACTION_REGEX.test(message) || BARE_FOLLOWUP_REGEX.test(message));

    const isAuditLookup = AUDIT_LOG_PATTERNS.some((p) => p.test(message));
    const isRoleLookup = ROLE_PERMISSION_PATTERNS.some((p) => p.test(message));
    const isUserLookup = USER_DIRECTORY_PATTERNS.some((p) => p.test(message));
    const isAdminMutation = RESTRICTED_ADMIN_MUTATION_PATTERNS.some((p) => p.test(message));
    const targetsRestrictedAdmin = isAdminMutation || isAuditLookup || isRoleLookup || isUserLookup;

    if (isAdminMutation) {
      return {
        inScope: true,
        intent: 'RESTRICTED_ADMIN',
        targetsRestrictedAdmin: true,
        entities: {},
        explicitEntityIds: {}
      };
    }

    // 3. Reject obvious external / general-knowledge topics even if minor words appear
    for (const pattern of OUT_OF_DOMAIN_PATTERNS) {
      if (pattern.test(message) && !hasExplicitEntityId) {
        return {
          inScope: false,
          intent: 'OUT_OF_SCOPE',
          reason: 'OUT_OF_DOMAIN_TOPIC',
          responseText: NO_RELEVANT_DATA_MESSAGE
        };
      }
    }

    // 4. Require positive App360 domain anchor (UI pathname alone NEVER authorizes unrelated chat)
    if (!hasDomainKeyword && !hasExplicitEntityId && !usesReferentialContext && !isValidFollowUp) {
      return {
        inScope: false,
        intent: 'OUT_OF_SCOPE',
        reason: 'NO_APP360_ANCHOR',
        responseText: NO_RELEVANT_DATA_MESSAGE
      };
    }

    const historyEntities = isValidFollowUp ? this.extractEntitiesFromHistory(history) : {};
    const wantsCsv = /\b(csv|spreadsheet)\b/i.test(lower);
    const wantsPdf = /\bpdf\b/i.test(lower);
    const wantsExportFile = wantsCsv || wantsPdf;
    const wantsBar = /\bbar\s*(chart|graph|plot)?\b/i.test(lower);
    const wantsPie = /\b(pie|donut)\s*(chart|graph|plot)?\b/i.test(lower);
    const wantsChart = wantsBar || wantsPie || /\b(chart|graph|plot|visuali[sz]e|diagram)\b/i.test(lower);
    const chartType = wantsBar && wantsPie ? 'BOTH' : wantsPie ? 'PIE' : wantsBar ? 'BAR' : wantsChart ? 'BOTH' : null;

    // 5. Detect specific report type if requested
    const reportType = this.detectReportType(lower, siteMatch, deviceMatch) || historyEntities.reportType || null;

    // 7. Determine specific App360 intent
    let intent = 'STATUS_QUERY';

    if (isUserLookup) {
      intent = 'USER_DIRECTORY_LOOKUP';
    } else if (isRoleLookup) {
      intent = 'ROLE_PERMISSION_LOOKUP';
    } else if (isAuditLookup) {
      intent = 'AUDIT_LOG_LOOKUP';
    } else if (
      (wantsExportFile || reportType || /\b(reports?|export|digest)\b/i.test(lower)) &&
      !(wantsChart && !wantsExportFile)
    ) {
      intent = wantsExportFile && historyEntities.eventCode ? 'INCIDENT_SUMMARY' : 'REPORT_GENERATION';
    } else if (wantsChart && reportType) {
      intent = 'REPORT_GENERATION';
    } else if (
      uiContext?.metricContext?.cardId ||
      (/\b(ingestion\s+metrics?|noise[\s-]+reduction|suppression\s+(rate|ratio)|severity\s+distribution|ingestion\s+trend)\b/i.test(
        lower
      ) &&
        !wantsExportFile)
    ) {
      intent = 'DASHBOARD_METRIC_ANALYSIS';
    } else if (
      /\b(generate|create|write)\b.*\bdescription\b/i.test(lower) ||
      /\balert\s+description\b/i.test(lower) ||
      /\bdescribe\s+(this\s+)?(alarm|alert)\b/i.test(lower)
    ) {
      intent = 'ALERT_DESCRIPTION';
    } else if (
      eventCodeMatch ||
      historyEntities.eventCode ||
      /\b(incident|incidents|correlated|correlation|today'?s\s+incidents)\b/i.test(lower)
    ) {
      intent = 'INCIDENT_SUMMARY';
    } else if (isValidFollowUp) {
      intent = 'STATUS_QUERY';
    } else if (
      /\b(prevent|prevention|preventive|mitigate|mitigation|avoid\s+future|harden|hardening|stop\s+recurrence)\b/i.test(
        lower
      )
    ) {
      intent = 'PREVENTION_RECOMMENDATION';
    } else if (
      /\b(explain|analy[sz]e|analysis|why|cause|root\s+cause|troubleshoot|troubleshooting|impact|investigate|acknowledge|resolve|reopen)\b/i.test(
        lower
      )
    ) {
      intent = 'ALERT_ANALYSIS';
    } else if (
      (
        /\b(site|sites|device|devices|node|nodes|router|switch|firewall|topology|map|health)\b/i.test(lower) ||
        ((siteMatch || deviceMatch) && !/\b(alarms?|alerts?|incidents?|events?)\b/i.test(lower))
      ) &&
      !severityMatch
    ) {
      intent = 'DEVICE_SITE_LOOKUP';
    }

    // Resolve entities: explicit text overrides passive URL query context
    const rawSite = siteMatch ? (siteMatch[1] || siteMatch[0]) : undefined;
    const rawDevice = deviceMatch ? (deviceMatch[1] || deviceMatch[0]) : undefined;

    const entities = {
      eventCode: (eventCodeMatch ? eventCodeMatch[0].toUpperCase() : undefined) || historyEntities.eventCode,
      externalAlarmId: externalAlarmMatch ? externalAlarmMatch[0].toUpperCase() : undefined,
      mongoId: mongoIdMatch ? mongoIdMatch[0] : undefined,
      siteId: (rawSite ? rawSite.toUpperCase() : undefined) || historyEntities.siteId || uiContext?.siteId?.toUpperCase(),
      deviceId: (rawDevice ? rawDevice.toUpperCase() : undefined) || historyEntities.deviceId || uiContext?.deviceId?.toUpperCase(),
      alarmId: uiContext?.alarmId || undefined,
      eventId: uiContext?.eventId || undefined,
      severity: severityMatch ? severityMatch[1].toUpperCase() : undefined,
      status: statusMatch ? statusMatch[1].toUpperCase() : undefined,
      todayOnly: /\b(today|today's|24\s*h|24\s*hours|last\s+24)\b/i.test(lower),
      countOnly: /\b(how\s+many|count|number\s+of|total)\b/i.test(lower),
      wantsCsv,
      wantsPdf,
      wantsChart,
      chartType,
      reportType: reportType || 'DAILY_ALERT_SUMMARY',
      metricContext: uiContext?.metricContext?.cardId
        ? {
            cardId: String(uiContext.metricContext.cardId).trim().slice(0, 64),
            metricName: String(uiContext.metricContext.metricName || '').trim().slice(0, 120),
            timeRange: uiContext.metricContext.timeRange
              ? String(uiContext.metricContext.timeRange).trim().slice(0, 120)
              : undefined
          }
        : undefined
    };

    const requiresAnalyticalSynthesis =
      /\b(why|cause|root\s+cause|analy[sz]e|analysis|explain|troubleshoot|troubleshooting|impact|recommend|prevent|prevention|preventive|suggest|mitigate|mitigation|pattern|trend)\b/i.test(
        lower
      );

    const deterministicLookupIntents = new Set([
      'USER_DIRECTORY_LOOKUP',
      'ROLE_PERMISSION_LOOKUP',
      'AUDIT_LOG_LOOKUP',
      'DEVICE_SITE_LOOKUP',
      'STATUS_QUERY'
    ]);

    const canBypassLlm =
      deterministicLookupIntents.has(intent) && !requiresAnalyticalSynthesis;

    return {
      inScope: true,
      intent,
      requiresAnalyticalSynthesis,
      canBypassLlm,
      targetsRestrictedAdmin,
      entities,
      explicitEntityIds: {
        hasSite: Boolean(rawSite),
        hasDevice: Boolean(rawDevice),
        hasEventCode: Boolean(eventCodeMatch),
        hasExternalAlarmId: Boolean(externalAlarmMatch),
        hasMongoId: Boolean(mongoIdMatch)
      }
    };
  }

  detectNavigationTarget(message) {
    const match = String(message || '').match(NAVIGATION_VERB_REGEX);
    if (!match) return null;

    const targetPhrase = match[1].trim();
    // Avoid hijacking data/analysis prompts (e.g., "open correlated incident EVT-123" or "open alarms summary report")
    if (
      /\b(EVT-\d+-[A-Z0-9]+|ALM-[A-Z0-9_-]+|analy[sz]e|summari[sz]e|explain|report|csv|chart|graph|how\s+many)\b/i.test(
        targetPhrase
      )
    ) {
      return null;
    }

    // Reject external domains/URLs cleanly so OUT_OF_SCOPE handles them
    if (/\b(https?:\/\/|\.(com|org|net|io|ai|in|dev))\b/i.test(targetPhrase)) {
      return null;
    }

    const matchedRoute = APP360_NAVIGATION_ROUTES.find((route) =>
      route.patterns.some((pattern) => pattern.test(targetPhrase))
    );
    if (!matchedRoute) return null;

    // Optional site/device query params when navigating to map/alarms
    const siteMatch =
      targetPhrase.match(/\bSITE-[A-Z0-9_-]+\b/i) ||
      targetPhrase.match(/\b(?:CHN|MUM|DEL|BLR|HYD|PUN|TRY|KOL)\d{2,4}\b/i);
    const deviceMatch =
      targetPhrase.match(/\b(?:DEV|RTR|SW|FW|BS|PSU)-[A-Z0-9_-]+\b/i) ||
      targetPhrase.match(/\b(?:DEV|RTR|SW|FW|BS|PSU)\d{2,4}\b/i);

    let resolvedPath = matchedRoute.path;
    const qs = new URLSearchParams();
    if (siteMatch && (matchedRoute.path === '/map' || matchedRoute.path === '/alarms')) {
      qs.set('siteId', siteMatch[0].toUpperCase());
    }
    if (deviceMatch && (matchedRoute.path === '/map' || matchedRoute.path === '/alarms')) {
      qs.set('deviceId', deviceMatch[0].toUpperCase());
    }
    const queryStr = qs.toString();
    if (queryStr) {
      resolvedPath = `${resolvedPath}?${queryStr}`;
    }

    return {
      key: matchedRoute.key,
      path: resolvedPath,
      label: matchedRoute.label,
      permission: matchedRoute.permission,
      description: matchedRoute.description
    };
  }

  detectReportType(lower, siteMatch, deviceMatch) {
    if (/\bcritical\b.*\breports?\b|\breports?\b.*\bcritical\b/i.test(lower)) {
      return 'CRITICAL_ALERT_REPORT';
    }
    if (/\bsite[\s-]?wise\b|\bper\s+site\b|\breports?\s+for\s+(a\s+|particular\s+)?site\b/i.test(lower) || (/\breports?\b/i.test(lower) && siteMatch)) {
      return 'SITE_WISE_ALERT_REPORT';
    }
    if (/\bdevice[\s-]?wise\b|\bper\s+device\b|\breports?\s+for\s+(a\s+)?device\b/i.test(lower) || (/\breports?\b/i.test(lower) && deviceMatch)) {
      return 'DEVICE_WISE_ALERT_ANALYSIS';
    }
    if (/\bincidents?\b.*\breports?\b|\breports?\b.*\bincidents?\b|\bincident\s+summary\b/i.test(lower)) {
      return 'INCIDENT_SUMMARY_REPORT';
    }
    if (/\btrend\b|\bpattern\b/i.test(lower) && /\b(reports?|summary|alert|alarm)\b/i.test(lower)) {
      return 'ALERT_TREND_SUMMARY';
    }
    if (/\bdaily\b.*\b(reports?|summary)\b|\b(alert|alarm)\s+summary\s+reports?\b/i.test(lower)) {
      return 'DAILY_ALERT_SUMMARY';
    }
    return null;
  }
}

module.exports = new AssistantScopeService();
module.exports.NO_RELEVANT_DATA_MESSAGE = NO_RELEVANT_DATA_MESSAGE;
module.exports.GREETING_WELCOME_TEXT = GREETING_WELCOME_TEXT;
