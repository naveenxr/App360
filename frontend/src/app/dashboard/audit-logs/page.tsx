'use client';

import React, { useState, useEffect, useCallback } from 'react';
import auditService from '../../../services/auditService';
import { AuditLogItem } from '../../../types/rbac';
import Modal from '../../../components/common/Modal';
import UserAvatar from '../../../components/common/UserAvatar';
import PageHeader from '../../../components/ui/PageHeader';
import Button from '../../../components/ui/Button';
import Card from '../../../components/ui/Card';
import Reveal from '../../../components/ui/Reveal';
import { Input, Select } from '../../../components/ui/FormControls';
import { DataTableContainer, PaginationFooter } from '../../../components/ui/DataTable';
import { LoadingState } from '../../../components/ui/StatusStates';
import {
  FileText,
  Search,
  RefreshCw,
  Eye,
  Clock,
} from 'lucide-react';

const ACTIONS_LIST = [
  'USER_CREATED',
  'USER_UPDATED',
  'USER_ACTIVATED',
  'USER_DEACTIVATED',
  'ROLE_ASSIGNED',
  'ROLE_CREATED',
  'ROLE_UPDATED',
  'PERMISSION_CHANGED',
  'AI_ACTION_APPROVED',
  'AI_ACTION_REJECTED',
  'AI_ACTION_EXECUTED',
  'REPORT_CREATED',
  'REPORT_STATUS_UPDATED',
  'REPORT_NOTES_UPDATED',
  'PROFILE_AVATAR_UPDATED',
];

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [limit] = useState(15);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [targetTypeFilter, setTargetTypeFilter] = useState('');

  // Drill-down Modal
  const [selectedLog, setSelectedLog] = useState<AuditLogItem | null>(null);

  const fetchLogs = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await auditService.getAuditLogs({
        page,
        limit,
        search: search || undefined,
        action: actionFilter || undefined,
        targetType: targetTypeFilter || undefined,
      });
      setLogs(data.logs);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch (err) {
      console.error('Failed to load audit trail:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [page, limit, search, actionFilter, targetTypeFilter]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const getActionBadgeColor = (action: string) => {
    switch (action) {
      case 'USER_CREATED':
      case 'ROLE_CREATED':
      case 'AI_ACTION_EXECUTED':
      case 'REPORT_CREATED':
        return 'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-[var(--status-success-border)]';
      case 'USER_ACTIVATED':
      case 'AI_ACTION_APPROVED':
      case 'REPORT_STATUS_UPDATED':
        return 'bg-[var(--accent-soft)] text-[var(--accent-primary)] border-[var(--accent-soft-border)]';
      case 'USER_DEACTIVATED':
      case 'AI_ACTION_REJECTED':
        return 'bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border-[var(--status-critical-border)]';
      case 'ROLE_ASSIGNED':
      case 'PERMISSION_CHANGED':
        return 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/25';
      case 'USER_UPDATED':
      case 'ROLE_UPDATED':
      case 'REPORT_NOTES_UPDATED':
      case 'PROFILE_AVATAR_UPDATED':
      default:
        return 'bg-[var(--status-minor-bg)] text-[var(--status-minor-text)] border-[var(--status-minor-border)]';
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Immutable Administrative Audit Trail"
        description="Cryptographically-sound administrative activity tracking, privilege alterations and security logs"
        icon={<FileText className="w-4 h-4" />}
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setIsRefreshing(true);
              fetchLogs();
            }}
            disabled={isRefreshing}
            leftIcon={
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  isRefreshing ? 'animate-spin text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'
                }`}
              />
            }
          >
            Refresh Audit Trail
          </Button>
        }
      />

      {/* Filter Toolbar */}
      <Reveal delayMs={40}>
        <Card className="p-4 grid grid-cols-1 md:grid-cols-8 lg:grid-cols-12 items-center gap-3 text-[13px]">
          <div className="relative md:col-span-4 lg:col-span-6 w-full">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              type="text"
              placeholder="Search by actor name, email or target..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>

          <Select
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            className="md:col-span-2 lg:col-span-3 w-full"
          >
            <option value="">All Action Types</option>
            {ACTIONS_LIST.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </Select>

          <Select
            value={targetTypeFilter}
            onChange={(e) => {
              setTargetTypeFilter(e.target.value);
              setPage(1);
            }}
            className="md:col-span-2 lg:col-span-3 w-full"
          >
            <option value="">All Target Types</option>
            <option value="USER">USER</option>
            <option value="ROLE">ROLE</option>
            <option value="PERMISSION">PERMISSION</option>
            <option value="EVENT">EVENT</option>
            <option value="REPORT">REPORT</option>
          </Select>
        </Card>
      </Reveal>

      {/* Audit Table */}
      <Reveal delayMs={90}>
        <DataTableContainer>
          {isLoading ? (
            <LoadingState label="Querying administrative audit records..." />
          ) : logs.length === 0 ? (
            <div className="py-16 text-center text-[var(--text-muted)] text-xs">
              No administrative audit records found matching your filter criteria.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-muted)] font-semibold uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Administrative Actor</th>
                    <th className="py-3 px-4">Action Event</th>
                    <th className="py-3 px-4">Target Entity</th>
                    <th className="py-3 px-4">Origin IP</th>
                    <th className="py-3 px-4 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)] text-[var(--text-primary)]">
                  {logs.map((log) => {
                    const logId = log.id || log._id || '';

                    return (
                      <tr key={logId} className="hover:bg-[var(--bg-hover)] transition-colors">
                      <td className="py-3 px-4 text-[var(--text-muted)] font-mono text-[11px] whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                          <span>{new Date(log.timestamp).toLocaleString()}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <UserAvatar
                            name={log.actorName}
                            email={log.actorEmail}
                            avatar={
                              typeof log.actorId === 'object' && log.actorId !== null
                                ? (log.actorId as { avatar?: string }).avatar
                                : undefined
                            }
                            size="xs"
                          />
                          <div>
                            <p className="font-semibold text-[var(--text-primary)]">{log.actorName}</p>
                            <p className="text-[10px] text-[var(--text-muted)] font-mono">
                              {log.actorEmail}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold border ${getActionBadgeColor(
                            log.action
                          )}`}
                        >
                          {log.action}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[var(--text-primary)]">
                        <span className="text-[var(--text-muted)] text-[10px] uppercase font-semibold mr-1.5">
                          [{log.targetType}]
                        </span>
                        <span>{log.targetName || log.targetId || 'N/A'}</span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[var(--text-muted)] text-[11px]">
                        {log.ipAddress || '127.0.0.1'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => setSelectedLog(log)}
                          title="Inspect JSON Audit Payload"
                          leftIcon={<Eye className="w-3.5 h-3.5" />}
                        >
                          Inspect
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <PaginationFooter
          page={page}
          totalPages={totalPages}
          total={total}
          itemLabel="recorded events"
          onPageChange={(nextPage) => setPage(nextPage)}
        />
        </DataTableContainer>
      </Reveal>

      {/* JSON Audit Drill-Down Modal */}
      <Modal
        isOpen={!!selectedLog}
        onClose={() => setSelectedLog(null)}
        title={`Audit Event Inspection: ${selectedLog?.action || ''}`}
        maxWidth="2xl"
      >
        {selectedLog && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)]">
              <div>
                <span className="text-[10px] text-[var(--text-muted)] uppercase block font-semibold">
                  Actor
                </span>
                <span className="text-[var(--text-primary)] font-medium">
                  {selectedLog.actorName} ({selectedLog.actorEmail})
                </span>
              </div>
              <div>
                <span className="text-[10px] text-[var(--text-muted)] uppercase block font-semibold">
                  Timestamp
                </span>
                <span className="text-[var(--text-primary)] font-mono">
                  {new Date(selectedLog.timestamp).toISOString()}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-[var(--text-muted)] uppercase block font-semibold">
                  Target Entity
                </span>
                <span className="text-[var(--accent-primary)] font-mono font-medium">
                  [{selectedLog.targetType}] {selectedLog.targetName}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-[var(--text-muted)] uppercase block font-semibold">
                  Origin Client
                </span>
                <span className="text-[var(--text-muted)] truncate block font-mono">
                  {selectedLog.userAgent || selectedLog.ipAddress || 'Internal Call'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <span className="text-[11px] font-semibold text-[var(--text-primary)] mb-1.5 block">
                  Previous State Snapshot
                </span>
                <pre className="p-3 rounded-lg bg-[var(--code-bg)] border border-[var(--code-border)] text-[11px] font-mono text-[var(--code-text)] max-h-56 overflow-y-auto whitespace-pre-wrap">
                  {selectedLog.previousValues
                    ? JSON.stringify(selectedLog.previousValues, null, 2)
                    : '// No prior state (creation event)'}
                </pre>
              </div>

              <div>
                <span className="text-[11px] font-semibold text-[var(--text-primary)] mb-1.5 block">
                  Updated State / Changes
                </span>
                <pre className="p-3 rounded-lg bg-[var(--code-bg)] border border-[var(--code-border)] text-[11px] font-mono text-emerald-400 max-h-56 overflow-y-auto whitespace-pre-wrap">
                  {selectedLog.updatedValues
                    ? JSON.stringify(selectedLog.updatedValues, null, 2)
                    : '// No state change recorded'}
                </pre>
              </div>
            </div>

            <div className="flex justify-end pt-3 border-t border-[var(--border-default)]">
              <Button variant="secondary" size="sm" onClick={() => setSelectedLog(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
