'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  X,
  ArrowLeft,
  Loader2,
  Code,
  Layers,
  MapPin,
  Server,
  Clock,
  Repeat,
  ShieldCheck,
  Radio,
  Sparkles,
  ExternalLink,
} from 'lucide-react';
import { Alarm, RawAlarmPayload } from '../../types/alarm';
import { CorrelatedEvent } from '../../types/event';
import alarmService from '../../services/alarmService';
import eventService from '../../services/eventService';
import Badge from '../common/Badge';
import Button from '../ui/Button';
import { useAssistant } from '../../context/AssistantContext';

interface AlarmDetailModalProps {
  alarm: Alarm | null;
  onClose: () => void;
}

const SOURCE_LABELS: Record<string, string> = {
  SOURCE_A: 'Source A (SolarWinds)',
  SOURCE_B: 'Source B (OpenNMS)',
  SOURCE_C: 'Source C (Cloud Agent)',
};

const getAlarmObjectId = (alarm: Alarm): string =>
  alarm.id || (alarm as unknown as { _id?: string })._id || '';

const getCorrelatedIdString = (
  correlated: Alarm['correlatedEventId'] | Record<string, unknown> | null | undefined
): string | null => {
  if (!correlated) return null;
  if (typeof correlated === 'string') return correlated;
  if (typeof correlated === 'object') {
    const obj = correlated as { id?: string; _id?: string };
    return obj.id || obj._id || null;
  }
  return null;
};

export const AlarmDetailModal: React.FC<AlarmDetailModalProps> = ({ alarm, onClose }) => {
  const { openDrawer, sendMessage } = useAssistant();
  const [mounted, setMounted] = useState(false);

  const [rawAudit, setRawAudit] = useState<RawAlarmPayload | null>(null);
  const [rawJson, setRawJson] = useState<Record<string, unknown> | null>(null);
  const [isLoadingRaw, setIsLoadingRaw] = useState(false);

  const [correlatedEvent, setCorrelatedEvent] = useState<CorrelatedEvent | null>(null);
  const [isLoadingEvent, setIsLoadingEvent] = useState(false);
  const [eventError, setEventError] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  useEffect(() => {
    if (!alarm) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [alarm, onClose]);

  useEffect(() => {
    if (!alarm) {
      setRawAudit(null);
      setRawJson(null);
      setCorrelatedEvent(null);
      setEventError(null);
      return;
    }

    let cancelled = false;
    const alarmId = getAlarmObjectId(alarm);

    // 1. Fetch lossless raw audit payload + metadata
    if (alarmId) {
      setIsLoadingRaw(true);
      alarmService
        .getRawPayload(alarmId)
        .then((res) => {
          if (cancelled) return;
          const nestedAudit = (res as unknown as { rawPayloadAudit?: RawAlarmPayload })
            ?.rawPayloadAudit;
          setRawAudit(nestedAudit || res);
          setRawJson(res.rawPayload || alarm.rawPayload || null);
        })
        .catch(() => {
          if (cancelled) return;
          setRawJson(alarm.rawPayload || { note: 'Raw wire payload unavailable' });
        })
        .finally(() => {
          if (!cancelled) setIsLoadingRaw(false);
        });
    } else {
      setRawJson(alarm.rawPayload || null);
    }

    // 2. Fetch related correlated incident when linked
    const corrRef = alarm.correlatedEventId as unknown;
    if (corrRef && typeof corrRef === 'object' && 'eventId' in (corrRef as Record<string, unknown>)) {
      setCorrelatedEvent(corrRef as CorrelatedEvent);
      setEventError(null);
    } else {
      const eventObjectId = getCorrelatedIdString(alarm.correlatedEventId);
      if (eventObjectId) {
        setIsLoadingEvent(true);
        setEventError(null);
        eventService
          .getEventById(eventObjectId)
          .then((ev) => {
            if (!cancelled) setCorrelatedEvent(ev);
          })
          .catch(() => {
            if (!cancelled) {
              setCorrelatedEvent(null);
              setEventError('Unable to load linked correlated incident.');
            }
          })
          .finally(() => {
            if (!cancelled) setIsLoadingEvent(false);
          });
      } else {
        setCorrelatedEvent(null);
        setEventError(null);
      }
    }

    return () => {
      cancelled = true;
    };
  }, [alarm]);

  if (!alarm || !mounted) return null;

  const alarmId = getAlarmObjectId(alarm);
  const embeddedAudit =
    alarm.rawPayloadId && typeof alarm.rawPayloadId === 'object'
      ? (alarm.rawPayloadId as RawAlarmPayload)
      : null;
  const effectiveAudit = rawAudit || embeddedAudit;

  const handleAnalyzeAlarmWithAi = () => {
    onClose();
    openDrawer();
    sendMessage(`Explain and analyze alarm ${alarm.externalAlarmId} on ${alarm.deviceId}`, {
      alarmId: alarmId || undefined,
      siteId: alarm.siteId,
      deviceId: alarm.deviceId,
    });
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Alarm Details - ${alarm.externalAlarmId}`}
      className="fixed inset-0 z-[70] flex justify-end bg-slate-950/60 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-elevated relative w-full max-w-2xl h-full flex flex-col overflow-hidden text-[var(--text-primary)] border-l border-[var(--glass-border)] animate-modal-in"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 bg-[var(--glass-subtle-bg)] border-b border-[var(--glass-border)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back"
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold font-mono text-[var(--text-primary)] truncate">
                  {alarm.externalAlarmId}
                </h3>
                <Badge variant="severity" severity={alarm.severity} />
                <Badge variant="status" status={alarm.status} />
              </div>
              <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                {alarm.alarmType} • {SOURCE_LABELS[alarm.sourceId] || alarm.sourceId}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="secondary"
              size="xs"
              onClick={handleAnalyzeAlarmWithAi}
              leftIcon={<Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)]" />}
              className="hidden sm:inline-flex"
            >
              Analyze with AI
            </Button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close alarm details"
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Detail Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-5">
          {/* Primary Metadata Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)]">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
                Alarm ID
              </span>
              <p className="mt-1 text-xs font-mono font-semibold text-[var(--text-primary)] break-all">
                {alarm.externalAlarmId}
              </p>
              {alarmId && (
                <p className="mt-0.5 text-[10px] font-mono text-[var(--text-muted)] truncate">
                  Record: {alarmId}
                </p>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)]">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1">
                <Radio className="w-3 h-3 text-[var(--accent-primary)]" />
                Source API
              </span>
              <p className="mt-1 text-xs font-semibold text-[var(--text-primary)]">
                {SOURCE_LABELS[alarm.sourceId] || alarm.sourceId}
              </p>
              <p className="mt-0.5 text-[10px] font-mono text-[var(--text-muted)]">
                {alarm.sourceId}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)]">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1">
                <MapPin className="w-3 h-3 text-[var(--accent-primary)]" />
                Site ID &amp; Device ID
              </span>
              <div className="mt-1 flex items-center justify-between gap-2">
                <p className="text-xs font-mono font-semibold text-[var(--text-primary)]">
                  <span className="text-[var(--accent-primary)]">{alarm.siteId}</span>
                  <span className="text-[var(--text-muted)] mx-1.5">/</span>
                  <span>{alarm.deviceId}</span>
                </p>
                <Link
                  href={`/map?siteId=${encodeURIComponent(alarm.siteId)}&deviceId=${encodeURIComponent(alarm.deviceId)}`}
                  onClick={onClose}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--accent-primary)] hover:underline shrink-0"
                >
                  <span>Topology</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </Link>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] grid grid-cols-2 gap-2">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1">
                  <Repeat className="w-3 h-3 text-[var(--accent-primary)]" />
                  Repeat Count
                </span>
                <p className="mt-1 text-xs font-mono font-bold text-[var(--text-primary)]">
                  x{alarm.repeatCount || 1}
                </p>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1">
                  <Clock className="w-3 h-3 text-[var(--accent-primary)]" />
                  Timestamp
                </span>
                <p className="mt-1 text-[11px] font-mono text-[var(--text-secondary)]">
                  {new Date(alarm.timestamp).toLocaleString()}
                </p>
              </div>
            </div>
          </div>

          {/* Alarm Type & Full Description */}
          <div className="p-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                Alarm Type &amp; Description
              </span>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-[var(--accent-soft)] text-[var(--accent-soft-text)] border border-[var(--accent-soft-border)]">
                {alarm.alarmType}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed">
              {alarm.message}
            </p>
            {alarm.ingestedAt && (
              <p className="text-[10px] text-[var(--text-muted)] font-mono">
                Ingested at: {new Date(alarm.ingestedAt).toLocaleString()}
              </p>
            )}
          </div>

          {/* Related Correlated Incident */}
          <div className="p-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                Related Correlated Incident
              </span>
              {correlatedEvent && (
                <Link
                  href={`/events?siteId=${encodeURIComponent(correlatedEvent.siteId)}&deviceId=${encodeURIComponent(correlatedEvent.deviceId)}`}
                  onClick={onClose}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-primary)] hover:underline"
                >
                  <span>Open in Correlated Events</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              )}
            </div>

            {isLoadingEvent ? (
              <div className="py-3 flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-primary)]" />
                <span>Resolving correlated incident details...</span>
              </div>
            ) : correlatedEvent ? (
              <div className="p-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-mono font-bold text-[var(--text-primary)]">
                    {correlatedEvent.eventId}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="severity" severity={correlatedEvent.severity} />
                    <Badge variant="status" status={correlatedEvent.status} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] text-[var(--text-secondary)]">
                  <div>
                    <span className="text-[var(--text-muted)]">Rule: </span>
                    <span className="font-mono">{correlatedEvent.correlationRule}</span>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)]">Member Alarms: </span>
                    <span className="font-semibold">
                      {Array.isArray(correlatedEvent.alarmIds)
                        ? correlatedEvent.alarmIds.length
                        : 0}
                    </span>
                  </div>
                </div>
                {correlatedEvent.notes && (
                  <p className="text-[11px] text-[var(--text-muted)] italic">
                    Notes: {correlatedEvent.notes}
                  </p>
                )}
              </div>
            ) : eventError ? (
              <p className="text-xs text-[var(--status-minor-text)]">{eventError}</p>
            ) : (
              <p className="text-xs text-[var(--text-muted)]">
                No correlated incident linked (standalone normalized alarm).
              </p>
            )}
          </div>

          {/* Raw Audit Information */}
          <div className="p-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                <Code className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                Raw Wire Audit Information
              </span>
              {effectiveAudit?.checksum && (
                <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-[var(--status-success-bg)] text-[var(--status-success-text)] border border-[var(--status-success-border)] font-medium">
                  <ShieldCheck className="w-3 h-3" />
                  SHA-256 Verified
                </span>
              )}
            </div>

            {effectiveAudit && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono text-[var(--text-secondary)]">
                {effectiveAudit.ingestionBatchId && (
                  <div className="truncate">
                    <span className="text-[var(--text-muted)] font-sans">Batch: </span>
                    {effectiveAudit.ingestionBatchId}
                  </div>
                )}
                {effectiveAudit.checksum && (
                  <div className="truncate" title={effectiveAudit.checksum}>
                    <span className="text-[var(--text-muted)] font-sans">Checksum: </span>
                    {effectiveAudit.checksum.slice(0, 18)}...
                  </div>
                )}
              </div>
            )}

            {isLoadingRaw ? (
              <div className="py-6 flex items-center justify-center text-xs text-[var(--text-muted)]">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-primary)] mr-2" />
                <span>Loading lossless wire payload...</span>
              </div>
            ) : (
              <pre className="p-3.5 rounded-lg bg-[var(--code-bg)] text-[var(--code-text)] text-[11px] font-mono overflow-x-auto max-h-64 border border-[var(--code-border)]">
                {JSON.stringify(rawJson || alarm.rawPayload || {}, null, 2)}
              </pre>
            )}
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="px-5 sm:px-6 py-3.5 bg-[var(--glass-subtle-bg)] border-t border-[var(--glass-border)] flex items-center justify-between gap-3 shrink-0">
          <Button
            variant="secondary"
            size="sm"
            onClick={handleAnalyzeAlarmWithAi}
            leftIcon={<Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)]" />}
            className="sm:hidden"
          >
            Analyze AI
          </Button>
          <span className="hidden sm:inline text-[11px] text-[var(--text-muted)]">
            Press Esc or click Back to close details
          </span>
          <Button variant="secondary" size="sm" onClick={onClose} leftIcon={<ArrowLeft className="w-3.5 h-3.5" />}>
            Back / Close
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default AlarmDetailModal;
