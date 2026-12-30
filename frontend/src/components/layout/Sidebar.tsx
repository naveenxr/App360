'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Bell,
  Layers,
  MapPin,
  Radio,
  Settings,
  Activity,
  Users,
  KeyRound,
  Grid3X3,
  FileText,
  Server,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) => {
  const pathname = usePathname();
  const { user, role, hasPermission } = useAuth();

  const isAdministrator = role === 'ADMIN';
  const canReadUsers = isAdministrator || hasPermission('user', 'read') || hasPermission('api', 'read');
  const canReadRoles = isAdministrator || hasPermission('role', 'read');
  const canReadAudit = isAdministrator || hasPermission('audit', 'read');

  const operationsNav = [
    { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
    { name: 'Topology Map', href: '/map', icon: MapPin },
    { name: 'Live Alarms', href: '/alarms', icon: Bell },
    { name: 'Correlated Events', href: '/events', icon: Layers },
    { name: 'API Ingestion Sources', href: '/api-sources', icon: Radio },
  ];

  const administrationNav = [
    ...(canReadUsers ? [{ name: 'User Directory', href: '/dashboard/users', icon: Users }] : []),
    ...(canReadRoles ? [{ name: 'Dynamic Roles', href: '/dashboard/roles', icon: KeyRound }] : []),
    ...(canReadRoles ? [{ name: 'Permission Matrix', href: '/dashboard/permissions', icon: Grid3X3 }] : []),
    ...(canReadAudit ? [{ name: 'Audit Trail', href: '/dashboard/audit-logs', icon: FileText }] : []),
    { name: 'System Settings', href: '/settings', icon: Settings },
  ];

  const isItemActive = (href: string) => {
    if (href === '/dashboard') return pathname === '/dashboard';
    return pathname === href || pathname.startsWith(href + '/');
  };

  const renderNavSection = (
    title: string,
    items: Array<{ name: string; href: string; icon: React.ComponentType<{ className?: string }> }>
  ) => (
    <div>
      {!collapsed && (
        <p className="px-3 text-[10px] font-bold tracking-wider uppercase text-[var(--text-sidebar)] opacity-75 mb-2 truncate">
          {title}
        </p>
      )}
      <nav className="space-y-1">
        {items.map((item) => {
          const active = isItemActive(item.href);
          const Icon = item.icon;

          return (
            <Link
              key={item.name}
              href={item.href}
              onClick={onCloseMobile}
              title={collapsed ? item.name : undefined}
              className={`group relative flex items-center ${
                collapsed ? 'lg:justify-center lg:px-2' : 'px-3'
              } gap-3 py-2 rounded-lg text-xs font-medium border transition-all ${
                active
                  ? 'bg-[var(--bg-sidebar-active)] text-[var(--text-sidebar-active)] border-[var(--accent-soft-border)] font-semibold shadow-xs'
                  : 'text-[var(--text-sidebar)] hover:text-[var(--text-sidebar-strong)] hover:bg-[var(--bg-sidebar-hover)] border-transparent'
              }`}
            >
              {active && !collapsed && (
                <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[var(--accent-primary)]" />
              )}
              <Icon
                className={`w-4 h-4 shrink-0 transition-colors ${
                  active
                    ? 'text-[var(--accent-primary)]'
                    : 'text-[var(--text-sidebar)] group-hover:text-[var(--accent-primary)]'
                }`}
              />
              <span className={`truncate ${collapsed ? 'lg:hidden' : ''}`}>{item.name}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );

  return (
    <>
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-[1px] lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        aria-label="Primary Navigation"
        className={`fixed left-0 top-0 bottom-0 z-50 flex flex-col justify-between bg-[var(--bg-sidebar)] text-[var(--text-sidebar)] border-r border-[var(--border-sidebar)] shadow-[var(--shadow-card)] transition-all duration-200 ease-out select-none ${
          mobileOpen ? 'translate-x-0 w-64' : '-translate-x-full lg:translate-x-0'
        } ${collapsed ? 'lg:w-[72px]' : 'lg:w-64'}`}
      >
        {/* Top Brand Header */}
        <div className="flex flex-col flex-1 min-h-0">
          <div
            className={`flex items-center ${
              collapsed ? 'lg:justify-center lg:px-2' : 'justify-between px-4'
            } h-16 border-b border-[var(--border-sidebar)] bg-[var(--bg-sidebar-header)] shrink-0`}
          >
            <Link
              href="/dashboard"
              onClick={onCloseMobile}
              className="flex items-center gap-2.5 min-w-0"
            >
              <div className="w-8 h-8 rounded-lg bg-[var(--accent-btn)] flex items-center justify-center text-white shadow-sm shrink-0">
                <Activity className="w-4 h-4 text-white" />
              </div>
              <div className={collapsed ? 'lg:hidden' : 'min-w-0'}>
                <div className="font-bold text-[var(--text-sidebar-strong)] text-sm tracking-tight flex items-center gap-1.5">
                  <span>App360</span>
                  <span className="text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-soft-text)] border border-[var(--accent-soft-border)]">
                    AIOps
                  </span>
                </div>
                <p className="text-[10px] text-[var(--text-sidebar)] truncate">
                  Carrier NOC Platform
                </p>
              </div>
            </Link>

            {/* Desktop Collapse Button */}
            <button
              type="button"
              onClick={onToggleCollapse}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className={`hidden lg:inline-flex p-1.5 rounded-lg text-[var(--text-sidebar)] hover:text-[var(--text-sidebar-strong)] hover:bg-[var(--bg-sidebar-hover)] transition-colors ${
                collapsed ? 'lg:hidden' : ''
              }`}
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>

            {/* Mobile Close Button */}
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="lg:hidden p-1.5 rounded-lg text-[var(--text-sidebar)] hover:text-[var(--text-sidebar-strong)] hover:bg-[var(--bg-sidebar-hover)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Expand icon row when collapsed on desktop */}
          {collapsed && (
            <div className="hidden lg:flex justify-center py-2 border-b border-[var(--border-sidebar)]">
              <button
                type="button"
                onClick={onToggleCollapse}
                title="Expand sidebar"
                aria-label="Expand sidebar"
                className="p-1.5 rounded-lg text-[var(--text-sidebar)] hover:text-[var(--accent-primary)] hover:bg-[var(--bg-sidebar-hover)] transition-colors"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Navigation Groups */}
          <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
            {renderNavSection('Operations & Telemetry', operationsNav)}
            {renderNavSection('Administration & Security', administrationNav)}
          </div>
        </div>

        {/* Footer Operator Role & Engine Card */}
        <div className="p-3 border-t border-[var(--border-sidebar)] bg-[var(--bg-sidebar-header)] shrink-0 space-y-2.5">
          {!collapsed && (
            <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)]">
              <div className="w-7 h-7 rounded-full bg-[var(--accent-soft)] border border-[var(--accent-soft-border)] text-[var(--accent-soft-text)] font-bold text-xs flex items-center justify-center shrink-0">
                {user?.name ? user.name.charAt(0).toUpperCase() : 'O'}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold text-[var(--text-primary)] truncate">
                  {user?.name || 'Operator'}
                </p>
                <p className="text-[10px] text-[var(--accent-primary)] font-semibold uppercase tracking-wide truncate">
                  {role || 'ADMIN'}
                </p>
              </div>
            </div>
          )}

          <div
            className={`flex items-center ${
              collapsed ? 'lg:justify-center' : 'justify-between px-1'
            } text-[11px] text-[var(--text-sidebar)]`}
          >
            <div className="flex items-center gap-1.5" title="App360 NOC Engine Active">
              <Server className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
              <span
                className={`font-medium text-[var(--text-sidebar-strong)] ${
                  collapsed ? 'lg:hidden' : ''
                }`}
              >
                NOC Engine v1.0
              </span>
            </div>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] bg-[var(--status-success-bg)] text-[var(--status-success-text)] border border-[var(--status-success-border)] font-semibold ${
                collapsed ? 'lg:hidden' : ''
              }`}
            >
              Active
            </span>
          </div>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
