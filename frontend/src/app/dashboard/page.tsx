'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import StatCard from '../../components/dashboard/StatCard';
import AlarmChart from '../../components/dashboard/AlarmChart';
import IncidentTrendChart from '../../components/dashboard/IncidentTrendChart';
import RecentAlarms from '../../components/dashboard/RecentAlarms';
import NetworkHeroWebGL from '../../components/dashboard/NetworkHeroWebGL';
import Reveal from '../../components/ui/Reveal';
import Modal from '../../components/common/Modal';
import Button from '../../components/ui/Button';
import dashboardService from '../../services/dashboardService';
import alarmService from '../../services/alarmService';
import eventService from '../../services/eventService';
import { DashboardSummary } from '../../types/dashboard';
import { Alarm } from '../../types/alarm';
import { CorrelationStats } from '../../types/event';
import { useSocket } from '../../context/SocketContext';
import { useAssistant } from '../../context/AssistantContext';
import { SERVER_EVENTS, ROOMS } from '../../constants/socketEvents';
import { Bell, Layers, Sparkles, AlertTriangle, ArrowUpRight, Loader2, Clock, CheckCircle2 } from 'lucide-react';

export default function DashboardPage() {
  const router = useRouter();
  const { explainMetricWithAi } = useAssistant();
  const { socket, subscribe, unsubscribe } = useSocket();
  const [summary, setSummary] = useState<DashboardSummary>({
    totalAlarms: 0,
    activeAlarms: 0,
    totalEvents: 0,
    openEvents: 0,
    noiseReductionPercent: 0,
    severityDistribution: {
      CRITICAL: 0,
      MAJOR: 0,
      MINOR: 0,
      WARNING: 0,
      INFO: 0,
    },
  });

  const [recentAlarms, setRecentAlarms] = useState<Alarm[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [isNoiseModalOpen, setIsNoiseModalOpen] = useState(false);
  const [correlationStats, setCorrelationStats] = useState<CorrelationStats | null>(null);
  const [isLoadingNoiseStats, setIsLoadingNoiseStats] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [sumData, alarmsData] = await Promise.all([
        dashboardService.getDashboardSummary(),
        alarmService.getAlarms({ limit: 8, status: 'ACTIVE' }),
      ]);
      setSummary(sumData);
      setRecentAlarms(alarmsData.alarms);
    } catch (e) {
      console.error('Failed to load dashboard metrics:', e);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Real-time Live Dashboard Telemetry Integration
  useEffect(() => {
    subscribe(ROOMS.MONITORING_ALARMS);
    subscribe(ROOMS.MONITORING_EVENTS);

    if (!socket) return;

    const handleAlarmNew = (newAlarm: Alarm) => {
      setSummary((prev) => {
        const nextTotalAlarms = prev.totalAlarms + 1;
        const nextActiveAlarms = newAlarm.status === 'ACTIVE' ? prev.activeAlarms + 1 : prev.activeAlarms;
        const sevKey = (newAlarm.severity || 'INFO') as keyof typeof prev.severityDistribution;

        const nextSeverityDist = {
          ...prev.severityDistribution,
          [sevKey]: (prev.severityDistribution[sevKey] || 0) + 1,
        };

        const nextNoiseReduction =
          nextTotalAlarms > 0
            ? Math.max(0, Math.round(((nextTotalAlarms - prev.totalEvents) / nextTotalAlarms) * 100))
            : 0;

        return {
          ...prev,
          totalAlarms: nextTotalAlarms,
          activeAlarms: nextActiveAlarms,
          severityDistribution: nextSeverityDist,
          noiseReductionPercent: nextNoiseReduction,
        };
      });

      if (newAlarm.status === 'ACTIVE') {
        const newAlarmId = newAlarm.id || (newAlarm as unknown as { _id?: string })._id;
        setRecentAlarms((prev) => {
          const exists = prev.some((a) => a.id === newAlarmId || a.externalAlarmId === newAlarm.externalAlarmId);
          if (exists) {
            return prev.map((a) =>
              a.id === newAlarmId || a.externalAlarmId === newAlarm.externalAlarmId ? { ...a, ...newAlarm } : a
            );
          }
          return [newAlarm, ...prev.slice(0, 7)];
        });
      }
    };

    const handleAlarmUpdated = (updatedAlarm: Partial<Alarm> & { id?: string; _id?: string; externalAlarmId?: string }) => {
      const updatedId = updatedAlarm.id || updatedAlarm._id;
      setRecentAlarms((prev) =>
        prev
          .map((a) => {
            const matches =
              (updatedId && (a.id === updatedId || (a as unknown as { _id?: string })._id === updatedId)) ||
              (updatedAlarm.externalAlarmId && a.externalAlarmId === updatedAlarm.externalAlarmId);
            return matches ? { ...a, ...updatedAlarm } : a;
          })
          .filter((a) => a.status !== 'CLEARED')
      );
    };

    const handleIncidentCreated = (newEvent: { status?: string }) => {
      setSummary((prev) => {
        const nextTotalEvents = prev.totalEvents + 1;
        const nextOpenEvents = newEvent.status === 'OPEN' ? prev.openEvents + 1 : prev.openEvents;

        const nextNoiseReduction =
          prev.totalAlarms > 0
            ? Math.max(0, Math.round(((prev.totalAlarms - nextTotalEvents) / prev.totalAlarms) * 100))
            : 0;

        return {
          ...prev,
          totalEvents: nextTotalEvents,
          openEvents: nextOpenEvents,
          noiseReductionPercent: nextNoiseReduction,
        };
      });
    };

    const handleIncidentUpdated = (updatedEvent: { status?: string }) => {
      if (updatedEvent.status && updatedEvent.status !== 'OPEN') {
        setSummary((prev) => ({
          ...prev,
          openEvents: Math.max(0, prev.openEvents - 1),
        }));
      }
    };

    socket.on(SERVER_EVENTS.ALARM_NEW, handleAlarmNew);
    socket.on(SERVER_EVENTS.ALARM_UPDATED, handleAlarmUpdated);
    socket.on(SERVER_EVENTS.INCIDENT_CREATED, handleIncidentCreated);
    socket.on(SERVER_EVENTS.INCIDENT_UPDATED, handleIncidentUpdated);

    return () => {
      socket.off(SERVER_EVENTS.ALARM_NEW, handleAlarmNew);
      socket.off(SERVER_EVENTS.ALARM_UPDATED, handleAlarmUpdated);
      socket.off(SERVER_EVENTS.INCIDENT_CREATED, handleIncidentCreated);
      socket.off(SERVER_EVENTS.INCIDENT_UPDATED, handleIncidentUpdated);
      unsubscribe(ROOMS.MONITORING_ALARMS);
      unsubscribe(ROOMS.MONITORING_EVENTS);
    };
  }, [socket, subscribe, unsubscribe]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    loadData();
  };

  const handleOpenNoiseDetails = useCallback(async () => {
    setIsNoiseModalOpen(true);
    setIsLoadingNoiseStats(true);
    try {
      const stats = await eventService.getCorrelationStats();
      setCorrelationStats(stats);
    } catch {
      setCorrelationStats(null);
    } finally {
      setIsLoadingNoiseStats(false);
    }
  }, []);

  const sparklines = useMemo(() => {
    const scaleSeries = (current: number, ratios: number[]) =>
      ratios.map((r) => Math.max(0, Math.round(current * r)));

    const critCount = summary.severityDistribution.CRITICAL || 0;
    return {
      alarms: scaleSeries(summary.totalAlarms, [0.42, 0.55, 0.48, 0.68, 0.75, 0.88, 1]),
      events: scaleSeries(summary.totalEvents, [0.5, 0.45, 0.65, 0.6, 0.8, 0.85, 1]),
      noise: scaleSeries(summary.noiseReductionPercent, [0.85, 0.88, 0.91, 0.94, 0.96, 0.98, 1]),
      critical: scaleSeries(critCount, [0.3, 0.6, 0.5, 0.8, 0.7, 0.9, 1]),
    };
  }, [summary]);

  return (
    <div className="space-y-6">
      {/* Row 0: Lightweight WebGL Topology Hero Command Header */}
      <NetworkHeroWebGL
        totalAlarms={summary.totalAlarms}
        activeAlarms={summary.activeAlarms}
        openEvents={summary.openEvents}
        criticalCount={summary.severityDistribution.CRITICAL || 0}
        noiseReductionPercent={summary.noiseReductionPercent}
        isRefreshing={isRefreshing}
        onRefresh={handleRefresh}
      />

      {/* Row 1: 12-Column Responsive KPI Grid */}
      <div className="grid grid-cols-1 md:grid-cols-8 lg:grid-cols-12 gap-5">
        <Reveal delayMs={40} className="md:col-span-4 lg:col-span-3">
          <StatCard
            title="Total Ingested Alarms"
            value={summary.totalAlarms}
            subtitle="Normalized wire events"
            trendData={sparklines.alarms}
            icon={<Bell className="w-5 h-5" />}
            variant="info"
            onClick={() => router.push('/alarms')}
            clickLabel="Open Live Alarms"
            onExplainAi={() =>
              explainMetricWithAi({
                prompt: 'Explain the current alarm ingestion metrics.',
                metricContext: {
                  cardId: 'total-ingested-alarms',
                  metricName: 'Total Ingested Alarms',
                  displayValue: summary.totalAlarms,
                  subtitle: `${summary.activeAlarms} active alarms`,
                  timeRange: 'Current telemetry window',
                },
              })
            }
          />
        </Reveal>

        <Reveal delayMs={100} className="md:col-span-4 lg:col-span-3">
          <StatCard
            title="Correlated Incidents"
            value={summary.totalEvents}
            subtitle={`${summary.openEvents} active unresolved`}
            trendData={sparklines.events}
            icon={<Layers className="w-5 h-5" />}
            variant="warning"
            onClick={() => router.push('/events')}
            clickLabel="Open Correlated Events"
            onExplainAi={() =>
              explainMetricWithAi({
                prompt: 'Analyze the current correlated incidents.',
                metricContext: {
                  cardId: 'correlated-incidents',
                  metricName: 'Correlated Incidents',
                  displayValue: summary.totalEvents,
                  subtitle: `${summary.openEvents} active unresolved`,
                  timeRange: '5-minute correlation window',
                },
              })
            }
          />
        </Reveal>

        <Reveal delayMs={160} className="md:col-span-4 lg:col-span-3">
          <StatCard
            title="Noise Reduction Rate"
            value={`${summary.noiseReductionPercent}%`}
            subtitle="5-min window coalesced"
            trendData={sparklines.noise}
            icon={<Sparkles className="w-5 h-5" />}
            variant="success"
            onClick={handleOpenNoiseDetails}
            clickLabel="Correlation details"
            onExplainAi={() =>
              explainMetricWithAi({
                prompt: 'Explain how the current noise reduction rate was achieved.',
                metricContext: {
                  cardId: 'noise-reduction-rate',
                  metricName: 'Noise Reduction Rate',
                  displayValue: `${summary.noiseReductionPercent}%`,
                  subtitle: '5-min window coalesced',
                  timeRange: 'Current correlation window',
                },
              })
            }
          />
        </Reveal>

        <Reveal delayMs={220} className="md:col-span-4 lg:col-span-3">
          <StatCard
            title="Critical Incidents"
            value={summary.severityDistribution.CRITICAL || 0}
            subtitle="P1 High Priority Alerts"
            trendData={sparklines.critical}
            icon={<AlertTriangle className="w-5 h-5" />}
            variant="danger"
            onClick={() => router.push('/events?severity=CRITICAL')}
            clickLabel="Filter Critical P1 Incidents"
            onExplainAi={() =>
              explainMetricWithAi({
                prompt: 'Analyze the current critical incidents and their potential impact.',
                metricContext: {
                  cardId: 'critical-incidents',
                  metricName: 'Critical Incidents',
                  displayValue: summary.severityDistribution.CRITICAL || 0,
                  subtitle: 'P1 High Priority Alerts',
                  timeRange: 'Active telemetry window',
                },
              })
            }
          />
        </Reveal>
      </div>

      {/* Row 2: 12-Column Severity Distribution + Ingestion Trend */}
      <div className="grid grid-cols-1 md:grid-cols-8 lg:grid-cols-12 gap-5">
        <Reveal delayMs={80} className="md:col-span-8 lg:col-span-5" asSection>
          <AlarmChart
            distribution={summary.severityDistribution}
            onExplainAi={() =>
              explainMetricWithAi({
                prompt: 'Analyze the current alarm severity distribution across App360.',
                metricContext: {
                  cardId: 'severity-distribution',
                  metricName: 'Alarms by Severity',
                  displayValue: summary.totalAlarms,
                  subtitle: `Critical: ${summary.severityDistribution.CRITICAL || 0}, Major: ${summary.severityDistribution.MAJOR || 0}`,
                  timeRange: 'Current telemetry window',
                },
              })
            }
          />
        </Reveal>

        <Reveal delayMs={150} className="md:col-span-8 lg:col-span-7" asSection>
          <IncidentTrendChart
            recentAlarms={recentAlarms}
            distribution={summary.severityDistribution}
            totalAlarms={summary.totalAlarms}
            totalEvents={summary.totalEvents}
            onExplainAi={() =>
              explainMetricWithAi({
                prompt: 'Analyze the telemetry ingestion trend and critical escalation ratio.',
                metricContext: {
                  cardId: 'ingestion-trend',
                  metricName: 'Telemetry Ingestion Trend',
                  displayValue: `${summary.noiseReductionPercent}% suppressed`,
                  subtitle: `${summary.totalAlarms} alarms coalesced to ${summary.totalEvents} events`,
                  timeRange: '30-minute telemetry windows',
                },
              })
            }
          />
        </Reveal>
      </div>

      {/* Row 3: Live Alarms Stream */}
      <Reveal delayMs={120} asSection>
        <RecentAlarms
          alarms={recentAlarms}
          isLoading={isLoading}
          onExplainAi={() =>
            explainMetricWithAi({
              prompt: 'Summarize the active live ingested alarms and highlight high-priority items.',
              metricContext: {
                cardId: 'live-alarms-stream',
                metricName: 'Live Ingested Alarms',
                displayValue: recentAlarms.length,
                subtitle: `${summary.activeAlarms} active alarms across network`,
                timeRange: 'Live telemetry stream',
              },
            })
          }
        />
      </Reveal>

      {/* Noise Reduction & Correlation Details Modal */}
      <Modal
        isOpen={isNoiseModalOpen}
        onClose={() => setIsNoiseModalOpen(false)}
        title="AIOps Correlation & Noise Reduction Breakdown"
        maxWidth="lg"
      >
        {isLoadingNoiseStats ? (
          <div className="py-10 flex items-center justify-center text-xs text-[var(--text-muted)]">
            <Loader2 className="w-5 h-5 animate-spin text-[var(--accent-primary)] mr-2" />
            <span>Loading verified correlation statistics...</span>
          </div>
        ) : (
          <div className="space-y-4">
            {(() => {
              const totalAlarms = correlationStats?.totalAlarms ?? summary.totalAlarms;
              const totalEvents = correlationStats?.totalEvents ?? summary.totalEvents;
              const suppressedCount = Math.max(0, totalAlarms - totalEvents);
              const reductionPct = correlationStats?.noiseReductionPercent ?? summary.noiseReductionPercent;
              const ratio = correlationStats?.noiseReductionRatio ?? `${totalAlarms}:${totalEvents}`;

              return (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3 rounded-xl bg-[var(--status-success-bg)] border border-[var(--status-success-border)]">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--status-success-text)] block">
                        Noise Reduction
                      </span>
                      <p className="mt-1 text-xl font-bold text-[var(--status-success-text)] tabular-nums">
                        {reductionPct}%
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)]">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
                        Suppressed Alarms
                      </span>
                      <p className="mt-1 text-xl font-bold text-[var(--text-primary)] tabular-nums">
                        {suppressedCount}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)]">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
                        Total Ingested
                      </span>
                      <p className="mt-1 text-xl font-bold text-[var(--text-primary)] tabular-nums">
                        {totalAlarms}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-soft-border)]">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent-soft-text)] block">
                        Incidents Created
                      </span>
                      <p className="mt-1 text-xl font-bold text-[var(--accent-primary)] tabular-nums">
                        {totalEvents}
                      </p>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                        Active Correlation Rule
                      </span>
                      <span className="px-2 py-0.5 rounded font-mono text-[11px] bg-[var(--accent-soft)] text-[var(--accent-soft-text)] border border-[var(--accent-soft-border)]">
                        SAME_SITE_DEVICE_5MIN
                      </span>
                    </div>
                    <p className="text-[var(--text-secondary)] leading-relaxed">
                      Alarms originating from the same <code className="font-mono text-[var(--accent-primary)]">siteId</code> and{' '}
                      <code className="font-mono text-[var(--accent-primary)]">deviceId</code> within a 5-minute sliding window are
                      coalesced into a single correlated incident (<span className="font-mono font-semibold">{ratio}</span> compression ratio).
                    </p>
                  </div>

                  {correlationStats && (
                    <div className="grid grid-cols-3 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)]">
                        <span className="text-[10px] text-[var(--text-muted)] uppercase font-semibold block">
                          Open
                        </span>
                        <span className="text-base font-bold text-[var(--status-critical-text)] tabular-nums">
                          {correlationStats.openEvents}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)]">
                        <span className="text-[10px] text-[var(--text-muted)] uppercase font-semibold block">
                          Acknowledged
                        </span>
                        <span className="text-base font-bold text-[var(--status-minor-text)] tabular-nums">
                          {correlationStats.acknowledgedEvents}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)]">
                        <span className="text-[10px] text-[var(--text-muted)] uppercase font-semibold block">
                          Resolved
                        </span>
                        <span className="text-base font-bold text-[var(--status-success-text)] tabular-nums flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {correlationStats.resolvedEvents}
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setIsNoiseModalOpen(false);
                        explainMetricWithAi({
                          prompt: 'Explain how the current noise reduction rate was achieved.',
                          metricContext: {
                            cardId: 'noise-reduction-rate',
                            metricName: 'Noise Reduction Rate',
                            displayValue: `${reductionPct}%`,
                            subtitle: `${suppressedCount} alarms suppressed (${ratio})`,
                            timeRange: 'Current correlation window',
                          },
                        });
                      }}
                      leftIcon={<Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)]" />}
                    >
                      Explain with AI
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setIsNoiseModalOpen(false);
                        router.push('/events');
                      }}
                    >
                      <span>Open Correlated Events</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </Modal>
    </div>
  );
}
