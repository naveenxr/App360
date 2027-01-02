'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { SERVER_EVENTS } from '../../constants/socketEvents';
import reportService from '../../services/reportService';
import Card from '../ui/Card';
import Button from '../ui/Button';
import Modal from '../common/Modal';
import { FieldLabel, Input, Select, Textarea } from '../ui/FormControls';
import { DataTableContainer, PaginationFooter } from '../ui/DataTable';
import { LoadingState, ErrorBanner } from '../ui/StatusStates';
import {
  Bug,
  Lightbulb,
  FileCheck2,
  Search,
  RefreshCw,
  Upload,
  X,
  CheckCircle2,
  Clock,
  ShieldAlert,
  Lock,
  Eye,
  Send,
  History,
  MessageSquare,
} from 'lucide-react';
import {
  AFFECTED_MODULE_OPTIONS,
  AffectedModule,
  REPORT_PRIORITY_OPTIONS,
  REPORT_STATUS_LABELS,
  ReportAdminSummaryCounts,
  ReportAttachment,
  ReportItem,
  ReportPriority,
  ReportStatus,
  ReportType,
} from '../../types/report';

type UserTab = 'BUG' | 'FEATURE_SUGGESTION' | 'MY_REPORTS';
type AdminFilterTab =
  | 'ALL'
  | 'BUG'
  | 'FEATURE_SUGGESTION'
  | 'PENDING_REVIEW'
  | 'IN_PROGRESS'
  | 'RESOLVED'
  | 'REJECTED';

const STATUS_BADGE_MAP: Record<ReportStatus, string> = {
  SUBMITTED: 'bg-[var(--accent-soft)] text-[var(--accent-soft-text)] border-[var(--accent-soft-border)]',
  UNDER_REVIEW: 'bg-[var(--status-info-bg)] text-[var(--status-info-text)] border-[var(--status-info-border)]',
  IN_PROGRESS: 'bg-[var(--status-minor-bg)] text-[var(--status-minor-text)] border-[var(--status-minor-border)]',
  RESOLVED: 'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-[var(--status-success-border)]',
  REJECTED: 'bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border-[var(--status-critical-border)]',
};

const PRIORITY_BADGE_MAP: Record<ReportPriority, string> = {
  LOW: 'bg-[var(--status-neutral-bg)] text-[var(--status-neutral-text)] border-[var(--status-neutral-border)]',
  MEDIUM: 'bg-[var(--status-info-bg)] text-[var(--status-info-text)] border-[var(--status-info-border)]',
  HIGH: 'bg-[var(--status-major-bg)] text-[var(--status-major-text)] border-[var(--status-major-border)]',
  CRITICAL: 'bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border-[var(--status-critical-border)]',
};

const ALLOWED_FILE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_FILE_BYTES = 1.5 * 1024 * 1024;

export const FeedbackReportsSection: React.FC = () => {
  const { role } = useAuth();
  const { socket } = useSocket();
  const pathname = usePathname();
  const isAdmin = role === 'ADMIN';

  // ---------------- NON-ADMIN STATE ----------------
  const [userTab, setUserTab] = useState<UserTab>('BUG');
  const [reportType, setReportType] = useState<ReportType>('BUG');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [affectedModule, setAffectedModule] = useState<AffectedModule>('Dashboard');
  const [priority, setPriority] = useState<ReportPriority>('MEDIUM');
  const [attachments, setAttachments] = useState<ReportAttachment[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<{ reportId: string; title: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [myReports, setMyReports] = useState<ReportItem[]>([]);
  const [myTotal, setMyTotal] = useState(0);
  const [myPage, setMyPage] = useState(1);
  const [myTotalPages, setMyTotalPages] = useState(1);
  const [myStatusFilter, setMyStatusFilter] = useState('');
  const [isLoadingMy, setIsLoadingMy] = useState(false);

  // ---------------- ADMIN STATE ----------------
  const [adminTab, setAdminTab] = useState<AdminFilterTab>('ALL');
  const [adminReports, setAdminReports] = useState<ReportItem[]>([]);
  const [adminSummary, setAdminSummary] = useState<ReportAdminSummaryCounts | null>(null);
  const [adminTotal, setAdminTotal] = useState(0);
  const [adminPage, setAdminPage] = useState(1);
  const [adminTotalPages, setAdminTotalPages] = useState(1);
  const [adminSearch, setAdminSearch] = useState('');
  const [adminModuleFilter, setAdminModuleFilter] = useState('');
  const [adminPriorityFilter, setAdminPriorityFilter] = useState('');
  const [isLoadingAdmin, setIsLoadingAdmin] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [adminActionSuccess, setAdminActionSuccess] = useState<string | null>(null);

  // Shared Detail Modal & Admin Action Confirmation
  const [selectedReport, setSelectedReport] = useState<ReportItem | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [draftAdminNotes, setDraftAdminNotes] = useState('');
  const [draftResolutionNotes, setDraftResolutionNotes] = useState('');
  const [targetNextStatus, setTargetNextStatus] = useState<ReportStatus>('UNDER_REVIEW');
  const [confirmStatusModal, setConfirmStatusModal] = useState<ReportStatus | null>(null);
  const [isUpdatingReport, setIsUpdatingReport] = useState(false);

  const fetchMyReports = useCallback(async () => {
    if (isAdmin) return;
    setIsLoadingMy(true);
    try {
      const res = await reportService.getMyReports({
        status: myStatusFilter || undefined,
        page: myPage,
        limit: 10,
      });
      setMyReports(res.reports);
      setMyTotal(res.total);
      setMyTotalPages(res.totalPages);
    } catch {
      // ignore initial error
    } finally {
      setIsLoadingMy(false);
    }
  }, [isAdmin, myStatusFilter, myPage]);

  const fetchAdminReports = useCallback(async () => {
    if (!isAdmin) return;
    setIsLoadingAdmin(true);
    setAdminError(null);
    try {
      let reportTypeFilter: string | undefined;
      let statusFilter: string | undefined;

      if (adminTab === 'BUG' || adminTab === 'FEATURE_SUGGESTION') {
        reportTypeFilter = adminTab;
      } else if (adminTab === 'PENDING_REVIEW') {
        statusFilter = 'PENDING_REVIEW';
      } else if (
        adminTab === 'IN_PROGRESS' ||
        adminTab === 'RESOLVED' ||
        adminTab === 'REJECTED'
      ) {
        statusFilter = adminTab;
      }

      const res = await reportService.adminGetReports({
        search: adminSearch || undefined,
        reportType: reportTypeFilter,
        affectedModule: adminModuleFilter || undefined,
        priority: adminPriorityFilter || undefined,
        status: statusFilter,
        page: adminPage,
        limit: 10,
      });
      setAdminReports(res.reports);
      setAdminSummary(res.summary);
      setAdminTotal(res.total);
      setAdminTotalPages(res.totalPages);
    } catch (err) {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setAdminError(e?.response?.data?.error?.message || 'Unable to load reports.');
    } finally {
      setIsLoadingAdmin(false);
    }
  }, [isAdmin, adminTab, adminSearch, adminModuleFilter, adminPriorityFilter, adminPage]);

  useEffect(() => {
    if (isAdmin) {
      fetchAdminReports();
    } else {
      fetchMyReports();
    }
  }, [isAdmin, fetchAdminReports, fetchMyReports]);

  // Real-time Socket.IO sync for live feedback updates
  useEffect(() => {
    if (!socket) return;

    const handleReportCreated = () => {
      if (isAdmin) fetchAdminReports();
    };

    const handleReportUpdated = (payload: {
      reportId: string;
      status: ReportStatus;
      resolutionNotes?: string;
    }) => {
      if (isAdmin) {
        fetchAdminReports();
      } else {
        fetchMyReports();
      }
      setSelectedReport((prev) => {
        if (!prev || prev.reportId !== payload.reportId) return prev;
        return {
          ...prev,
          status: payload.status,
          resolutionNotes: payload.resolutionNotes ?? prev.resolutionNotes,
        };
      });
    };

    socket.on(SERVER_EVENTS.REPORT_CREATED, handleReportCreated);
    socket.on(SERVER_EVENTS.REPORT_STATUS_UPDATED, handleReportUpdated);

    return () => {
      socket.off(SERVER_EVENTS.REPORT_CREATED, handleReportCreated);
      socket.off(SERVER_EVENTS.REPORT_STATUS_UPDATED, handleReportUpdated);
    };
  }, [socket, isAdmin, fetchAdminReports, fetchMyReports]);

  const handleUserTabSwitch = (nextTab: UserTab) => {
    setUserTab(nextTab);
    setSubmitError(null);
    if (nextTab === 'BUG' || nextTab === 'FEATURE_SUGGESTION') {
      setReportType(nextTab);
    }
  };

  const handleAttachmentSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;

    if (attachments.length + files.length > 2) {
      setUploadError('You can attach at most 2 screenshots per report.');
      return;
    }

    const nextAttachments: ReportAttachment[] = [];
    for (const file of files) {
      if (!ALLOWED_FILE_TYPES.includes(file.type)) {
        setUploadError('Only PNG, JPEG, or WebP screenshots are permitted.');
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        setUploadError(`"${file.name}" exceeds the 1.5 MB attachment limit.`);
        return;
      }

      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image'));
        reader.readAsDataURL(file);
      });

      nextAttachments.push({
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fileName: file.name,
        mimeType: file.type as 'image/png' | 'image/jpeg' | 'image/webp',
        sizeBytes: file.size,
        dataUrl,
      });
    }

    setAttachments((prev) => [...prev, ...nextAttachments]);
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(null);

    if (title.trim().length < 3) {
      setSubmitError('Title must be at least 3 characters.');
      return;
    }
    if (description.trim().length < 10) {
      setSubmitError('Please provide at least 10 characters in the description.');
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await reportService.createReport({
        reportType,
        title: title.trim(),
        description: description.trim(),
        affectedModule,
        priority,
        sourceRoute: pathname || '/settings',
        sourceChannel: 'SETTINGS_UI',
        attachmentReferences: attachments,
      });

      setSubmitSuccess({ reportId: created.reportId, title: created.title });
      setTitle('');
      setDescription('');
      setPriority('MEDIUM');
      setAttachments([]);
      fetchMyReports();
    } catch (err) {
      const errObj = err as { response?: { data?: { error?: { message?: string } } } };
      setSubmitError(
        errObj?.response?.data?.error?.message || 'Unable to submit report. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const openReportDetail = async (reportId: string) => {
    setIsLoadingDetail(true);
    setAdminActionSuccess(null);
    try {
      const detail = isAdmin
        ? await reportService.adminGetReportById(reportId)
        : await reportService.getReportById(reportId);
      setSelectedReport(detail);
      setDraftAdminNotes(detail.adminNotes || '');
      setDraftResolutionNotes(detail.resolutionNotes || '');
      setTargetNextStatus(detail.status);
    } catch {
      // ignore fetch error
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const handleSaveNotes = async () => {
    if (!selectedReport || !isAdmin) return;
    setIsUpdatingReport(true);
    setAdminActionSuccess(null);
    try {
      const updated = await reportService.adminUpdateNotes(selectedReport.reportId, {
        adminNotes: draftAdminNotes,
        resolutionNotes: draftResolutionNotes,
      });
      setSelectedReport(updated);
      setAdminActionSuccess(`Notes saved for ${updated.reportId}.`);
      fetchAdminReports();
    } catch {
      // ignore
    } finally {
      setIsUpdatingReport(false);
    }
  };

  const handleConfirmStatusUpdate = async () => {
    if (!selectedReport || !confirmStatusModal || !isAdmin) return;
    setIsUpdatingReport(true);
    setAdminActionSuccess(null);
    try {
      const updated = await reportService.adminUpdateStatus(selectedReport.reportId, {
        status: confirmStatusModal,
        resolutionNotes: draftResolutionNotes,
        adminNotes: draftAdminNotes,
      });
      setSelectedReport(updated);
      setTargetNextStatus(updated.status);
      setConfirmStatusModal(null);
      setAdminActionSuccess(
        `Report ${updated.reportId} updated to ${REPORT_STATUS_LABELS[updated.status]}. Reporter notified.`
      );
      fetchAdminReports();
    } catch {
      // ignore
    } finally {
      setIsUpdatingReport(false);
    }
  };

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

  return (
    <section id="feedback-reports" className="space-y-5 pt-2">
      {/* Section Header Banner */}
      <Card padded className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-soft-border)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              {isAdmin ? <ShieldAlert className="w-5 h-5" /> : <Bug className="w-5 h-5" />}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="type-section-title text-[var(--text-primary)]">
                  Feedback &amp; Bug Reports
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-[var(--accent-soft)] text-[var(--accent-soft-text)] border border-[var(--accent-soft-border)]">
                  {isAdmin ? 'Admin Management Console' : 'Self-Service Reporting'}
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                {isAdmin
                  ? 'Review incoming bug reports and feature suggestions, manage investigation notes, transition resolution statuses, and keep reporters informed.'
                  : 'Report unexpected behavior or suggest improvements directly to App360 administrators and track your submissions live.'}
              </p>
            </div>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => (isAdmin ? fetchAdminReports() : fetchMyReports())}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
          >
            Refresh
          </Button>
        </div>

        {/* ============================================================== */}
        {/* NON-ADMIN USER VIEW: Report Submission + My Submitted Reports  */}
        {/* ============================================================== */}
        {!isAdmin && (
          <div className="space-y-5 pt-2">
            {/* Mode Tabs */}
            <div className="glass-subtle p-1 rounded-xl inline-flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => handleUserTabSwitch('BUG')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                  userTab === 'BUG'
                    ? 'bg-[var(--accent-btn)] text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Bug className="w-3.5 h-3.5" />
                <span>Report a Bug</span>
              </button>

              <button
                type="button"
                onClick={() => handleUserTabSwitch('FEATURE_SUGGESTION')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                  userTab === 'FEATURE_SUGGESTION'
                    ? 'bg-[var(--accent-btn)] text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Lightbulb className="w-3.5 h-3.5" />
                <span>Suggest an Improvement</span>
              </button>

              <button
                type="button"
                onClick={() => handleUserTabSwitch('MY_REPORTS')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                  userTab === 'MY_REPORTS'
                    ? 'bg-[var(--accent-btn)] text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                <span>My Submitted Reports ({myTotal})</span>
              </button>
            </div>

            {submitSuccess && (
              <div className="animate-toast-in rounded-xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[var(--status-success-text)]">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Report submitted successfully! Tracking ID:{' '}
                    <strong className="font-mono">{submitSuccess.reportId}</strong> — &ldquo;
                    {submitSuccess.title}&rdquo;
                  </span>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="xs"
                  onClick={() => {
                    setUserTab('MY_REPORTS');
                    openReportDetail(submitSuccess.reportId);
                  }}
                >
                  Track Status
                </Button>
              </div>
            )}

            {submitError && <ErrorBanner message={submitError} />}

            {userTab !== 'MY_REPORTS' ? (
              <form onSubmit={handleSubmitReport} className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-4">
                  <FieldLabel>Report Type</FieldLabel>
                  <Select
                    value={reportType}
                    onChange={(e) => {
                      const next = e.target.value as ReportType;
                      setReportType(next);
                      setUserTab(next);
                    }}
                  >
                    <option value="BUG">Bug Report</option>
                    <option value="FEATURE_SUGGESTION">Feature Suggestion</option>
                  </Select>
                </div>

                <div className="md:col-span-4">
                  <FieldLabel>Affected Module</FieldLabel>
                  <Select
                    value={affectedModule}
                    onChange={(e) => setAffectedModule(e.target.value as AffectedModule)}
                  >
                    {AFFECTED_MODULE_OPTIONS.map((mod) => (
                      <option key={mod} value={mod}>
                        {mod}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="md:col-span-4">
                  <FieldLabel>Priority (Optional)</FieldLabel>
                  <Select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as ReportPriority)}
                  >
                    {REPORT_PRIORITY_OPTIONS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="md:col-span-12">
                  <FieldLabel>Title</FieldLabel>
                  <Input
                    type="text"
                    required
                    maxLength={160}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={
                      reportType === 'BUG'
                        ? 'Concise summary of the issue (e.g., Dashboard notifications are not updating)'
                        : 'Concise summary of your suggestion (e.g., Add CSV export button to alarm table)'
                    }
                  />
                </div>

                <div className="md:col-span-12">
                  <FieldLabel>Detailed Description</FieldLabel>
                  <Textarea
                    rows={4}
                    required
                    maxLength={4000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={
                      reportType === 'BUG'
                        ? 'Describe steps to reproduce, expected behavior, and observed behavior...'
                        : 'Explain the workflow improvement and how it helps your operations...'
                    }
                  />
                </div>

                <div className="md:col-span-12 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <FieldLabel className="mb-0">
                      Screenshot Attachment (Optional — PNG, JPEG, WebP up to 1.5 MB each, max 2)
                    </FieldLabel>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--glass-subtle-bg)] hover:bg-[var(--bg-hover)] border border-[var(--glass-border)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer transition-colors">
                      <Upload className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                      <span>Attach Screenshot</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        multiple
                        onChange={handleAttachmentSelect}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  {uploadError && (
                    <p className="text-xs text-[var(--status-critical-text)]">{uploadError}</p>
                  )}

                  {attachments.length > 0 && (
                    <div className="flex flex-wrap gap-3 pt-1">
                      {attachments.map((att, idx) => (
                        <div
                          key={att.id || idx}
                          className="glass-subtle rounded-xl p-2 flex items-center gap-2.5 max-w-xs"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={att.dataUrl}
                            alt={att.fileName}
                            className="w-10 h-10 rounded-lg object-cover border border-[var(--glass-border)] shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                              {att.fileName}
                            </p>
                            <p className="text-[10px] text-[var(--text-muted)] tabular-nums">
                              {Math.round(att.sizeBytes / 1024)} KB
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setAttachments((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label="Remove attachment"
                            className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--status-critical-text)]"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="md:col-span-12 flex items-center justify-between pt-2 border-t border-[var(--glass-border)]">
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Tip: You can also report bugs naturally in the App360 AI Copilot.
                  </p>
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    isLoading={isSubmitting}
                    leftIcon={<Send className="w-3.5 h-3.5" />}
                  >
                    {reportType === 'BUG' ? 'Submit Bug Report' : 'Submit Suggestion'}
                  </Button>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Select
                    value={myStatusFilter}
                    onChange={(e) => {
                      setMyStatusFilter(e.target.value);
                      setMyPage(1);
                    }}
                    className="w-full sm:w-52"
                  >
                    <option value="">All Statuses</option>
                    <option value="SUBMITTED">Submitted</option>
                    <option value="UNDER_REVIEW">Under Review</option>
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="RESOLVED">Resolved</option>
                    <option value="REJECTED">Rejected</option>
                  </Select>
                  <span className="text-xs text-[var(--text-muted)]">
                    Reports cannot be edited or deleted once submitted.
                  </span>
                </div>

                <DataTableContainer>
                  {isLoadingMy ? (
                    <LoadingState label="Loading your submitted reports..." />
                  ) : myReports.length === 0 ? (
                    <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                      No submitted reports yet. Switch tabs above or ask the AI Copilot to log an issue.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-[13px]">
                        <thead>
                          <tr className="border-b border-[var(--glass-border)] bg-[var(--glass-subtle-bg)] text-[var(--text-muted)] text-[11px] uppercase tracking-wider font-semibold">
                            <th className="py-3 px-4">Report ID</th>
                            <th className="py-3 px-4">Type</th>
                            <th className="py-3 px-4">Title &amp; Module</th>
                            <th className="py-3 px-4">Priority</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4">Submitted</th>
                            <th className="py-3 px-4 text-right">Details</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--glass-border)]">
                          {myReports.map((r) => (
                            <tr key={r.reportId} className="hover:bg-[var(--bg-hover)] transition-colors">
                              <td className="py-3 px-4 font-mono text-xs font-bold text-[var(--accent-primary)] whitespace-nowrap">
                                {r.reportId}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[var(--glass-subtle-bg)] border border-[var(--glass-border)]">
                                  {r.reportType === 'BUG' ? 'Bug' : 'Suggestion'}
                                </span>
                              </td>
                              <td className="py-3 px-4">
                                <p className="font-semibold text-[var(--text-primary)]">{r.title}</p>
                                <p className="text-[11px] text-[var(--text-muted)]">{r.affectedModule}</p>
                              </td>
                              <td className="py-3 px-4">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                                    PRIORITY_BADGE_MAP[r.priority]
                                  }`}
                                >
                                  {r.priority}
                                </span>
                              </td>
                              <td className="py-3 px-4">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                                    STATUS_BADGE_MAP[r.status]
                                  }`}
                                >
                                  {REPORT_STATUS_LABELS[r.status]}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-xs text-[var(--text-muted)] whitespace-nowrap tabular-nums">
                                {formatDate(r.createdAt)}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <Button
                                  variant="secondary"
                                  size="xs"
                                  onClick={() => openReportDetail(r.reportId)}
                                  leftIcon={<Eye className="w-3 h-3" />}
                                >
                                  View
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <PaginationFooter
                    page={myPage}
                    totalPages={myTotalPages}
                    total={myTotal}
                    itemLabel="submitted reports"
                    onPageChange={setMyPage}
                  />
                </DataTableContainer>
              </div>
            )}
          </div>
        )}

        {/* ============================================================== */}
        {/* ADMIN MANAGEMENT CONSOLE: Filters, Triage, Notes, Lifecycle    */}
        {/* ============================================================== */}
        {isAdmin && (
          <div className="space-y-4 pt-2">
            {/* Admin Filter Pills */}
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'ALL', label: 'All Reports', count: adminSummary?.all },
                  { id: 'BUG', label: 'Bug Reports', count: adminSummary?.bugs },
                  { id: 'FEATURE_SUGGESTION', label: 'Feature Suggestions', count: adminSummary?.suggestions },
                  { id: 'PENDING_REVIEW', label: 'Pending Review', count: adminSummary?.pendingReview },
                  { id: 'IN_PROGRESS', label: 'In Progress', count: adminSummary?.inProgress },
                  { id: 'RESOLVED', label: 'Resolved', count: adminSummary?.resolved },
                  { id: 'REJECTED', label: 'Rejected', count: adminSummary?.rejected },
                ] as Array<{ id: AdminFilterTab; label: string; count?: number }>
              ).map((tab) => {
                const active = adminTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setAdminTab(tab.id);
                      setAdminPage(1);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                      active
                        ? 'bg-[var(--accent-btn)] text-white border-white/15 shadow-sm'
                        : 'bg-[var(--glass-subtle-bg)] text-[var(--text-secondary)] border-[var(--glass-border)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {tab.count !== undefined && (
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] tabular-nums ${
                          active ? 'bg-white/20 text-white' : 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                        }`}
                      >
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Search & Secondary Filters */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="relative md:col-span-6">
                <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  type="text"
                  value={adminSearch}
                  onChange={(e) => {
                    setAdminSearch(e.target.value);
                    setAdminPage(1);
                  }}
                  placeholder="Search by report ID (APP-BUG-001), title or reporter..."
                  className="pl-9"
                />
              </div>

              <div className="md:col-span-3">
                <Select
                  value={adminModuleFilter}
                  onChange={(e) => {
                    setAdminModuleFilter(e.target.value);
                    setAdminPage(1);
                  }}
                >
                  <option value="">All Modules</option>
                  {AFFECTED_MODULE_OPTIONS.map((mod) => (
                    <option key={mod} value={mod}>
                      {mod}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="md:col-span-3">
                <Select
                  value={adminPriorityFilter}
                  onChange={(e) => {
                    setAdminPriorityFilter(e.target.value);
                    setAdminPage(1);
                  }}
                >
                  <option value="">All Priorities</option>
                  {REPORT_PRIORITY_OPTIONS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {adminError && <ErrorBanner message={adminError} />}
            {adminActionSuccess && (
              <div className="animate-toast-in rounded-xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] p-3 text-xs text-[var(--status-success-text)] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{adminActionSuccess}</span>
              </div>
            )}

            <DataTableContainer>
              {isLoadingAdmin ? (
                <LoadingState label="Loading submitted bug reports and suggestions..." />
              ) : adminReports.length === 0 ? (
                <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                  No reports match the current filters.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[13px]">
                    <thead>
                      <tr className="border-b border-[var(--glass-border)] bg-[var(--glass-subtle-bg)] text-[var(--text-muted)] text-[11px] uppercase tracking-wider font-semibold">
                        <th className="py-3 px-4">Report ID</th>
                        <th className="py-3 px-4">Type</th>
                        <th className="py-3 px-4">Title &amp; Module</th>
                        <th className="py-3 px-4">Reporter</th>
                        <th className="py-3 px-4">Priority</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Submitted</th>
                        <th className="py-3 px-4 text-right">Manage</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--glass-border)]">
                      {adminReports.map((r) => (
                        <tr key={r.reportId} className="hover:bg-[var(--bg-hover)] transition-colors">
                          <td className="py-3 px-4 font-mono text-xs font-bold text-[var(--accent-primary)] whitespace-nowrap">
                            {r.reportId}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[var(--glass-subtle-bg)] border border-[var(--glass-border)]">
                              {r.reportType === 'BUG' ? 'Bug' : 'Suggestion'}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-[var(--text-primary)]">{r.title}</p>
                            <p className="text-[11px] text-[var(--text-muted)]">{r.affectedModule}</p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="text-xs font-medium text-[var(--text-primary)]">
                              {r.reporterName}
                            </p>
                            <p className="text-[10px] text-[var(--text-muted)] uppercase">
                              {r.reporterRole}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                                PRIORITY_BADGE_MAP[r.priority]
                              }`}
                            >
                              {r.priority}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                                STATUS_BADGE_MAP[r.status]
                              }`}
                            >
                              {REPORT_STATUS_LABELS[r.status]}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-xs text-[var(--text-muted)] whitespace-nowrap tabular-nums">
                            {formatDate(r.createdAt)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <Button
                              variant="secondary"
                              size="xs"
                              onClick={() => openReportDetail(r.reportId)}
                              leftIcon={<Eye className="w-3 h-3" />}
                            >
                              Manage
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <PaginationFooter
                page={adminPage}
                totalPages={adminTotalPages}
                total={adminTotal}
                itemLabel="reports"
                onPageChange={setAdminPage}
              />
            </DataTableContainer>
          </div>
        )}
      </Card>

      {/* ================================================================ */}
      {/* DETAIL & MANAGEMENT MODAL (Role-Scoped Content)                  */}
      {/* ================================================================ */}
      <Modal
        isOpen={!!selectedReport || isLoadingDetail}
        onClose={() => {
          setSelectedReport(null);
          setConfirmStatusModal(null);
        }}
        title={
          selectedReport
            ? `${selectedReport.reportId} — ${selectedReport.title}`
            : 'Loading Report Details...'
        }
        maxWidth="2xl"
      >
        {isLoadingDetail || !selectedReport ? (
          <LoadingState label="Retrieving report details..." />
        ) : (
          <div className="space-y-5 text-xs">
            {/* Metadata Grid */}
            <div className="glass-subtle rounded-xl p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <span className="text-[10px] text-[var(--text-muted)] uppercase block">Type</span>
                <span className="font-semibold text-[var(--text-primary)]">
                  {selectedReport.reportType === 'BUG' ? 'Bug Report' : 'Feature Suggestion'}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-[var(--text-muted)] uppercase block">Module</span>
                <span className="font-semibold text-[var(--text-primary)]">
                  {selectedReport.affectedModule}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-[var(--text-muted)] uppercase block">Priority</span>
                <span
                  className={`inline-block mt-0.5 px-2 py-0.5 rounded text-[10px] font-semibold border ${
                    PRIORITY_BADGE_MAP[selectedReport.priority]
                  }`}
                >
                  {selectedReport.priority}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-[var(--text-muted)] uppercase block">Status</span>
                <span
                  className={`inline-block mt-0.5 px-2 py-0.5 rounded text-[10px] font-semibold border ${
                    STATUS_BADGE_MAP[selectedReport.status]
                  }`}
                >
                  {REPORT_STATUS_LABELS[selectedReport.status]}
                </span>
              </div>
              <div className="col-span-2">
                <span className="text-[10px] text-[var(--text-muted)] uppercase block">Reporter</span>
                <span className="font-semibold text-[var(--text-primary)]">
                  {selectedReport.reporterName} ({selectedReport.reporterRole})
                  {isAdmin && selectedReport.reporterEmail
                    ? ` • ${selectedReport.reporterEmail}`
                    : ''}
                </span>
              </div>
              <div className="col-span-2">
                <span className="text-[10px] text-[var(--text-muted)] uppercase block">
                  Submitted On / Channel
                </span>
                <span className="text-[var(--text-primary)] tabular-nums">
                  {new Date(selectedReport.createdAt).toLocaleString()} (
                  {selectedReport.sourceChannel || 'SETTINGS_UI'})
                </span>
              </div>
            </div>

            {/* Description */}
            <div className="space-y-1.5">
              <span className="font-semibold text-[var(--text-primary)] block">Description</span>
              <div className="glass-subtle rounded-xl p-3.5 text-[13px] text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
                {selectedReport.description}
              </div>
            </div>

            {/* Screenshots */}
            {selectedReport.attachmentReferences?.length > 0 && (
              <div className="space-y-2">
                <span className="font-semibold text-[var(--text-primary)] block">
                  Attached Screenshots ({selectedReport.attachmentReferences.length})
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {selectedReport.attachmentReferences.map((att, idx) => (
                    <a
                      key={att.id || idx}
                      href={att.dataUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="glass-subtle rounded-xl p-2 hover:border-[var(--accent-primary)] transition-colors block"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={att.dataUrl}
                        alt={att.fileName}
                        className="w-full max-h-48 object-contain rounded-lg mb-1.5"
                      />
                      <p className="text-[11px] font-medium text-[var(--text-primary)] truncate">
                        {att.fileName}
                      </p>
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* Resolution Notes visible to Reporter when present */}
            {!isAdmin && selectedReport.resolutionNotes && (
              <div className="rounded-xl border border-[var(--status-info-border)] bg-[var(--status-info-bg)] p-3.5 space-y-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--status-info-text)] flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Resolution / Administrator Update</span>
                </span>
                <p className="text-[13px] text-[var(--text-primary)] whitespace-pre-wrap">
                  {selectedReport.resolutionNotes}
                </p>
              </div>
            )}

            {/* Exclusive Admin Investigation Notes + Status Workflow */}
            {isAdmin && (
              <div className="rounded-xl border border-[var(--accent-soft-border)] bg-[var(--accent-soft)] p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                    <span>Administrative Investigation &amp; Resolution Workflow</span>
                  </h4>
                  <span className="text-[10px] font-semibold text-[var(--accent-soft-text)]">
                    Admin-Only Notes Enforced Server-Side
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3">
                  <div>
                    <FieldLabel>
                      Internal Investigation Notes (Strict Admin-Only — Never shown to reporters or AI)
                    </FieldLabel>
                    <Textarea
                      rows={2}
                      value={draftAdminNotes}
                      onChange={(e) => setDraftAdminNotes(e.target.value)}
                      placeholder="Document root-cause triage, ticket links, or reproduction logs..."
                    />
                  </div>

                  <div>
                    <FieldLabel>
                      Resolution / Reporter-Facing Notes (Shared when updating status)
                    </FieldLabel>
                    <Textarea
                      rows={2}
                      value={draftResolutionNotes}
                      onChange={(e) => setDraftResolutionNotes(e.target.value)}
                      placeholder="Explain fix status, workaround, or reason for decision..."
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--accent-soft-border)]">
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      value={targetNextStatus}
                      onChange={(e) => setTargetNextStatus(e.target.value as ReportStatus)}
                      className="w-44"
                    >
                      <option value="SUBMITTED">Submitted</option>
                      <option value="UNDER_REVIEW">Under Review</option>
                      <option value="IN_PROGRESS">In Progress</option>
                      <option value="RESOLVED">Resolved</option>
                      <option value="REJECTED">Rejected</option>
                    </Select>

                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      disabled={isUpdatingReport}
                      onClick={() => setConfirmStatusModal(targetNextStatus)}
                    >
                      Update Status...
                    </Button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      isLoading={isUpdatingReport}
                      onClick={handleSaveNotes}
                    >
                      Save Notes Only
                    </Button>
                    <Button
                      type="button"
                      variant="success"
                      size="sm"
                      disabled={isUpdatingReport || selectedReport.status === 'RESOLVED'}
                      onClick={() => setConfirmStatusModal('RESOLVED')}
                    >
                      Resolve
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      disabled={isUpdatingReport || selectedReport.status === 'REJECTED'}
                      onClick={() => setConfirmStatusModal('REJECTED')}
                    >
                      Reject
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* Status History Timeline */}
            <div className="space-y-2">
              <span className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <span>Lifecycle &amp; Status History</span>
              </span>

              <div className="space-y-2">
                {selectedReport.statusHistory?.map((entry, idx) => (
                  <div
                    key={idx}
                    className="glass-subtle rounded-lg px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {entry.previousStatus && (
                          <>
                            <span className="text-[10px] font-semibold text-[var(--text-muted)]">
                              {REPORT_STATUS_LABELS[entry.previousStatus] || entry.previousStatus}
                            </span>
                            <span className="text-[10px] text-[var(--text-muted)]">→</span>
                          </>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                            STATUS_BADGE_MAP[entry.newStatus]
                          }`}
                        >
                          {REPORT_STATUS_LABELS[entry.newStatus] || entry.newStatus}
                        </span>
                        <span className="text-[11px] font-medium text-[var(--text-primary)]">
                          by {entry.actorName} ({entry.actorRole})
                        </span>
                      </div>
                      {entry.notes && (
                        <p className="text-[11px] text-[var(--text-secondary)]">{entry.notes}</p>
                      )}
                    </div>
                    <span className="text-[10px] text-[var(--text-muted)] flex items-center gap-1 shrink-0 tabular-nums">
                      <Clock className="w-3 h-3" />
                      <span>{new Date(entry.changedAt).toLocaleString()}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Admin Status Transition Confirmation Dialog */}
      <Modal
        isOpen={Boolean(confirmStatusModal && selectedReport)}
        onClose={() => setConfirmStatusModal(null)}
        title={`Confirm Status Change — ${selectedReport?.reportId || ''}`}
        maxWidth="md"
      >
        {selectedReport && confirmStatusModal && (
          <div className="space-y-4 text-xs">
            <p className="text-[var(--text-primary)] leading-relaxed">
              Transition report <strong className="font-mono">{selectedReport.reportId}</strong> from{' '}
              <strong>{REPORT_STATUS_LABELS[selectedReport.status]}</strong> to{' '}
              <strong className="text-[var(--accent-primary)]">
                {REPORT_STATUS_LABELS[confirmStatusModal]}
              </strong>
              ? The reporter ({selectedReport.reporterName}) will be notified in real time and this transition will be written to the immutable Audit Trail.
            </p>

            {draftResolutionNotes.trim() && (
              <div className="glass-subtle rounded-lg p-2.5 text-[11px]">
                <span className="font-semibold text-[var(--text-primary)] block mb-0.5">
                  Resolution Note to Reporter:
                </span>
                <p className="text-[var(--text-secondary)]">{draftResolutionNotes}</p>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--glass-border)]">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setConfirmStatusModal(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant={
                  confirmStatusModal === 'REJECTED'
                    ? 'danger'
                    : confirmStatusModal === 'RESOLVED'
                      ? 'success'
                      : 'primary'
                }
                size="sm"
                isLoading={isUpdatingReport}
                onClick={handleConfirmStatusUpdate}
              >
                Confirm Transition
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
};

export default FeedbackReportsSection;
