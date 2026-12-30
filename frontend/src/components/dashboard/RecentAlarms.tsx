'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Alarm } from '../../types/alarm';
import Badge from '../common/Badge';
import Modal from '../common/Modal';
import alarmService from '../../services/alarmService';
import { ArrowUpRight, Code, Loader2 } from 'lucide-react';

interface RecentAlarmsProps {
  alarms: Alarm[];
  isLoading?: boolean;
}

export const RecentAlarms: React.FC<RecentAlarmsProps> = ({ alarms, isLoading }) => {
  const [selectedRaw, setSelectedRaw] = useState<Record<string, unknown> | null>(null);
  const [rawModalTitle, setRawModalTitle] = useState('');
  const [isLoadingRaw, setIsLoadingRaw] = useState(false);

  const handleViewRaw = async (alarm: Alarm) => {
    setRawModalTitle(`Raw Payload - ${alarm.externalAlarmId} (${alarm.sourceId})`);
    setIsLoadingRaw(true);
    setSelectedRaw(null);
    try {
      const rawData = await alarmService.getRawPayload(alarm.id);
      setSelectedRaw(rawData.rawPayload || (alarm.rawPayload as Record<string, unknown>));
    } catch {
      setSelectedRaw(alarm.rawPayload || { message: 'Raw payload could not be loaded' });
    } finally {
      setIsLoadingRaw(false);
    }
  };

  return (
    <div className="p-5 sm:p-6 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)] flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h4 className="text-sm font-semibold text-[var(--text-primary)]">Live Ingested Alarms</h4>
            <p className="text-xs text-[var(--text-muted)]">Normalized multi-source telemetry stream</p>
          </div>
          <Link
            href="/alarms"
            className="flex items-center gap-1 text-xs font-semibold text-[var(--accent-primary)] hover:text-[var(--accent-hover)] transition-colors"
          >
            <span>View All</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {isLoading ? (
          <div className="py-12 flex justify-center items-center text-[var(--text-muted)]">
            <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-primary)] mr-2" />
            <span className="text-xs">Streaming alarms...</span>
          </div>
        ) : alarms.length === 0 ? (
          <div className="py-12 text-center text-xs text-[var(--text-muted)]">
            No active alarms detected. Telemetry streams normal.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-[var(--border-default)]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--bg-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)] border-b border-[var(--border-default)]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Severity</th>
                  <th className="py-2.5 px-3 font-semibold">Alarm ID</th>
                  <th className="py-2.5 px-3 font-semibold">Site / Device</th>
                  <th className="py-2.5 px-3 font-semibold">Message</th>
                  <th className="py-2.5 px-3 font-semibold">Timestamp</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Audit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)] font-mono text-[var(--text-primary)]">
                {alarms.map((alarm) => (
                  <tr key={alarm.id} className="hover:bg-[var(--bg-subtle)] transition-colors">
                    <td className="py-2.5 px-3 font-sans">
                      <Badge variant="severity" severity={alarm.severity} />
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-[var(--text-primary)] whitespace-nowrap">
                      {alarm.externalAlarmId}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="text-[var(--accent-primary)] font-medium">{alarm.siteId}</span>
                      <span className="text-[var(--text-muted)] mx-1">/</span>
                      <span className="text-[var(--text-secondary)]">{alarm.deviceId}</span>
                    </td>
                    <td className="py-2.5 px-3 font-sans text-[var(--text-secondary)] truncate max-w-xs">
                      {alarm.message}
                    </td>
                    <td className="py-2.5 px-3 text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                      {new Date(alarm.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="py-2.5 px-3 text-right font-sans">
                      <button
                        type="button"
                        onClick={() => handleViewRaw(alarm)}
                        title="View lossless raw payload"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft)] text-[var(--accent-primary)] border border-[var(--border-default)] hover:border-[var(--accent-soft-border)] transition-colors"
                      >
                        <Code className="w-3 h-3" />
                        <span>Wire</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Raw Payload Modal */}
      <Modal
        isOpen={Boolean(selectedRaw || isLoadingRaw)}
        onClose={() => setSelectedRaw(null)}
        title={rawModalTitle}
        maxWidth="2xl"
      >
        {isLoadingRaw ? (
          <div className="py-8 flex justify-center items-center text-[var(--text-muted)]">
            <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-primary)] mr-2" />
            <span className="text-sm">Fetching wire JSON payload...</span>
          </div>
        ) : (
          <pre className="p-4 rounded-lg bg-[var(--code-bg)] text-[var(--code-text)] text-xs font-mono overflow-x-auto max-h-[60vh] border border-[var(--code-border)]">
            {JSON.stringify(selectedRaw, null, 2)}
          </pre>
        )}
      </Modal>
    </div>
  );
};

export default RecentAlarms;
