'use client';

import React from 'react';
import Image from 'next/image';

export type AppLogoVariant = 'symbol' | 'horizontal' | 'lockup';
export type AppLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface AppLogoProps {
  variant?: AppLogoVariant;
  size?: AppLogoSize;
  framed?: boolean;
  invertedText?: boolean;
  showTagline?: boolean;
  badgeText?: string;
  priority?: boolean;
  className?: string;
}

const SYMBOL_DIMENSIONS: Record<AppLogoSize, { w: number; h: number; box: string }> = {
  xs: { w: 24, h: 22, box: 'w-7 h-7 rounded-lg p-1' },
  sm: { w: 30, h: 27, box: 'w-8 h-8 rounded-lg p-1' },
  md: { w: 40, h: 37, box: 'w-10 h-10 rounded-xl p-1.5' },
  lg: { w: 54, h: 49, box: 'w-12 h-12 rounded-xl p-1.5' },
  xl: { w: 64, h: 58, box: 'w-14 h-14 rounded-2xl p-2' },
};

const LOCKUP_DIMENSIONS: Record<AppLogoSize, { w: number; h: number }> = {
  xs: { w: 120, h: 40 },
  sm: { w: 150, h: 50 },
  md: { w: 192, h: 64 },
  lg: { w: 228, h: 76 },
  xl: { w: 270, h: 90 },
};

/**
 * Centralized official App360 branding component.
 * Preserves original aspect ratios (320:292 symbol, 3:1 horizontal lockup)
 * and ensures legible contrast in both light and dark glassmorphism themes.
 */
export const AppLogo: React.FC<AppLogoProps> = ({
  variant = 'symbol',
  size = 'sm',
  framed = true,
  invertedText = false,
  showTagline = false,
  badgeText,
  priority = false,
  className = '',
}) => {
  if (variant === 'lockup') {
    const dim = LOCKUP_DIMENSIONS[size];
    return (
      <span
        className={`inline-flex items-center justify-center shrink-0 ${
          framed
            ? 'rounded-xl bg-white/95 px-3 py-1.5 border border-[var(--glass-border)] shadow-xs'
            : ''
        } ${className}`}
      >
        <Image
          src="/brand/app360-lockup.png"
          alt="App360 – Carrier-Grade NOC Platform"
          width={dim.w}
          height={dim.h}
          priority={priority}
          unoptimized
          className="h-auto max-w-full object-contain select-none"
          style={{ width: dim.w, height: dim.h }}
        />
      </span>
    );
  }

  const sym = SYMBOL_DIMENSIONS[size];

  const symbolElement = (
    <span
      className={`inline-flex items-center justify-center shrink-0 select-none ${
        framed
          ? `${sym.box} bg-white/92 dark:bg-white/95 border border-[var(--glass-border)] shadow-xs`
          : ''
      }`}
    >
      <Image
        src="/brand/app360-symbol.png"
        alt="App360 Brand Symbol"
        width={sym.w}
        height={sym.h}
        priority={priority}
        unoptimized
        className="object-contain"
        style={{
          width: framed ? '100%' : sym.w,
          height: framed ? '100%' : sym.h,
        }}
      />
    </span>
  );

  if (variant === 'symbol') {
    return <span className={`inline-flex items-center justify-center ${className}`}>{symbolElement}</span>;
  }

  const titleTextSize = size === 'lg' || size === 'xl' ? 'text-xl' : size === 'md' ? 'text-base' : 'text-sm';
  const primaryTitleColor = invertedText ? 'text-[#F5F3FF]' : 'text-[var(--text-primary)]';
  const accentTitleColor = invertedText ? 'text-[#A78BFA]' : 'text-[var(--accent-primary)]';
  const taglineColor = invertedText ? 'text-[#C4B5FD]/80' : 'text-[var(--text-muted)]';

  // Horizontal lockup pairing official orbital A symbol with crisp theme-aware typography
  return (
    <span className={`inline-flex items-center gap-3 min-w-0 ${className}`}>
      {symbolElement}
      <span className="min-w-0 flex flex-col leading-tight">
        <span className={`font-bold ${primaryTitleColor} ${titleTextSize} tracking-tight flex items-center gap-1.5`}>
          <span>
            APP<span className={accentTitleColor}>360</span>
          </span>
          {badgeText && (
            <span className="text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-soft-text)] border border-[var(--accent-soft-border)]">
              {badgeText}
            </span>
          )}
        </span>
        {showTagline && (
          <span className={`text-[10px] ${taglineColor} tracking-wider uppercase truncate mt-0.5`}>
            Carrier-Grade NOC Platform
          </span>
        )}
      </span>
    </span>
  );
};

export default AppLogo;
