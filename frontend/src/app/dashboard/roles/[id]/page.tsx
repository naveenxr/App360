'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import roleService from '../../../../services/roleService';
import { Role, RolePermissions, ActionPermissions } from '../../../../types/rbac';
import { useAuth } from '../../../../context/AuthContext';
import Modal from '../../../../components/common/Modal';
import Card from '../../../../components/ui/Card';
import Button from '../../../../components/ui/Button';
import { FieldLabel, Input } from '../../../../components/ui/FormControls';
import { DataTableContainer } from '../../../../components/ui/DataTable';
import { LoadingState, ErrorBanner } from '../../../../components/ui/StatusStates';
import {
  ArrowLeft,
  KeyRound,
  ShieldCheck,
  CheckCircle2,
  Save,
  Lock,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

const MODULES_MAP: { id: string; label: string; desc: string }[] = [
  { id: 'dashboard', label: 'Command Dashboard', desc: 'Real-time telemetry KPIs, noise reduction & analytics' },
  { id: 'alarm', label: 'Normalized Alarms', desc: 'Canonical wire telemetry & lossless payload drill-downs' },
  { id: 'event', label: 'Correlated Incidents', desc: 'AIOps 5-minute sliding window incident coalescing' },
  { id: 'map', label: 'Network Topology Map', desc: 'Geospatial node markers, severity styling & popups' },
  { id: 'api', label: 'API Ingestion Pipeline', desc: 'Multi-source ingestion adapters, polling & logs' },
  { id: 'user', label: 'User Management', desc: 'Operator provisioning, status toggles & directories' },
  { id: 'role', label: 'Role Administration', desc: 'Dynamic RBAC role definitions and capabilities' },
  { id: 'settings', label: 'System Settings', desc: 'Runtime parameters, thresholds & engine preferences' },
  { id: 'audit', label: 'Audit Trail Logs', desc: 'Immutable administrative action logs and compliance audit' },
];

const ACTIONS = [
  { key: 'create' as const, label: 'CREATE' },
  { key: 'read' as const, label: 'READ' },
  { key: 'update' as const, label: 'UPDATE' },
  { key: 'delete' as const, label: 'DELETE' },
];

export default function RoleDetailPage() {
  const params = useParams();
  const id = (params?.id as string) || '';
  const { role: currentUserRole } = useAuth();
  const isAdministrator = currentUserRole === 'ADMIN';

  const [role, setRole] = useState<Role | null>(null);
  const [description, setDescription] = useState('');
  const [permissions, setPermissions] = useState<RolePermissions>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);

  useEffect(() => {
    const loadRole = async () => {
      try {
        const data = await roleService.getRoleById(id);
        setRole(data);
        setDescription(data.description || '');

        const perms: RolePermissions = {};
        MODULES_MAP.forEach((m) => {
          perms[m.id] = {
            read: Boolean(data.permissions?.[m.id]?.read),
            create: Boolean(data.permissions?.[m.id]?.create),
            update: Boolean(data.permissions?.[m.id]?.update),
            delete: Boolean(data.permissions?.[m.id]?.delete),
          };
        });
        setPermissions(perms);
      } catch (err: unknown) {
        console.error('Failed to load role:', err);
        setError('Failed to fetch role permissions from database.');
      } finally {
        setIsLoading(false);
      }
    };

    loadRole();
  }, [id]);

  const handleToggle = (moduleKey: string, actionKey: keyof ActionPermissions) => {
    if (!isAdministrator) return;
    setPermissions((prev) => {
      const mod = prev[moduleKey] || { read: false, create: false, update: false, delete: false };
      return {
        ...prev,
        [moduleKey]: {
          ...mod,
          [actionKey]: !mod[actionKey],
        },
      };
    });
  };

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const updated = await roleService.updateRole(id, {
        description,
        permissions,
      });
      setRole(updated);
      setIsConfirmModalOpen(false);
      setSuccessMsg('Role permissions and configuration updated successfully. Changes are active immediately.');
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to save role permissions.';
      setError(msg);
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return <LoadingState label="Loading role definition and permissions matrix..." className="py-24" />;
  }

  if (!role) {
    return (
      <Card padded className="max-w-2xl mx-auto text-center space-y-4">
        <p className="text-sm font-medium text-[var(--text-primary)]">Security role not found.</p>
        <Link
          href="/dashboard/roles"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent-btn)] hover:bg-[var(--accent-btn-hover)] text-white text-xs font-semibold shadow-sm transition-all"
        >
          Return to Roles Directory
        </Link>
      </Card>
    );
  }

  const isSystem = role.isSystemRole || ['ADMIN', 'ENGINEER', 'VIEWER'].includes(role.name);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <Link
          href="/dashboard/roles"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Roles Directory</span>
        </Link>
      </div>

      <Card padded className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border-default)]">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-soft-border)] flex items-center justify-center text-[var(--accent-primary)] shrink-0">
              <KeyRound className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-[var(--text-primary)]">{role.name}</h1>
                {isSystem && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-[var(--status-minor-bg)] text-[var(--status-minor-text)] border border-[var(--status-minor-border)]">
                    <Lock className="w-3 h-3" />
                    <span>Protected System Role</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                Configure module action permissions evaluated dynamically at request time
              </p>
            </div>
          </div>

          {isAdministrator && (
            <Button
              variant="primary"
              size="md"
              onClick={() => setIsConfirmModalOpen(true)}
              leftIcon={<Save className="w-3.5 h-3.5" />}
            >
              Save Permissions
            </Button>
          )}
        </div>

        {error && <ErrorBanner message={error} />}

        {successMsg && (
          <div className="p-3.5 rounded-xl bg-[var(--status-success-bg)] border border-[var(--status-success-border)] text-[var(--status-success-text)] text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <div>
          <FieldLabel>Role Operational Description</FieldLabel>
          <Input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={!isAdministrator}
            placeholder="Describe role responsibilities..."
            className="disabled:opacity-75"
          />
        </div>
      </Card>

      <DataTableContainer>
        <div className="p-4 bg-[var(--bg-subtle)] border-b border-[var(--border-default)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--accent-primary)]" />
            <span className="font-semibold text-xs text-[var(--text-primary)]">
              Module Capabilities Matrix
            </span>
          </div>
          <span className="text-[11px] text-[var(--text-muted)]">
            {isAdministrator ? 'Click to toggle action authorization' : 'Read-only view'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-muted)] text-[10px] font-semibold uppercase tracking-wider">
                <th className="py-3 px-6">System Module</th>
                {ACTIONS.map((a) => (
                  <th key={a.key} className="py-3 px-6 text-center">
                    {a.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-default)] text-[var(--text-primary)]">
              {MODULES_MAP.map((m) => {
                const modPerm = permissions[m.id] || {
                  read: false,
                  create: false,
                  update: false,
                  delete: false,
                };

                return (
                  <tr key={m.id} className="hover:bg-[var(--bg-subtle)] transition-colors">
                    <td className="py-3.5 px-6">
                      <p className="font-semibold text-[var(--text-primary)]">{m.label}</p>
                      <p className="text-[11px] text-[var(--text-muted)]">{m.desc}</p>
                    </td>

                    {ACTIONS.map((a) => {
                      const isGranted = Boolean(modPerm[a.key]);

                      return (
                        <td key={a.key} className="py-3.5 px-6 text-center">
                          <button
                            type="button"
                            disabled={!isAdministrator || role.name === 'ADMIN'}
                            onClick={() => handleToggle(m.id, a.key)}
                            title={
                              role.name === 'ADMIN'
                                ? 'Admin role maintains full administrative bypass'
                                : `${isGranted ? 'Revoke' : 'Grant'} ${a.label} for ${m.label}`
                            }
                            className={`w-7 h-7 rounded-lg border inline-flex items-center justify-center font-bold text-xs transition-all ${
                              isGranted
                                ? 'bg-[var(--status-success-bg)] border-[var(--status-success-border)] text-[var(--status-success-text)] shadow-sm'
                                : 'bg-[var(--bg-subtle)] border-[var(--border-default)] text-[var(--text-muted)] hover:border-[var(--border-strong)]'
                            } ${
                              !isAdministrator || role.name === 'ADMIN'
                                ? 'cursor-not-allowed opacity-75'
                                : 'cursor-pointer hover:scale-105'
                            }`}
                          >
                            {isGranted ? '✓' : '—'}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </DataTableContainer>

      <Modal
        isOpen={isConfirmModalOpen}
        onClose={() => setIsConfirmModalOpen(false)}
        title="Confirm Permission Updates"
        maxWidth="md"
      >
        <div className="space-y-4">
          <p className="text-xs text-[var(--text-primary)] leading-relaxed">
            Are you sure you want to persist dynamic permissions for role{' '}
            <span className="font-bold text-[var(--text-primary)]">{role.name}</span>?
            <br />
            <span className="text-[var(--text-muted)] mt-2 block">
              These changes are committed directly to MongoDB and evaluated at runtime by backend authorization middleware.
              All active sessions will instantly enforce the updated permission boundaries.
            </span>
          </p>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[var(--border-default)] text-xs">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setIsConfirmModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              isLoading={isSaving}
              onClick={handleSave}
            >
              Confirm &amp; Persist
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
