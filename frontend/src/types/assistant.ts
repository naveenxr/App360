export type AssistantIntent =
  | 'GREETING'
  | 'CAPABILITY_HELP'
  | 'NAVIGATION'
  | 'ALERT_ANALYSIS'
  | 'ALERT_DESCRIPTION'
  | 'INCIDENT_SUMMARY'
  | 'REPORT_GENERATION'
  | 'PREVENTION_RECOMMENDATION'
  | 'STATUS_QUERY'
  | 'DEVICE_SITE_LOOKUP'
  | 'USER_DIRECTORY_LOOKUP'
  | 'ROLE_PERMISSION_LOOKUP'
  | 'AUDIT_LOG_LOOKUP'
  | 'REPORT_SUBMISSION'
  | 'REPORT_CONFIRM_SUBMIT'
  | 'REPORT_CANCEL'
  | 'MY_REPORTS_LOOKUP'
  | 'DASHBOARD_METRIC_ANALYSIS'
  | 'VISION_ANALYSIS'
  | 'OUT_OF_SCOPE'
  | 'NO_DATA';

export type ReportType =
  | 'DAILY_ALERT_SUMMARY'
  | 'CRITICAL_ALERT_REPORT'
  | 'SITE_WISE_ALERT_REPORT'
  | 'INCIDENT_SUMMARY_REPORT'
  | 'ALERT_TREND_SUMMARY'
  | 'DEVICE_WISE_ALERT_ANALYSIS';

export type ProposedActionType =
  | 'ACKNOWLEDGE_EVENT'
  | 'RESOLVE_EVENT'
  | 'REOPEN_EVENT';

export type ProposalStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXECUTED'
  | 'FAILED';

export interface ConfirmedFactItem {
  label: string;
  value: string;
}

export interface AlertDescriptionBlock {
  alarmId?: string;
  alarmName: string;
  externalAlarmId?: string;
  deviceInfo: string;
  siteInfo: string;
  severity: string;
  status: string;
  timestamp: string;
  technicalDescription: string;
  simplifiedExplanation: string;
}

export interface IncidentSummaryBlock {
  eventId: string;
  relatedAlertCount: number;
  commonSite: string;
  commonDevice: string;
  severityDistribution: Record<string, number>;
  incidentStatus: string;
  possibleCommonRootCause?: string;
  potentialImpact?: string;
  recommendedNextSteps: string[];
}

export interface AiInsightsBlock {
  possibleCauses?: string[];
  potentialImpact?: string;
  troubleshootingSteps?: string[];
  preventiveSuggestions?: string[];
  disclaimer: string;
}

export interface AssistantReportMetric {
  label: string;
  value: string | number;
  tone?: 'default' | 'critical' | 'major' | 'warning' | 'success' | 'info';
}

export interface AssistantReportSection {
  heading: string;
  bullets: string[];
}

export interface AssistantReportBlock {
  reportType: ReportType;
  title: string;
  generatedAt: string;
  scopeSummary: string;
  summaryMetrics: AssistantReportMetric[];
  columns: string[];
  rows: Array<Record<string, string | number>>;
  sections: AssistantReportSection[];
  exportMetadata?: {
    exportable: boolean;
    suggestedFilename: string;
    supportedFormats: string[];
  };
}

export interface AssistantProposedAction {
  proposalId: string;
  actionType: ProposedActionType;
  targetType: 'EVENT';
  targetId: string;
  targetLabel: string;
  siteId?: string;
  deviceId?: string;
  severity?: string;
  currentStatus?: string;
  suggestedNotes: string;
  reason: string;
  requiresConfirmation: boolean;
  status: ProposalStatus;
  decisionNotes?: string;
  decidedAt?: string;
  executionMessage?: string;
}

export interface AssistantCsvExportBlock {
  filename: string;
  headers: string[];
  rowCount: number;
  csvContent: string;
}

export interface AssistantChartDatum {
  name: string;
  value: number;
  color: string;
}

export interface AssistantChartBlock {
  title: string;
  subtitle?: string;
  chartType: 'BAR' | 'PIE' | 'BOTH';
  valueLabel: string;
  data: AssistantChartDatum[];
}

export interface AssistantNavigationBlock {
  path: string;
  label: string;
  description?: string;
  autoNavigate?: boolean;
}

export interface AssistantProposedReport {
  proposalId: string;
  reportType: 'BUG' | 'FEATURE_SUGGESTION';
  title: string;
  description: string;
  affectedModule: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  sourceRoute?: string;
  status: 'PENDING' | 'SUBMITTED' | 'CANCELLED' | 'FAILED';
  submittedReportId?: string;
  submittedStatus?: string;
  executionMessage?: string;
}

export interface AssistantStructuredPayload {
  summary: string;
  confirmedFacts: ConfirmedFactItem[];
  alertDetails?: AlertDescriptionBlock;
  incidentSummary?: IncidentSummaryBlock;
  aiInsights?: AiInsightsBlock;
  report?: AssistantReportBlock;
  csvExport?: AssistantCsvExportBlock;
  chart?: AssistantChartBlock;
  navigation?: AssistantNavigationBlock;
  suggestedActions?: string[];
  proposedActions?: AssistantProposedAction[];
  proposedReport?: AssistantProposedReport;
}

export interface AssistantMetricContext {
  cardId: string;
  metricName: string;
  displayValue?: string | number;
  subtitle?: string;
  timeRange?: string;
}

export interface AssistantPageContext {
  pathname?: string;
  siteId?: string;
  deviceId?: string;
  alarmId?: string;
  eventId?: string;
  metricContext?: AssistantMetricContext;
}

export type CopilotImageMimeType = 'image/png' | 'image/jpeg' | 'image/webp';

export interface AssistantImageReference {
  imageId: string;
  fileName: string;
  mimeType: CopilotImageMimeType;
  sizeBytes: number;
  url: string;
  previewDataUrl?: string;
}

export interface AssistantConversationSummary {
  conversationId: string;
  title: string;
  lastMessagePreview?: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PendingCopilotImage {
  fileName: string;
  mimeType: CopilotImageMimeType;
  sizeBytes: number;
  dataUrl: string;
}

export interface AssistantQueryRequest {
  message: string;
  conversationId?: string;
  imageId?: string;
  imageAttachment?: PendingCopilotImage;
  context?: AssistantPageContext;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export interface AssistantMetrics {
  dbLatencyMs: number;
  llmLatencyMs: number;
  totalLatencyMs: number;
  tokenUsage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  } | null;
  groundedVerified?: boolean;
}

export interface AssistantQueryResponse {
  reply: string;
  intent: AssistantIntent;
  outOfScope: boolean;
  noData: boolean;
  conversationId?: string;
  conversationTitle?: string;
  userMessageId?: string;
  assistantMessageId?: string;
  userImageReference?: AssistantImageReference;
  structured?: AssistantStructuredPayload | null;
  model?: string | null;
  cached?: boolean;
  metrics?: AssistantMetrics | null;
  permissions?: {
    canExecuteIncidentActions: boolean;
    role: string;
  };
}

export interface AssistantActionDecisionRequest {
  proposalId: string;
  decision: 'APPROVE' | 'REJECT';
  actionType: ProposedActionType;
  targetId: string;
  targetLabel?: string;
  notes?: string;
}

export interface AssistantActionDecisionResponse {
  proposalId: string;
  decision: 'APPROVE' | 'REJECT';
  status: ProposalStatus;
  message: string;
  updatedEvent?: Record<string, unknown> | null;
}

export interface AssistantMessage {
  id: string;
  messageId?: string;
  conversationId?: string;
  role: 'user' | 'assistant';
  content: string;
  imageReference?: AssistantImageReference | null;
  timestamp: string;
  intent?: AssistantIntent;
  outOfScope?: boolean;
  noData?: boolean;
  structured?: AssistantStructuredPayload | null;
  model?: string | null;
  cached?: boolean;
  error?: string;
}

export interface AssistantCapabilities {
  assistantName: string;
  strictScope: boolean;
  mistralConfigured: boolean;
  model: string;
  visionSupported?: boolean;
  visionModel?: string;
  allowedImageTypes?: string[];
  maxImageSizeBytes?: number;
  role: string;
  canReadAlarms: boolean;
  canReadMap: boolean;
  canExecuteIncidentActions: boolean;
  supportedReports: Array<{ type: ReportType; label: string }>;
}
