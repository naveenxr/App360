export type ReportType = 'BUG' | 'FEATURE_SUGGESTION';

export type AffectedModule =
  | 'Dashboard'
  | 'Network Topology'
  | 'Live Alarms'
  | 'Correlated Incidents'
  | 'Ingestion'
  | 'User Management'
  | 'RBAC'
  | 'AI Copilot'
  | 'Settings'
  | 'Other';

export type ReportPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type ReportStatus =
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'IN_PROGRESS'
  | 'RESOLVED'
  | 'REJECTED';

export interface ReportAttachment {
  id?: string;
  fileName: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  sizeBytes: number;
  dataUrl: string;
}

export interface ReportStatusHistoryItem {
  previousStatus: ReportStatus | null;
  newStatus: ReportStatus;
  actorId?: string | null;
  actorName: string;
  actorRole: string;
  notes: string;
  changedAt: string;
}

export interface ReportItem {
  id: string;
  reportId: string;
  reporterId: string;
  reporterName: string;
  reporterEmail?: string;
  reporterRole: string;
  reportType: ReportType;
  title: string;
  description: string;
  affectedModule: AffectedModule;
  priority: ReportPriority;
  status: ReportStatus;
  sourceRoute?: string;
  sourceChannel?: 'SETTINGS_UI' | 'AI_COPILOT' | 'API';
  attachmentReferences: ReportAttachment[];
  adminNotes?: string;
  resolutionNotes: string;
  statusHistory: ReportStatusHistoryItem[];
  createdAt: string;
  updatedAt: string;
}

export interface ReportAdminSummaryCounts {
  all: number;
  bugs: number;
  suggestions: number;
  pendingReview: number;
  submitted: number;
  underReview: number;
  inProgress: number;
  resolved: number;
  rejected: number;
}

export interface CreateReportPayload {
  reportType: ReportType;
  title: string;
  description: string;
  affectedModule: AffectedModule;
  priority?: ReportPriority;
  sourceRoute?: string;
  sourceChannel?: 'SETTINGS_UI' | 'AI_COPILOT' | 'API';
  attachmentReferences?: ReportAttachment[];
}

export const AFFECTED_MODULE_OPTIONS: AffectedModule[] = [
  'Dashboard',
  'Network Topology',
  'Live Alarms',
  'Correlated Incidents',
  'Ingestion',
  'User Management',
  'RBAC',
  'AI Copilot',
  'Settings',
  'Other',
];

export const REPORT_PRIORITY_OPTIONS: Array<{ value: ReportPriority; label: string }> = [
  { value: 'LOW', label: 'Low' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'HIGH', label: 'High' },
  { value: 'CRITICAL', label: 'Critical' },
];

export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  SUBMITTED: 'Submitted',
  UNDER_REVIEW: 'Under Review',
  IN_PROGRESS: 'In Progress',
  RESOLVED: 'Resolved',
  REJECTED: 'Rejected',
};
