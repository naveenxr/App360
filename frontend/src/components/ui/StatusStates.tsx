import React from 'react';
import { Loader2, AlertTriangle } from 'lucide-react';

export const LoadingState: React.FC<{ label?: string; className?: string }> = ({
  label = 'Loading telemetry...',
  className = 'py-20',
}) => (
  <div className={`${className} flex flex-col items-center justify-center text-[var(--text-muted)] gap-3`}>
    <Loader2 className="w-7 h-7 text-[var(--accent-primary)] animate-spin" />
    <p className="text-xs font-medium">{label}</p>
  </div>
);

export const ErrorBanner: React.FC<{
  title?: string;
  message: string;
  className?: string;
}> = ({ title, message, className = '' }) => (
  <div
    className={`p-3.5 rounded-xl bg-[var(--status-critical-bg)] border border-[var(--status-critical-border)] text-[var(--status-critical-text)] text-xs flex items-start gap-2.5 ${className}`}
  >
    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
    <div className="min-w-0">
      {title && <p className="font-semibold">{title}</p>}
      <p className={title ? 'text-[11px] opacity-90 mt-0.5' : ''}>{message}</p>
    </div>
  </div>
);
