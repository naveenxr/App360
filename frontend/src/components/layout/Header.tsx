'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LogOut,
  Loader2,
  Bell,
  ChevronRight,
  ChevronDown,
  Menu,
  Sun,
  Moon,
  Settings,
  Shield,
  Layers,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { useTheme } from '../../context/ThemeContext';
import GlobalSearch from './GlobalSearch';

interface HeaderProps {
  onOpenMobileMenu: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onOpenMobileMenu }) => {
  const pathname = usePathname();
  const { user, role, logout } = useAuth();
  const { connectionState, lastConnectedAt } = useSocket();
  const { isDark, toggleTheme } = useTheme();

  const [showNotifs, setShowNotifs] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setShowNotifs(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setShowProfileMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const getPageTitle = (path: string): { section: string; title: string } => {
    if (path.startsWith('/dashboard/users/create')) return { section: 'Administration', title: 'Provision User' };
    if (path.startsWith('/dashboard/users/')) return { section: 'Administration', title: 'Edit User Account' };
    if (path.startsWith('/dashboard/users')) return { section: 'Administration', title: 'User Directory' };
    if (path.startsWith('/dashboard/roles/')) return { section: 'Administration', title: 'Role Permissions' };
    if (path.startsWith('/dashboard/roles')) return { section: 'Administration', title: 'Dynamic Roles' };
    if (path.startsWith('/dashboard/permissions')) return { section: 'Administration', title: 'Permission Matrix' };
    if (path.startsWith('/dashboard/audit-logs')) return { section: 'Administration', title: 'Audit Trail' };
    if (path.startsWith('/dashboard')) return { section: 'Operations', title: 'NOC Dashboard' };
    if (path.startsWith('/map')) return { section: 'Operations', title: 'Interactive Topology Map' };
    if (path.startsWith('/alarms')) return { section: 'Operations', title: 'Live Ingested Alarms' };
    if (path.startsWith('/events')) return { section: 'Operations', title: 'Correlated Incidents' };
    if (path.startsWith('/api-sources')) return { section: 'Operations', title: 'API Ingestion Sources' };
    if (path.startsWith('/settings')) return { section: 'Administration', title: 'System Settings' };
    return { section: 'Portal', title: 'App360 NOC' };
  };

  const { section, title } = getPageTitle(pathname);

  const formatTime = (date: Date | null) => {
    if (!date) return '';
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  return (
    <header className="h-16 bg-[var(--bg-surface)] border-b border-[var(--border-default)] sticky top-0 z-30 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
      {/* Left: Mobile Nav Trigger & Breadcrumbs */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] transition-colors shrink-0"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-1.5 text-xs min-w-0">
          <span className="font-medium text-[var(--text-muted)] hidden sm:inline">{section}</span>
          <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)] hidden sm:inline shrink-0" />
          <span className="font-semibold text-[var(--text-primary)] truncate">{title}</span>
        </div>
      </div>

      {/* Center: Global Search Bar */}
      <GlobalSearch />

      {/* Right: Socket Status, Theme Toggle, Notifications, Profile Menu */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        {/* Live Socket.IO Connection Pill */}
        <div className="flex items-center">
          {connectionState === 'connected' && (
            <div
              title={lastConnectedAt ? `Connected since ${formatTime(lastConnectedAt)}` : 'Real-time WebSocket connected'}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--status-success-bg)] border border-[var(--status-success-border)] text-[var(--status-success-text)] text-xs font-medium"
            >
              <span className="w-2 h-2 rounded-full bg-[#16A34A] animate-pulse" />
              <span className="hidden sm:inline font-semibold">Live</span>
              <span className="text-[10px] font-mono opacity-80 border-l border-[var(--status-success-border)] pl-1.5 hidden xl:inline">
                {lastConnectedAt ? formatTime(lastConnectedAt) : 'Connected'}
              </span>
            </div>
          )}

          {connectionState === 'connecting' && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] text-[var(--status-warning-text)] text-xs font-medium">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span className="hidden sm:inline">Connecting...</span>
            </div>
          )}

          {connectionState === 'reconnecting' && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] text-[var(--status-warning-text)] text-xs font-medium">
              <span className="w-2 h-2 rounded-full bg-[#EAB308] animate-ping" />
              <span className="hidden sm:inline">Reconnecting</span>
            </div>
          )}

          {connectionState === 'disconnected' && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--status-critical-bg)] border border-[var(--status-critical-border)] text-[var(--status-critical-text)] text-xs font-medium">
              <span className="w-2 h-2 rounded-full bg-[#EF4444]" />
              <span className="hidden sm:inline">Offline</span>
            </div>
          )}
        </div>

        {/* Theme Switcher Button */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
          title={isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
          className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] transition-colors"
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
        </button>

        {/* Notifications Popover */}
        <div ref={notifRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setShowNotifs((p) => !p);
              setShowProfileMenu(false);
            }}
            aria-label="NOC Notifications"
            title="NOC Telemetry & Quick Links"
            className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] border border-transparent hover:border-[var(--border-default)] transition-all relative"
          >
            <Bell className="w-4 h-4" />
            {connectionState === 'connected' && (
              <span className="w-2 h-2 rounded-full bg-[var(--accent-primary)] absolute top-1.5 right-1.5 ring-2 ring-[var(--bg-surface)]" />
            )}
          </button>

          {showNotifs && (
            <div className="absolute right-0 top-full mt-2 w-72 rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-[var(--shadow-dropdown)] z-50 overflow-hidden">
              <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-default)] flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--text-primary)]">Telemetry Feed</span>
                <span className="text-[10px] font-medium text-[var(--text-muted)] uppercase">
                  {connectionState}
                </span>
              </div>
              <div className="p-3 space-y-2 text-xs">
                <p className="text-[11px] text-[var(--text-muted)]">
                  Real-time Socket.IO stream is{' '}
                  <strong className="text-[var(--text-primary)]">{connectionState}</strong>
                  {lastConnectedAt ? ` (since ${formatTime(lastConnectedAt)})` : ''}.
                </p>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <Link
                    href="/alarms"
                    onClick={() => setShowNotifs(false)}
                    className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft)] text-[var(--text-primary)] text-[11px] font-medium border border-[var(--border-default)] transition-colors"
                  >
                    <Bell className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                    <span>Live Alarms</span>
                  </Link>
                  <Link
                    href="/events"
                    onClick={() => setShowNotifs(false)}
                    className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft)] text-[var(--text-primary)] text-[11px] font-medium border border-[var(--border-default)] transition-colors"
                  >
                    <Layers className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                    <span>Incidents</span>
                  </Link>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="h-5 w-px bg-[var(--border-default)] hidden sm:block" />

        {/* Profile Dropdown */}
        <div ref={profileRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setShowProfileMenu((p) => !p);
              setShowNotifs(false);
            }}
            className="flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-lg hover:bg-[var(--bg-hover)] border border-transparent hover:border-[var(--border-default)] transition-all"
          >
            <div className="w-7 h-7 rounded-full bg-[var(--accent-soft)] border border-[var(--accent-soft-border)] text-[var(--accent-soft-text)] font-bold text-xs flex items-center justify-center shrink-0">
              {user?.name ? user.name.charAt(0).toUpperCase() : user?.email?.charAt(0).toUpperCase() || 'A'}
            </div>
            <div className="hidden sm:block text-left leading-tight">
              <div className="text-xs font-semibold text-[var(--text-primary)] max-w-[120px] truncate">
                {user?.name || user?.email || 'Administrator'}
              </div>
              <div className="text-[10px] font-semibold text-[var(--accent-primary)] uppercase">
                {role || 'ADMIN'}
              </div>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)] hidden sm:block" />
          </button>

          {showProfileMenu && (
            <div className="absolute right-0 top-full mt-2 w-60 rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-[var(--shadow-dropdown)] z-50 overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-default)] bg-[var(--bg-subtle)]">
                <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                  {user?.name || 'Operator'}
                </p>
                <p className="text-[11px] text-[var(--text-muted)] truncate">{user?.email}</p>
                <span className="inline-flex items-center gap-1 mt-1.5 px-2 py-0.5 rounded text-[10px] font-semibold bg-[var(--accent-soft)] text-[var(--accent-soft-text)] border border-[var(--accent-soft-border)]">
                  <Shield className="w-3 h-3" />
                  {role || 'ADMIN'}
                </span>
              </div>

              <div className="p-1.5 space-y-0.5 text-xs">
                <Link
                  href="/settings"
                  onClick={() => setShowProfileMenu(false)}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>System Settings & Theme</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileMenu(false);
                    logout();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[var(--status-critical-text)] hover:bg-[var(--status-critical-bg)] transition-colors text-left"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default Header;
