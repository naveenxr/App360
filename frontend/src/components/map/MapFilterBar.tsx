'use client';

import React from 'react';
import { TopologySummary } from '../../types/topology';
import { Input, Select, FieldLabel } from '../ui/FormControls';
import { Search, RotateCcw } from 'lucide-react';

interface MapFilterBarProps {
  region: string;
  onRegionChange: (val: string) => void;
  severity: string;
  onSeverityChange: (val: string) => void;
  search: string;
  onSearchChange: (val: string) => void;
  onReset: () => void;
  summary: TopologySummary | null;
}

export const MapFilterBar: React.FC<MapFilterBarProps> = ({
  region,
  onRegionChange,
  severity,
  onSeverityChange,
  search,
  onSearchChange,
  onReset,
  summary,
}) => {
  return (
    <div className="p-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)] flex flex-col lg:flex-row lg:items-end justify-between gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1 max-w-2xl">
        <div>
          <FieldLabel>Region</FieldLabel>
          <Select value={region} onChange={(e) => onRegionChange(e.target.value)}>
            <option value="">All Regions (India)</option>
            <option value="South">South Region</option>
            <option value="West">West Region</option>
            <option value="North">North Region</option>
            <option value="East">East Region</option>
            <option value="Central">Central Region</option>
          </Select>
        </div>

        <div>
          <FieldLabel>Severity Rollup</FieldLabel>
          <Select value={severity} onChange={(e) => onSeverityChange(e.target.value)}>
            <option value="">All Severities</option>
            <option value="CRITICAL">Critical Outages</option>
            <option value="MAJOR">Major Alerts</option>
            <option value="MINOR">Minor Issues</option>
            <option value="WARNING">Warnings</option>
            <option value="CLEAR">Normal (Clear)</option>
          </Select>
        </div>

        <div>
          <FieldLabel>Search Site</FieldLabel>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <Input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="e.g. Chennai, MUM001"
              className="pl-8"
            />
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between sm:justify-end gap-2.5">
        {summary && (
          <div className="hidden md:flex items-center gap-2 text-xs">
            <div className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[var(--text-primary)]">
              <span className="text-[var(--text-muted)]">Sites: </span>
              <span className="font-semibold">{summary.totalSites}</span>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-[var(--status-critical-bg)] border border-[var(--status-critical-border)] text-[var(--status-critical-text)]">
              <span>Critical: </span>
              <span className="font-semibold">{summary.severityBreakdown.CRITICAL || 0}</span>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-soft-border)] text-[var(--accent-soft-text)]">
              <span>Active Alarms: </span>
              <span className="font-semibold">{summary.activeAlarms}</span>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onReset}
          title="Reset Filters"
          className="p-2 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-[var(--border-default)] transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

export default MapFilterBar;
