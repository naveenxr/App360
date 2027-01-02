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
  Camera,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { useTheme } from '../../context/ThemeContext';
import { SERVER_EVENTS } from '../../constants/socketEvents';
import GlobalSearch from './GlobalSearch';
import AppLogo from '../common/AppLogo';
import UserAvatar from '../common/UserAvatar';
import AvatarPickerModal from '../common/AvatarPickerModal';

interface LiveNotificationItem {
  id: string;
  title: string;
  message: string;
  href: string;
  timestamp: string;
  unread: boolean;
}

interface HeaderProps {
  onOpenMobileMenu: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onOpenMobileMenu }) => {
  const pathname = usePathname();
  const { user, role, logout, updateAvatar } = useAuth();
  const { socket, connectionState, lastConnectedAt } = useSocket();
  const { isDark, toggleTheme } = useTheme();

  const [showNotifs, setShowNotifs] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [notifications, setNotifications] = useState<LiveNotificationItem[]>([]);

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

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

  useEffect(() => {
    if (!socket) return;
    const handleLiveNotification = (payload: {
      title?: string;
      message?: string;
      href?: string;
      timestamp?: string;
    }) => {
      if (!payload?.title) return;
      const item: LiveNotificationItem = {
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: payload.title,
        message: payload.message || '',
        href: payload.href || '/settings#feedback-reports',
        timestamp: payload.timestamp || new Date().toISOString(),
        unread: true,
      };
      setNotifications((prev) => [item, ...prev].slice(0, 10));
    };

    socket.on(SERVER_EVENTS.NOTIFICATION_NEW, handleLiveNotification);
    return () => {
      socket.off(SERVER_EVENTS.NOTIFICATION_NEW, handleLiveNotification);
    };
  }, [socket]);

  const unreadCount = notifications.filter((n) => n.unread).length;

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
    <>
      <header
        className={`h-16 sticky top-0 z-30 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 border-b backdrop-blur-xl transition-all duration-200 ${
          isScrolled
            ? 'bg-[var(--glass-elevated-bg)] border-[var(--glass-border-hover)] shadow-[var(--shadow-card)]'
            : 'bg-[var(--glass-bg)] border-[var(--glass-border)]'
        }`}
      >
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

        <Link
          href="/dashboard"
          className="flex items-center gap-2 shrink-0 hover:opacity-90 transition-opacity"
          title="App360 NOC Dashboard"
        >
          <AppLogo variant="symbol" size="xs" />
        </Link>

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
              setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
            }}
            aria-label="NOC Notifications"
            title="NOC Telemetry & Report Updates"
            className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] border border-transparent hover:border-[var(--border-default)] transition-all relative"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 ? (
              <span className="min-w-[16px] h-4 px-1 rounded-full bg-[var(--accent-primary)] text-white text-[9px] font-bold flex items-center justify-center absolute -top-0.5 -right-0.5">
                {unreadCount}
              </span>
            ) : (
              connectionState === 'connected' && (
                <span className="w-2 h-2 rounded-full bg-[var(--accent-primary)] absolute top-1.5 right-1.5 ring-2 ring-[var(--bg-surface)]" />
              )
            )}
          </button>

          {showNotifs && (
            <div className="glass-elevated animate-modal-in absolute right-0 top-full mt-2 w-80 rounded-2xl z-50 overflow-hidden">
              <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-default)] flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--text-primary)]">Telemetry &amp; Updates</span>
                <span className="text-[10px] font-medium text-[var(--text-muted)] uppercase">
                  {connectionState}
                </span>
              </div>
              <div className="p-3 space-y-2.5 text-xs">
                {notifications.length > 0 && (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {notifications.map((n) => (
                      <Link
                        key={n.id}
                        href={n.href}
                        onClick={() => setShowNotifs(false)}
                        className="block rounded-xl p-2 bg-[var(--glass-subtle-bg)] hover:bg-[var(--accent-soft)] border border-[var(--glass-border)] transition-colors"
                      >
                        <p className="text-[11px] font-semibold text-[var(--text-primary)] truncate">
                          {n.title}
                        </p>
                        {n.message && (
                          <p className="text-[10px] text-[var(--text-muted)] truncate mt-0.5">
                            {n.message}
                          </p>
                        )}
                      </Link>
                    ))}
                  </div>
                )}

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
            <UserAvatar
              name={user?.name}
              email={user?.email}
              avatar={user?.avatar}
              size="sm"
              showStatusDot
            />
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
            <div className="glass-elevated animate-modal-in absolute right-0 top-full mt-2 w-60 rounded-2xl z-50 overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-default)] bg-[var(--bg-subtle)] flex items-center gap-2.5">
                <UserAvatar
                  name={user?.name}
                  email={user?.email}
                  avatar={user?.avatar}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    {user?.name || 'Operator'}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] truncate">{user?.email}</p>
                  <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-[var(--accent-soft)] text-[var(--accent-soft-text)] border border-[var(--accent-soft-border)]">
                    <Shield className="w-3 h-3" />
                    {role || 'ADMIN'}
                  </span>
                </div>
              </div>

              <div className="p-1.5 space-y-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileMenu(false);
                    setShowAvatarPicker(true);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors text-left"
                >
                  <Camera className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  <span>Choose Profile Avatar</span>
                </button>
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

      <AvatarPickerModal
        isOpen={showAvatarPicker}
        onClose={() => setShowAvatarPicker(false)}
        userName={user?.name}
        userEmail={user?.email}
        userRole={role}
        currentAvatar={user?.avatar}
        onSave={updateAvatar}
      />
    </>
  );
};

export default Header;
