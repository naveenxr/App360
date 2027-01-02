'use client';

import React, { useEffect, useRef, useState } from 'react';

interface RevealProps {
  children: React.ReactNode;
  delayMs?: number;
  className?: string;
  asSection?: boolean;
}

/**
 * Lightweight, one-shot reveal wrapper supporting staggered cadence (50-100ms)
 * and scroll-triggered entrance without re-animating during Socket.IO live updates.
 */
export const Reveal: React.FC<RevealProps> = ({
  children,
  delayMs = 0,
  className = '',
  asSection = false,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined' || !('IntersectionObserver' in window)) {
      setVisible(true);
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.96) {
      setVisible(true);
      return;
    }

    setVisible(false);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.08 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const Tag = asSection ? 'section' : 'div';

  return (
    <Tag
      ref={ref}
      style={delayMs > 0 ? { animationDelay: `${delayMs}ms` } : undefined}
      className={`${visible ? 'animate-reveal-up' : 'opacity-0 translate-y-2'} ${className}`}
    >
      {children}
    </Tag>
  );
};

export default Reveal;
