'use client';

import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTheme, ThemePreference } from '../../context/ThemeContext';
import apiClient from '../../services/api';
import { API_BASE_URL } from '../../config/api';
import PageHeader from '../../components/ui/PageHeader';
import Card from '../../components/ui/Card';
import {
  Settings,
  Shield,
  Server,
  CheckCircle,
  XCircle,
  Sun,
  Moon,
  Monitor,
  Palette,
} from 'lucide-react';

interface RoleData {
  id: string;
  name: string;
  description: string;
  permissions: Record<string, Record<string, boolean>>;
}

const THEME_OPTIONS: {
  value: ThemePreference;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    value: 'light',
    label: 'Light',
    description: 'Clean high-contrast daylight workspace',
    icon: Sun,
  },
  {
    value: 'dark',
    label: 'Dark',
    description: 'Low-glare charcoal NOC console surfaces',
    icon: Moon,
  },
  {
    value: 'system',
    label: 'System',
    description: 'Follow OS appearance preference',
    icon: Monitor,
  },
];

export default function SettingsPage() {
  const { user, role } = useAuth();
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [roles, setRoles] = useState<RoleData[]>([]);
  const [healthStatus, setHealthStatus] = useState<string>('Checking...');

  useEffect(() => {
    const fetchHealth = async () => {
      try {
        const res = await apiClient.get('/health');
        if (res.data?.success) {
          setHealthStatus('ONLINE (200 OK)');
        }
      } catch {
        setHealthStatus('DISCONNECTED');
      }
    };

    const fetchRoles = async () => {
      try {
        const res = await apiClient.get<{ success: boolean; data: RoleData[] }>('/roles');
        setRoles(res.data.data);
      } catch (err) {
        console.warn(
          'Could not load roles list (likely Viewer role without api:read permissions):',
          err
        );
      }
    };

    fetchHealth();
    fetchRoles();
  }, []);

  const modules = [
    { key: 'alarm', label: 'Alarms & Events' },
    { key: 'map', label: 'Interactive Topology Map' },
    { key: 'api', label: 'Multi-Source API Ingestion' },
    { key: 'userManagement', label: 'User & Role Administration' },
  ];

  const actions = ['create', 'read', 'update', 'delete'] as const;

  return (
    <div className="space-y-6">
      <PageHeader
        title="System & RBAC Configuration"
        description="Operator profile, interface theme preferences, dynamic database-driven authorization matrix and NOC backend status"
        icon={<Settings className="w-4 h-4" />}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Operator Profile, Appearance & Backend Connectivity */}
        <div className="lg:col-span-1 space-y-6">
          <Card padded className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-[var(--accent-btn)] flex items-center justify-center text-white font-bold text-lg shadow-sm shrink-0">
                {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-[var(--text-primary)] truncate">
                  {user?.name || 'Active Operator'}
                </h3>
                <p className="text-xs text-[var(--text-muted)] truncate">{user?.email}</p>
              </div>
            </div>

            <div className="pt-4 border-t border-[var(--border-default)] space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-muted)]">Assigned Role</span>
                <span className="px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-primary)] border border-[var(--accent-soft-border)] font-semibold">
                  {role || 'ADMIN'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-muted)]">Account Status</span>
                <span className="text-[var(--status-success-text)] font-medium flex items-center gap-1">
                  <CheckCircle className="w-3.5 h-3.5" />
                  <span>Active</span>
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-muted)]">Auth Token</span>
                <span className="text-[var(--text-muted)] font-mono text-[10px]">
                  JWT (RS256 Bearer)
                </span>
              </div>
            </div>

            <div className="pt-4 border-t border-[var(--border-default)]">
              <h4 className="text-xs font-semibold text-[var(--text-primary)] mb-2 flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <span>Backend Connectivity</span>
              </h4>
              <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[11px] space-y-1.5">
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--text-muted)] shrink-0">API Endpoint:</span>
                  <span className="font-mono text-[var(--text-primary)] truncate">
                    {API_BASE_URL}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-muted)]">Health Check:</span>
                  <span
                    className={`font-mono font-semibold ${
                      healthStatus.startsWith('ONLINE')
                        ? 'text-[var(--status-success-text)]'
                        : healthStatus === 'DISCONNECTED'
                        ? 'text-[var(--status-critical-text)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {healthStatus}
                  </span>
                </div>
              </div>
            </div>

            {roles.length > 0 && (
              <div className="pt-4 border-t border-[var(--border-default)]">
                <h4 className="text-xs font-semibold text-[var(--text-primary)] mb-2">
                  Available Roles ({roles.length})
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  {roles.map((r) => (
                    <span
                      key={r.id}
                      className="px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-primary)] text-[10px] border border-[var(--border-default)] font-mono"
                    >
                      {r.name}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </Card>

          {/* Appearance & Interface Theme */}
          <Card padded className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <Palette className="w-4 h-4 text-[var(--accent-primary)]" />
                <span>Appearance &amp; Theme</span>
              </h4>
              <span className="text-[10px] uppercase tracking-wider font-mono px-2 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[var(--text-muted)]">
                Active: {resolvedTheme}
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Choose how App360 renders across dashboards, topology maps, tables and the AI Copilot.
            </p>
            <div className="grid grid-cols-3 gap-2 pt-1">
              {THEME_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const isSelected = theme === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTheme(opt.value)}
                    title={opt.description}
                    className={`flex flex-col items-center justify-center gap-1.5 p-3 rounded-lg border text-xs font-semibold transition-all ${
                      isSelected
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] border-[var(--accent-soft-border)] shadow-sm'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-default)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </Card>
        </div>

        {/* Right Column: Dynamic RBAC Matrix */}
        <Card padded className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <Shield className="w-4 h-4 text-[var(--accent-primary)]" />
                <span>Configurable Database-Driven RBAC Matrix</span>
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Granular module permissions stored in MongoDB and enforced dynamically on each request
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[var(--border-default)] mt-4">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--bg-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)] border-b border-[var(--border-default)]">
                <tr>
                  <th className="py-3 px-4">System Module</th>
                  <th className="py-3 px-4 text-center">Create</th>
                  <th className="py-3 px-4 text-center">Read</th>
                  <th className="py-3 px-4 text-center">Update</th>
                  <th className="py-3 px-4 text-center">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)] font-mono text-[var(--text-primary)]">
                {modules.map((m) => {
                  const userPerms =
                    user?.role && typeof user.role === 'object' && user.role.permissions
                      ? user.role.permissions[m.key]
                      : null;
                  const isAdmin = role === 'ADMIN';

                  return (
                    <tr key={m.key} className="hover:bg-[var(--bg-subtle)] transition-colors">
                      <td className="py-3 px-4 font-sans font-medium text-[var(--text-primary)]">
                        {m.label}
                      </td>
                      {actions.map((act) => {
                        const isGranted = isAdmin || (userPerms && userPerms[act] === true);
                        return (
                          <td key={act} className="py-3 px-4 text-center">
                            {isGranted ? (
                              <span className="inline-flex p-1 rounded-full bg-[var(--status-success-bg)] text-[var(--status-success-text)] border border-[var(--status-success-border)]">
                                <CheckCircle className="w-3.5 h-3.5" />
                              </span>
                            ) : (
                              <span className="inline-flex p-1 rounded-full bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                                <XCircle className="w-3.5 h-3.5" />
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="pt-2 text-[11px] text-[var(--text-muted)] leading-relaxed">
            <span className="text-[var(--accent-primary)] font-semibold">Note:</span> Administrators
            enjoy full wildcard read/write access across all modules. Roles can be edited dynamically in
            the MongoDB `roles` collection and are evaluated on each request without requiring
            application restarts.
          </div>
        </Card>
      </div>
    </div>
  );
}
