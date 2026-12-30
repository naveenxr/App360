import React from 'react';
import { SeverityLevel } from '../../types/alarm';

interface BadgeProps {
  variant?: 'severity' | 'status' | 'default';
  severity?: SeverityLevel | string;
  status?: string;
  children?: React.ReactNode;
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  variant = 'default',
  severity,
  status,
  children,
  className = '',
}) => {
  if (variant === 'severity' && severity) {
    const s = String(severity).toUpperCase();
    let styleClasses =
      'bg-[var(--status-neutral-bg)] text-[var(--status-neutral-text)] border-[var(--status-neutral-border)]';
    let dotColor = 'bg-[#64748B]';

    if (s === 'CRITICAL') {
      styleClasses =
        'bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border-[var(--status-critical-border)]';
      dotColor = 'bg-[#EF4444]';
    } else if (s === 'MAJOR') {
      styleClasses =
        'bg-[var(--status-major-bg)] text-[var(--status-major-text)] border-[var(--status-major-border)]';
      dotColor = 'bg-[#F97316]';
    } else if (s === 'MINOR') {
      styleClasses =
        'bg-[var(--status-minor-bg)] text-[var(--status-minor-text)] border-[var(--status-minor-border)]';
      dotColor = 'bg-[#F59E0B]';
    } else if (s === 'WARNING') {
      styleClasses =
        'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border-[var(--status-warning-border)]';
      dotColor = 'bg-[#EAB308]';
    } else if (s === 'INFO' || s === 'CLEAR') {
      styleClasses =
        'bg-[var(--status-info-bg)] text-[var(--status-info-text)] border-[var(--status-info-border)]';
      dotColor = 'bg-[#3B82F6]';
    }

    return (
      <span
        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border whitespace-nowrap ${styleClasses} ${className}`}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${dotColor} mr-1.5 shrink-0`} />
        {children || s}
      </span>
    );
  }

  if (variant === 'status' && status) {
    const st = String(status).toUpperCase();
    let styleClasses =
      'bg-[var(--status-neutral-bg)] text-[var(--status-neutral-text)] border-[var(--status-neutral-border)]';

    if (st === 'ACTIVE' || st === 'OPEN' || st === 'ONLINE') {
      styleClasses =
        'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-[var(--status-success-border)]';
    } else if (st === 'ACKNOWLEDGED' || st === 'MAINTENANCE') {
      styleClasses =
        'bg-[var(--status-info-bg)] text-[var(--status-info-text)] border-[var(--status-info-border)]';
    } else if (st === 'DEGRADED' || st === 'PARTIAL') {
      styleClasses =
        'bg-[var(--status-major-bg)] text-[var(--status-major-text)] border-[var(--status-major-border)]';
    } else if (st === 'OFFLINE' || st === 'FAILED') {
      styleClasses =
        'bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border-[var(--status-critical-border)]';
    }

    return (
      <span
        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium border whitespace-nowrap ${styleClasses} ${className}`}
      >
        {children || st}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-[var(--status-neutral-bg)] text-[var(--status-neutral-text)] border border-[var(--status-neutral-border)] whitespace-nowrap ${className}`}
    >
      {children}
    </span>
  );
};

export default Badge;
