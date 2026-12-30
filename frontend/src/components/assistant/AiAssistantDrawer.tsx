'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  Bot,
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
} from 'lucide-react';
import { useAssistant } from '../../context/AssistantContext';
import { useAuth } from '../../context/AuthContext';
import Badge from '../common/Badge';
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
  AssistantReportBlock,
  ReportType,
} from '../../types/assistant';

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
    error,
    messages,
    pageContext,
    capabilities,
    actionProcessingId,
    toggleDrawer,
    closeDrawer,
    sendMessage,
    generateReport,
    retryLastMessage,
    clearChat,
    navigateToRoute,
    decideProposedAction,
  } = useAssistant();

  const [input, setInput] = useState('');
  const [selectedReport, setSelectedReport] = useState<ReportType>('DAILY_ALERT_SUMMARY');
  const [editingProposalId, setEditingProposalId] = useState<string | null>(null);
  const [editedNotesMap, setEditedNotesMap] = useState<Record<string, string>>({});

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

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
      setTimeout(() => textareaRef.current?.focus(), 120);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeDrawer();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, closeDrawer]);

  if (!isAuthenticated) {
    return null;
  }

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!input.trim() || isLoading) return;
    const prompt = input;
    setInput('');
    await sendMessage(prompt);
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
          CSV • {csvExport.rowCount} row{csvExport.rowCount === 1 ? '' : 's'} •{' '}
          {csvExport.headers.length} cols
        </p>
      </div>
      <button
        type="button"
        onClick={() => downloadCsv(csvExport.filename, csvExport.csvContent)}
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-semibold bg-[var(--accent-btn)] hover:bg-[var(--accent-btn-hover)] text-white transition-colors shrink-0"
      >
        <Download className="w-3 h-3" />
        <span>CSV</span>
      </button>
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
              disabled
              title="PDF export adapter hook ready for future release"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-default)] opacity-75 cursor-not-allowed shrink-0"
            >
              <Download className="w-2.5 h-2.5" />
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
      <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl rounded-tl-sm p-2.5 shadow-[var(--shadow-card)] space-y-2">
        {!msg.outOfScope && !msg.noData && (
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--border-default)]">
            <div className="flex items-center gap-1">
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-[var(--accent-soft)] text-[var(--accent-soft-text)] border border-[var(--accent-soft-border)]">
                <Sparkles className="w-2.5 h-2.5" />
                App360 AI
              </span>
              {msg.cached && (
                <span className="px-1.5 py-0.5 rounded text-[9px] bg-[var(--bg-subtle)] text-[var(--text-muted)] border border-[var(--border-default)]">
                  Cached
                </span>
              )}
            </div>
            {msg.model && (
              <span className="text-[9px] text-[var(--text-muted)] font-mono truncate max-w-[120px]">
                {msg.model}
              </span>
            )}
          </div>
        )}

        <div
          className={`text-[11px] leading-relaxed whitespace-pre-wrap break-words ${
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
          <div className="rounded-lg border border-[var(--status-success-border)] bg-[var(--status-success-bg)] p-2 space-y-1">
            <p className="text-[9px] font-bold uppercase tracking-wider text-[var(--status-success-text)] flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" />
              Confirmed System Data
            </p>
            <div className="grid grid-cols-2 gap-1">
              {s.confirmedFacts.map((fact, idx) => (
                <div
                  key={idx}
                  className="bg-[var(--bg-surface)] rounded px-2 py-1 border border-[var(--status-success-border)]"
                >
                  <p className="text-[9px] text-[var(--text-muted)] truncate">{fact.label}</p>
                  <p className="text-[10px] font-semibold text-[var(--text-primary)] truncate">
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
                <span className="text-[9px] font-bold uppercase tracking-wider text-[var(--status-minor-text)] flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  AI Analysis &amp; Suggestions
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

        {s?.proposedActions?.map((action) => renderProposalCard(msg.id, action))}
      </div>
    );
  };

  return (
    <>
      {/* Collapsed State: Small Circular Floating AI Assistant Button */}
      {!isOpen && (
        <div className="fixed bottom-5 right-5 z-[45] group">
          <div
            role="tooltip"
            className="pointer-events-none absolute right-14 top-1/2 -translate-y-1/2 whitespace-nowrap rounded-lg border border-[var(--border-default)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] shadow-[var(--shadow-dropdown)] opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 hidden sm:block"
          >
            App360 AI Copilot
          </div>

          <button
            type="button"
            onClick={toggleDrawer}
            aria-label="Open App360 AI Copilot"
            title="Open App360 AI Copilot"
            className="relative flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent-btn)] hover:bg-[var(--accent-btn-hover)] text-white border border-[var(--accent-soft-border)] shadow-[var(--shadow-dropdown)] hover:scale-105 active:scale-95 transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/50"
          >
            <Bot className="w-5 h-5" />
            <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[var(--bg-surface)]" />
          </button>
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
            role="dialog"
            aria-label="App360 AI Copilot"
            className="fixed inset-2 sm:inset-auto sm:right-5 sm:bottom-5 z-[45] sm:w-[380px] sm:h-[540px] sm:max-w-[calc(100vw-32px)] sm:max-h-[calc(100vh-100px)] rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-dropdown)] flex flex-col overflow-hidden"
          >
            {/* Compact Header */}
            <div className="px-3.5 py-2.5 bg-[var(--bg-elevated)] text-[var(--text-primary)] border-b border-[var(--border-default)] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-[var(--accent-btn)] flex items-center justify-center shadow-sm shrink-0">
                  <Sparkles className="w-3.5 h-3.5 text-white" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-xs font-bold tracking-tight truncate text-[var(--text-primary)]">
                      App360 AI Copilot
                    </h2>
                    <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-[var(--accent-soft)] text-[var(--accent-soft-text)] border border-[var(--accent-soft-border)] shrink-0">
                      {role || 'USER'}
                    </span>
                  </div>
                  <p className="text-[10px] text-[var(--text-muted)] truncate">
                    {getContextLabel(pageContext.pathname)}
                    {pageContext.siteId ? ` • ${pageContext.siteId}` : ''}
                    {pageContext.deviceId ? ` • ${pageContext.deviceId}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={clearChat}
                    title="Clear conversation history"
                    aria-label="Clear conversation history"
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

            {/* Compact Report Bar */}
            <div className="px-3 py-2 bg-[var(--bg-subtle)] border-b border-[var(--border-default)] flex items-center gap-1.5 shrink-0">
              <select
                value={selectedReport}
                onChange={(e) => setSelectedReport(e.target.value as ReportType)}
                aria-label="Select AI Report Type"
                className="flex-1 min-w-0 px-2 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-default)] text-[11px] font-medium text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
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
            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5 bg-[var(--bg-canvas)]">
              {messages.length === 0 ? (
                <div className="space-y-2.5">
                  <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl p-3 shadow-[var(--shadow-card)] space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[var(--text-primary)]">
                        <Bot className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                        <p className="text-xs font-bold">Welcome to App360 AI Copilot</p>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[9px] text-[var(--status-success-text)] font-semibold shrink-0">
                        <ShieldCheck className="w-3 h-3" />
                        RBAC
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                      Ask about live alarms, correlated incidents, site/device health, reports, or
                      preventive recommendations. Non-App360 queries are blocked automatically.
                    </p>
                  </div>

                  <div className="space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] px-0.5">
                      Suggested Queries
                    </p>
                    <div className="grid grid-cols-1 gap-1">
                      {QUICK_PROMPTS.map((q) => (
                        <button
                          key={q}
                          type="button"
                          disabled={isLoading}
                          onClick={() => sendMessage(q)}
                          className="text-left px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] border border-[var(--border-default)] hover:border-[var(--accent-soft-border)] text-[11px] font-medium text-[var(--text-primary)] flex items-center justify-between gap-2 transition-colors"
                        >
                          <span className="truncate">{q}</span>
                          <ChevronRight className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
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
                      <div className="max-w-[85%] bg-[var(--accent-btn)] text-white rounded-xl rounded-tr-sm px-3 py-2 text-[11px] leading-relaxed shadow-sm break-words">
                        {msg.content}
                      </div>
                    ) : (
                      <div className="w-full">{renderAssistantMessage(msg)}</div>
                    )}
                    <span className="text-[9px] text-[var(--text-muted)] mt-0.5 px-1">
                      {new Date(msg.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                ))
              )}

              {isLoading && (
                <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl rounded-tl-sm p-2.5 shadow-[var(--shadow-card)] flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                  <Loader2 className="w-3.5 h-3.5 text-[var(--accent-primary)] animate-spin shrink-0" />
                  <span>Analyzing authorized App360 telemetry...</span>
                </div>
              )}

              {error && (
                <div className="rounded-lg border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-2.5 text-[11px] text-[var(--status-critical-text)] flex items-start justify-between gap-2">
                  <div className="flex items-start gap-1.5 min-w-0">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span className="break-words">{error}</span>
                  </div>
                  <button
                    type="button"
                    onClick={retryLastMessage}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--status-critical-border)] text-[10px] font-semibold text-[var(--status-critical-text)] hover:opacity-90 shrink-0"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Retry</span>
                  </button>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Fixed Bottom Input Composer */}
            <form
              onSubmit={handleSubmit}
              className="p-2.5 bg-[var(--bg-surface)] border-t border-[var(--border-default)] shrink-0 space-y-1"
            >
              <div className="flex items-end gap-1.5">
                <textarea
                  ref={textareaRef}
                  rows={1}
                  maxLength={1000}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask about App360 alarms, sites, or reports..."
                  className="flex-1 min-h-[36px] max-h-[84px] resize-none rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] px-2.5 py-2 text-[11px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:bg-[var(--bg-surface)] focus:ring-2 focus:ring-[var(--accent-primary)]/15 transition-all"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || isLoading}
                  aria-label="Send message"
                  className="h-9 w-9 rounded-lg bg-[var(--accent-btn)] hover:bg-[var(--accent-btn-hover)] disabled:opacity-40 text-white flex items-center justify-center transition-colors shrink-0"
                >
                  {isLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
              <p className="text-[9px] text-[var(--text-muted)] text-center">
                App360-only AI • Enter to send, Shift+Enter for new line
              </p>
            </form>
          </section>
        </>
      )}
    </>
  );
};

export default AiAssistantDrawer;
