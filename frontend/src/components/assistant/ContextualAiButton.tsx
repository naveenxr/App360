'use client';

import React from 'react';
import AppLogo from '../common/AppLogo';

interface ContextualAiButtonProps {
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  ariaLabel?: string;
  tooltip?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Compact contextual App360 AI Copilot trigger placed at the top-right corner
 * of dashboard KPI cards and analytics widgets. Stops event propagation so
 * clicking it opens AI analysis without triggering the parent card navigation.
 */
export const ContextualAiButton: React.FC<ContextualAiButtonProps> = ({
  onClick,
  ariaLabel = 'Explain with AI',
  tooltip = 'Explain with AI',
  disabled = false,
  className = '',
}) => {
  return (
    <div className={`relative group/ai shrink-0 ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          onClick(e);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.stopPropagation();
          }
        }}
        aria-label={ariaLabel}
        title={tooltip}
        className="relative flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent-soft)] hover:bg-[var(--accent-primary)]/20 border border-[var(--accent-soft-border)] hover:border-[var(--accent-primary)]/60 text-[var(--accent-primary)] shadow-xs hover:shadow-[0_0_12px_rgba(124,58,237,0.3)] hover:scale-105 active:scale-95 transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] disabled:opacity-50"
      >
        <AppLogo variant="symbol" size="xs" framed={false} className="scale-[0.72]" />
      </button>

      <span
        role="tooltip"
        className="pointer-events-none absolute right-0 bottom-full mb-1.5 z-30 whitespace-nowrap rounded-md border border-[var(--glass-border)] bg-[var(--glass-elevated-bg)] backdrop-blur-md px-2 py-0.5 text-[10px] font-semibold text-[var(--text-primary)] shadow-[var(--shadow-dropdown)] opacity-0 translate-y-0.5 group-hover/ai:opacity-100 group-hover/ai:translate-y-0 group-focus-within/ai:opacity-100 transition-all duration-150"
      >
        {tooltip}
      </span>
    </div>
  );
};

export default ContextualAiButton;
