import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PaginationFooterProps {
  page: number;
  totalPages: number;
  total: number;
  itemLabel?: string;
  onPageChange: (nextPage: number) => void;
}

export const PaginationFooter: React.FC<PaginationFooterProps> = ({
  page,
  totalPages,
  total,
  itemLabel = 'records',
  onPageChange,
}) => {
  return (
    <div className="px-4 py-3 border-t border-[var(--glass-border)] bg-[var(--glass-subtle-bg)] backdrop-blur-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
      <div>
        Showing page <strong className="text-[var(--text-primary)]">{page}</strong> of{' '}
        <strong className="text-[var(--text-primary)]">{totalPages}</strong> ({total} total {itemLabel})
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page === 1}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--glass-bg)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--glass-border)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span>Previous</span>
        </button>
        <button
          type="button"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--glass-bg)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--glass-border)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <span>Next</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

export const DataTableContainer: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => (
  <div className={`rounded-2xl glass-surface overflow-hidden ${className}`}>
    {children}
  </div>
);
