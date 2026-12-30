import React from 'react';

interface PageHeaderProps {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  description,
  icon,
  actions,
}) => {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border-default)]">
      <div className="min-w-0">
        <h1 className="text-xl font-bold text-[var(--text-primary)] tracking-tight flex items-center gap-2.5">
          {icon && (
            <span className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-soft-border)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              {icon}
            </span>
          )}
          <span className="truncate">{title}</span>
        </h1>
        {description && (
          <p className="text-xs text-[var(--text-muted)] mt-1">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
};

export default PageHeader;
