'use client';

import React, { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuth } from '../../context/AuthContext';
import Sidebar from './Sidebar';
import Header from './Header';
import AiAssistantDrawer from '../assistant/AiAssistantDrawer';
import AppLogo from '../common/AppLogo';
import { Loader2 } from 'lucide-react';

interface AppLayoutProps {
  children: React.ReactNode;
}

const SIDEBAR_STORAGE_KEY = 'app360_sidebar_collapsed';

export const AppLayout: React.FC<AppLayoutProps> = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved === 'true') setSidebarCollapsed(true);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (!isLoading && !isAuthenticated && pathname !== '/login') {
      router.push('/login');
    }
  }, [isAuthenticated, isLoading, pathname, router]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  if (pathname === '/login') {
    return <>{children}</>;
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] flex flex-col items-center justify-center text-[var(--text-muted)] gap-3">
        <AppLogo variant="symbol" size="lg" priority />
        <div className="flex items-center gap-2">
          <Loader2 className="w-5 h-5 text-[var(--accent-primary)] animate-spin" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            Connecting to App360 Network NOC...
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  return (
    <div className="relative min-h-screen text-[var(--text-primary)] flex">
      {/* Ambient Atmospheric Mesh for Frosted Glass Refraction */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      >
        <div className="absolute -top-32 left-1/4 h-[420px] w-[420px] rounded-full bg-violet-500/[0.08] dark:bg-violet-500/[0.16] blur-[110px]" />
        <div className="absolute top-1/3 -right-24 h-[380px] w-[380px] rounded-full bg-sky-400/[0.07] dark:bg-sky-500/[0.10] blur-[110px]" />
        <div className="absolute -bottom-32 left-1/3 h-[360px] w-[360px] rounded-full bg-indigo-500/[0.06] dark:bg-purple-600/[0.14] blur-[120px]" />
      </div>

      {/* Collapsible Responsive Sidebar */}
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapse}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      {/* Main Content Container */}
      <div
        className={`flex-1 flex flex-col min-w-0 min-h-screen transition-all duration-200 ${
          sidebarCollapsed ? 'lg:pl-[72px]' : 'lg:pl-64'
        }`}
      >
        <Header onOpenMobileMenu={() => setMobileOpen(true)} />
        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-x-hidden">
          <div className="max-w-[1600px] mx-auto w-full">{children}</div>
        </main>
      </div>

      {/* Global Floating AI Copilot */}
      <AiAssistantDrawer />
    </div>
  );
};

export default AppLayout;
