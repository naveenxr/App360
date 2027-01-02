'use client';

import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTheme, ThemePreference } from '../../context/ThemeContext';
import PageHeader from '../../components/ui/PageHeader';
import Card from '../../components/ui/Card';
import Reveal from '../../components/ui/Reveal';
import FeedbackReportsSection from '../../components/settings/FeedbackReportsSection';
import AppLogo from '../../components/common/AppLogo';
import UserAvatar from '../../components/common/UserAvatar';
import AvatarPickerModal from '../../components/common/AvatarPickerModal';
import Button from '../../components/ui/Button';
import {
  Settings,
  Shield,
  CheckCircle,
  XCircle,
  Sun,
  Moon,
  Monitor,
  Palette,
  Camera,
} from 'lucide-react';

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
  const { user, role, updateAvatar } = useAuth();
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [avatarSavedToast, setAvatarSavedToast] = useState(false);

  const modules = [
    { key: 'dashboard', label: 'NOC Dashboard' },
    { key: 'alarm', label: 'Live Alarms' },
    { key: 'event', label: 'Correlated Incidents' },
    { key: 'map', label: 'Topology Map' },
    { key: 'api', label: 'Ingestion Sources' },
    { key: 'user', label: 'User Directory' },
    { key: 'role', label: 'Role Management' },
    { key: 'audit', label: 'Audit Trail' },
    { key: 'settings', label: 'System Settings' },
  ];

  const actions = ['create', 'read', 'update', 'delete'] as const;

  const isAdmin = role === 'ADMIN';
  const accessScopeLabel = isAdmin
    ? 'Full Platform Administration'
    : role === 'ENGINEER'
      ? 'NOC Operations & Remediation'
      : 'Read-Only Telemetry Monitoring';

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Settings"
        description="Manage your operator profile, appearance preferences, access permissions, and feedback reports."
        icon={<Settings className="w-4 h-4" />}
        actions={<AppLogo variant="horizontal" size="sm" framed={false} showTagline />}
      />

      <div className="grid grid-cols-1 md:grid-cols-8 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Column: Operator Profile & Interface Theme */}
        <Reveal delayMs={40} className="md:col-span-8 lg:col-span-4 flex flex-col gap-6">
          <Card padded interactive className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setShowAvatarModal(true)}
                  title="Choose your profile avatar"
                  className="relative group shrink-0 focus:outline-none"
                >
                  <UserAvatar
                    name={user?.name}
                    email={user?.email}
                    avatar={user?.avatar}
                    size="lg"
                    showStatusDot
                  />
                  <span className="absolute inset-0 rounded-2xl bg-slate-950/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                    <Camera className="w-4 h-4" />
                  </span>
                </button>
                <div className="min-w-0">
                  <h3 className="type-card-title truncate">
                    {user?.name || 'Active Operator'}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] truncate">{user?.email}</p>
                  <div className="mt-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="xs"
                      onClick={() => setShowAvatarModal(true)}
                      leftIcon={<Camera className="w-3 h-3 text-[var(--accent-primary)]" />}
                    >
                      Choose Avatar
                    </Button>
                  </div>
                </div>
              </div>
            </div>

            {avatarSavedToast && (
              <div className="animate-toast-in rounded-xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-3 py-2 text-[11px] font-medium text-[var(--status-success-text)] flex items-center gap-1.5">
                <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                <span>Profile avatar updated across your session.</span>
              </div>
            )}

            <div className="pt-4 border-t border-[var(--glass-border)] space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-muted)]">Assigned Role</span>
                <span className="px-2.5 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent-soft-text)] border border-[var(--accent-soft-border)] font-semibold">
                  {role || 'ADMIN'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-muted)]">Account Status</span>
                <span className="text-[var(--status-success-text)] font-medium flex items-center gap-1">
                  <CheckCircle className="w-3.5 h-3.5" />
                  <span>{user?.isActive === false ? 'Inactive' : 'Active'}</span>
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-muted)]">Access Scope</span>
                <span className="text-[var(--text-primary)] font-medium text-right">
                  {accessScopeLabel}
                </span>
              </div>
            </div>
          </Card>

          {/* Appearance & Interface Theme */}
          <Card padded interactive className="space-y-3 flex-1">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <Palette className="w-4 h-4 text-[var(--accent-primary)]" />
                <span>Appearance &amp; Theme</span>
              </h4>
              <span className="text-[10px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded-md bg-[var(--glass-subtle-bg)] border border-[var(--glass-border)] text-[var(--text-muted)]">
                {resolvedTheme}
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              Select the interface theme across dashboards, topology views, and the AI Copilot.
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
                    className={`flex flex-col items-center justify-center gap-1.5 p-3 rounded-xl border text-xs font-semibold transition-all active:scale-[0.98] ${
                      isSelected
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] border-[var(--accent-soft-border)] shadow-sm'
                        : 'bg-[var(--glass-subtle-bg)] text-[var(--text-secondary)] border-[var(--glass-border)] hover:text-[var(--text-primary)] hover:border-[var(--glass-border-hover)]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </Card>
        </Reveal>

        {/* Right Column: Live Role Access & Permissions Matrix */}
        <Reveal delayMs={90} className="md:col-span-8 lg:col-span-8">
          <Card padded className="h-full space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="type-card-title flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[var(--accent-primary)]" />
                  <span>Role Access &amp; Permissions</span>
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Active operational privileges assigned to your <strong className="text-[var(--text-primary)]">{role || 'ADMIN'}</strong> role
                </p>
              </div>
              <span className="self-start sm:self-auto px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--accent-soft-text)] border border-[var(--accent-soft-border)]">
                {isAdmin ? 'Full Access' : `${role || 'USER'} Profile`}
              </span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[var(--glass-border)]">
              <table className="w-full text-left text-[13px]">
                <thead className="bg-[var(--glass-subtle-bg)] text-[11px] uppercase tracking-wider text-[var(--text-muted)] border-b border-[var(--glass-border)]">
                  <tr>
                    <th className="py-3 px-4">Module</th>
                    <th className="py-3 px-4 text-center">Create</th>
                    <th className="py-3 px-4 text-center">Read</th>
                    <th className="py-3 px-4 text-center">Update</th>
                    <th className="py-3 px-4 text-center">Delete</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--glass-border)] text-[var(--text-primary)]">
                  {modules.map((m) => {
                    const userPerms =
                      user?.role && typeof user.role === 'object' && user.role.permissions
                        ? user.role.permissions[m.key]
                        : null;

                    return (
                      <tr key={m.key} className="hover:bg-[var(--bg-hover)] transition-colors">
                        <td className="py-3 px-4 font-medium text-[var(--text-primary)]">
                          {m.label}
                        </td>
                        {actions.map((act) => {
                          const isGranted = isAdmin || (userPerms && userPerms[act] === true);
                          return (
                            <td key={act} className="py-3 px-4 text-center">
                              {isGranted ? (
                                <span
                                  title={`${act.toUpperCase()} granted`}
                                  className="inline-flex p-1 rounded-full bg-[var(--status-success-bg)] text-[var(--status-success-text)] border border-[var(--status-success-border)]"
                                >
                                  <CheckCircle className="w-3.5 h-3.5" />
                                </span>
                              ) : (
                                <span
                                  title={`${act.toUpperCase()} restricted`}
                                  className="inline-flex p-1 rounded-full bg-[var(--glass-subtle-bg)] text-[var(--text-muted)]"
                                >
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
          </Card>
        </Reveal>
      </div>

      {/* Integrated Feedback & Bug Reporting Section (Only Dedicated UI Entry Point) */}
      <Reveal delayMs={140}>
        <FeedbackReportsSection />
      </Reveal>

      <AvatarPickerModal
        isOpen={showAvatarModal}
        onClose={() => setShowAvatarModal(false)}
        userName={user?.name}
        userEmail={user?.email}
        userRole={role}
        currentAvatar={user?.avatar}
        onSave={async (nextAvatar) => {
          await updateAvatar(nextAvatar);
          setAvatarSavedToast(true);
          setTimeout(() => setAvatarSavedToast(false), 3500);
        }}
      />
    </div>
  );
}
