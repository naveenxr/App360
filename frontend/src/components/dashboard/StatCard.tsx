'use client';

import React from 'react';
import { AreaChart, Area, ResponsiveContainer } from 'recharts';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: React.ReactNode;
  trend?: string;
  trendData?: number[];
  variant?: 'default' | 'danger' | 'warning' | 'info' | 'success';
}

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  subtitle,
  icon,
  trend,
  trendData,
  variant = 'default',
}) => {
  const variantStyles = {
    default: {
      border: 'border-[var(--border-default)]',
      iconBg: 'bg-[var(--bg-subtle)] text-[var(--text-muted)] border border-[var(--border-default)]',
      stroke: '#64748B',
    },
    danger: {
      border: 'border-[var(--status-critical-border)]',
      iconBg: 'bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border border-[var(--status-critical-border)]',
      stroke: '#EF4444',
    },
    warning: {
      border: 'border-[var(--status-minor-border)]',
      iconBg: 'bg-[var(--status-minor-bg)] text-[var(--status-minor-text)] border border-[var(--status-minor-border)]',
      stroke: '#F59E0B',
    },
    info: {
      border: 'border-[var(--status-info-border)]',
      iconBg: 'bg-[var(--status-info-bg)] text-[var(--status-info-text)] border border-[var(--status-info-border)]',
      stroke: '#3B82F6',
    },
    success: {
      border: 'border-[var(--status-success-border)]',
      iconBg: 'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border border-[var(--status-success-border)]',
      stroke: '#16A34A',
    },
  }[variant];

  const sparkData = trendData?.map((v, i) => ({ i, v }));

  return (
    <div
      className={`p-5 rounded-xl border ${variantStyles.border} bg-[var(--bg-surface)] flex flex-col justify-between shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] transition-all`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider truncate">
          {title}
        </p>
        <div className={`p-2 rounded-lg shrink-0 ${variantStyles.iconBg}`}>{icon}</div>
      </div>

      <div className="mt-3 flex items-end justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-2xl font-bold text-[var(--text-primary)] tracking-tight tabular-nums">
            {value}
          </h3>
          {(subtitle || trend) && (
            <div className="mt-1 flex items-center gap-2 text-xs text-[var(--text-muted)] truncate">
              {subtitle && <span className="truncate">{subtitle}</span>}
              {trend && <span className="text-[var(--accent-primary)] font-semibold">{trend}</span>}
            </div>
          )}
        </div>

        {sparkData && sparkData.length > 1 && (
          <div className="w-20 h-9 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={sparkData} margin={{ top: 2, right: 0, left: 0, bottom: 2 }}>
                <Area
                  type="monotone"
                  dataKey="v"
                  stroke={variantStyles.stroke}
                  strokeWidth={1.75}
                  fill={variantStyles.stroke}
                  fillOpacity={0.14}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
};

export default StatCard;
