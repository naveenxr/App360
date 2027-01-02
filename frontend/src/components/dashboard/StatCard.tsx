'use client';

import React from 'react';
import { AreaChart, Area, ResponsiveContainer } from 'recharts';
import { ArrowUpRight } from 'lucide-react';
import ContextualAiButton from '../assistant/ContextualAiButton';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: React.ReactNode;
  trend?: string;
  trendData?: number[];
  variant?: 'default' | 'danger' | 'warning' | 'info' | 'success';
  onClick?: () => void;
  clickLabel?: string;
  onExplainAi?: () => void;
  aiTooltip?: string;
}

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  subtitle,
  icon,
  trend,
  trendData,
  variant = 'default',
  onClick,
  clickLabel,
  onExplainAi,
  aiTooltip = 'Explain with AI',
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
      border: 'border-[var(--accent-soft-border)]',
      iconBg: 'bg-[var(--accent-soft)] text-[var(--accent-primary)] border border-[var(--accent-soft-border)]',
      stroke: '#7C3AED',
    },
    success: {
      border: 'border-[var(--status-success-border)]',
      iconBg: 'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border border-[var(--status-success-border)]',
      stroke: '#16A34A',
    },
  }[variant];

  const sparkData = trendData?.map((v, i) => ({ i, v }));

  const interactiveClasses = onClick
    ? 'cursor-pointer hover:border-[var(--accent-primary)]/50 hover:shadow-[0_12px_30px_-10px_rgba(124,58,237,0.28)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] group/card'
    : '';

  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={onClick ? `${title}: ${value}${clickLabel ? ` — ${clickLabel}` : ''}` : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={`p-5 rounded-2xl glass-surface glass-interactive ${variantStyles.border} ${interactiveClasses} flex flex-col justify-between hover:-translate-y-[1px] h-full`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider truncate">
          {title}
        </p>
        <div className="flex items-center gap-1.5 shrink-0">
          {onExplainAi && (
            <ContextualAiButton
              onClick={() => onExplainAi()}
              ariaLabel={`Explain ${title} with AI`}
              tooltip={aiTooltip}
            />
          )}
          <div className={`p-2 rounded-lg shrink-0 ${variantStyles.iconBg}`}>{icon}</div>
        </div>
      </div>

      <div className="mt-4 flex items-end justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[28px] sm:text-[30px] leading-none font-bold text-[var(--text-primary)] tracking-tight tabular-nums">
            {value}
          </h3>
          {(subtitle || trend || (onClick && clickLabel)) && (
            <div className="mt-2 flex items-center gap-1.5 text-xs text-[var(--text-muted)] truncate">
              {subtitle && <span className="truncate">{subtitle}</span>}
              {trend && <span className="text-[var(--accent-primary)] font-semibold">{trend}</span>}
              {onClick && (
                <ArrowUpRight
                  className="w-3.5 h-3.5 text-[var(--accent-primary)] opacity-0 -translate-x-0.5 group-hover/card:opacity-100 group-hover/card:translate-x-0 transition-all shrink-0"
                  aria-hidden="true"
                />
              )}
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
