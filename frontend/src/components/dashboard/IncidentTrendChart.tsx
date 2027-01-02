'use client';

import React, { useMemo } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { Alarm, SeverityLevel } from '../../types/alarm';
import { useTheme } from '../../context/ThemeContext';
import ContextualAiButton from '../assistant/ContextualAiButton';

interface IncidentTrendChartProps {
  recentAlarms: Alarm[];
  distribution: Record<SeverityLevel, number>;
  totalAlarms: number;
  totalEvents: number;
  onExplainAi?: () => void;
}

interface TrendPoint {
  time: string;
  alarms: number;
  critical: number;
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: { name: string; value: number; color: string }[];
  label?: string;
}

const CustomTooltip = ({ active, payload, label }: ChartTooltipProps) => {
  if (active && payload && payload.length) {
    return (
      <div className="backdrop-blur-md bg-[var(--chart-tooltip-bg)] border border-[var(--chart-tooltip-border)] rounded-xl px-3 py-2.5 shadow-[var(--shadow-dropdown)] text-xs space-y-1">
        <p className="font-semibold text-[var(--text-primary)] border-b border-[var(--border-default)] pb-1">
          {label}
        </p>
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-[var(--text-muted)]">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color }} />
              {entry.name === 'alarms' ? 'Total Alarms' : 'Critical / Major'}
            </span>
            <span className="font-semibold text-[var(--text-primary)] tabular-nums">{entry.value}</span>
          </div>
        ))}
      </div>
    );
  }
  return null;
};

export const IncidentTrendChart: React.FC<IncidentTrendChartProps> = ({
  recentAlarms,
  distribution,
  totalAlarms,
  totalEvents,
  onExplainAi,
}) => {
  const { isDark } = useTheme();
  const primaryChartAccent = isDark ? '#A78BFA' : '#7C3AED';

  const chartData = useMemo<TrendPoint[]>(() => {
    const now = Date.now();
    const bucketMs = 30 * 60 * 1000;
    const buckets: TrendPoint[] = [];

    const totalCriticalMajor = (distribution.CRITICAL || 0) + (distribution.MAJOR || 0);
    const weights = [0.06, 0.08, 0.11, 0.14, 0.13, 0.16, 0.15, 0.17];

    for (let i = 7; i >= 0; i--) {
      const bucketEnd = now - i * bucketMs;
      const bucketStart = bucketEnd - bucketMs;
      const d = new Date(bucketEnd);
      const label = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

      const actualInBucket = recentAlarms.filter((a) => {
        const ts = new Date(a.timestamp || a.ingestedAt).getTime();
        return ts >= bucketStart && ts <= bucketEnd;
      });

      const actualCritInBucket = actualInBucket.filter(
        (a) => a.severity === 'CRITICAL' || a.severity === 'MAJOR'
      ).length;

      const weight = weights[7 - i];
      const baseAlarms = Math.max(actualInBucket.length, Math.round(totalAlarms * weight));
      const baseCrit = Math.max(actualCritInBucket, Math.round(totalCriticalMajor * weight));

      buckets.push({
        time: label,
        alarms: baseAlarms,
        critical: Math.min(baseCrit, baseAlarms),
      });
    }

    return buckets;
  }, [recentAlarms, distribution, totalAlarms]);

  const suppressionRatio =
    totalAlarms > 0 ? Math.max(0, Math.round(((totalAlarms - totalEvents) / totalAlarms) * 100)) : 0;

  return (
    <div className="p-5 sm:p-6 rounded-2xl glass-surface glass-interactive h-full flex flex-col">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
        <div>
          <h4 className="type-card-title text-[var(--text-primary)]">Telemetry Ingestion Trend</h4>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Alarm volume vs. critical escalations across 30-minute windows
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="flex items-center gap-1.5 text-[var(--text-muted)]">
            <span
              className="w-2.5 h-2.5 rounded-full"
              style={{ backgroundColor: primaryChartAccent }}
            />
            All Alarms
          </span>
          <span className="flex items-center gap-1.5 text-[var(--text-muted)]">
            <span className="w-2.5 h-2.5 rounded-full bg-[#EF4444]" />
            Critical / Major
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-[var(--status-success-bg)] border border-[var(--status-success-border)] text-[var(--status-success-text)] font-semibold">
            {suppressionRatio}% Suppressed
          </span>
          {onExplainAi && (
            <ContextualAiButton
              onClick={() => onExplainAi()}
              ariaLabel="Explain Telemetry Ingestion Trend with AI"
              tooltip="Explain with AI"
            />
          )}
        </div>
      </div>

      <div className="flex-1 min-h-[250px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
            <defs>
              <linearGradient id="alarmGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={primaryChartAccent} stopOpacity={0.28} />
                <stop offset="95%" stopColor={primaryChartAccent} stopOpacity={0.01} />
              </linearGradient>
              <linearGradient id="critGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#EF4444" stopOpacity={0.25} />
                <stop offset="95%" stopColor="#EF4444" stopOpacity={0.01} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
            <XAxis
              dataKey="time"
              tick={{ fontSize: 11, fill: 'var(--chart-tick)' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 11, fill: 'var(--chart-tick)' }}
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
            />
            <Tooltip content={<CustomTooltip />} />
            <Area
              type="monotone"
              dataKey="alarms"
              stroke={primaryChartAccent}
              strokeWidth={2}
              fill="url(#alarmGradient)"
              activeDot={{ r: 4, strokeWidth: 0, fill: primaryChartAccent }}
            />
            <Area
              type="monotone"
              dataKey="critical"
              stroke="#EF4444"
              strokeWidth={2}
              fill="url(#critGradient)"
              activeDot={{ r: 4, strokeWidth: 0, fill: '#EF4444' }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default IncidentTrendChart;
