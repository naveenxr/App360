'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import roleService from '../../../services/roleService';
import { Role, RolePermissions } from '../../../types/rbac';
import { useAuth } from '../../../context/AuthContext';
import Modal from '../../../components/common/Modal';
import PageHeader from '../../../components/ui/PageHeader';
import Button from '../../../components/ui/Button';
import Card from '../../../components/ui/Card';
import Reveal from '../../../components/ui/Reveal';
import { FieldLabel, Input, Textarea } from '../../../components/ui/FormControls';
import { LoadingState, ErrorBanner } from '../../../components/ui/StatusStates';
import {
  KeyRound,
  ShieldCheck,
  Users,
  Plus,
  RefreshCw,
  Edit,
  Trash2,
  Lock,
  Grid3X3,
} from 'lucide-react';

export default function RolesManagementPage() {
  const { role: currentUserRole } = useAuth();
  const isAdministrator = currentUserRole === 'ADMIN';

  const [roles, setRoles] = useState<Role[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Create Custom Role Modal
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [isSubmittingCreate, setIsSubmittingCreate] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Delete Role Modal
  const [targetDeleteRole, setTargetDeleteRole] = useState<Role | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const fetchRoles = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await roleService.getRoles();
      setRoles(data);
    } catch (err) {
      console.error('Failed to load roles list:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchRoles();
  }, [fetchRoles]);

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) {
      setCreateError('Role name is required.');
      return;
    }

    setCreateError(null);
    setIsSubmittingCreate(true);
    try {
      await roleService.createRole({
        name: newRoleName.trim().toUpperCase(),
        description: newRoleDesc.trim(),
      });
      setIsCreateModalOpen(false);
      setNewRoleName('');
      setNewRoleDesc('');
      fetchRoles();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to create role. Name may already exist.';
      setCreateError(msg);
    } finally {
      setIsSubmittingCreate(false);
    }
  };

  const handleDeleteRole = async () => {
    if (!targetDeleteRole) return;
    setDeleteError(null);
    setIsDeleting(true);
    try {
      const roleId = targetDeleteRole.id || (targetDeleteRole as unknown as { _id?: string })._id || '';
      await roleService.deleteRole(roleId);
      setTargetDeleteRole(null);
      fetchRoles();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Cannot delete role with assigned active users or system role.';
      setDeleteError(msg);
    } finally {
      setIsDeleting(false);
    }
  };

  const countActivePermissions = (permissions?: RolePermissions) => {
    if (!permissions) return 0;
    let count = 0;
    Object.values(permissions).forEach((mod) => {
      if (mod) {
        if (mod.read) count++;
        if (mod.create) count++;
        if (mod.update) count++;
        if (mod.delete) count++;
      }
    });
    return count;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dynamic Role Management"
        description="Define carrier-grade security profiles, assign user clusters and configure module capabilities"
        icon={<KeyRound className="w-4 h-4" />}
        actions={
          <>
            <Link
              href="/dashboard/permissions"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-default)] hover:border-[var(--border-strong)] shadow-sm transition-colors"
            >
              <Grid3X3 className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              <span>Open Permission Matrix</span>
            </Link>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setIsRefreshing(true);
                fetchRoles();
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

            {isAdministrator && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setIsCreateModalOpen(true);
                  setCreateError(null);
                }}
                leftIcon={<Plus className="w-3.5 h-3.5" />}
              >
                Create Role
              </Button>
            )}
          </>
        }
      />

      {isLoading ? (
        <LoadingState label="Loading enterprise security roles..." className="py-24" />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-8 lg:grid-cols-12 gap-5">
          {roles.map((r, index) => {
            const roleId = r.id || (r as unknown as { _id?: string })._id || '';
            const isSystemRole = r.isSystemRole || ['ADMIN', 'ENGINEER', 'VIEWER'].includes(r.name);
            const activePermCount = countActivePermissions(r.permissions);

            return (
              <Reveal key={roleId} delayMs={Math.min(index, 6) * 50} className="md:col-span-4 lg:col-span-4 flex">
                <Card
                  interactive
                  className="w-full p-5 flex flex-col justify-between"
                >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-soft-border)] flex items-center justify-center text-[var(--accent-primary)] shrink-0">
                        <KeyRound className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="type-card-title flex items-center gap-1.5">
                          <span>{r.name}</span>
                          {isSystemRole && (
                            <span title="System-Critical Role Protected from Deletion">
                              <Lock className="w-3.5 h-3.5 text-amber-500 inline" />
                            </span>
                          )}
                        </h3>
                      </div>
                    </div>

                    <span
                      className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded border ${
                        isSystemRole
                          ? 'bg-[var(--status-minor-bg)] text-[var(--status-minor-text)] border-[var(--status-minor-border)]'
                          : 'bg-[var(--accent-soft)] text-[var(--accent-primary)] border-[var(--accent-soft-border)]'
                      }`}
                    >
                      {isSystemRole ? 'SYSTEM ROLE' : 'CUSTOM ROLE'}
                    </span>
                  </div>

                  <p className="text-xs text-[var(--text-muted)] leading-relaxed mb-4 min-h-[36px]">
                    {r.description || 'Custom organizational profile for operational operators'}
                  </p>

                  <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] mb-4 text-xs">
                    <div className="flex items-center gap-2">
                      <Users className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                      <div>
                        <span className="text-[10px] text-[var(--text-muted)] block uppercase font-medium">
                          Assigned Users
                        </span>
                        <span className="font-bold text-[var(--text-primary)]">{r.assignedUserCount || 0}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                      <div>
                        <span className="text-[10px] text-[var(--text-muted)] block uppercase font-medium">
                          Privileges
                        </span>
                        <span className="font-bold text-[var(--accent-primary)]">
                          {r.name === 'ADMIN' ? 'Full (All)' : `${activePermCount} Grants`}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-[var(--border-default)] flex items-center justify-between text-xs">
                  <Link
                    href={`/dashboard/roles/${roleId}`}
                    className="inline-flex items-center gap-1.5 text-[var(--accent-primary)] hover:text-[var(--accent-hover)] font-semibold transition-colors"
                  >
                    <Edit className="w-3.5 h-3.5" />
                    <span>Configure Permissions</span>
                  </Link>

                  {!isSystemRole && isAdministrator && (
                    <button
                      onClick={() => {
                        setTargetDeleteRole(r);
                        setDeleteError(null);
                      }}
                      className="p-1.5 rounded hover:bg-[var(--status-critical-bg)] text-[var(--text-muted)] hover:text-[var(--status-critical-text)] transition-colors"
                      title="Delete Custom Role"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                </Card>
              </Reveal>
            );
          })}
        </div>
      )}

      {/* Create Custom Role Modal */}
      <Modal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        title="Create Custom Enterprise Role"
        maxWidth="md"
      >
        <form onSubmit={handleCreateRole} className="space-y-4 text-xs">
          {createError && <ErrorBanner message={createError} />}

          <div>
            <FieldLabel>Role Name * (e.g. NOC_SUPERVISOR)</FieldLabel>
            <Input
              type="text"
              required
              value={newRoleName}
              onChange={(e) => setNewRoleName(e.target.value.toUpperCase())}
              placeholder="TIER1_OPERATOR"
              className="py-2.5 uppercase font-mono"
            />
          </div>

          <div>
            <FieldLabel>Description</FieldLabel>
            <Textarea
              rows={3}
              value={newRoleDesc}
              onChange={(e) => setNewRoleDesc(e.target.value)}
              placeholder="Describe the operational responsibilities of this role..."
              className="py-2.5"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[var(--border-default)]">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setIsCreateModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="md" isLoading={isSubmittingCreate}>
              Create Role
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={!!targetDeleteRole}
        onClose={() => setTargetDeleteRole(null)}
        title="Delete Custom Role"
        maxWidth="md"
      >
        <div className="space-y-4">
          {deleteError && <ErrorBanner message={deleteError} />}

          <p className="text-xs text-[var(--text-primary)] leading-relaxed">
            Are you sure you want to delete custom role{' '}
            <span className="font-bold text-[var(--text-primary)]">{targetDeleteRole?.name}</span>?
            <br />
            <span className="text-[var(--text-muted)] mt-2 block">
              This action cannot be undone. System roles and roles with actively assigned users cannot be deleted.
            </span>
          </p>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[var(--border-default)]">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setTargetDeleteRole(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              isLoading={isDeleting}
              onClick={handleDeleteRole}
            >
              Confirm Delete
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
