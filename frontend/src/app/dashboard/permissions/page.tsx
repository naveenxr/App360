'use client';

import React, { useState, useEffect, useCallback } from 'react';
import roleService from '../../../services/roleService';
import { Role, RolePermissions, ActionPermissions, AssignedUserMeta } from '../../../types/rbac';
import { useAuth } from '../../../context/AuthContext';
import Modal from '../../../components/common/Modal';
import PageHeader from '../../../components/ui/PageHeader';
import Button from '../../../components/ui/Button';
import Card from '../../../components/ui/Card';
import Reveal from '../../../components/ui/Reveal';
import { Select } from '../../../components/ui/FormControls';
import { DataTableContainer } from '../../../components/ui/DataTable';
import { LoadingState, ErrorBanner } from '../../../components/ui/StatusStates';
import {
  Grid3X3,
  ShieldCheck,
  Save,
  RefreshCw,
  Lock,
  CheckCircle2,
  HelpCircle,
  Users,
  User,
} from 'lucide-react';

const MODULES_SPEC: { id: string; label: string; desc: string }[] = [
  { id: 'dashboard', label: '1. Dashboard', desc: 'Command dashboard analytics, KPIs and noise reduction' },
  { id: 'alarm', label: '2. Alarms', desc: 'Canonical wire telemetry list, filters and raw drill-down' },
  { id: 'event', label: '3. Correlated Events', desc: 'AIOps 5-minute sliding window incident coalescing & lifecycle' },
  { id: 'map', label: '4. Network Topology', desc: 'Geospatial node markers, severity styling & popups' },
  { id: 'api', label: '5. API Ingestion', desc: 'Multi-source ingestion adapters, manual triggers & polling' },
  { id: 'user', label: '6. User Management', desc: 'Operator provisioning, status toggles & directories' },
  { id: 'role', label: '7. Role Management', desc: 'Dynamic RBAC role definitions and capabilities' },
  { id: 'settings', label: '8. System Settings', desc: 'Runtime parameters, thresholds & engine preferences' },
  { id: 'audit', label: '9. Audit Logs', desc: 'Immutable administrative action logs and compliance audit' },
];

const ACTIONS = [
  { key: 'create' as const, label: 'CREATE' },
  { key: 'read' as const, label: 'READ' },
  { key: 'update' as const, label: 'UPDATE' },
  { key: 'delete' as const, label: 'DELETE' },
];

export default function PermissionMatrixPage() {
  const { role: currentUserRole } = useAuth();
  const isAdministrator = currentUserRole === 'ADMIN';

  const [roles, setRoles] = useState<Role[]>([]);
  const [allUsers, setAllUsers] = useState<AssignedUserMeta[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string>('');
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [viewMode, setViewMode] = useState<'ROLE' | 'OPERATOR'>('ROLE');
  const [permissions, setPermissions] = useState<RolePermissions>({});

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);

  const fetchMatrix = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await roleService.getPermissionsMatrix();
      setRoles(data.roles);
      setAllUsers(data.users || []);

      if (data.roles.length > 0) {
        const defaultRole =
          data.roles.find((r) => (r.id || r._id) === selectedRoleId) || data.roles[0];
        const currentId = defaultRole.id || defaultRole._id || '';
        setSelectedRoleId(currentId);

        if (data.users && data.users.length > 0 && !selectedUserId) {
          setSelectedUserId(data.users[0].id);
        }

        const perms: RolePermissions = {};
        MODULES_SPEC.forEach((m) => {
          perms[m.id] = {
            read: Boolean(defaultRole.permissions?.[m.id]?.read),
            create: Boolean(defaultRole.permissions?.[m.id]?.create),
            update: Boolean(defaultRole.permissions?.[m.id]?.update),
            delete: Boolean(defaultRole.permissions?.[m.id]?.delete),
          };
        });
        setPermissions(perms);
      }
    } catch (err) {
      console.error('Failed to load permissions matrix:', err);
      setError('Failed to fetch permissions matrix from server.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [selectedRoleId, selectedUserId]);

  useEffect(() => {
    fetchMatrix();
  }, [fetchMatrix]);

  const handleRoleChange = (roleId: string) => {
    setSelectedRoleId(roleId);
    setError(null);
    setSuccessMsg(null);

    const targetRole = roles.find((r) => (r.id || r._id) === roleId);
    if (targetRole) {
      const perms: RolePermissions = {};
      MODULES_SPEC.forEach((m) => {
        perms[m.id] = {
          read: Boolean(targetRole.permissions?.[m.id]?.read),
          create: Boolean(targetRole.permissions?.[m.id]?.create),
          update: Boolean(targetRole.permissions?.[m.id]?.update),
          delete: Boolean(targetRole.permissions?.[m.id]?.delete),
        };
      });
      setPermissions(perms);
    }
  };

  const handleUserSelect = (userId: string) => {
    setSelectedUserId(userId);
    setError(null);
    setSuccessMsg(null);

    const targetUser = allUsers.find((u) => u.id === userId);
    if (targetUser && targetUser.roleId) {
      const targetRole = roles.find((r) => (r.id || r._id) === targetUser.roleId);
      if (targetRole) {
        setSelectedRoleId(targetRole.id || targetRole._id || '');
        const perms: RolePermissions = {};
        MODULES_SPEC.forEach((m) => {
          perms[m.id] = {
            read: Boolean(targetRole.permissions?.[m.id]?.read),
            create: Boolean(targetRole.permissions?.[m.id]?.create),
            update: Boolean(targetRole.permissions?.[m.id]?.update),
            delete: Boolean(targetRole.permissions?.[m.id]?.delete),
          };
        });
        setPermissions(perms);
      }
    }
  };

  const handleToggle = (moduleKey: string, actionKey: keyof ActionPermissions) => {
    const activeRole = roles.find((r) => (r.id || r._id) === selectedRoleId);
    if (!isAdministrator || activeRole?.name === 'ADMIN') return;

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
    if (!selectedRoleId) return;
    setIsSaving(true);
    setError(null);
    setSuccessMsg(null);

    try {
      await roleService.updateRolePermissions(selectedRoleId, permissions);
      setIsConfirmModalOpen(false);
      setSuccessMsg(
        'Permissions matrix successfully committed to MongoDB. Effective immediately across all active sessions.'
      );

      const data = await roleService.getRoles();
      setRoles(data);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to update permissions.';
      setError(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const selectedRole = roles.find((r) => (r.id || r._id) === selectedRoleId);
  const isSelectedAdmin = selectedRole?.name === 'ADMIN';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dynamic Permission Matrix"
        description="Carrier-grade dynamic authorization matrix configured across 9 system modules and 4 action primitives"
        icon={<Grid3X3 className="w-4 h-4" />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setIsRefreshing(true);
                fetchMatrix();
              }}
              disabled={isRefreshing}
              leftIcon={
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    isRefreshing ? 'animate-spin text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'
                  }`}
                />
              }
            >
              Refresh
            </Button>

            {isAdministrator && !isSelectedAdmin && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setIsConfirmModalOpen(true)}
                leftIcon={<Save className="w-3.5 h-3.5" />}
              >
                Save Changes
              </Button>
            )}
          </>
        }
      />

      {/* Target View Switcher (Role vs Operator) */}
      <Card className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-[var(--text-primary)] font-medium">Matrix View Target:</span>
          <div className="inline-flex rounded-lg bg-[var(--bg-subtle)] p-1 border border-[var(--border-default)]">
            <button
              onClick={() => setViewMode('ROLE')}
              className={`px-3 py-1 rounded text-xs font-semibold transition-all ${
                viewMode === 'ROLE'
                  ? 'bg-[var(--accent-btn)] text-white shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              By Role ({roles.length})
            </button>
            <button
              onClick={() => setViewMode('OPERATOR')}
              className={`px-3 py-1 rounded text-xs font-semibold transition-all ${
                viewMode === 'OPERATOR'
                  ? 'bg-[var(--accent-btn)] text-white shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              By Operator ({allUsers.length})
            </button>
          </div>
        </div>

        {viewMode === 'OPERATOR' && allUsers.length > 0 && (
          <div className="flex items-center gap-2">
            <User className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
            <span className="text-[var(--text-muted)] shrink-0">Select Operator:</span>
            <Select
              value={selectedUserId}
              onChange={(e) => handleUserSelect(e.target.value)}
              className="w-auto min-w-[220px] py-1.5"
            >
              {allUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.email})
                </option>
              ))}
            </Select>
          </div>
        )}
      </Card>

      {/* Role Switcher Tabs */}
      <Card className="p-1.5 flex items-center gap-2 overflow-x-auto text-xs">
        {roles.map((r) => {
          const rId = r.id || r._id || '';
          const isSelected = rId === selectedRoleId;
          const isSys = r.isSystemRole || ['ADMIN', 'ENGINEER', 'VIEWER'].includes(r.name);

          return (
            <button
              key={rId}
              onClick={() => handleRoleChange(rId)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium whitespace-nowrap transition-all ${
                isSelected
                  ? 'bg-[var(--accent-btn)] text-white shadow-sm font-semibold'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <span>{r.name}</span>
              {isSys && <Lock className="w-3 h-3 text-amber-500 opacity-90" />}
              {r.assignedUsers && r.assignedUsers.length > 0 && (
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                    isSelected ? 'bg-white/20 text-white' : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                  }`}
                >
                  {r.assignedUsers.length}
                </span>
              )}
            </button>
          );
        })}
      </Card>

      {/* Assigned Operators Roster for Selected Role */}
      <div className="p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
          <span className="text-[var(--text-primary)] font-medium">
            Operators Assigned to{' '}
            <span className="text-[var(--accent-primary)] font-bold">{selectedRole?.name}</span> (
            {selectedRole?.assignedUsers?.length || 0}):
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedRole?.assignedUsers && selectedRole.assignedUsers.length > 0 ? (
            selectedRole.assignedUsers.map((u) => (
              <span
                key={u.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-primary)] text-xs"
              >
                <span className={`w-1.5 h-1.5 rounded-full ${u.isActive ? 'bg-emerald-500' : 'bg-red-500'}`} />
                <span className="font-semibold text-[var(--text-primary)]">{u.name}</span>
                <span className="text-[10px] text-[var(--text-muted)] font-mono">({u.email})</span>
              </span>
            ))
          ) : (
            <span className="text-[var(--text-muted)] italic">
              No operators currently assigned to this role
            </span>
          )}
        </div>
      </div>

      {/* Notifications */}
      {error && <ErrorBanner message={error} />}

      {successMsg && (
        <div className="animate-toast-in p-3.5 rounded-xl bg-[var(--status-success-bg)] border border-[var(--status-success-border)] text-[var(--status-success-text)] text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {isSelectedAdmin && (
        <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/25 text-purple-700 dark:text-purple-300 text-xs flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
          <span>
            The <strong>ADMIN</strong> role possesses inherent full administrative bypass across all modules. Module toggles are locked for system security integrity.
          </span>
        </div>
      )}

      {/* Matrix Table */}
      <Reveal delayMs={80}>
        <DataTableContainer>
          <div className="p-4 bg-[var(--bg-subtle)] border-b border-[var(--border-default)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--accent-primary)]" />
              <span className="font-semibold text-[var(--text-primary)]">
                Active Profile: <span className="font-bold text-[var(--accent-primary)]">{selectedRole?.name}</span>
              </span>
            </div>
            <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Changes persist directly into MongoDB and apply without server restart</span>
            </span>
          </div>

          {isLoading ? (
            <LoadingState label="Loading matrix configuration..." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-muted)] text-[11px] font-semibold uppercase tracking-wider">
                    <th className="py-3.5 px-6">System Module (Row)</th>
                    {ACTIONS.map((a) => (
                      <th key={a.key} className="py-3.5 px-6 text-center">
                        {a.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)] text-[var(--text-primary)]">
                  {MODULES_SPEC.map((m) => {
                    const modPerm = permissions[m.id] || {
                      read: false,
                      create: false,
                      update: false,
                      delete: false,
                    };

                    return (
                      <tr key={m.id} className="hover:bg-[var(--bg-hover)] transition-colors">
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
                              disabled={!isAdministrator || isSelectedAdmin}
                              onClick={() => handleToggle(m.id, a.key)}
                              title={
                                isSelectedAdmin
                                  ? 'Admin retains all privileges'
                                  : `${isGranted ? 'Revoke' : 'Grant'} ${a.label} on ${m.label}`
                              }
                              className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center font-bold text-xs transition-all ${
                                isGranted
                                  ? 'bg-[var(--status-success-bg)] border-[var(--status-success-border)] text-[var(--status-success-text)] shadow-sm'
                                  : 'bg-[var(--bg-subtle)] border-[var(--border-default)] text-[var(--text-muted)] hover:border-[var(--border-strong)]'
                              } ${
                                !isAdministrator || isSelectedAdmin
                                  ? 'cursor-not-allowed opacity-70'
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
        )}
        </DataTableContainer>
      </Reveal>

      <Modal
        isOpen={isConfirmModalOpen}
        onClose={() => setIsConfirmModalOpen(false)}
        title="Persist Dynamic Permissions Matrix"
        maxWidth="md"
      >
        <div className="space-y-4">
          <p className="text-xs text-[var(--text-primary)] leading-relaxed">
            You are committing updated module authorization boundaries for{' '}
            <span className="font-bold text-[var(--text-primary)]">{selectedRole?.name}</span>.
            <br />
            <span className="text-[var(--text-muted)] mt-2 block">
              Confirming this operation updates the MongoDB role document. All subsequent API calls made by users assigned to this role will be instantly validated against these rules.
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
              Confirm &amp; Commit
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
