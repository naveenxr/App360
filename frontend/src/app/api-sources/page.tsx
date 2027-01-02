'use client';

import React, { useState, useEffect, useCallback } from 'react';
import apiClient from '../../services/api';
import { IngestionLog, TriggerIngestionResponse } from '../../types/source';
import EmptyState from '../../components/common/EmptyState';
import Badge from '../../components/common/Badge';
import PageHeader from '../../components/ui/PageHeader';
import Button from '../../components/ui/Button';
import Reveal from '../../components/ui/Reveal';
import { DataTableContainer } from '../../components/ui/DataTable';
import { LoadingState, ErrorBanner } from '../../components/ui/StatusStates';
import { useAuth } from '../../context/AuthContext';
import { Radio, Play, CheckCircle2, History, ArrowRight, RefreshCw } from 'lucide-react';

export default function ApiSourcesPage() {
  const { hasPermission } = useAuth();
  const canTriggerIngestion = hasPermission('api', 'create') || hasPermission('api', 'update');

  const [logs, setLogs] = useState<IngestionLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isTriggering, setIsTriggering] = useState(false);
  const [lastBatchResult, setLastBatchResult] = useState<TriggerIngestionResponse | null>(null);
  const [triggerError, setTriggerError] = useState<string | null>(null);

  const fetchLogs = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await apiClient.get<{ success: boolean; data: IngestionLog[] }>('/ingestion/logs?limit=10');
      setLogs(res.data.data);
    } catch (err) {
      console.error('Failed to load ingestion logs:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const handleTriggerIngestion = async () => {
    setIsTriggering(true);
    setTriggerError(null);
    setLastBatchResult(null);

    try {
      const res = await apiClient.post<{ success: boolean; data: TriggerIngestionResponse }>('/ingestion/trigger');
      setLastBatchResult(res.data.data);
      fetchLogs();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to execute multi-source ingestion cycle.';
      setTriggerError(msg);
    } finally {
      setIsTriggering(false);
    }
  };

  const sources = [
    {
      id: 'SOURCE_A',
      name: 'Legacy SolarWinds Ingestion',
      endpoint: '/api/mock/source-a/alarms',
      description: 'Flat vendor schema with location_code, node, level, and ISO event_time',
      format: 'JSON (Flat fields)',
    },
    {
      id: 'SOURCE_B',
      name: 'OpenNMS Incident Bus',
      endpoint: '/api/mock/source-b/incidents',
      description: 'Nested incident object with priority codes, host ref, and UTC log_time',
      format: 'JSON (Nested Object)',
    },
    {
      id: 'SOURCE_C',
      name: 'Custom Cloud Agent Stream',
      endpoint: '/api/mock/source-c/events',
      description: 'Telemetry stream with nested asset info and epoch timestamp in milliseconds',
      format: 'JSON (Epoch Milliseconds)',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Multi-Source Telemetry Ingestion"
        description="Heterogeneous API adapters, lossless raw wire payload preservation and background automated ingestion"
        icon={<Radio className="w-4 h-4" />}
        actions={
          <>
            <Button
              variant="secondary"
              onClick={fetchLogs}
              disabled={isLoading}
              leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />}
            >
              Refresh
            </Button>

            {canTriggerIngestion && (
              <Button
                variant="primary"
                onClick={handleTriggerIngestion}
                isLoading={isTriggering}
                leftIcon={<Play className="w-3.5 h-3.5 fill-current" />}
              >
                {isTriggering ? 'Polling Sources...' : 'Trigger Ingestion Batch'}
              </Button>
            )}
          </>
        }
      />

      {triggerError && <ErrorBanner title="Ingestion Cycle Failed" message={triggerError} />}

      {lastBatchResult && (
        <div className="p-4 rounded-xl bg-[var(--status-success-bg)] border border-[var(--status-success-border)] text-[var(--status-success-text)] text-xs shadow-[var(--shadow-card)] animate-toast-in">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pb-2 border-b border-[var(--status-success-border)]">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Batch Completed: [{lastBatchResult.batchId}]</span>
            </div>
            <span className="text-[11px] px-2 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--status-success-text)] font-mono border border-[var(--status-success-border)] font-semibold">
              Status: {lastBatchResult.status} ({lastBatchResult.durationMs}ms)
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
            <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--status-success-border)]">
              <p className="text-[var(--text-muted)] text-[10px] font-medium">Fetched Wire Items</p>
              <p className="font-bold text-[var(--text-primary)] text-base">{lastBatchResult.totalFetched}</p>
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--status-success-border)]">
              <p className="text-[var(--text-muted)] text-[10px] font-medium">Normalized (New)</p>
              <p className="font-bold text-[var(--status-success-text)] text-base">{lastBatchResult.totalNormalized}</p>
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--status-success-border)]">
              <p className="text-[var(--text-muted)] text-[10px] font-medium">Duplicates Suppressed</p>
              <p className="font-bold text-[var(--accent-primary)] text-base">{lastBatchResult.totalDuplicates}</p>
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--status-success-border)]">
              <p className="text-[var(--text-muted)] text-[10px] font-medium">Failed Items</p>
              <p className="font-bold text-[var(--status-critical-text)] text-base">{lastBatchResult.totalFailed}</p>
            </div>
          </div>
        </div>
      )}

      {/* Ingestion Sources Cards (12-column grid) */}
      <div className="grid grid-cols-1 md:grid-cols-8 lg:grid-cols-12 gap-5">
        {sources.map((s, idx) => (
          <Reveal key={s.id} delayMs={idx * 70} className="md:col-span-4 lg:col-span-4">
          <div
            className="p-5 rounded-2xl glass-surface glass-interactive flex flex-col justify-between hover:-translate-y-[1px] h-full"
          >
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-soft-text)] border border-[var(--accent-soft-border)] font-bold">
                  {s.id}
                </span>
                <span className="flex items-center gap-1.5 text-[11px] text-[var(--status-success-text)] font-medium">
                  <span className="w-2 h-2 rounded-full bg-[#16A34A]" />
                  <span>Online</span>
                </span>
              </div>
              <h4 className="type-card-title text-[var(--text-primary)] mb-1">{s.name}</h4>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed mb-4">{s.description}</p>
            </div>

            <div className="pt-3 border-t border-[var(--border-default)] text-[11px] text-[var(--text-muted)] flex items-center justify-between">
              <span className="font-mono">{s.format}</span>
              <span className="text-[var(--accent-primary)] flex items-center gap-1 font-mono text-[10px] font-semibold">
                <span>REST</span>
                <ArrowRight className="w-3 h-3" />
              </span>
            </div>
          </div>
          </Reveal>
        ))}
      </div>

      {/* Ingestion Audit Trail */}
      <Reveal delayMs={120} asSection>
      <DataTableContainer>
        <div className="px-5 py-4 border-b border-[var(--border-default)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[var(--accent-primary)]" />
            <h3 className="type-card-title text-[var(--text-primary)]">Ingestion Audit Execution Logs</h3>
          </div>
          <span className="text-xs text-[var(--text-muted)] hidden sm:inline">Persistent Vault (ingestion_logs)</span>
        </div>

        {isLoading ? (
          <LoadingState label="Loading batch records..." className="py-12" />
        ) : logs.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="No ingestion batches recorded yet"
              description="Click 'Trigger Ingestion Batch' above to initiate a multi-source cycle."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-[var(--bg-subtle)] text-xs uppercase tracking-wider text-[var(--text-muted)] font-semibold border-b border-[var(--border-default)]">
                <tr>
                  <th className="py-3.5 px-4">Batch ID</th>
                  <th className="py-3.5 px-4">Triggered By</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Telemetry Counts</th>
                  <th className="py-3.5 px-4">Execution Time</th>
                  <th className="py-3.5 px-4">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)] font-mono text-[var(--text-primary)]">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-[var(--bg-hover)] transition-colors">
                    <td className="py-2.5 px-4 font-semibold whitespace-nowrap">{log.batchId}</td>
                    <td className="py-2.5 px-4 font-sans text-xs">
                      <span className="px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-default)]">
                        {log.triggeredBy}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-sans">
                      <Badge variant="status" status={log.status === 'SUCCESS' ? 'ONLINE' : log.status} />
                    </td>
                    <td className="py-2.5 px-4 font-sans text-xs whitespace-nowrap">
                      <span className="text-[var(--status-success-text)] font-semibold">+{log.totalNormalized} new</span>
                      <span className="text-[var(--text-muted)] mx-1.5">|</span>
                      <span className="text-[var(--accent-primary)]">{log.totalDuplicates} dup</span>
                      <span className="text-[var(--text-muted)] mx-1.5">|</span>
                      <span className="text-[var(--text-muted)]">{log.totalFetched} wire</span>
                    </td>
                    <td className="py-2.5 px-4 text-[var(--text-muted)] text-xs">{log.durationMs}ms</td>
                    <td className="py-2.5 px-4 text-[var(--text-muted)] text-[11px] whitespace-nowrap">
                      {new Date(log.startedAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DataTableContainer>
      </Reveal>
    </div>
  );
}
