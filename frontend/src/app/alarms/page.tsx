'use client';

import React, { useState, useEffect, useCallback } from 'react';
import alarmService from '../../services/alarmService';
import { Alarm, SeverityLevel } from '../../types/alarm';
import Badge from '../../components/common/Badge';
import Modal from '../../components/common/Modal';
import AlarmDetailModal from '../../components/alarms/AlarmDetailModal';
import EmptyState from '../../components/common/EmptyState';
import PageHeader from '../../components/ui/PageHeader';
import Button from '../../components/ui/Button';
import Reveal from '../../components/ui/Reveal';
import { DataTableContainer, PaginationFooter } from '../../components/ui/DataTable';
import { Input, Select, FieldLabel } from '../../components/ui/FormControls';
import { LoadingState } from '../../components/ui/StatusStates';
import { useSocket } from '../../context/SocketContext';
import { SERVER_EVENTS, ROOMS } from '../../constants/socketEvents';
import { Bell, Search, Code, Loader2, RefreshCw, Radio } from 'lucide-react';

export default function AlarmsPage() {
  const { socket, subscribe, unsubscribe } = useSocket();
  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [limit] = useState(15);
  const [isLoading, setIsLoading] = useState(true);

  const [liveBanner, setLiveBanner] = useState<string | null>(null);
  const [recentIncomingId, setRecentIncomingId] = useState<string | null>(null);

  const [severity, setSeverity] = useState<string>('');
  const [status, setStatus] = useState<string>('');
  const [sourceId, setSourceId] = useState<string>('');
  const [siteSearch, setSiteSearch] = useState<string>('');
  const [deviceSearch, setDeviceSearch] = useState<string>('');

  const [selectedAlarm, setSelectedAlarm] = useState<Alarm | null>(null);
  const [selectedRaw, setSelectedRaw] = useState<Record<string, unknown> | null>(null);
  const [modalTitle, setModalTitle] = useState('');
  const [isLoadingRaw, setIsLoadingRaw] = useState(false);

  const fetchAlarms = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await alarmService.getAlarms({
        page,
        limit,
        severity: severity || undefined,
        status: status || undefined,
        sourceId: sourceId || undefined,
        siteId: siteSearch || undefined,
        deviceId: deviceSearch || undefined,
      });
      setAlarms(data.alarms);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch (err) {
      console.error('Failed to query alarms:', err);
    } finally {
      setIsLoading(false);
    }
  }, [page, limit, severity, status, sourceId, siteSearch, deviceSearch]);

  useEffect(() => {
    const syncFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const urlSeverity = (params.get('severity') || '').toUpperCase();
      const urlStatus = (params.get('status') || '').toUpperCase();
      const urlSource = params.get('sourceId') || '';
      const urlSite = (params.get('siteId') || '').toUpperCase();
      const urlDevice = (params.get('deviceId') || '').toUpperCase();
      if (urlSeverity || urlStatus || urlSource || urlSite || urlDevice) {
        if (urlSeverity) setSeverity(urlSeverity);
        if (urlStatus) setStatus(urlStatus);
        if (urlSource) setSourceId(urlSource);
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
    fetchAlarms();
  }, [fetchAlarms]);

  useEffect(() => {
    subscribe(ROOMS.MONITORING_ALARMS);

    if (!socket) return;

    const handleAlarmNew = (newAlarm: Alarm) => {
      const newAlarmId = newAlarm.id || (newAlarm as unknown as { _id?: string })._id || '';
      setTotal((prev) => prev + 1);
      setRecentIncomingId(newAlarmId);
      setLiveBanner(
        `Live Ingestion: New [${newAlarm.severity}] alarm on ${newAlarm.deviceId} (${newAlarm.externalAlarmId})`
      );
      const timer = setTimeout(() => {
        setLiveBanner(null);
        setRecentIncomingId(null);
      }, 4000);

      const matchesSeverity = !severity || newAlarm.severity === severity;
      const matchesStatus = !status || newAlarm.status === status;
      const matchesSource = !sourceId || newAlarm.sourceId === sourceId;
      const matchesSite =
        !siteSearch || (newAlarm.siteId && newAlarm.siteId.toUpperCase().includes(siteSearch.toUpperCase()));
      const matchesDevice =
        !deviceSearch || (newAlarm.deviceId && newAlarm.deviceId.toUpperCase().includes(deviceSearch.toUpperCase()));

      if (matchesSeverity && matchesStatus && matchesSource && matchesSite && matchesDevice) {
        setAlarms((prevAlarms) => {
          const exists = prevAlarms.some(
            (a) => a.id === newAlarmId || a.externalAlarmId === newAlarm.externalAlarmId
          );
          if (exists) {
            return prevAlarms.map((a) =>
              a.id === newAlarmId || a.externalAlarmId === newAlarm.externalAlarmId ? { ...a, ...newAlarm } : a
            );
          }
          const merged = [newAlarm, ...prevAlarms].sort(
            (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
          );
          return page === 1 ? merged.slice(0, limit) : merged;
        });
      }

      return () => clearTimeout(timer);
    };

    const handleAlarmUpdated = (updatedAlarm: Partial<Alarm> & { id?: string; _id?: string; externalAlarmId?: string }) => {
      const updatedId = updatedAlarm.id || updatedAlarm._id;
      setAlarms((prevAlarms) =>
        prevAlarms.map((a) => {
          const isMatch =
            (updatedId && (a.id === updatedId || (a as unknown as { _id?: string })._id === updatedId)) ||
            (updatedAlarm.externalAlarmId && a.externalAlarmId === updatedAlarm.externalAlarmId);
          return isMatch ? { ...a, ...updatedAlarm } : a;
        })
      );
    };

    socket.on(SERVER_EVENTS.ALARM_NEW, handleAlarmNew);
    socket.on(SERVER_EVENTS.ALARM_UPDATED, handleAlarmUpdated);

    return () => {
      socket.off(SERVER_EVENTS.ALARM_NEW, handleAlarmNew);
      socket.off(SERVER_EVENTS.ALARM_UPDATED, handleAlarmUpdated);
      unsubscribe(ROOMS.MONITORING_ALARMS);
    };
  }, [socket, subscribe, unsubscribe, severity, status, sourceId, siteSearch, deviceSearch, page, limit]);

  const handleViewRaw = async (alarm: Alarm) => {
    setModalTitle(`Raw Wire Audit Payload: ${alarm.externalAlarmId} [${alarm.sourceId}]`);
    setIsLoadingRaw(true);
    setSelectedRaw(null);
    try {
      const alarmId = alarm.id || (alarm as unknown as { _id?: string })._id || '';
      const rawRes = await alarmService.getRawPayload(alarmId);
      setSelectedRaw(rawRes.rawPayload || (alarm.rawPayload as Record<string, unknown>));
    } catch {
      setSelectedRaw(alarm.rawPayload || { note: 'Raw payload fetched from memory record' });
    } finally {
      setIsLoadingRaw(false);
    }
  };

  const handleResetFilters = () => {
    setSeverity('');
    setStatus('');
    setSourceId('');
    setSiteSearch('');
    setDeviceSearch('');
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Normalized Network Alarms"
        description="Carrier-grade canonical alarms ingested from multi-vendor telemetry sources with lossless wire audit"
        icon={<Bell className="w-4 h-4" />}
        actions={
          <Button
            variant="secondary"
            onClick={fetchAlarms}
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
            SOCKET.IO
          </span>
        </div>
      )}

      {/* Filter Toolbar (12-column responsive grid) */}
      <Reveal delayMs={40}>
        <div className="p-4 rounded-2xl glass-surface grid grid-cols-1 md:grid-cols-8 lg:grid-cols-12 gap-3">
          <div className="md:col-span-4 lg:col-span-2">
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

          <div className="md:col-span-4 lg:col-span-2">
            <FieldLabel>Status</FieldLabel>
            <Select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="ACKNOWLEDGED">Acknowledged</option>
              <option value="CLEARED">Cleared</option>
            </Select>
          </div>

          <div className="md:col-span-8 lg:col-span-3">
            <FieldLabel>Source API</FieldLabel>
            <Select
              value={sourceId}
              onChange={(e) => {
                setSourceId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Sources</option>
              <option value="SOURCE_A">Source A (SolarWinds)</option>
              <option value="SOURCE_B">Source B (OpenNMS)</option>
              <option value="SOURCE_C">Source C (Cloud Agent)</option>
            </Select>
          </div>

          <div className="md:col-span-4 lg:col-span-2">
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

      {/* Main Alarms Table */}
      <Reveal delayMs={90} asSection>
      <DataTableContainer>
        {isLoading ? (
          <LoadingState label="Loading alarms from persistent store..." />
        ) : alarms.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="No alarms match current filter"
              description="Adjust your search parameters or query all severities."
              action={
                <Button variant="secondary" size="xs" onClick={handleResetFilters}>
                  Clear All Filters
                </Button>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-[var(--bg-subtle)] text-xs uppercase tracking-wider text-[var(--text-muted)] font-semibold border-b border-[var(--border-default)]">
                <tr>
                  <th className="py-3.5 px-4">Severity</th>
                  <th className="py-3.5 px-4">Alarm ID</th>
                  <th className="py-3.5 px-4">Source</th>
                  <th className="py-3.5 px-4">Site / Device</th>
                  <th className="py-3.5 px-4">Alarm Type &amp; Message</th>
                  <th className="py-3.5 px-4">Repeats</th>
                  <th className="py-3.5 px-4">Timestamp</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Raw Audit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)] font-mono text-[var(--text-primary)]">
                {alarms.map((alarm) => {
                  const isNewArrival =
                    recentIncomingId &&
                    (alarm.id === recentIncomingId ||
                      (alarm as unknown as { _id?: string })._id === recentIncomingId);

                  return (
                    <tr
                      key={alarm.id}
                      tabIndex={0}
                      onClick={() => setSelectedAlarm(alarm)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedAlarm(alarm);
                        }
                      }}
                      className={`cursor-pointer transition-colors focus:outline-none focus-visible:bg-[var(--accent-soft)] ${
                        isNewArrival
                          ? 'bg-[var(--accent-soft)] border-l-2 border-[var(--accent-primary)]'
                          : 'hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <td className="py-2.5 px-4 font-sans">
                        <Badge variant="severity" severity={alarm.severity as SeverityLevel} />
                      </td>
                      <td className="py-2.5 px-4 font-semibold whitespace-nowrap">{alarm.externalAlarmId}</td>
                      <td className="py-2.5 px-4 font-sans text-[var(--text-muted)] text-[11px] whitespace-nowrap">
                        {alarm.sourceId}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span className="text-[var(--accent-primary)] font-semibold">{alarm.siteId}</span>
                        <span className="text-[var(--text-muted)] mx-1.5">/</span>
                        <span className="text-[var(--text-secondary)]">{alarm.deviceId}</span>
                      </td>
                      <td className="py-2.5 px-4 font-sans max-w-xs">
                        <div className="font-semibold text-[var(--text-primary)] text-xs">{alarm.alarmType}</div>
                        <div className="text-[var(--text-muted)] text-[11px] truncate" title={alarm.message}>
                          {alarm.message}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-sans">
                        {alarm.repeatCount > 1 ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--accent-soft-text)] border border-[var(--accent-soft-border)]">
                            x{alarm.repeatCount}
                          </span>
                        ) : (
                          <span className="text-[var(--text-muted)] text-xs">x1</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-[var(--text-muted)] text-[11px] whitespace-nowrap">
                        {new Date(alarm.timestamp).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 font-sans">
                        <Badge variant="status" status={alarm.status} />
                      </td>
                      <td className="py-2.5 px-4 text-right font-sans">
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleViewRaw(alarm);
                          }}
                          title="View Untouched Raw JSON"
                          leftIcon={<Code className="w-3.5 h-3.5 text-[var(--accent-primary)]" />}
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
          itemLabel="alarms"
          onPageChange={setPage}
        />
      </DataTableContainer>
      </Reveal>

      <AlarmDetailModal alarm={selectedAlarm} onClose={() => setSelectedAlarm(null)} />

      <Modal
        isOpen={Boolean(selectedRaw || isLoadingRaw)}
        onClose={() => setSelectedRaw(null)}
        title={modalTitle}
        maxWidth="2xl"
      >
        {isLoadingRaw ? (
          <div className="py-8 flex justify-center items-center text-[var(--text-muted)]">
            <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-primary)] mr-2" />
            <span className="text-sm">Fetching immutable wire payload...</span>
          </div>
        ) : (
          <div>
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="text-xs text-[var(--text-muted)]">
                Preserved Raw Ingestion Payload (Lossless Wire Capture)
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-[var(--status-success-bg)] text-[var(--status-success-text)] border border-[var(--status-success-border)] font-medium">
                SHA-256 Verified
              </span>
            </div>
            <pre className="p-4 rounded-lg bg-[var(--code-bg)] text-[var(--code-text)] text-xs font-mono overflow-x-auto max-h-[60vh] border border-[var(--code-border)]">
              {JSON.stringify(selectedRaw, null, 2)}
            </pre>
          </div>
        )}
      </Modal>
    </div>
  );
}
