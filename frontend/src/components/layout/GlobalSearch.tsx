'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Search,
  X,
  Loader2,
  Bell,
  Layers,
  MapPin,
  Server,
  Users,
  Compass,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import alarmService from '../../services/alarmService';
import eventService from '../../services/eventService';
import topologyService from '../../services/topologyService';
import userService from '../../services/userService';
import { Alarm } from '../../types/alarm';
import { CorrelatedEvent } from '../../types/event';
import { Site, Device } from '../../types/topology';
import { ManagedUser } from '../../types/rbac';

type ResultCategory = 'Pages' | 'Sites' | 'Devices' | 'Alarms' | 'Incidents' | 'Users';

interface SearchResultItem {
  id: string;
  category: ResultCategory;
  title: string;
  subtitle: string;
  badge?: string;
  badgeColor?: string;
  href: string;
}

interface CachedData {
  fetchedAt: number;
  alarms: Alarm[];
  events: CorrelatedEvent[];
  sites: Site[];
  devices: Device[];
  users: ManagedUser[];
}

const CACHE_TTL_MS = 15000;

const SEVERITY_COLORS: Record<string, string> = {
  CRITICAL: 'bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border-[var(--status-critical-border)]',
  MAJOR: 'bg-[var(--status-major-bg)] text-[var(--status-major-text)] border-[var(--status-major-border)]',
  MINOR: 'bg-[var(--status-minor-bg)] text-[var(--status-minor-text)] border-[var(--status-minor-border)]',
  WARNING: 'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border-[var(--status-warning-border)]',
  INFO: 'bg-[var(--status-info-bg)] text-[var(--status-info-text)] border-[var(--status-info-border)]',
  CLEAR: 'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-[var(--status-success-border)]',
};

export const GlobalSearch: React.FC = () => {
  const router = useRouter();
  const { role, hasPermission } = useAuth();

  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [data, setData] = useState<CachedData>({
    fetchedAt: 0,
    alarms: [],
    events: [],
    sites: [],
    devices: [],
    users: [],
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const isFetchingRef = useRef(false);

  const isAdmin = role === 'ADMIN';
  const canReadUsers = isAdmin || hasPermission('user', 'read');
  const canReadRoles = isAdmin || hasPermission('role', 'read');
  const canReadAudit = isAdmin || hasPermission('audit', 'read');

  const navPages = useMemo<SearchResultItem[]>(() => {
    const pages: SearchResultItem[] = [
      { id: 'nav-dashboard', category: 'Pages', title: 'NOC Command Dashboard', subtitle: 'Overview, charts & telemetry metrics', href: '/dashboard' },
      { id: 'nav-map', category: 'Pages', title: 'Interactive Topology Map', subtitle: 'Sites, geospatial status & live node inspection', href: '/map' },
      { id: 'nav-alarms', category: 'Pages', title: 'Live Ingested Alarms', subtitle: 'Normalized telemetry & raw payloads', href: '/alarms' },
      { id: 'nav-events', category: 'Pages', title: 'Correlated Incidents', subtitle: 'AIOps coalesced events & lifecycle actions', href: '/events' },
      { id: 'nav-api', category: 'Pages', title: 'API Ingestion Sources', subtitle: 'Multi-vendor adapters & ingestion health', href: '/api-sources' },
      ...(canReadUsers ? [{ id: 'nav-users', category: 'Pages' as const, title: 'User Directory', subtitle: 'Manage operators and account status', href: '/dashboard/users' }] : []),
      ...(canReadRoles ? [{ id: 'nav-roles', category: 'Pages' as const, title: 'Dynamic Roles', subtitle: 'Role definitions & access profiles', href: '/dashboard/roles' }] : []),
      ...(canReadRoles ? [{ id: 'nav-perms', category: 'Pages' as const, title: 'Permission Matrix', subtitle: '9-module RBAC matrix', href: '/dashboard/permissions' }] : []),
      ...(canReadAudit ? [{ id: 'nav-audit', category: 'Pages' as const, title: 'Audit Trail', subtitle: 'Compliance & administration logs', href: '/dashboard/audit-logs' }] : []),
      { id: 'nav-settings', category: 'Pages', title: 'System Settings', subtitle: 'Operator profile, theme & RBAC configuration', href: '/settings' },
    ];
    return pages;
  }, [canReadUsers, canReadRoles, canReadAudit]);

  const loadSearchIndex = useCallback(async (force = false) => {
    const now = Date.now();
    if (!force && now - data.fetchedAt < CACHE_TTL_MS && data.fetchedAt > 0) {
      return;
    }
    if (isFetchingRef.current) return;

    isFetchingRef.current = true;
    setIsLoading(true);
    try {
      const [alarmsRes, eventsRes, sitesRes, nodesRes, usersRes] = await Promise.allSettled([
        alarmService.getAlarms({ limit: 50 }),
        eventService.getEvents({ limit: 35 }),
        topologyService.getSites(),
        topologyService.getNodes(),
        canReadUsers ? userService.getUsers({ limit: 30 }) : Promise.resolve({ users: [], total: 0, page: 1, totalPages: 1 }),
      ]);

      setData({
        fetchedAt: Date.now(),
        alarms: alarmsRes.status === 'fulfilled' ? alarmsRes.value.alarms : [],
        events: eventsRes.status === 'fulfilled' ? eventsRes.value.events : [],
        sites: sitesRes.status === 'fulfilled' ? sitesRes.value : [],
        devices: nodesRes.status === 'fulfilled' ? nodesRes.value : [],
        users: usersRes.status === 'fulfilled' ? usersRes.value.users : [],
      });
    } finally {
      setIsLoading(false);
      isFetchingRef.current = false;
    }
  }, [data.fetchedAt, canReadUsers]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setIsOpen(true);
        loadSearchIndex();
      }
    };

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [loadSearchIndex]);

  const results = useMemo<SearchResultItem[]>(() => {
    const term = query.trim().toLowerCase();

    if (!term) {
      return navPages.slice(0, 5);
    }

    const matchedPages = navPages
      .filter(
        (p) =>
          p.title.toLowerCase().includes(term) ||
          p.subtitle.toLowerCase().includes(term) ||
          p.href.toLowerCase().includes(term)
      )
      .slice(0, 3);

    const matchedSites: SearchResultItem[] = data.sites
      .filter(
        (s) =>
          s.siteId?.toLowerCase().includes(term) ||
          s.name?.toLowerCase().includes(term) ||
          s.region?.toLowerCase().includes(term) ||
          s.address?.toLowerCase().includes(term)
      )
      .slice(0, 4)
      .map((s) => ({
        id: `site-${s.siteId}`,
        category: 'Sites',
        title: `${s.name} (${s.siteId})`,
        subtitle: `${s.region} • ${s.activeAlarmCount || 0} active alarms`,
        badge: s.currentSeverity || 'CLEAR',
        badgeColor: SEVERITY_COLORS[s.currentSeverity || 'CLEAR'] || SEVERITY_COLORS.INFO,
        href: `/map?siteId=${encodeURIComponent(s.siteId)}`,
      }));

    const matchedDevices: SearchResultItem[] = data.devices
      .filter(
        (d) =>
          d.deviceId?.toLowerCase().includes(term) ||
          d.name?.toLowerCase().includes(term) ||
          d.ipAddress?.toLowerCase().includes(term) ||
          d.type?.toLowerCase().includes(term) ||
          d.siteId?.toLowerCase().includes(term)
      )
      .slice(0, 5)
      .map((d) => ({
        id: `dev-${d.deviceId}`,
        category: 'Devices',
        title: `${d.name || d.deviceId} (${d.deviceId})`,
        subtitle: `${d.type} • ${d.ipAddress} • Site ${d.siteId}`,
        badge: d.currentSeverity || 'CLEAR',
        badgeColor: SEVERITY_COLORS[d.currentSeverity || 'CLEAR'] || SEVERITY_COLORS.INFO,
        href: `/map?siteId=${encodeURIComponent(d.siteId)}&deviceId=${encodeURIComponent(d.deviceId)}`,
      }));

    const matchedAlarms: SearchResultItem[] = data.alarms
      .filter(
        (a) =>
          a.alarmType?.toLowerCase().includes(term) ||
          a.message?.toLowerCase().includes(term) ||
          a.externalAlarmId?.toLowerCase().includes(term) ||
          a.siteId?.toLowerCase().includes(term) ||
          a.deviceId?.toLowerCase().includes(term) ||
          a.severity?.toLowerCase().includes(term) ||
          a.sourceId?.toLowerCase().includes(term)
      )
      .slice(0, 5)
      .map((a, idx) => ({
        id: `alarm-${a.id || a.externalAlarmId}-${idx}`,
        category: 'Alarms',
        title: `${a.alarmType} — ${a.deviceId}`,
        subtitle: `${a.siteId} • ${a.message}`,
        badge: a.severity,
        badgeColor: SEVERITY_COLORS[a.severity] || SEVERITY_COLORS.INFO,
        href: `/alarms?deviceId=${encodeURIComponent(a.deviceId)}&siteId=${encodeURIComponent(a.siteId)}`,
      }));

    const matchedEvents: SearchResultItem[] = data.events
      .filter(
        (ev) =>
          ev.eventId?.toLowerCase().includes(term) ||
          ev.correlationRule?.toLowerCase().includes(term) ||
          ev.siteId?.toLowerCase().includes(term) ||
          ev.deviceId?.toLowerCase().includes(term) ||
          ev.severity?.toLowerCase().includes(term) ||
          ev.status?.toLowerCase().includes(term)
      )
      .slice(0, 4)
      .map((ev, idx) => {
        const count = Array.isArray(ev.alarmIds) ? ev.alarmIds.length : 0;
        return {
          id: `event-${ev.eventId || ev.id}-${idx}`,
          category: 'Incidents' as const,
          title: `${ev.eventId || 'Incident'} • ${ev.deviceId}`,
          subtitle: `${ev.siteId} • ${ev.correlationRule || ev.status} (${count} alarms)`,
          badge: ev.severity,
          badgeColor: SEVERITY_COLORS[ev.severity] || SEVERITY_COLORS.INFO,
          href: `/events?deviceId=${encodeURIComponent(ev.deviceId)}&siteId=${encodeURIComponent(ev.siteId)}`,
        };
      });

    const matchedUsers: SearchResultItem[] = data.users
      .filter(
        (u) =>
          u.name?.toLowerCase().includes(term) ||
          u.email?.toLowerCase().includes(term)
      )
      .slice(0, 3)
      .map((u) => {
        const uid = u.id || u._id || '';
        const roleName =
          typeof u.roleId === 'object' && u.roleId
            ? u.roleId.name
            : typeof u.role === 'object' && u.role
              ? u.role.name
              : 'User';
        return {
          id: `user-${uid}`,
          category: 'Users',
          title: u.name,
          subtitle: `${u.email} • ${roleName}`,
          badge: u.isActive ? 'ACTIVE' : 'DISABLED',
          badgeColor: u.isActive
            ? 'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-[var(--status-success-border)]'
            : 'bg-[var(--status-neutral-bg)] text-[var(--status-neutral-text)] border-[var(--status-neutral-border)]',
          href: `/dashboard/users/${uid}`,
        };
      });

    return [
      ...matchedSites,
      ...matchedDevices,
      ...matchedAlarms,
      ...matchedEvents,
      ...matchedUsers,
      ...matchedPages,
    ];
  }, [query, data, navPages]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, isOpen]);

  const handleSelect = (item: SearchResultItem) => {
    setIsOpen(false);
    setQuery('');
    router.push(item.href);
    window.dispatchEvent(new CustomEvent('app360:search-navigate', { detail: { href: item.href } }));
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      setIsOpen(true);
      loadSearchIndex();
      return;
    }

    if (e.key === 'Escape') {
      setIsOpen(false);
      inputRef.current?.blur();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (results.length > 0 ? (prev + 1) % results.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (results.length > 0 ? (prev - 1 + results.length) % results.length : 0));
    } else if (e.key === 'Enter' && results[activeIndex]) {
      e.preventDefault();
      handleSelect(results[activeIndex]);
    }
  };

  const getCategoryIcon = (category: ResultCategory) => {
    switch (category) {
      case 'Sites':
        return <MapPin className="w-3.5 h-3.5 text-[var(--accent-primary)]" />;
      case 'Devices':
        return <Server className="w-3.5 h-3.5 text-sky-500" />;
      case 'Alarms':
        return <Bell className="w-3.5 h-3.5 text-[var(--status-critical-text)]" />;
      case 'Incidents':
        return <Layers className="w-3.5 h-3.5 text-[var(--status-minor-text)]" />;
      case 'Users':
        return <Users className="w-3.5 h-3.5 text-[var(--status-success-text)]" />;
      default:
        return <Compass className="w-3.5 h-3.5 text-[var(--text-muted)]" />;
    }
  };

  return (
    <div ref={containerRef} className="hidden md:flex items-center flex-1 max-w-md mx-4 lg:mx-6 relative">
      <div className="relative w-full">
        <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => {
            setIsOpen(true);
            loadSearchIndex();
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!isOpen) setIsOpen(true);
          }}
          onKeyDown={handleInputKeyDown}
          placeholder="Search alarms, sites, devices, incidents..."
          aria-label="Global search"
          className="w-full pl-9 pr-16 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:bg-[var(--bg-surface)] focus:ring-2 focus:ring-[var(--accent-primary)]/15 transition-all"
        />

        <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-primary)]" />}
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
              title="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <kbd className="px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)] bg-[var(--bg-surface)] border border-[var(--border-default)] rounded">
              Ctrl K
            </kbd>
          )}
        </div>
      </div>

      {/* Results Dropdown */}
      {isOpen && (
        <div className="absolute left-0 right-0 top-full mt-2 bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-xl shadow-[var(--shadow-dropdown)] overflow-hidden z-50">
          <div className="px-3.5 py-2 bg-[var(--bg-subtle)] border-b border-[var(--border-default)] flex items-center justify-between text-[11px] text-[var(--text-muted)]">
            <span>{query.trim() ? `Results for "${query.trim()}"` : 'Quick Navigation'}</span>
            <span className="text-[10px] hidden sm:inline">↑↓ navigate • ↵ select • esc close</span>
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-[var(--border-default)]">
            {results.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  No matching alarms, sites, devices or pages found
                </p>
                <p className="text-[11px] text-[var(--text-muted)] mt-1">
                  Try searching a site ID, device name, IP address, severity, or module name
                </p>
              </div>
            ) : (
              results.map((item, idx) => {
                const isSelected = idx === activeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleSelect(item)}
                    className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                      isSelected ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] flex items-center justify-center shrink-0">
                        {getCategoryIcon(item.category)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                            {item.title}
                          </span>
                          <span className="text-[10px] text-[var(--text-muted)] font-medium shrink-0">
                            {item.category}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">{item.subtitle}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.badge && (
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                            item.badgeColor ||
                            'bg-[var(--status-neutral-bg)] text-[var(--status-neutral-text)] border-[var(--status-neutral-border)]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                      <ArrowRight
                        className={`w-3.5 h-3.5 transition-colors ${
                          isSelected ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'
                        }`}
                      />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default GlobalSearch;
