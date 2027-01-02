import React from 'react';

export const FieldLabel: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => (
  <label className={`block text-[11px] font-semibold text-[var(--text-secondary)] mb-1.5 ${className}`}>
    {children}
  </label>
);

export const Input: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = ({
  className = '',
  ...props
}) => (
  <input
    className={`w-full px-3 py-2 rounded-xl bg-[var(--glass-subtle-bg)] backdrop-blur-sm border border-[var(--glass-border)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:bg-[var(--glass-elevated-bg)] focus:ring-2 focus:ring-[var(--accent-primary)]/18 transition-all ${className}`}
    {...props}
  />
);

export const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = ({
  className = '',
  children,
  ...props
}) => (
  <select
    className={`w-full px-3 py-2 rounded-xl bg-[var(--glass-subtle-bg)] backdrop-blur-sm border border-[var(--glass-border)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)] focus:bg-[var(--glass-elevated-bg)] focus:ring-2 focus:ring-[var(--accent-primary)]/18 transition-all ${className}`}
    {...props}
  >
    {children}
  </select>
);

export const Textarea: React.FC<React.TextareaHTMLAttributes<HTMLTextAreaElement>> = ({
  className = '',
  ...props
}) => (
  <textarea
    className={`w-full px-3 py-2 rounded-xl bg-[var(--glass-subtle-bg)] backdrop-blur-sm border border-[var(--glass-border)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:bg-[var(--glass-elevated-bg)] focus:ring-2 focus:ring-[var(--accent-primary)]/18 transition-all ${className}`}
    {...props}
  />
);
