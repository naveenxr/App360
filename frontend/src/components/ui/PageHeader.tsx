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
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[var(--glass-border)] animate-reveal-up">
      <div className="min-w-0">
        <h1 className="type-page-title text-[var(--text-primary)] flex items-center gap-3">
          {icon && (
            <span className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] backdrop-blur-sm border border-[var(--accent-soft-border)] text-[var(--accent-primary)] flex items-center justify-center shrink-0 shadow-[var(--glass-highlight)]">
              {icon}
            </span>
          )}
          <span className="truncate">{title}</span>
        </h1>
        {description && (
          <p className="text-sm text-[var(--text-secondary)] mt-1.5 leading-relaxed">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
};

export default PageHeader;
