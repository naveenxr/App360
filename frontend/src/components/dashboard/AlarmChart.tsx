'use client';

import React from 'react';
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';
import { SeverityLevel } from '../../types/alarm';
import ContextualAiButton from '../assistant/ContextualAiButton';

interface AlarmChartProps {
  distribution: Record<SeverityLevel, number>;
  onExplainAi?: () => void;
}

const SEVERITY_CONFIG: { key: SeverityLevel; label: string; color: string }[] = [
  { key: 'CRITICAL', label: 'Critical', color: '#EF4444' },
  { key: 'MAJOR', label: 'Major', color: '#F97316' },
  { key: 'MINOR', label: 'Minor', color: '#F59E0B' },
  { key: 'WARNING', label: 'Warning', color: '#EAB308' },
  { key: 'INFO', label: 'Info', color: '#3B82F6' },
];

interface TooltipPayload {
  name: string;
  value: number;
  payload: { color: string };
}

const CustomTooltip = ({ active, payload }: { active?: boolean; payload?: TooltipPayload[] }) => {
  if (active && payload && payload.length) {
    const item = payload[0];
    return (
      <div className="backdrop-blur-md bg-[var(--chart-tooltip-bg)] border border-[var(--chart-tooltip-border)] rounded-xl px-3 py-2 shadow-[var(--shadow-dropdown)] text-xs">
        <span className="font-semibold text-[var(--text-primary)]">{item.name}</span>
        <span className="ml-2 text-[var(--text-muted)]">{item.value} alarms</span>
      </div>
    );
  }
  return null;
};

export const AlarmChart: React.FC<AlarmChartProps> = ({ distribution, onExplainAi }) => {
  const total = Object.values(distribution).reduce((acc, v) => acc + (v || 0), 0);

  const pieData = SEVERITY_CONFIG
    .map((s) => ({ name: s.label, value: distribution[s.key] || 0, color: s.color }))
    .filter((d) => d.value > 0);

  const barData = SEVERITY_CONFIG.map((s) => ({
    name: s.label.substring(0, 4),
    fullName: s.label,
    value: distribution[s.key] || 0,
    color: s.color,
  }));

  return (
    <div className="p-5 sm:p-6 rounded-2xl glass-surface glass-interactive h-full flex flex-col">
      <div className="flex items-center justify-between gap-2 mb-5">
        <h4 className="type-card-title text-[var(--text-primary)]">Alarms by Severity</h4>
        <div className="flex items-center gap-2 shrink-0">
          <span className="glass-subtle inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] rounded-full px-2.5 py-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)] animate-pulse" />
            {total} Total
          </span>
          {onExplainAi && (
            <ContextualAiButton
              onClick={() => onExplainAi()}
              ariaLabel="Explain Alarms by Severity with AI"
              tooltip="Explain with AI"
            />
          )}
        </div>
      </div>

      {total === 0 ? (
        <div className="flex-1 flex items-center justify-center py-12">
          <p className="text-xs text-[var(--text-muted)]">No alarm data available</p>
        </div>
      ) : (
        <div className="flex flex-col gap-5 flex-1">
          {/* Donut Chart */}
          <div className="relative h-[180px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={78}
                  paddingAngle={2}
                  dataKey="value"
                  stroke="none"
                >
                  {pieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip content={<CustomTooltip />} />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-2xl font-bold text-[var(--text-primary)] leading-none tabular-nums">
                {total}
              </span>
              <span className="text-[10px] text-[var(--text-muted)] mt-1 uppercase tracking-wide">
                Total
              </span>
            </div>
          </div>

          {/* Bar Chart */}
          <div className="h-[115px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barData} barSize={18} margin={{ top: 0, right: 0, left: -28, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10, fill: 'var(--chart-tick)' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: 'var(--chart-tick)' }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                  {barData.map((entry, index) => (
                    <Cell key={`bar-${index}`} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Legend */}
          <div className="flex flex-wrap gap-x-3 gap-y-1.5 pt-2 border-t border-[var(--border-default)]">
            {SEVERITY_CONFIG.map((s) => (
              <div key={s.key} className="flex items-center gap-1.5 text-[11px]">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                <span className="text-[var(--text-muted)]">{s.label}</span>
                <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                  {distribution[s.key] || 0}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default AlarmChart;
