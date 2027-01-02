'use client';

import React, { useState, useEffect, useCallback } from 'react';
import eventService, { RelatedAlarmsResponse } from '../../services/eventService';
import alarmService from '../../services/alarmService';
import { CorrelatedEvent } from '../../types/event';
import { Alarm, SeverityLevel } from '../../types/alarm';
import Badge from '../../components/common/Badge';
import Modal from '../../components/common/Modal';
import EmptyState from '../../components/common/EmptyState';
import PageHeader from '../../components/ui/PageHeader';
import Button from '../../components/ui/Button';
import Reveal from '../../components/ui/Reveal';
import { DataTableContainer, PaginationFooter } from '../../components/ui/DataTable';
import { Input, Select, Textarea, FieldLabel } from '../../components/ui/FormControls';
import { LoadingState, ErrorBanner } from '../../components/ui/StatusStates';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { SERVER_EVENTS, ROOMS } from '../../constants/socketEvents';
import {
  Layers,
  Search,
  CheckCircle,
  Clock,
  Eye,
  Check,
  Code,
  Loader2,
  RefreshCw,
  Radio,
  RotateCcw,
  History,
} from 'lucide-react';

export default function EventsPage() {
  const { hasPermission } = useAuth();
  const { socket, subscribe, unsubscribe } = useSocket();
  const canUpdateEvents = hasPermission('alarm', 'update');

  const [events, setEvents] = useState<CorrelatedEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [limit] = useState(15);
  const [isLoading, setIsLoading] = useState(true);

  const [liveBanner, setLiveBanner] = useState<string | null>(null);
  const [recentIncidentId, setRecentIncidentId] = useState<string | null>(null);

  const [severity, setSeverity] = useState<string>('');
  const [status, setStatus] = useState<string>('');
  const [siteSearch, setSiteSearch] = useState<string>('');
  const [deviceSearch, setDeviceSearch] = useState<string>('');

  const [selectedEventAlarms, setSelectedEventAlarms] = useState<RelatedAlarmsResponse | null>(null);
  const [isLoadingAlarms, setIsLoadingAlarms] = useState(false);

  const [activeActionModal, setActiveActionModal] = useState<'ACK' | 'RESOLVE' | 'REOPEN' | null>(null);
  const [targetEvent, setTargetEvent] = useState<CorrelatedEvent | null>(null);
  const [actionNotes, setActionNotes] = useState('');
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [selectedRaw, setSelectedRaw] = useState<Record<string, unknown> | null>(null);
  const [rawTitle, setRawTitle] = useState('');
  const [isLoadingRaw, setIsLoadingRaw] = useState(false);

  const fetchEvents = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await eventService.getEvents({
        page,
        limit,
        severity: severity || undefined,
        status: status || undefined,
        siteId: siteSearch || undefined,
        deviceId: deviceSearch || undefined,
      });
      setEvents(data.events);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch (err) {
      console.error('Failed to query correlated events:', err);
    } finally {
      setIsLoading(false);
    }
  }, [page, limit, severity, status, siteSearch, deviceSearch]);

  useEffect(() => {
    const syncFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const urlSeverity = (params.get('severity') || '').toUpperCase();
      const urlStatus = (params.get('status') || '').toUpperCase();
      const urlSite = (params.get('siteId') || '').toUpperCase();
      const urlDevice = (params.get('deviceId') || '').toUpperCase();
      if (urlSeverity || urlStatus || urlSite || urlDevice) {
        if (urlSeverity) setSeverity(urlSeverity);
        if (urlStatus) setStatus(urlStatus);
        if (urlSite) setSiteSearch(urlSite);
        if (urlDevice) setDeviceSearch(urlDevice);
        setPage(1);
      }
    };
    syncFromUrl();
    window.addEventListener('app360:search-navigate', syncFromUrl);
    window.addEventListener('popstate', syncFromUrl);
    return () => {
      window.removeEventListener('app360:search-navigate', syncFromUrl);
      window.removeEventListener('popstate', syncFromUrl);
    };
  }, []);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  useEffect(() => {
    subscribe(ROOMS.MONITORING_EVENTS);

    if (!socket) return;

    const handleIncidentCreated = (newEvent: CorrelatedEvent) => {
      const eventUniqueId = newEvent.id || (newEvent as unknown as { _id?: string })._id || newEvent.eventId;

      setTotal((prev) => prev + 1);
      setRecentIncidentId(eventUniqueId);
      setLiveBanner(`Correlated Incident Created: [${newEvent.severity}] on ${newEvent.deviceId} (${newEvent.eventId})`);
      const timer = setTimeout(() => {
        setLiveBanner(null);
        setRecentIncidentId(null);
      }, 4500);

      const matchesSeverity = !severity || newEvent.severity === severity;
      const matchesStatus = !status || newEvent.status === status;
      const matchesSite =
        !siteSearch || (newEvent.siteId && newEvent.siteId.toUpperCase().includes(siteSearch.toUpperCase()));
      const matchesDevice =
        !deviceSearch || (newEvent.deviceId && newEvent.deviceId.toUpperCase().includes(deviceSearch.toUpperCase()));

      if (matchesSeverity && matchesStatus && matchesSite && matchesDevice) {
        setEvents((prevEvents) => {
          const exists = prevEvents.some((e) => e.id === eventUniqueId || e.eventId === newEvent.eventId);
          if (exists) {
            return prevEvents.map((e) =>
              e.id === eventUniqueId || e.eventId === newEvent.eventId ? { ...e, ...newEvent } : e
            );
          }
          const merged = [newEvent, ...prevEvents].sort(
            (a, b) => new Date(b.lastOccurredAt).getTime() - new Date(a.lastOccurredAt).getTime()
          );
          return page === 1 ? merged.slice(0, limit) : merged;
        });
      }

      return () => clearTimeout(timer);
    };

    const handleIncidentUpdated = (
      updatedEvent: Partial<CorrelatedEvent> & { id?: string; _id?: string; eventId?: string }
    ) => {
      const updatedId = updatedEvent.id || updatedEvent._id;

      setEvents((prevEvents) =>
        prevEvents.map((e) => {
          const isMatch =
            (updatedId && (e.id === updatedId || (e as unknown as { _id?: string })._id === updatedId)) ||
            (updatedEvent.eventId && e.eventId === updatedEvent.eventId);
          return isMatch ? { ...e, ...updatedEvent } : e;
        })
      );

      setTargetEvent((prev) => {
        if (!prev) return null;
        const isMatch =
          (updatedId && (prev.id === updatedId || (prev as unknown as { _id?: string })._id === updatedId)) ||
          (updatedEvent.eventId && prev.eventId === updatedEvent.eventId);
        return isMatch ? { ...prev, ...updatedEvent } : prev;
      });
    };

    socket.on(SERVER_EVENTS.INCIDENT_CREATED, handleIncidentCreated);
    socket.on(SERVER_EVENTS.INCIDENT_UPDATED, handleIncidentUpdated);

    return () => {
      socket.off(SERVER_EVENTS.INCIDENT_CREATED, handleIncidentCreated);
      socket.off(SERVER_EVENTS.INCIDENT_UPDATED, handleIncidentUpdated);
      unsubscribe(ROOMS.MONITORING_EVENTS);
    };
  }, [socket, subscribe, unsubscribe, severity, status, siteSearch, deviceSearch, page, limit]);

  const handleOpenDrillDown = async (event: CorrelatedEvent) => {
    setIsLoadingAlarms(true);
    setSelectedEventAlarms(null);
    const eventId = event.id || (event as unknown as { _id?: string })._id || event.eventId || '';
    try {
      const data = await eventService.getEventAlarms(eventId);
      setSelectedEventAlarms(data);
    } catch (e) {
      console.error('Failed to load constituent alarms:', e);
    } finally {
      setIsLoadingAlarms(false);
    }
  };

  const handleOpenActionModal = (event: CorrelatedEvent, type: 'ACK' | 'RESOLVE' | 'REOPEN') => {
    setTargetEvent(event);
    setActiveActionModal(type);
    setActionNotes('');
    setActionError(null);
  };

  const handleSubmitAction = async () => {
    if (!targetEvent || !activeActionModal) return;
    setIsSubmittingAction(true);
    setActionError(null);
    const eventId = targetEvent.id || (targetEvent as unknown as { _id?: string })._id || '';
    try {
      if (activeActionModal === 'ACK') {
        await eventService.acknowledgeEvent(eventId, actionNotes);
      } else if (activeActionModal === 'RESOLVE') {
        await eventService.resolveEvent(eventId, actionNotes);
      } else if (activeActionModal === 'REOPEN') {
        await eventService.reopenEvent(eventId, actionNotes);
      }
      setActiveActionModal(null);
      setTargetEvent(null);
      fetchEvents();
    } catch (err: unknown) {
      const errorMsg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Operation rejected. Please verify permissions.';
      setActionError(errorMsg);
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleViewRawFromAlarm = async (alarm: Alarm) => {
    setRawTitle(`Raw Payload - ${alarm.externalAlarmId} (${alarm.sourceId})`);
    setIsLoadingRaw(true);
    setSelectedRaw(null);
    const alarmId = alarm.id || (alarm as unknown as { _id?: string })._id || '';
    try {
      const rawDoc = await alarmService.getRawPayload(alarmId);
      setSelectedRaw(rawDoc.rawPayload || (alarm.rawPayload as Record<string, unknown>));
    } catch {
      setSelectedRaw(alarm.rawPayload || { note: 'Wire format from memory snapshot' });
    } finally {
      setIsLoadingRaw(false);
    }
  };

  const formatSpan = (firstIso: string, lastIso: string) => {
    const diffMs = Math.max(0, new Date(lastIso).getTime() - new Date(firstIso).getTime());
    const totalSecs = Math.floor(diffMs / 1000);
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    return `${mins}m ${secs}s`;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="AIOps Correlated Incidents"
        description="Automated spatial and 5-minute temporal window grouping suppressing alarm storms"
        icon={<Layers className="w-4 h-4" />}
        actions={
          <Button
            variant="secondary"
            onClick={fetchEvents}
            disabled={isLoading}
            leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />}
          >
            Refresh
          </Button>
        }
      />

      {liveBanner && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-soft-border)] text-[var(--accent-soft-text)] text-xs animate-toast-in">
          <div className="flex items-center gap-2.5 min-w-0">
            <Radio className="w-4 h-4 text-[var(--status-success-text)] animate-spin shrink-0" />
            <span className="font-semibold truncate">{liveBanner}</span>
          </div>
          <span className="text-[10px] font-mono tracking-wider px-2 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--accent-primary)] border border-[var(--accent-soft-border)] font-bold shrink-0">
            AIOPS CORRELATION
          </span>
        </div>
      )}

      {/* Filter Toolbar (12-column grid) */}
      <Reveal delayMs={40}>
        <div className="p-4 rounded-2xl glass-surface grid grid-cols-1 md:grid-cols-8 lg:grid-cols-12 gap-3">
          <div className="md:col-span-4 lg:col-span-3">
            <FieldLabel>Severity</FieldLabel>
            <Select
              value={severity}
              onChange={(e) => {
                setSeverity(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Severities</option>
              <option value="CRITICAL">Critical</option>
              <option value="MAJOR">Major</option>
              <option value="MINOR">Minor</option>
              <option value="WARNING">Warning</option>
              <option value="INFO">Info</option>
            </Select>
          </div>

          <div className="md:col-span-4 lg:col-span-3">
            <FieldLabel>Incident Status</FieldLabel>
            <Select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Statuses</option>
              <option value="OPEN">Open (Active)</option>
              <option value="ACKNOWLEDGED">Acknowledged</option>
              <option value="RESOLVED">Resolved</option>
            </Select>
          </div>

          <div className="md:col-span-4 lg:col-span-3">
            <FieldLabel>Site ID</FieldLabel>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                type="text"
                value={siteSearch}
                onChange={(e) => {
                  setSiteSearch(e.target.value.toUpperCase());
                  setPage(1);
                }}
                placeholder="e.g. CHN001"
                className="pl-8 uppercase"
              />
            </div>
          </div>

          <div className="md:col-span-4 lg:col-span-3">
            <FieldLabel>Device ID</FieldLabel>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                type="text"
                value={deviceSearch}
                onChange={(e) => {
                  setDeviceSearch(e.target.value.toUpperCase());
                  setPage(1);
                }}
                placeholder="e.g. RTR001"
                className="pl-8 uppercase"
              />
            </div>
          </div>
        </div>
      </Reveal>

      {/* Events Table */}
      <Reveal delayMs={90} asSection>
      <DataTableContainer>
        {isLoading ? (
          <LoadingState label="Correlating active incidents..." />
        ) : events.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="No correlated incidents match criteria"
              description="No active multi-alarm incidents currently meet the selected filters."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-[var(--bg-subtle)] text-xs uppercase tracking-wider text-[var(--text-muted)] font-semibold border-b border-[var(--border-default)]">
                <tr>
                  <th className="py-3.5 px-4">Severity</th>
                  <th className="py-3.5 px-4">Incident ID</th>
                  <th className="py-3.5 px-4">Site / Device</th>
                  <th className="py-3.5 px-4">Rule</th>
                  <th className="py-3.5 px-4">Window Span</th>
                  <th className="py-3.5 px-4">Member Alarms</th>
                  <th className="py-3.5 px-4">Lifecycle Status</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)] font-mono text-[var(--text-primary)]">
                {events.map((event) => {
                  const isNewArrival =
                    recentIncidentId &&
                    (event.id === recentIncidentId ||
                      (event as unknown as { _id?: string })._id === recentIncidentId ||
                      event.eventId === recentIncidentId);

                  return (
                    <tr
                      key={event.id}
                      className={`transition-colors ${
                        isNewArrival
                          ? 'bg-[var(--accent-soft)] border-l-2 border-[var(--accent-primary)]'
                          : 'hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <td className="py-3 px-4 font-sans">
                        <Badge variant="severity" severity={event.severity as SeverityLevel} />
                      </td>
                      <td className="py-3 px-4 font-semibold whitespace-nowrap">{event.eventId}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="text-[var(--accent-primary)] font-semibold">{event.siteId}</span>
                        <span className="text-[var(--text-muted)] mx-1.5">/</span>
                        <span className="text-[var(--text-secondary)]">{event.deviceId}</span>
                      </td>
                      <td className="py-3 px-4 font-sans text-[var(--text-muted)] text-[11px] whitespace-nowrap">
                        {event.correlationRule}
                      </td>
                      <td className="py-3 px-4 font-sans text-[var(--text-secondary)] whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                          <span>{formatSpan(event.firstOccurredAt, event.lastOccurredAt)}</span>
                          <span className="text-[10px] text-[var(--text-muted)]">(&le; 5m)</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-sans">
                        <button
                          type="button"
                          onClick={() => handleOpenDrillDown(event)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[var(--accent-soft)] text-[var(--accent-soft-text)] border border-[var(--accent-soft-border)] hover:opacity-85 transition-opacity whitespace-nowrap"
                        >
                          <Layers className="w-3 h-3" />
                          <span>{event.alarmIds?.length || 0} Alarms</span>
                        </button>
                      </td>
                      <td className="py-3 px-4 font-sans">
                        <Badge variant="status" status={event.status} />
                      </td>
                      <td className="py-3 px-4 text-right font-sans">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenDrillDown(event)}
                            title="View Constituent Alarms & Drill-down"
                            className="p-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft)] text-[var(--accent-primary)] border border-[var(--border-default)] transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          {event.status === 'OPEN' && canUpdateEvents && (
                            <button
                              type="button"
                              onClick={() => handleOpenActionModal(event, 'ACK')}
                              title="Acknowledge Incident"
                              className="p-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft)] text-[var(--accent-primary)] border border-[var(--border-default)] transition-colors"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {event.status !== 'RESOLVED' && canUpdateEvents && (
                            <button
                              type="button"
                              onClick={() => handleOpenActionModal(event, 'RESOLVE')}
                              title="Resolve Incident & Clear Alarms"
                              className="p-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--status-success-bg)] text-[var(--status-success-text)] border border-[var(--border-default)] transition-colors"
                            >
                              <CheckCircle className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {event.status === 'RESOLVED' && canUpdateEvents && (
                            <button
                              type="button"
                              onClick={() => handleOpenActionModal(event, 'REOPEN')}
                              title="Reopen Incident"
                              className="p-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--status-minor-bg)] text-[var(--status-minor-text)] border border-[var(--border-default)] transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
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
          itemLabel="incidents"
          onPageChange={setPage}
        />
      </DataTableContainer>
      </Reveal>

      {/* Drill-down Modal */}
      <Modal
        isOpen={Boolean(selectedEventAlarms || isLoadingAlarms)}
        onClose={() => setSelectedEventAlarms(null)}
        title={`Incident Member Alarms - ${selectedEventAlarms?.eventId || ''}`}
        maxWidth="4xl"
      >
        {isLoadingAlarms ? (
          <div className="py-12 flex justify-center items-center text-[var(--text-muted)]">
            <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-primary)] mr-2" />
            <span className="text-sm font-medium">Fetching correlated constituent alarms...</span>
          </div>
        ) : selectedEventAlarms ? (
          <div className="space-y-4">
            <div className="p-3.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] flex flex-wrap items-center justify-between gap-4 text-xs">
              <div>
                <span className="text-[var(--text-muted)]">Target Facility: </span>
                <span className="font-bold text-[var(--accent-primary)]">{selectedEventAlarms.siteId}</span>
                <span className="text-[var(--border-strong)] mx-2">|</span>
                <span className="text-[var(--text-muted)]">Device: </span>
                <span className="font-bold text-[var(--text-primary)]">{selectedEventAlarms.deviceId}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-[var(--accent-soft)] text-[var(--accent-soft-text)] border border-[var(--accent-soft-border)]">
                  {selectedEventAlarms.correlationRule || 'SAME_SITE_DEVICE_5MIN'}
                </span>
                <span className="text-[var(--text-muted)]">Severity: </span>
                <Badge variant="severity" severity={selectedEventAlarms.severity} />
              </div>
            </div>

            {selectedEventAlarms.notes && (
              <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs">
                <span className="text-[var(--text-muted)] font-semibold block mb-1">Latest Operational Notes:</span>
                <p className="text-[var(--text-primary)] italic">{selectedEventAlarms.notes}</p>
              </div>
            )}

            {selectedEventAlarms.statusHistory && selectedEventAlarms.statusHistory.length > 0 && (
              <div className="p-3.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs space-y-2">
                <div className="flex items-center gap-1.5 text-[var(--text-primary)] font-semibold">
                  <History className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  <span>Incident Lifecycle & Status Audit Trail ({selectedEventAlarms.statusHistory.length})</span>
                </div>
                <div className="space-y-1.5 pl-2 border-l-2 border-[var(--border-strong)]">
                  {selectedEventAlarms.statusHistory.map((item, idx) => {
                    const author =
                      typeof item.changedBy === 'object' && item.changedBy !== null
                        ? item.changedBy.name || item.changedBy.email
                        : String(item.changedBy || 'System/AIOps');
                    return (
                      <div key={idx} className="flex items-start justify-between gap-2 text-[11px] text-[var(--text-primary)]">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="status" status={item.status} />
                          <span className="text-[var(--text-muted)] font-sans">
                            by <span className="text-[var(--text-primary)] font-semibold">{author}</span>
                          </span>
                          {item.notes && (
                            <span className="text-[var(--text-secondary)] italic font-sans">
                              — &quot;{item.notes}&quot;
                            </span>
                          )}
                        </div>
                        <span className="text-[var(--text-muted)] font-mono text-[10px] shrink-0">
                          {new Date(item.changedAt).toLocaleString()}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="overflow-x-auto rounded-lg border border-[var(--border-default)]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--bg-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)] font-semibold border-b border-[var(--border-default)]">
                  <tr>
                    <th className="py-2.5 px-3">Severity</th>
                    <th className="py-2.5 px-3">Alarm ID</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Message</th>
                    <th className="py-2.5 px-3">Timestamp</th>
                    <th className="py-2.5 px-3 text-right">Raw Wire</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)] font-mono text-[var(--text-primary)]">
                  {selectedEventAlarms.alarms?.map((a) => (
                    <tr key={a.id} className="hover:bg-[var(--bg-subtle)]">
                      <td className="py-2 px-3 font-sans">
                        <Badge variant="severity" severity={a.severity} />
                      </td>
                      <td className="py-2 px-3 font-semibold whitespace-nowrap">{a.externalAlarmId}</td>
                      <td className="py-2 px-3 text-[var(--text-secondary)] font-sans">{a.alarmType}</td>
                      <td className="py-2 px-3 text-[var(--text-muted)] font-sans truncate max-w-xs">{a.message}</td>
                      <td className="py-2 px-3 text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                        {new Date(a.timestamp).toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-right font-sans">
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => handleViewRawFromAlarm(a)}
                          leftIcon={<Code className="w-3 h-3 text-[var(--accent-primary)]" />}
                        >
                          Payload
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Action Modal */}
      <Modal
        isOpen={Boolean(activeActionModal && targetEvent)}
        onClose={() => setActiveActionModal(null)}
        title={
          activeActionModal === 'ACK'
            ? `Acknowledge Incident: ${targetEvent?.eventId}`
            : activeActionModal === 'RESOLVE'
              ? `Resolve Incident: ${targetEvent?.eventId}`
              : `Reopen Incident: ${targetEvent?.eventId}`
        }
        maxWidth="md"
      >
        <div className="space-y-4">
          {actionError && <ErrorBanner message={actionError} />}

          <p className="text-xs text-[var(--text-muted)]">
            {activeActionModal === 'ACK'
              ? 'Acknowledge operational ownership of this correlated incident. The incident will transition to ACKNOWLEDGED.'
              : activeActionModal === 'RESOLVE'
                ? 'Resolving this incident will transition its status to RESOLVED and automatically clear all constituent alarms.'
                : 'Reopening this incident will transition its status back to OPEN and reactivate constituent alarms for active NOC tracking.'}
          </p>

          <div>
            <FieldLabel>Operator Notes / Remediation Summary</FieldLabel>
            <Textarea
              value={actionNotes}
              onChange={(e) => setActionNotes(e.target.value)}
              placeholder="e.g. Core router fiber link reset. Traffic rerouted successfully."
              rows={3}
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <Button variant="secondary" onClick={() => setActiveActionModal(null)}>
              Cancel
            </Button>
            <Button
              variant={
                activeActionModal === 'ACK'
                  ? 'primary'
                  : activeActionModal === 'RESOLVE'
                    ? 'success'
                    : 'danger'
              }
              onClick={handleSubmitAction}
              isLoading={isSubmittingAction}
            >
              Confirm {activeActionModal === 'ACK' ? 'Acknowledgment' : activeActionModal === 'RESOLVE' ? 'Resolution' : 'Reopening'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Raw Payload Modal */}
      <Modal
        isOpen={Boolean(selectedRaw || isLoadingRaw)}
        onClose={() => setSelectedRaw(null)}
        title={rawTitle}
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
}
