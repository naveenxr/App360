'use client';

import React from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
export type ButtonSize = 'xs' | 'sm' | 'md';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--accent-btn)] hover:bg-[var(--accent-btn-hover)] text-white border border-white/15 shadow-[0_6px_18px_-4px_rgba(124,58,237,0.45)]',
  secondary:
    'bg-[var(--glass-bg)] backdrop-blur-md hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--glass-border)] hover:border-[var(--glass-border-hover)] shadow-sm',
  ghost:
    'bg-transparent hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent',
  danger:
    'bg-[#DC2626] hover:bg-[#B91C1C] text-white border border-white/15 shadow-[0_6px_18px_-4px_rgba(220,38,38,0.38)]',
  success:
    'bg-[#16A34A] hover:bg-[#15803D] text-white border border-white/15 shadow-[0_6px_18px_-4px_rgba(22,163,74,0.38)]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'px-2.5 py-1 text-[11px] rounded-md gap-1',
  sm: 'px-3.5 py-1.5 text-xs rounded-lg gap-1.5',
  md: 'px-4 py-2 text-xs rounded-lg gap-2',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'sm',
  isLoading = false,
  leftIcon,
  disabled,
  className = '',
  children,
  ...rest
}) => {
  return (
    <button
      disabled={disabled || isLoading}
      className={`inline-flex items-center justify-center font-semibold transition-all duration-150 hover:-translate-y-[0.5px] active:scale-[0.98] disabled:hover:translate-y-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/45 disabled:opacity-50 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : leftIcon}
      {children}
    </button>
  );
};

export default Button;
