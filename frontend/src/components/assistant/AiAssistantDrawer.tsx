'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Minus,
  Send,
  Trash2,
  Loader2,
  Sparkles,
  ShieldCheck,
  AlertTriangle,
  FileBarChart2,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Info,
  ChevronRight,
  Download,
  Edit3,
  Lock,
  Compass,
  ArrowUpRight,
  History,
  MessageSquarePlus,
  Search,
  Pencil,
  Check,
  ImagePlus,
} from 'lucide-react';
import { useAssistant } from '../../context/AssistantContext';
import { useAuth } from '../../context/AuthContext';
import Badge from '../common/Badge';
import AppLogo from '../common/AppLogo';
import Modal from '../common/Modal';
import AuthenticatedImage from './AuthenticatedImage';
import { downloadCsvExportAsPdf, downloadReportAsPdf } from '../../utils/pdfExport';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  AssistantChartBlock,
  AssistantCsvExportBlock,
  AssistantMessage,
  AssistantProposedAction,
  AssistantProposedReport,
  AssistantReportBlock,
  CopilotImageMimeType,
  PendingCopilotImage,
  ReportType,
} from '../../types/assistant';
import { AFFECTED_MODULE_OPTIONS, AffectedModule, REPORT_PRIORITY_OPTIONS } from '../../types/report';

const ALLOWED_COPILOT_IMAGE_TYPES: CopilotImageMimeType[] = [
  'image/png',
  'image/jpeg',
  'image/webp',
];
const MAX_COPILOT_IMAGE_BYTES = 4 * 1024 * 1024;

const formatShortTimestamp = (iso: string) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
};

const QUICK_PROMPTS = [
  'How many active alerts are there?',
  'Show critical alerts',
  'Summarize open correlated incidents',
  'What preventive actions can we take?',
];

const REPORT_OPTIONS: Array<{ type: ReportType; label: string }> = [
  { type: 'DAILY_ALERT_SUMMARY', label: 'Daily Alert Summary' },
  { type: 'CRITICAL_ALERT_REPORT', label: 'Critical Alert Report' },
  { type: 'SITE_WISE_ALERT_REPORT', label: 'Site-Wise Alert Report' },
  { type: 'INCIDENT_SUMMARY_REPORT', label: 'Incident Summary Report' },
  { type: 'ALERT_TREND_SUMMARY', label: 'Alert Trend Summary' },
  { type: 'DEVICE_WISE_ALERT_ANALYSIS', label: 'Device-Wise Alert Analysis' },
];

const getContextLabel = (pathname?: string): string => {
  if (!pathname) return 'App360 NOC';
  if (pathname.startsWith('/alarms')) return 'Live Alarms';
  if (pathname.startsWith('/events')) return 'Correlated Incidents';
  if (pathname.startsWith('/map')) return 'Topology Map';
  if (pathname.startsWith('/api-sources')) return 'Ingestion Sources';
  if (pathname.startsWith('/dashboard/users')) return 'User Directory';
  if (pathname.startsWith('/dashboard/roles')) return 'Dynamic Roles';
  if (pathname.startsWith('/dashboard/permissions')) return 'Permission Matrix';
  if (pathname.startsWith('/dashboard/audit-logs')) return 'Audit Trail';
  if (pathname.startsWith('/dashboard')) return 'NOC Dashboard';
  if (pathname.startsWith('/settings')) return 'System Settings';
  return 'App360 NOC';
};

export const AiAssistantDrawer: React.FC = () => {
  const { isAuthenticated, role, hasPermission } = useAuth();
  const {
    isOpen,
    isLoading,
    isUploadingImage,
    error,
    messages,
    conversations,
    activeConversationId,
    activeConversationTitle,
    isHistoryLoading,
    isConversationLoading,
    historySearch,
    pageContext,
    capabilities,
    actionProcessingId,
    openDrawer,
    toggleDrawer,
    closeDrawer,
    setHistorySearch,
    refreshConversations,
    startNewChat,
    selectConversation,
    renameConversation,
    deleteConversation,
    sendMessage,
    generateReport,
    retryLastMessage,
    clearChat,
    navigateToRoute,
    decideProposedAction,
    confirmProposedReport,
  } = useAssistant();

  const [input, setInput] = useState('');
  const [selectedReport, setSelectedReport] = useState<ReportType>('DAILY_ALERT_SUMMARY');
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [pendingImage, setPendingImage] = useState<PendingCopilotImage | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; title: string } | null>(null);
  const [editingProposalId, setEditingProposalId] = useState<string | null>(null);
  const [editedNotesMap, setEditedNotesMap] = useState<Record<string, string>>({});
  const [editingReportId, setEditingReportId] = useState<string | null>(null);
  const [editedReportMap, setEditedReportMap] = useState<
    Record<
      string,
      {
        title: string;
        description: string;
        affectedModule: AffectedModule;
        priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
      }
    >
  >({});
  const [showPageHint, setShowPageHint] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  const canExecuteActions =
    capabilities?.canExecuteIncidentActions ??
    (role === 'ADMIN' || hasPermission('alarm', 'update'));

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isLoading, isOpen]);

  useEffect(() => {
    if (isOpen) {
      wasOpenRef.current = true;
      setShowPageHint(false);
      setTimeout(() => textareaRef.current?.focus(), 120);
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      setTimeout(() => launcherRef.current?.focus(), 60);
    }
  }, [isOpen]);

  // Show subtle, non-blocking page suggestion at most once per session (never on every route change)
  useEffect(() => {
    if (!isAuthenticated || isOpen || typeof window === 'undefined') {
      setShowPageHint(false);
      return;
    }

    const storageKey = 'app360_copilot_hint_dismissed';
    try {
      if (sessionStorage.getItem(storageKey) === 'true') {
        return;
      }
    } catch {
      return;
    }

    const path = pageContext.pathname || '';
    const isOperationalPage =
      path.startsWith('/dashboard') ||
      path.startsWith('/alarms') ||
      path.startsWith('/events') ||
      path.startsWith('/map') ||
      path.startsWith('/settings');

    if (!isOperationalPage) return;

    const timer = setTimeout(() => {
      setShowPageHint(true);
      try {
        // Record shown once so subsequent route changes never pop it up repeatedly
        sessionStorage.setItem(storageKey, 'true');
      } catch {
        // ignore storage restrictions
      }
    }, 1800);

    return () => clearTimeout(timer);
  }, [isAuthenticated, isOpen, pageContext.pathname]);

  const dismissPageHint = () => {
    setShowPageHint(false);
    try {
      sessionStorage.setItem('app360_copilot_hint_dismissed', 'true');
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxImage) {
          setLightboxImage(null);
          return;
        }
        closeDrawer();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, lightboxImage, closeDrawer]);

  if (!isAuthenticated) {
    return null;
  }

  const handleImageFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImageError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!ALLOWED_COPILOT_IMAGE_TYPES.includes(file.type as CopilotImageMimeType)) {
      setImageError('Unsupported file format. Please select a PNG, JPG, JPEG, or WEBP image.');
      return;
    }

    if (file.size <= 0 || file.size > MAX_COPILOT_IMAGE_BYTES) {
      setImageError(
        `File "${file.name}" (${Math.round(file.size / 1024)} KB) exceeds the 4 MB image limit.`
      );
      return;
    }

    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image file'));
        reader.readAsDataURL(file);
      });

      setPendingImage({
        fileName: file.name,
        mimeType: file.type as CopilotImageMimeType,
        sizeBytes: file.size,
        dataUrl,
      });
      setTimeout(() => textareaRef.current?.focus(), 60);
    } catch {
      setImageError('Unable to read the selected image file. Please try another file.');
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if ((!input.trim() && !pendingImage) || isLoading || isUploadingImage) return;
    const prompt = input;
    const imageToSend = pendingImage;
    setInput('');
    setPendingImage(null);
    setImageError(null);
    await sendMessage(prompt, undefined, imageToSend);
  };

  const handleCommitRename = async (conversationId: string) => {
    const clean = renameDraft.trim();
    if (clean) {
      await renameConversation(conversationId, clean);
    }
    setRenamingId(null);
    setRenameDraft('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const downloadCsv = (filename: string, csvContent: string) => {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const renderCsvCard = (csvExport: AssistantCsvExportBlock) => (
    <div className="mt-2 rounded-lg border border-[var(--accent-soft-border)] bg-[var(--accent-soft)] p-2.5 flex items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="text-[11px] font-bold text-[var(--text-primary)] truncate">
          {csvExport.filename}
        </p>
        <p className="text-[10px] text-[var(--text-secondary)]">
          CSV / PDF • {csvExport.rowCount} row{csvExport.rowCount === 1 ? '' : 's'} •{' '}
          {csvExport.headers.length} cols
        </p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => downloadCsv(csvExport.filename, csvExport.csvContent)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-semibold bg-[var(--accent-btn)] hover:bg-[var(--accent-btn-hover)] text-white transition-colors shrink-0"
        >
          <Download className="w-3 h-3" />
          <span>CSV</span>
        </button>
        <button
          type="button"
          onClick={() => downloadCsvExportAsPdf(csvExport)}
          title="Download verified PDF report"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-default)] hover:border-[var(--accent-primary)] transition-colors shrink-0"
        >
          <Download className="w-3 h-3 text-[var(--accent-primary)]" />
          <span>PDF</span>
        </button>
      </div>
    </div>
  );

  const renderChartCard = (chart: AssistantChartBlock) => {
    if (!chart?.data || chart.data.length === 0) return null;

    const showBar = chart.chartType === 'BAR' || chart.chartType === 'BOTH';
    const showPie = chart.chartType === 'PIE' || chart.chartType === 'BOTH';

    return (
      <div className="mt-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] overflow-hidden shadow-[var(--shadow-card)]">
        <div className="px-2.5 py-2 bg-[var(--bg-subtle)] border-b border-[var(--border-default)] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[var(--text-primary)] truncate">
              {chart.title}
            </p>
            {chart.subtitle && (
              <p className="text-[10px] text-[var(--text-muted)] truncate">{chart.subtitle}</p>
            )}
          </div>
          <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-[var(--accent-soft)] text-[var(--accent-soft-text)] border border-[var(--accent-soft-border)] shrink-0">
            {chart.chartType === 'BOTH'
              ? 'Bar & Pie'
              : chart.chartType === 'BAR'
                ? 'Bar Chart'
                : 'Pie Chart'}
          </span>
        </div>

        <div className="p-2.5 space-y-3">
          {showBar && (
            <div className="h-[140px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chart.data}
                  margin={{ top: 4, right: 6, left: -24, bottom: 2 }}
                  barSize={20}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 10, fill: 'var(--chart-tick)' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: 'var(--chart-tick)' }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip
                    formatter={(val) => [`${val} ${chart.valueLabel}`, 'Count']}
                    contentStyle={{
                      fontSize: '11px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--chart-tooltip-bg)',
                      borderColor: 'var(--chart-tooltip-border)',
                      color: 'var(--text-primary)',
                    }}
                    itemStyle={{ color: 'var(--text-primary)' }}
                    labelStyle={{ color: 'var(--text-secondary)', fontWeight: 600 }}
                  />
                  <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                    {chart.data.map((entry, idx) => (
                      <Cell key={`bar-${idx}`} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {showPie && (
            <div className="h-[140px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={chart.data}
                    cx="50%"
                    cy="50%"
                    innerRadius={32}
                    outerRadius={56}
                    paddingAngle={2}
                    dataKey="value"
                    stroke="none"
                  >
                    {chart.data.map((entry, idx) => (
                      <Cell key={`pie-${idx}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val, name) => [`${val} ${chart.valueLabel}`, String(name)]}
                    contentStyle={{
                      fontSize: '11px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--chart-tooltip-bg)',
                      borderColor: 'var(--chart-tooltip-border)',
                      color: 'var(--text-primary)',
                    }}
                    itemStyle={{ color: 'var(--text-primary)' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="flex flex-wrap gap-x-2.5 gap-y-1 pt-1.5 border-t border-[var(--border-default)]">
            {chart.data.map((d) => (
              <div key={d.name} className="flex items-center gap-1 text-[10px]">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: d.color }}
                />
                <span className="text-[var(--text-muted)]">{d.name}:</span>
                <span className="font-semibold text-[var(--text-primary)]">{d.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const renderReportCard = (report: AssistantReportBlock, csvExport?: AssistantCsvExportBlock) => {
    const toneClass = (tone?: string) => {
      switch (tone) {
        case 'critical':
          return 'bg-[var(--status-critical-bg)] border-[var(--status-critical-border)] text-[var(--status-critical-text)]';
        case 'major':
          return 'bg-[var(--status-major-bg)] border-[var(--status-major-border)] text-[var(--status-major-text)]';
        case 'warning':
          return 'bg-[var(--status-minor-bg)] border-[var(--status-minor-border)] text-[var(--status-minor-text)]';
        case 'success':
          return 'bg-[var(--status-success-bg)] border-[var(--status-success-border)] text-[var(--status-success-text)]';
        case 'info':
          return 'bg-[var(--accent-soft)] border-[var(--accent-soft-border)] text-[var(--accent-soft-text)]';
        default:
          return 'bg-[var(--bg-subtle)] border-[var(--border-default)] text-[var(--text-primary)]';
      }
    };

    return (
      <div className="mt-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] overflow-hidden shadow-[var(--shadow-card)]">
        <div className="px-2.5 py-2 bg-[var(--bg-subtle)] border-b border-[var(--border-default)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <FileBarChart2 className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[var(--text-primary)] truncate">
                {report.title}
              </p>
              <p className="text-[10px] text-[var(--text-muted)] truncate">
                {report.scopeSummary}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {csvExport && (
              <button
                type="button"
                onClick={() => downloadCsv(csvExport.filename, csvExport.csvContent)}
                title="Download verified CSV export"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-[var(--accent-btn)] hover:bg-[var(--accent-btn-hover)] text-white transition-colors shrink-0"
              >
                <Download className="w-3 h-3" />
                <span>CSV</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => downloadReportAsPdf(report)}
              title="Download verified PDF report"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] text-[var(--text-primary)] border border-[var(--border-default)] hover:border-[var(--accent-primary)] active:scale-[0.98] transition-all shrink-0"
            >
              <Download className="w-3 h-3 text-[var(--accent-primary)]" />
              <span>PDF</span>
            </button>
          </div>
        </div>

        <div className="p-2.5 space-y-2.5">
          {report.summaryMetrics?.length > 0 && (
            <div className="grid grid-cols-2 gap-1.5">
              {report.summaryMetrics.map((metric, i) => (
                <div
                  key={`${metric.label}-${i}`}
                  className={`px-2 py-1.5 rounded-md border ${toneClass(metric.tone)}`}
                >
                  <p className="text-[10px] font-medium opacity-80 truncate">{metric.label}</p>
                  <p className="text-xs font-bold mt-0.5">{metric.value}</p>
                </div>
              ))}
            </div>
          )}

          {report.rows?.length > 0 && report.columns?.length > 0 && (
            <div className="overflow-x-auto border border-[var(--border-default)] rounded-md">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-default)]">
                    {report.columns.map((col) => (
                      <th
                        key={col}
                        className="px-2 py-1 text-[9px] font-semibold text-[var(--text-muted)] uppercase tracking-wider whitespace-nowrap"
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {report.rows.slice(0, 8).map((row, idx) => (
                    <tr key={idx} className="hover:bg-[var(--bg-subtle)]">
                      {report.columns.map((col) => (
                        <td
                          key={col}
                          className="px-2 py-1 text-[10px] text-[var(--text-primary)] whitespace-nowrap"
                        >
                          {String(row[col] ?? '-')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {report.sections?.map((sec, idx) => (
            <div key={idx} className="space-y-0.5">
              <p className="text-[10px] font-semibold text-[var(--text-primary)]">{sec.heading}</p>
              <ul className="space-y-0.5">
                {sec.bullets.map((b, bIdx) => (
                  <li
                    key={bIdx}
                    className="text-[10px] text-[var(--text-secondary)] flex items-start gap-1"
                  >
                    <span className="text-[var(--accent-primary)]">•</span>
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderReportProposalCard = (messageId: string, proposal: AssistantProposedReport) => {
    const isProcessing = actionProcessingId === proposal.proposalId;
    const isPending = proposal.status === 'PENDING';
    const isEditing = editingReportId === proposal.proposalId;
    const draftState = editedReportMap[proposal.proposalId] || {
      title: proposal.title,
      description: proposal.description,
      affectedModule: (proposal.affectedModule as AffectedModule) || 'Other',
      priority: proposal.priority || 'MEDIUM',
    };

    const setDraftField = <K extends keyof typeof draftState>(key: K, val: (typeof draftState)[K]) => {
      setEditedReportMap((prev) => ({
        ...prev,
        [proposal.proposalId]: {
          ...draftState,
          [key]: val,
        },
      }));
    };

    return (
      <div
        key={proposal.proposalId}
        className="mt-2 rounded-xl border border-[var(--accent-soft-border)] bg-[var(--accent-soft)] backdrop-blur-sm p-2.5 space-y-2"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide bg-[var(--bg-surface)] text-[var(--accent-soft-text)] border border-[var(--accent-soft-border)]">
              <ShieldCheck className="w-2.5 h-2.5" />
              Confirm Before Submit
            </span>
            <p className="text-[11px] font-bold text-[var(--text-primary)] mt-1">
              {proposal.reportType === 'FEATURE_SUGGESTION' ? 'Feature Suggestion' : 'Bug Report'}
            </p>
          </div>
          <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-primary)]">
            {draftState.priority}
          </span>
        </div>

        {isPending && isEditing ? (
          <div className="space-y-1.5">
            <input
              type="text"
              value={draftState.title}
              onChange={(e) => setDraftField('title', e.target.value)}
              placeholder="Report title"
              className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={draftState.affectedModule}
                onChange={(e) => setDraftField('affectedModule', e.target.value as AffectedModule)}
                className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-1 text-[10px] text-[var(--text-primary)]"
              >
                {AFFECTED_MODULE_OPTIONS.map((mod) => (
                  <option key={mod} value={mod}>
                    {mod}
                  </option>
                ))}
              </select>
              <select
                value={draftState.priority}
                onChange={(e) =>
                  setDraftField('priority', e.target.value as 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL')
                }
                className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-1 text-[10px] text-[var(--text-primary)]"
              >
                {REPORT_PRIORITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={2}
              value={draftState.description}
              onChange={(e) => setDraftField('description', e.target.value)}
              className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
            />
          </div>
        ) : (
          <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] p-2 space-y-1 text-[10px]">
            <p className="font-semibold text-[var(--text-primary)]">{draftState.title}</p>
            <p className="text-[var(--text-secondary)] leading-snug">{draftState.description}</p>
            <div className="flex flex-wrap gap-1.5 pt-0.5 text-[var(--text-muted)]">
              <span>
                Module: <strong className="text-[var(--text-primary)]">{draftState.affectedModule}</strong>
              </span>
              <span>•</span>
              <span>
                Priority: <strong className="text-[var(--text-primary)]">{draftState.priority}</strong>
              </span>
            </div>
          </div>
        )}

        {isPending ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => confirmProposedReport(messageId, proposal, 'SUBMIT', draftState)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-semibold bg-[#16A34A] hover:bg-[#15803D] text-white transition-colors disabled:opacity-60"
            >
              {isProcessing ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3 h-3" />
              )}
              <span>Confirm &amp; Submit</span>
            </button>

            <button
              type="button"
              disabled={isProcessing}
              onClick={() =>
                setEditingReportId((prev) =>
                  prev === proposal.proposalId ? null : proposal.proposalId
                )
              }
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-medium bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-default)] transition-colors"
            >
              <Edit3 className="w-2.5 h-2.5" />
              <span>{isEditing ? 'Done' : 'Edit'}</span>
            </button>

            <button
              type="button"
              disabled={isProcessing}
              onClick={() => confirmProposedReport(messageId, proposal, 'CANCEL')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-medium bg-[var(--bg-surface)] hover:bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border border-[var(--status-critical-border)] transition-colors"
            >
              <XCircle className="w-3 h-3" />
              <span>Cancel</span>
            </button>
          </div>
        ) : (
          <div
            className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[10px] font-medium border ${
              proposal.status === 'SUBMITTED'
                ? 'bg-[var(--status-success-bg)] border-[var(--status-success-border)] text-[var(--status-success-text)]'
                : 'bg-[var(--bg-subtle)] border-[var(--border-default)] text-[var(--text-muted)]'
            }`}
          >
            {proposal.status === 'SUBMITTED' ? (
              <CheckCircle2 className="w-3 h-3 shrink-0" />
            ) : (
              <XCircle className="w-3 h-3 shrink-0" />
            )}
            <span>
              {proposal.executionMessage || `Report status: ${proposal.status}`}
            </span>
          </div>
        )}
      </div>
    );
  };

  const renderProposalCard = (messageId: string, action: AssistantProposedAction) => {
    const isProcessing = actionProcessingId === action.proposalId;
    const isPending = action.status === 'PENDING';
    const isEditing = editingProposalId === action.proposalId;
    const currentNotes = editedNotesMap[action.proposalId] ?? action.suggestedNotes;

    const actionVerb =
      action.actionType === 'ACKNOWLEDGE_EVENT'
        ? 'Acknowledge Incident'
        : action.actionType === 'RESOLVE_EVENT'
          ? 'Resolve Incident'
          : 'Reopen Incident';

    return (
      <div
        key={action.proposalId}
        className="mt-2 rounded-lg border border-[var(--accent-soft-border)] bg-[var(--accent-soft)] p-2.5 space-y-2"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide bg-[var(--bg-surface)] text-[var(--accent-soft-text)] border border-[var(--accent-soft-border)]">
              <ShieldCheck className="w-2.5 h-2.5" />
              Approval Required
            </span>
            <p className="text-[11px] font-bold text-[var(--text-primary)] mt-1">
              {actionVerb}: {action.targetLabel}
            </p>
            <p className="text-[10px] text-[var(--text-secondary)] mt-0.5">{action.reason}</p>
          </div>
          {action.severity && <Badge variant="severity" severity={action.severity} />}
        </div>

        <div className="text-[10px] text-[var(--text-muted)] flex flex-wrap gap-1.5">
          {action.siteId && (
            <span className="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-default)]">
              Site: <strong className="text-[var(--text-primary)]">{action.siteId}</strong>
            </span>
          )}
          {action.deviceId && (
            <span className="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-default)]">
              Device: <strong className="text-[var(--text-primary)]">{action.deviceId}</strong>
            </span>
          )}
          {action.currentStatus && (
            <span className="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-default)]">
              Status: <strong className="text-[var(--text-primary)]">{action.currentStatus}</strong>
            </span>
          )}
        </div>

        {isPending ? (
          canExecuteActions ? (
            <div className="space-y-1.5 pt-0.5">
              {isEditing ? (
                <textarea
                  rows={2}
                  value={currentNotes}
                  onChange={(e) =>
                    setEditedNotesMap((prev) => ({
                      ...prev,
                      [action.proposalId]: e.target.value,
                    }))
                  }
                  className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                  placeholder="Edit operator confirmation notes..."
                />
              ) : (
                <div className="rounded-md bg-[var(--bg-surface)] border border-[var(--border-default)] px-2 py-1 text-[10px] text-[var(--text-secondary)]">
                  <span className="font-semibold text-[var(--text-primary)]">Note: </span>
                  {currentNotes}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => decideProposedAction(messageId, action, 'APPROVE', currentNotes)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-semibold bg-[#16A34A] hover:bg-[#15803D] text-white transition-colors disabled:opacity-60"
                >
                  {isProcessing ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3 h-3" />
                  )}
                  <span>Approve</span>
                </button>

                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() =>
                    setEditingProposalId((prev) =>
                      prev === action.proposalId ? null : action.proposalId
                    )
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-medium bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-default)] transition-colors"
                >
                  <Edit3 className="w-2.5 h-2.5" />
                  <span>{isEditing ? 'Done' : 'Edit Notes'}</span>
                </button>

                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => decideProposedAction(messageId, action, 'REJECT', currentNotes)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-medium bg-[var(--bg-surface)] hover:bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border border-[var(--status-critical-border)] transition-colors"
                >
                  <XCircle className="w-3 h-3" />
                  <span>Reject</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[10px] text-[var(--text-muted)] bg-[var(--bg-surface)] px-2 py-1.5 rounded-md border border-[var(--border-default)]">
              <Lock className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
              <span>
                Read-only role ({role || 'VIEWER'}): State changes require Engineer or Administrator permission.
              </span>
            </div>
          )
        ) : (
          <div
            className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[10px] font-medium border ${
              action.status === 'EXECUTED' || action.status === 'APPROVED'
                ? 'bg-[var(--status-success-bg)] border-[var(--status-success-border)] text-[var(--status-success-text)]'
                : 'bg-[var(--bg-subtle)] border-[var(--border-default)] text-[var(--text-muted)]'
            }`}
          >
            {action.status === 'EXECUTED' || action.status === 'APPROVED' ? (
              <CheckCircle2 className="w-3 h-3 shrink-0" />
            ) : (
              <XCircle className="w-3 h-3 shrink-0" />
            )}
            <span>
              {action.executionMessage ||
                (action.status === 'REJECTED'
                  ? 'Recommendation rejected by operator.'
                  : `Action status: ${action.status}`)}
            </span>
          </div>
        )}
      </div>
    );
  };

  const renderAssistantMessage = (msg: AssistantMessage) => {
    const s = msg.structured;

    return (
      <div className="glass-surface rounded-2xl rounded-tl-sm p-3 space-y-2.5">
        {!msg.outOfScope && !msg.noData && (
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--border-default)]">
            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--accent-soft)] text-[var(--accent-soft-text)] border border-[var(--accent-soft-border)]">
                <Sparkles className="w-2.5 h-2.5" />
                App360 AI
              </span>
              {msg.cached && (
                <span className="px-1.5 py-0.5 rounded text-[10px] bg-[var(--bg-subtle)] text-[var(--text-muted)] border border-[var(--border-default)]">
                  Cached
                </span>
              )}
            </div>
            {msg.model && (
              <span className="text-[10px] text-[var(--text-muted)] font-mono truncate max-w-[125px]">
                {msg.model}
              </span>
            )}
          </div>
        )}

        <div
          className={`text-xs leading-relaxed whitespace-pre-wrap break-words ${
            msg.outOfScope || msg.noData
              ? 'text-[var(--text-secondary)] font-medium flex items-center gap-1.5'
              : 'text-[var(--text-primary)]'
          }`}
        >
          {(msg.outOfScope || msg.noData) && (
            <Info className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
          )}
          <span>{msg.content}</span>
        </div>

        {/* Confirmed System Facts */}
        {s?.confirmedFacts && s.confirmedFacts.length > 0 && (
          <div className="rounded-lg border border-[var(--status-success-border)] bg-[var(--status-success-bg)] p-2.5 space-y-1.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--status-success-text)] flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" />
              {msg.intent === 'VISION_ANALYSIS'
                ? 'Visible Findings (Uploaded Image)'
                : 'Confirmed System Data'}
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {s.confirmedFacts.map((fact, idx) => (
                <div
                  key={idx}
                  className="bg-[var(--bg-surface)] rounded-md px-2 py-1 border border-[var(--status-success-border)]"
                >
                  <p className="text-[10px] text-[var(--text-muted)] truncate">{fact.label}</p>
                  <p className="text-[11px] font-semibold tabular-nums text-[var(--text-primary)] truncate">
                    {fact.value}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Alert Description Card */}
        {s?.alertDetails && (
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold text-[var(--text-primary)] truncate">
                {s.alertDetails.alarmName}
              </p>
              <div className="flex items-center gap-1 shrink-0">
                <Badge variant="severity" severity={s.alertDetails.severity} />
                <Badge variant="status" status={s.alertDetails.status} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1 text-[10px] text-[var(--text-secondary)]">
              <div className="truncate">
                <span className="text-[var(--text-muted)]">Device: </span>
                <strong className="text-[var(--text-primary)]">{s.alertDetails.deviceInfo}</strong>
              </div>
              <div className="truncate">
                <span className="text-[var(--text-muted)]">Site: </span>
                <strong className="text-[var(--text-primary)]">{s.alertDetails.siteInfo}</strong>
              </div>
              <div className="col-span-2">
                <span className="text-[var(--text-muted)]">Timestamp: </span>
                <span className="font-mono text-[9px] text-[var(--text-primary)]">
                  {s.alertDetails.timestamp}
                </span>
              </div>
            </div>
            <div className="bg-[var(--bg-surface)] rounded p-1.5 border border-[var(--border-default)] space-y-0.5">
              <p className="text-[9px] font-semibold uppercase text-[var(--text-muted)]">
                Technical Description
              </p>
              <p className="text-[10px] text-[var(--text-primary)]">
                {s.alertDetails.technicalDescription}
              </p>
            </div>
            <div className="bg-[var(--bg-surface)] rounded p-1.5 border border-[var(--border-default)] space-y-0.5">
              <p className="text-[9px] font-semibold uppercase text-[var(--accent-primary)]">
                Simplified Explanation
              </p>
              <p className="text-[10px] text-[var(--text-secondary)]">
                {s.alertDetails.simplifiedExplanation}
              </p>
            </div>
          </div>
        )}

        {/* Incident Summary Card */}
        {s?.incidentSummary && (
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold text-[var(--text-primary)]">
                {s.incidentSummary.eventId}
              </p>
              <Badge variant="status" status={s.incidentSummary.incidentStatus} />
            </div>
            <div className="grid grid-cols-3 gap-1 text-[10px]">
              <div className="bg-[var(--bg-surface)] px-1.5 py-1 rounded border border-[var(--border-default)]">
                <p className="text-[9px] text-[var(--text-muted)]">Alerts</p>
                <p className="font-bold text-[var(--text-primary)]">
                  {s.incidentSummary.relatedAlertCount}
                </p>
              </div>
              <div className="bg-[var(--bg-surface)] px-1.5 py-1 rounded border border-[var(--border-default)]">
                <p className="text-[9px] text-[var(--text-muted)]">Site</p>
                <p className="font-bold text-[var(--text-primary)] truncate">
                  {s.incidentSummary.commonSite}
                </p>
              </div>
              <div className="bg-[var(--bg-surface)] px-1.5 py-1 rounded border border-[var(--border-default)]">
                <p className="text-[9px] text-[var(--text-muted)]">Device</p>
                <p className="font-bold text-[var(--text-primary)] truncate">
                  {s.incidentSummary.commonDevice}
                </p>
              </div>
            </div>
            {s.incidentSummary.possibleCommonRootCause && (
              <div className="text-[10px] text-[var(--text-secondary)]">
                <span className="font-semibold text-[var(--text-primary)]">
                  Possible Root Cause:{' '}
                </span>
                {s.incidentSummary.possibleCommonRootCause}
              </div>
            )}
            {s.incidentSummary.potentialImpact && (
              <div className="text-[10px] text-[var(--text-secondary)]">
                <span className="font-semibold text-[var(--text-primary)]">
                  Potential Impact:{' '}
                </span>
                {s.incidentSummary.potentialImpact}
              </div>
            )}
            {s.incidentSummary.recommendedNextSteps?.length > 0 && (
              <div>
                <p className="text-[9px] font-semibold uppercase text-[var(--text-muted)] mb-0.5">
                  Recommended Next Steps (Suggestion)
                </p>
                <ul className="space-y-0.5">
                  {s.incidentSummary.recommendedNextSteps.map((step, i) => (
                    <li
                      key={i}
                      className="text-[10px] text-[var(--text-secondary)] flex items-start gap-1"
                    >
                      <ChevronRight className="w-2.5 h-2.5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* AI Insights & Preventive Suggestions */}
        {s?.aiInsights &&
          (s.aiInsights.possibleCauses?.length ||
            s.aiInsights.troubleshootingSteps?.length ||
            s.aiInsights.preventiveSuggestions?.length ||
            s.aiInsights.potentialImpact) && (
            <div className="rounded-lg border border-[var(--status-minor-border)] bg-[var(--status-minor-bg)] p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--status-minor-text)] flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  AI Suggestion (Unconfirmed)
                </span>
              </div>

              {s.aiInsights.possibleCauses && s.aiInsights.possibleCauses.length > 0 && (
                <div>
                  <p className="text-[9px] font-semibold text-[var(--status-minor-text)]">
                    Possible Causes
                  </p>
                  <ul className="mt-0.5 space-y-0.5">
                    {s.aiInsights.possibleCauses.map((c, i) => (
                      <li key={i} className="text-[10px] text-[var(--text-secondary)]">
                        • {c}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {s.aiInsights.potentialImpact && (
                <p className="text-[10px] text-[var(--text-secondary)]">
                  <strong className="text-[var(--status-minor-text)]">Impact: </strong>
                  {s.aiInsights.potentialImpact}
                </p>
              )}

              {s.aiInsights.troubleshootingSteps &&
                s.aiInsights.troubleshootingSteps.length > 0 && (
                  <div>
                    <p className="text-[9px] font-semibold text-[var(--status-minor-text)]">
                      Suggested Troubleshooting
                    </p>
                    <ul className="mt-0.5 space-y-0.5">
                      {s.aiInsights.troubleshootingSteps.map((st, i) => (
                        <li key={i} className="text-[10px] text-[var(--text-secondary)]">
                          {i + 1}. {st}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

              {s.aiInsights.preventiveSuggestions &&
                s.aiInsights.preventiveSuggestions.length > 0 && (
                  <div>
                    <p className="text-[9px] font-semibold text-[var(--status-minor-text)]">
                      Preventive Recommendations (Suggested)
                    </p>
                    <ul className="mt-0.5 space-y-0.5">
                      {s.aiInsights.preventiveSuggestions.map((p, i) => (
                        <li key={i} className="text-[10px] text-[var(--text-secondary)]">
                          • {p}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

              <p className="text-[9px] italic text-[var(--status-minor-text)] opacity-85">
                {s.aiInsights.disclaimer}
              </p>
            </div>
          )}

        {s?.chart && renderChartCard(s.chart)}

        {s?.report && renderReportCard(s.report, s.csvExport)}

        {s?.suggestedActions && s.suggestedActions.length > 0 && (
          <div className="pt-0.5 space-y-1">
            <p className="text-[9px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Suggested Actions
            </p>
            <div className="flex flex-wrap gap-1">
              {s.suggestedActions.map((actionText) => (
                <button
                  key={actionText}
                  type="button"
                  disabled={isLoading}
                  onClick={() => sendMessage(actionText)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--accent-soft)] hover:bg-[var(--accent-btn)] hover:text-white text-[var(--accent-soft-text)] border border-[var(--accent-soft-border)] text-[10px] font-medium transition-colors disabled:opacity-50"
                >
                  <span>{actionText}</span>
                  <ChevronRight className="w-2.5 h-2.5 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        )}

        {!s?.report && s?.csvExport && renderCsvCard(s.csvExport)}

        {s?.navigation?.path && (
          <div className="rounded-lg border border-[var(--accent-soft-border)] bg-[var(--accent-soft)] p-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Compass className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-[var(--text-primary)] truncate">
                  {s.navigation.label}
                </p>
                {s.navigation.description && (
                  <p className="text-[10px] text-[var(--text-secondary)] truncate">
                    {s.navigation.description}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigateToRoute(s.navigation!.path)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-semibold bg-[var(--accent-btn)] hover:bg-[var(--accent-btn-hover)] text-white transition-colors shrink-0"
            >
              <span>Open</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>
        )}

        {s?.proposedReport && renderReportProposalCard(msg.id, s.proposedReport)}

        {s?.proposedActions?.map((action) => renderProposalCard(msg.id, action))}
      </div>
    );
  };

  return (
    <>
      {/* Collapsed State: Floating Animated AI Assistant Button + Dismissible Hint */}
      {!isOpen && (
        <div className="fixed bottom-5 right-5 z-[45] flex items-center gap-2.5">
          {showPageHint && (
            <div
              role="status"
              className="glass-elevated animate-toast-in hidden sm:flex items-center gap-2 rounded-full pl-3 pr-2 py-1.5 border border-[var(--accent-soft-border)] text-[11px] font-medium text-[var(--text-primary)] shadow-[var(--shadow-dropdown)]"
            >
              <button
                type="button"
                onClick={() => {
                  dismissPageHint();
                  openDrawer();
                }}
                className="hover:text-[var(--accent-primary)] transition-colors text-left"
              >
                Need help with <strong className="text-[var(--accent-primary)]">{getContextLabel(pageContext.pathname)}</strong>?
              </button>
              <button
                type="button"
                onClick={dismissPageHint}
                aria-label="Dismiss assistant suggestion"
                className="p-0.5 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          <div className="relative group animate-copilot-float">
            {/* Soft Violet Radial Glow Halo */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -inset-1.5 rounded-full bg-[#7C3AED]/30 blur-md animate-copilot-glow"
            />

            <div
              role="tooltip"
              className="pointer-events-none absolute right-14 top-1/2 -translate-y-1/2 whitespace-nowrap rounded-lg border border-[var(--glass-border)] bg-[var(--glass-elevated-bg)] backdrop-blur-md px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] shadow-[var(--shadow-dropdown)] opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 hidden sm:block"
            >
              App360 AI Copilot
            </div>

            <button
              ref={launcherRef}
              type="button"
              onClick={() => {
                dismissPageHint();
                toggleDrawer();
              }}
              aria-label="Open App360 AI Copilot"
              aria-expanded={isOpen}
              aria-controls="app360-copilot-dialog"
              title="Open App360 AI Copilot"
              className="relative flex h-12 w-12 items-center justify-center rounded-full bg-white/95 dark:bg-[#241F42]/95 hover:bg-white dark:hover:bg-[#2D2752] border border-[var(--accent-primary)]/45 shadow-[0_10px_28px_-4px_rgba(124,58,237,0.45)] hover:shadow-[0_14px_34px_-4px_rgba(124,58,237,0.62)] hover:scale-105 active:scale-95 transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
            >
              <AppLogo variant="symbol" size="sm" framed={false} priority />
              <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[var(--bg-surface)]" />
            </button>
          </div>
        </div>
      )}

      {/* Expanded State: Compact Floating Widget (380x540 desktop, near-full-screen mobile) */}
      {isOpen && (
        <>
          <div
            onClick={closeDrawer}
            aria-hidden="true"
            className="fixed inset-0 z-[44] bg-slate-950/40 backdrop-blur-[1px] sm:hidden"
          />

          <section
            id="app360-copilot-dialog"
            role="dialog"
            aria-modal="false"
            aria-labelledby="app360-copilot-title"
            className={`glass-elevated animate-copilot-open fixed inset-2 sm:inset-auto sm:right-5 sm:bottom-5 z-[45] ${
              isHistoryOpen ? 'sm:w-[640px]' : 'sm:w-[396px]'
            } sm:h-[560px] sm:max-w-[calc(100vw-32px)] sm:max-h-[calc(100vh-100px)] rounded-2xl border border-[var(--accent-soft-border)] flex flex-col overflow-hidden transition-[width] duration-200`}
          >
            {/* Compact Header */}
            <div className="px-3.5 py-2.5 bg-[var(--glass-subtle-bg)] backdrop-blur-md text-[var(--text-primary)] border-b border-[var(--glass-border)] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <AppLogo variant="symbol" size="xs" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2
                      id="app360-copilot-title"
                      className="text-xs font-bold tracking-tight truncate text-[var(--text-primary)]"
                    >
                      App360 AI Copilot
                    </h2>
                    <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-[var(--accent-soft)] text-[var(--accent-soft-text)] border border-[var(--accent-soft-border)] shrink-0">
                      {role || 'USER'}
                    </span>
                  </div>
                  <p className="text-[10px] text-[var(--text-muted)] truncate">
                    {activeConversationId
                      ? activeConversationTitle
                      : `${getContextLabel(pageContext.pathname)}${
                          pageContext.siteId ? ` • ${pageContext.siteId}` : ''
                        }${pageContext.deviceId ? ` • ${pageContext.deviceId}` : ''}`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const next = !isHistoryOpen;
                    setIsHistoryOpen(next);
                    if (next) refreshConversations();
                  }}
                  title="Chat History"
                  aria-label="Toggle chat history"
                  aria-pressed={isHistoryOpen}
                  className={`relative p-1.5 rounded-md transition-colors ${
                    isHistoryOpen
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  {conversations.length > 0 && (
                    <span className="absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    startNewChat();
                    setPendingImage(null);
                    setImageError(null);
                    setIsHistoryOpen(false);
                  }}
                  title="New Chat"
                  aria-label="Start new conversation"
                  className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--accent-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5" />
                </button>
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      clearChat();
                      setPendingImage(null);
                      setImageError(null);
                    }}
                    title="Clear view & start new chat"
                    aria-label="Clear view"
                    className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeDrawer}
                  title="Minimize"
                  aria-label="Minimize AI Copilot"
                  className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={closeDrawer}
                  title="Close"
                  aria-label="Close AI Copilot"
                  className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Body Split: Collapsible Conversation History + Active Chat Column */}
            <div className="flex-1 min-h-0 flex overflow-hidden">
              {isHistoryOpen && (
                <aside className="w-full sm:w-[235px] shrink-0 border-r border-[var(--glass-border)] bg-[var(--glass-subtle-bg)] flex flex-col overflow-hidden">
                  <div className="p-2.5 space-y-2 border-b border-[var(--glass-border)] shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        startNewChat();
                        setPendingImage(null);
                        setImageError(null);
                        if (window.innerWidth < 640) setIsHistoryOpen(false);
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--accent-btn)] hover:bg-[var(--accent-btn-hover)] text-white text-[11px] font-semibold transition-colors"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                      <span>New Chat</span>
                    </button>

                    <div className="relative">
                      <Search className="w-3 h-3 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={historySearch}
                        onChange={(e) => setHistorySearch(e.target.value)}
                        placeholder="Search chats..."
                        aria-label="Search conversations"
                        className="w-full pl-7 pr-6 py-1 rounded-lg bg-[var(--glass-bg)] border border-[var(--glass-border)] text-[11px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)]"
                      />
                      {historySearch && (
                        <button
                          type="button"
                          onClick={() => setHistorySearch('')}
                          aria-label="Clear search"
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
                    {isHistoryLoading && conversations.length === 0 ? (
                      <div className="py-8 flex items-center justify-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-primary)]" />
                        <span>Loading history...</span>
                      </div>
                    ) : conversations.length === 0 ? (
                      <div className="py-8 px-2 text-center text-[11px] text-[var(--text-muted)] space-y-1">
                        <History className="w-5 h-5 mx-auto opacity-50" />
                        <p>
                          {historySearch
                            ? 'No conversations match your search.'
                            : 'No saved conversations yet.'}
                        </p>
                      </div>
                    ) : (
                      conversations.map((conv) => {
                        const isActive = conv.conversationId === activeConversationId;
                        const isRenaming = renamingId === conv.conversationId;
                        const isDeleting = confirmDeleteId === conv.conversationId;

                        return (
                          <div
                            key={conv.conversationId}
                            className={`group/conv rounded-xl p-2 border transition-all ${
                              isActive
                                ? 'bg-[var(--accent-soft)] border-[var(--accent-soft-border)]'
                                : 'bg-transparent border-transparent hover:bg-[var(--bg-hover)] hover:border-[var(--glass-border)]'
                            }`}
                          >
                            {isRenaming ? (
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  value={renameDraft}
                                  maxLength={140}
                                  autoFocus
                                  onChange={(e) => setRenameDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleCommitRename(conv.conversationId);
                                    } else if (e.key === 'Escape') {
                                      setRenamingId(null);
                                    }
                                  }}
                                  className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-[var(--glass-bg)] border border-[var(--accent-primary)] text-[11px] text-[var(--text-primary)] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleCommitRename(conv.conversationId)}
                                  aria-label="Save title"
                                  className="p-1 rounded text-[var(--status-success-text)] hover:bg-[var(--status-success-bg)]"
                                >
                                  <Check className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRenamingId(null)}
                                  aria-label="Cancel rename"
                                  className="p-1 rounded text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            ) : isDeleting ? (
                              <div className="flex items-center justify-between gap-1 text-[10px]">
                                <span className="text-[var(--status-critical-text)] font-semibold truncate">
                                  Delete chat?
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      setConfirmDeleteId(null);
                                      await deleteConversation(conv.conversationId);
                                    }}
                                    className="px-1.5 py-0.5 rounded bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border border-[var(--status-critical-border)] font-semibold"
                                  >
                                    Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-1.5 py-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                                  >
                                    No
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-start justify-between gap-1.5">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await selectConversation(conv.conversationId);
                                    if (window.innerWidth < 640) setIsHistoryOpen(false);
                                  }}
                                  className="flex-1 min-w-0 text-left"
                                >
                                  <p
                                    className={`text-[11px] font-semibold truncate ${
                                      isActive
                                        ? 'text-[var(--accent-primary)]'
                                        : 'text-[var(--text-primary)]'
                                    }`}
                                  >
                                    {conv.title}
                                  </p>
                                  <div className="mt-0.5 flex items-center justify-between gap-1 text-[9px] text-[var(--text-muted)]">
                                    <span className="truncate">
                                      {conv.lastMessagePreview || 'Saved conversation'}
                                    </span>
                                    <span className="shrink-0 tabular-nums">
                                      {formatShortTimestamp(conv.updatedAt)}
                                    </span>
                                  </div>
                                </button>

                                <div className="flex items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover/conv:opacity-100 transition-opacity shrink-0">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setConfirmDeleteId(null);
                                      setRenamingId(conv.conversationId);
                                      setRenameDraft(conv.title);
                                    }}
                                    title="Rename conversation"
                                    aria-label={`Rename ${conv.title}`}
                                    className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--accent-primary)] hover:bg-[var(--bg-surface)]"
                                  >
                                    <Pencil className="w-2.5 h-2.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setRenamingId(null);
                                      setConfirmDeleteId(conv.conversationId);
                                    }}
                                    title="Delete conversation"
                                    aria-label={`Delete ${conv.title}`}
                                    className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--status-critical-text)] hover:bg-[var(--bg-surface)]"
                                  >
                                    <Trash2 className="w-2.5 h-2.5" />
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </aside>
              )}

              {/* Active Chat Column */}
              <div
                className={`flex-1 min-w-0 flex flex-col overflow-hidden ${
                  isHistoryOpen ? 'hidden sm:flex' : 'flex'
                }`}
              >
                {/* Compact Report Bar */}
                <div className="px-3 py-2 bg-[var(--glass-subtle-bg)] border-b border-[var(--glass-border)] flex items-center gap-1.5 shrink-0">
                  <select
                    value={selectedReport}
                    onChange={(e) => setSelectedReport(e.target.value as ReportType)}
                    aria-label="Select AI Report Type"
                    className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-[var(--glass-bg)] border border-[var(--glass-border)] text-[11px] font-medium text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                  >
                    {REPORT_OPTIONS.map((opt) => (
                      <option key={opt.type} value={opt.type}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => generateReport(selectedReport)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[var(--accent-btn)] hover:bg-[var(--accent-btn-hover)] text-white transition-colors disabled:opacity-50 shrink-0"
                  >
                    <FileBarChart2 className="w-3 h-3" />
                    <span>Report</span>
                  </button>
                </div>

                {/* Scrollable Messages Area */}
                <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5 bg-transparent">
                  {isConversationLoading ? (
                    <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                      <Loader2 className="w-5 h-5 animate-spin text-[var(--accent-primary)]" />
                      <span>Restoring conversation history...</span>
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="space-y-2.5">
                      <div className="glass-surface rounded-xl p-3 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-[var(--text-primary)]">
                            <AppLogo variant="symbol" size="xs" framed={false} className="scale-90" />
                            <p className="text-xs font-bold">Welcome to App360 AI Copilot</p>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[9px] text-[var(--status-success-text)] font-semibold shrink-0">
                            <ShieldCheck className="w-3 h-3" />
                            RBAC
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                          Ask about live alarms, correlated incidents, site/device health, reports, or
                          upload an App360 screenshot (PNG/JPG/WEBP) for AI vision analysis.
                        </p>
                      </div>

                      <div className="space-y-1">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] px-0.5">
                          Suggested Queries
                        </p>
                        <div className="grid grid-cols-1 gap-1.5">
                          {QUICK_PROMPTS.map((q) => (
                            <button
                              key={q}
                              type="button"
                              disabled={isLoading}
                              onClick={() => sendMessage(q)}
                              className="glass-surface text-left px-2.5 py-2 rounded-xl hover:bg-[var(--accent-soft)] hover:border-[var(--accent-soft-border)] text-xs font-medium text-[var(--text-primary)] flex items-center justify-between gap-2 transition-all active:scale-[0.99]"
                            >
                              <span className="truncate">{q}</span>
                              <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          msg.role === 'user' ? 'items-end' : 'items-start'
                        }`}
                      >
                        {msg.role === 'user' ? (
                          <div className="max-w-[85%] bg-[var(--accent-btn)] text-white rounded-xl rounded-tr-sm px-3 py-2 text-xs leading-relaxed shadow-sm break-words space-y-2">
                            {msg.imageReference && (
                              <AuthenticatedImage
                                imageRef={msg.imageReference}
                                onPreview={(src, title) => setLightboxImage({ src, title })}
                              />
                            )}
                            {msg.content && <p>{msg.content}</p>}
                          </div>
                        ) : (
                          <div className="w-full">{renderAssistantMessage(msg)}</div>
                        )}
                        <span className="text-[10px] text-[var(--text-muted)] mt-0.5 px-1">
                          {new Date(msg.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    ))
                  )}

                  {(isLoading || isUploadingImage) && (
                    <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl rounded-tl-sm p-3 shadow-[var(--shadow-card)] flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                      <div className="flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 text-[var(--accent-primary)] animate-spin shrink-0" />
                        <span>
                          {isUploadingImage
                            ? 'Uploading screenshot securely...'
                            : messages[messages.length - 1]?.imageReference
                              ? 'Analyzing screenshot with App360 Vision AI...'
                              : 'Analyzing authorized App360 telemetry...'}
                        </span>
                      </div>
                      <span className="flex items-center gap-1" aria-hidden="true">
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)] animate-pulse" />
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)]/60 animate-pulse" />
                      </span>
                    </div>
                  )}

                  {error && (
                    <div className="animate-toast-in rounded-lg border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-2.5 text-xs text-[var(--status-critical-text)] flex items-start justify-between gap-2">
                      <div className="flex items-start gap-1.5 min-w-0">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span className="break-words">{error}</span>
                      </div>
                      <button
                        type="button"
                        onClick={retryLastMessage}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--status-critical-border)] text-[10px] font-semibold text-[var(--status-critical-text)] hover:opacity-90 active:scale-[0.98] transition-all shrink-0"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Retry</span>
                      </button>
                    </div>
                  )}

                  <div ref={messagesEndRef} />
                </div>

                {/* Fixed Bottom Input Composer + Image Preview */}
                <form
                  onSubmit={handleSubmit}
                  className="p-2.5 bg-[var(--glass-subtle-bg)] backdrop-blur-md border-t border-[var(--glass-border)] shrink-0 space-y-1.5"
                >
                  {imageError && (
                    <div className="rounded-lg border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] px-2.5 py-1.5 text-[10px] text-[var(--status-critical-text)] flex items-center justify-between gap-2">
                      <span className="truncate">{imageError}</span>
                      <button
                        type="button"
                        onClick={() => setImageError(null)}
                        aria-label="Dismiss upload error"
                        className="shrink-0"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  {pendingImage && (
                    <div className="rounded-xl border border-[var(--accent-soft-border)] bg-[var(--accent-soft)] p-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={pendingImage.dataUrl}
                          alt={pendingImage.fileName}
                          className="w-10 h-10 rounded-lg object-cover border border-[var(--glass-border)] shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold text-[var(--text-primary)] truncate">
                            {pendingImage.fileName}
                          </p>
                          <p className="text-[9px] text-[var(--text-muted)] tabular-nums">
                            {Math.max(1, Math.round(pendingImage.sizeBytes / 1024))} KB • Ready for AI Vision
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          title="Replace image"
                          aria-label="Replace selected image"
                          className="px-2 py-1 rounded-md text-[10px] font-semibold bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-default)] transition-colors"
                        >
                          Replace
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPendingImage(null);
                            setImageError(null);
                          }}
                          title="Remove image"
                          aria-label="Remove selected image"
                          className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--status-critical-text)] hover:bg-[var(--bg-surface)] transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleImageFileSelect}
                    className="sr-only"
                    aria-label="Upload App360 screenshot"
                  />

                  <div className="flex items-end gap-1.5">
                    <button
                      type="button"
                      disabled={isLoading || isUploadingImage}
                      onClick={() => fileInputRef.current?.click()}
                      title="Upload App360 screenshot (PNG, JPG, WEBP up to 4 MB)"
                      aria-label="Upload image"
                      className="h-9 w-9 rounded-xl bg-[var(--glass-bg)] hover:bg-[var(--accent-soft)] border border-[var(--glass-border)] hover:border-[var(--accent-soft-border)] text-[var(--text-muted)] hover:text-[var(--accent-primary)] disabled:opacity-40 flex items-center justify-center transition-all shrink-0"
                    >
                      <ImagePlus className="w-4 h-4" />
                    </button>
                    <textarea
                      ref={textareaRef}
                      rows={1}
                      maxLength={1000}
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={handleKeyDown}
                      placeholder={
                        pendingImage
                          ? 'Ask a question about this screenshot...'
                          : 'Ask about App360 alarms, sites, or upload screenshot...'
                      }
                      className="flex-1 min-h-[38px] max-h-[84px] resize-none rounded-xl bg-[var(--glass-bg)] border border-[var(--glass-border)] px-2.5 py-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:bg-[var(--glass-elevated-bg)] focus:ring-2 focus:ring-[var(--accent-primary)]/18 transition-all"
                    />
                    <button
                      type="submit"
                      disabled={(!input.trim() && !pendingImage) || isLoading || isUploadingImage}
                      aria-label="Send message"
                      className="h-9 w-9 rounded-lg bg-[var(--accent-btn)] hover:bg-[var(--accent-btn-hover)] active:scale-95 disabled:opacity-40 text-white flex items-center justify-center transition-all shrink-0"
                    >
                      {isLoading || isUploadingImage ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                  <p className="text-[10px] text-[var(--text-muted)] text-center">
                    App360-only AI • Vision supports PNG/JPG/WEBP (max 4 MB)
                  </p>
                </form>
              </div>
            </div>
          </section>

          {/* Image Lightbox Modal */}
          <Modal
            isOpen={Boolean(lightboxImage)}
            onClose={() => setLightboxImage(null)}
            title={lightboxImage?.title || 'Screenshot Preview'}
            maxWidth="2xl"
          >
            {lightboxImage && (
              <div className="flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={lightboxImage.src}
                  alt={lightboxImage.title}
                  className="max-h-[70vh] w-auto rounded-xl border border-[var(--glass-border)] object-contain"
                />
              </div>
            )}
          </Modal>
        </>
      )}
    </>
  );
};

export default AiAssistantDrawer;
