'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import MapFilterBar from '../../components/map/MapFilterBar';
import PageHeader from '../../components/ui/PageHeader';
import Button from '../../components/ui/Button';
import Reveal from '../../components/ui/Reveal';
import topologyService from '../../services/topologyService';
import alarmService from '../../services/alarmService';
import { Site, NodeLiveAlarmsResponse, TopologySummary } from '../../types/topology';
import { Alarm, SeverityLevel } from '../../types/alarm';
import { CorrelatedEvent } from '../../types/event';
import Badge from '../../components/common/Badge';
import Modal from '../../components/common/Modal';
import { useSocket } from '../../context/SocketContext';
import { SERVER_EVENTS, ROOMS } from '../../constants/socketEvents';
import { MapPin, Activity, Layers, X, Code, Loader2, RefreshCw, Clock } from 'lucide-react';

const NetworkMap = dynamic(() => import('../../components/map/NetworkMap'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[540px] sm:h-[650px] rounded-2xl glass-surface flex flex-col items-center justify-center text-[var(--text-muted)]">
      <Loader2 className="w-8 h-8 animate-spin text-[var(--accent-primary)] mb-3" />
      <span className="text-xs font-medium">Initializing Cartographic Topology Map...</span>
    </div>
  ),
});

const SEVERITY_RANK: Record<string, number> = {
  CRITICAL: 5,
  MAJOR: 4,
  MINOR: 3,
  WARNING: 2,
  INFO: 1,
  CLEAR: 0,
};

export default function MapPage() {
  const { socket, subscribe, unsubscribe } = useSocket();
  const [sites, setSites] = useState<Site[]>([]);
  const [summary, setSummary] = useState<TopologySummary | null>(null);
  const [selectedSite, setSelectedSite] = useState<Site | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const [region, setRegion] = useState('');
  const [severity, setSeverity] = useState('');
  const [search, setSearch] = useState('');

  const [inspectedNode, setInspectedNode] = useState<NodeLiveAlarmsResponse | null>(null);
  const [isLoadingNode, setIsLoadingNode] = useState(false);
  const [nodeError, setNodeError] = useState<string | null>(null);

  const [selectedRaw, setSelectedRaw] = useState<Record<string, unknown> | null>(null);
  const [rawTitle, setRawTitle] = useState('');
  const [isLoadingRaw, setIsLoadingRaw] = useState(false);

  const fetchTopologyData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [sitesData, summaryData] = await Promise.all([
        topologyService.getSites({
          region: region || undefined,
          severity: severity || undefined,
        }),
        topologyService.getTopologySummary(),
      ]);

      setSites(sitesData);
      setSummary(summaryData);
    } catch (e) {
      console.error('Failed to load topology map data:', e);
    } finally {
      setIsLoading(false);
    }
  }, [region, severity]);

  const lastSyncedDeviceRef = useRef<string | null>(null);

  const handleInspectNode = useCallback(async (deviceId: string) => {
    setIsLoadingNode(true);
    setNodeError(null);
    setInspectedNode(null);

    try {
      const liveData = await topologyService.getNodeLiveAlarms(deviceId);
      setInspectedNode(liveData);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        `Failed to fetch live telemetry for node [${deviceId}]`;
      setNodeError(msg);
    } finally {
      setIsLoadingNode(false);
    }
  }, []);

  useEffect(() => {
    fetchTopologyData();
  }, [fetchTopologyData]);

  useEffect(() => {
    const syncFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const urlSite = params.get('siteId');
      const urlDevice = params.get('deviceId');
      if (urlSite) {
        setSearch(urlSite);
        const matched = sites.find((s) => s.siteId.toUpperCase() === urlSite.toUpperCase());
        if (matched) setSelectedSite(matched);
      }
      if (urlDevice && lastSyncedDeviceRef.current !== urlDevice) {
        lastSyncedDeviceRef.current = urlDevice;
        handleInspectNode(urlDevice);
      }
    };
    syncFromUrl();
    const handleCustomNavigate = () => {
      lastSyncedDeviceRef.current = null;
      syncFromUrl();
    };
    window.addEventListener('app360:search-navigate', handleCustomNavigate);
    window.addEventListener('popstate', handleCustomNavigate);
    return () => {
      window.removeEventListener('app360:search-navigate', handleCustomNavigate);
      window.removeEventListener('popstate', handleCustomNavigate);
    };
  }, [sites, handleInspectNode]);

  useEffect(() => {
    subscribe(ROOMS.MONITORING_ALARMS);
    subscribe(ROOMS.MONITORING_TOPOLOGY);
    subscribe(ROOMS.MONITORING_EVENTS);

    if (!socket) return;

    const handleAlarmNew = (alarm: Alarm) => {
      if (!alarm || !alarm.siteId) return;
      const targetSiteId = String(alarm.siteId).toUpperCase();

      setSites((prevSites) =>
        prevSites.map((site) => {
          if (site.siteId.toUpperCase() !== targetSiteId) return site;

          const currentSiteRank = SEVERITY_RANK[site.currentSeverity || 'CLEAR'] || 0;
          const alarmRank = SEVERITY_RANK[alarm.severity || 'INFO'] || 0;
          const newWorst = alarmRank > currentSiteRank ? (alarm.severity as SeverityLevel) : site.currentSeverity;

          return {
            ...site,
            currentSeverity: newWorst,
            activeAlarmCount: (site.activeAlarmCount || 0) + 1,
          };
        })
      );

      setInspectedNode((prev) => {
        if (!prev || prev.node.deviceId.toUpperCase() !== String(alarm.deviceId).toUpperCase()) {
          return prev;
        }
        return {
          ...prev,
          activeAlarms: [alarm, ...(prev.activeAlarms || [])],
          activeAlarmCount: (prev.activeAlarmCount || 0) + 1,
        };
      });
    };

    const handleIncidentUpdate = (incident: CorrelatedEvent) => {
      if (!incident || !incident.siteId) return;
      const targetSiteId = String(incident.siteId).toUpperCase();

      if (incident.status === 'RESOLVED') {
        fetchTopologyData();
      } else {
        setSites((prevSites) =>
          prevSites.map((site) => {
            if (site.siteId.toUpperCase() !== targetSiteId) return site;
            const incRank = SEVERITY_RANK[incident.severity || 'INFO'] || 0;
            const curRank = SEVERITY_RANK[site.currentSeverity || 'CLEAR'] || 0;
            return {
              ...site,
              currentSeverity: incRank > curRank ? (incident.severity as SeverityLevel) : site.currentSeverity,
            };
          })
        );
      }
    };

    socket.on(SERVER_EVENTS.ALARM_NEW, handleAlarmNew);
    socket.on(SERVER_EVENTS.INCIDENT_CREATED, handleIncidentUpdate);
    socket.on(SERVER_EVENTS.INCIDENT_UPDATED, handleIncidentUpdate);

    return () => {
      socket.off(SERVER_EVENTS.ALARM_NEW, handleAlarmNew);
      socket.off(SERVER_EVENTS.INCIDENT_CREATED, handleIncidentUpdate);
      socket.off(SERVER_EVENTS.INCIDENT_UPDATED, handleIncidentUpdate);
      unsubscribe(ROOMS.MONITORING_ALARMS);
      unsubscribe(ROOMS.MONITORING_TOPOLOGY);
      unsubscribe(ROOMS.MONITORING_EVENTS);
    };
  }, [socket, subscribe, unsubscribe, fetchTopologyData]);

  const handleViewRaw = async (alarm: Alarm) => {
    setRawTitle(`Raw Wire Telemetry: ${alarm.externalAlarmId} (${alarm.sourceId})`);
    setIsLoadingRaw(true);
    setSelectedRaw(null);
    try {
      const rawRes = await alarmService.getRawPayload(alarm.id);
      setSelectedRaw(rawRes.rawPayload || (alarm.rawPayload as Record<string, unknown>));
    } catch {
      setSelectedRaw(alarm.rawPayload || { note: 'Wire format from node snapshot' });
    } finally {
      setIsLoadingRaw(false);
    }
  };

  const handleResetFilters = () => {
    setRegion('');
    setSeverity('');
    setSearch('');
  };

  const filteredSites = sites.filter((s) => {
    if (!search) return true;
    const term = search.toLowerCase();
    return (
      s.siteId.toLowerCase().includes(term) ||
      s.name.toLowerCase().includes(term) ||
      (s.address && s.address.toLowerCase().includes(term))
    );
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Interactive Network Topology Map"
        description="Geospatial carrier node visualization with live device telemetry inspection and dynamic severity rollups"
        icon={<MapPin className="w-4 h-4" />}
        actions={
          <Button
            variant="secondary"
            onClick={fetchTopologyData}
            disabled={isLoading}
            leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />}
          >
            Refresh Map
          </Button>
        }
      />

      <Reveal delayMs={40}>
        <MapFilterBar
          region={region}
          onRegionChange={setRegion}
          severity={severity}
          onSeverityChange={setSeverity}
          search={search}
          onSearchChange={setSearch}
          onReset={handleResetFilters}
          summary={summary}
        />
      </Reveal>

      <Reveal delayMs={90} asSection>
      <div className="relative grid grid-cols-1 md:grid-cols-8 lg:grid-cols-12 gap-5">
        <div
          className={
            inspectedNode || isLoadingNode || nodeError
              ? 'md:col-span-8 lg:col-span-8 xl:col-span-9'
              : 'md:col-span-8 lg:col-span-12'
          }
        >
          <NetworkMap
            sites={filteredSites}
            selectedSite={selectedSite}
            onSelectSite={(s) => setSelectedSite(s)}
            onInspectNode={handleInspectNode}
          />
        </div>

        {(inspectedNode || isLoadingNode || nodeError) && (
          <div className="md:col-span-8 lg:col-span-4 xl:col-span-3 glass-surface rounded-2xl p-5 flex flex-col justify-between max-h-[650px] overflow-hidden animate-modal-in">
            <div className="flex flex-col h-full overflow-hidden">
              <div className="flex items-center justify-between pb-3 border-b border-[var(--border-default)] mb-4">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[var(--accent-primary)]" />
                  <h3 className="font-semibold text-sm text-[var(--text-primary)]">Dynamic Node Inspector</h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setInspectedNode(null);
                    setNodeError(null);
                  }}
                  className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isLoadingNode ? (
                <div className="flex-1 flex flex-col items-center justify-center text-[var(--text-muted)] py-12">
                  <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-primary)] mb-2" />
                  <span className="text-xs">Querying live backend alarms for node...</span>
                </div>
              ) : nodeError ? (
                <div className="p-4 rounded-lg bg-[var(--status-critical-bg)] border border-[var(--status-critical-border)] text-[var(--status-critical-text)] text-xs">
                  {nodeError}
                </div>
              ) : inspectedNode ? (
                <div className="flex-1 flex flex-col overflow-hidden space-y-4">
                  <div className="p-3.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[var(--text-primary)] text-sm truncate">
                        {inspectedNode.node.name}
                      </span>
                      <span className="font-mono text-[11px] text-[var(--accent-soft-text)] bg-[var(--accent-soft)] px-2 py-0.5 rounded border border-[var(--accent-soft-border)] shrink-0">
                        {inspectedNode.node.deviceId}
                      </span>
                    </div>
                    <div className="text-[var(--text-muted)] flex items-center justify-between text-[11px]">
                      <span>
                        Role: <strong className="text-[var(--text-primary)]">{inspectedNode.node.type}</strong>
                      </span>
                      <span>
                        Site: <strong className="text-[var(--text-primary)]">{inspectedNode.node.siteId}</strong>
                      </span>
                    </div>
                    <div className="text-[var(--text-muted)] text-[11px] font-mono">
                      IP: <span className="text-[var(--text-primary)]">{inspectedNode.node.ipAddress}</span>
                    </div>
                  </div>

                  {inspectedNode.linkedCorrelatedEvent && (
                    <div className="p-3 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-soft-border)] text-xs">
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center gap-1.5 font-semibold text-[var(--accent-soft-text)]">
                          <Layers className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                          <span>Correlated Incident</span>
                        </div>
                        <Badge variant="severity" severity={inspectedNode.linkedCorrelatedEvent.severity} />
                      </div>
                      <div className="text-[11px] font-mono text-[var(--accent-primary)] font-bold">
                        {inspectedNode.linkedCorrelatedEvent.eventId}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] mt-1 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>Rule: {inspectedNode.linkedCorrelatedEvent.correlationRule}</span>
                      </div>
                    </div>
                  )}

                  <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                    <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
                      <span>Active Alarms ({inspectedNode.activeAlarmCount})</span>
                    </div>

                    {inspectedNode.activeAlarms.length === 0 ? (
                      <div className="p-4 text-center text-xs text-[var(--text-muted)] bg-[var(--bg-subtle)] rounded-lg border border-[var(--border-default)]">
                        Node operating normally. No active alarms.
                      </div>
                    ) : (
                      inspectedNode.activeAlarms.map((alarm) => (
                        <div
                          key={alarm.id}
                          className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs space-y-1.5 hover:border-[var(--border-strong)] transition-all"
                        >
                          <div className="flex items-center justify-between">
                            <Badge variant="severity" severity={alarm.severity} />
                            <button
                              type="button"
                              onClick={() => handleViewRaw(alarm)}
                              title="Inspect lossless raw payload"
                              className="text-[11px] text-[var(--accent-primary)] hover:underline flex items-center gap-1 font-medium"
                            >
                              <Code className="w-3 h-3" />
                              <span>Raw</span>
                            </button>
                          </div>
                          <div className="font-semibold text-[var(--text-primary)]">{alarm.alarmType}</div>
                          <p className="text-[var(--text-muted)] text-[11px] leading-relaxed truncate">
                            {alarm.message}
                          </p>
                          <div className="text-[10px] text-[var(--text-muted)] font-mono">
                            {new Date(alarm.timestamp).toLocaleTimeString()}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </div>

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
      </Reveal>
    </div>
  );
}
