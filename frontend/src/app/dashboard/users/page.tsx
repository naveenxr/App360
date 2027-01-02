'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import userService from '../../../services/userService';
import roleService from '../../../services/roleService';
import { ManagedUser, Role } from '../../../types/rbac';
import { useAuth } from '../../../context/AuthContext';
import Modal from '../../../components/common/Modal';
import UserAvatar from '../../../components/common/UserAvatar';
import PageHeader from '../../../components/ui/PageHeader';
import Button from '../../../components/ui/Button';
import Card from '../../../components/ui/Card';
import Reveal from '../../../components/ui/Reveal';
import { Input, Select } from '../../../components/ui/FormControls';
import { DataTableContainer, PaginationFooter } from '../../../components/ui/DataTable';
import { LoadingState, ErrorBanner } from '../../../components/ui/StatusStates';
import {
  Users,
  UserPlus,
  Search,
  RefreshCw,
  Edit,
  Power,
  PowerOff,
  ShieldCheck,
} from 'lucide-react';

export default function UsersManagementPage() {
  const { role: currentUserRole } = useAuth();
  const isAdministrator = currentUserRole === 'ADMIN';

  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [limit] = useState(10);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedRoleId, setSelectedRoleId] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<string>('');

  // Status toggle confirmation modal
  const [targetUser, setTargetUser] = useState<ManagedUser | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [statusActionError, setStatusActionError] = useState<string | null>(null);

  const fetchUsers = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await userService.getUsers({
        page,
        limit,
        search: searchTerm || undefined,
        roleId: selectedRoleId || undefined,
        isActive: selectedStatus !== '' ? selectedStatus === 'true' : undefined,
      });
      setUsers(data.users);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch (err) {
      console.error('Failed to load user roster:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [page, limit, searchTerm, selectedRoleId, selectedStatus]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  useEffect(() => {
    const loadRoles = async () => {
      try {
        const roleList = await roleService.getRoles();
        setRoles(roleList);
      } catch (err) {
        console.error('Failed to load roles list:', err);
      }
    };
    loadRoles();
  }, []);

  const handleToggleStatus = async () => {
    if (!targetUser) return;
    setIsUpdatingStatus(true);
    setStatusActionError(null);
    try {
      const userId = targetUser.id || (targetUser as unknown as { _id?: string })._id || '';
      await userService.updateUserStatus(userId, !targetUser.isActive);
      setTargetUser(null);
      fetchUsers();
    } catch (err: unknown) {
      const errorMsg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Operation failed. Cannot alter administrative status.';
      setStatusActionError(errorMsg);
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const getRoleName = (user: ManagedUser) => {
    if (typeof user.roleId === 'object' && user.roleId !== null) {
      return (user.roleId as Role).name;
    }
    if (typeof user.role === 'object' && user.role !== null) {
      return (user.role as Role).name;
    }
    return String(user.roleId || user.role || 'USER');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="User Account Directory"
        description="Enterprise RBAC user administration, credential management and role assignment"
        icon={<Users className="w-4 h-4" />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setIsRefreshing(true);
                fetchUsers();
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
              <Link
                href="/dashboard/users/create"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent-btn)] hover:bg-[var(--accent-btn-hover)] text-white shadow-sm transition-all"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Create User</span>
              </Link>
            )}
          </>
        }
      />

      {/* Filter Toolbar */}
      <Reveal delayMs={40}>
        <Card className="p-4 grid grid-cols-1 md:grid-cols-8 lg:grid-cols-12 items-center gap-3 text-[13px]">
          <div className="relative md:col-span-4 lg:col-span-6 w-full">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              type="text"
              placeholder="Search by name or email address..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>

          <Select
            value={selectedRoleId}
            onChange={(e) => {
              setSelectedRoleId(e.target.value);
              setPage(1);
            }}
            className="md:col-span-2 lg:col-span-3 w-full"
          >
            <option value="">All Roles</option>
            {roles.map((r) => (
              <option key={r.id || r._id} value={r.id || r._id}>
                {r.name}
              </option>
            ))}
          </Select>

          <Select
            value={selectedStatus}
            onChange={(e) => {
              setSelectedStatus(e.target.value);
              setPage(1);
            }}
            className="md:col-span-2 lg:col-span-3 w-full"
          >
            <option value="">All Statuses</option>
            <option value="true">Active Only</option>
            <option value="false">Deactivated Only</option>
          </Select>
        </Card>
      </Reveal>

      {/* Users Table */}
      <Reveal delayMs={90}>
        <DataTableContainer>
          {isLoading ? (
            <LoadingState label="Loading enterprise user roster..." />
          ) : users.length === 0 ? (
            <div className="py-16 text-center text-[var(--text-muted)] text-xs">
              No users match the specified criteria.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-muted)] font-semibold uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">Assigned Role</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Provisioned</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)] text-[var(--text-primary)]">
                  {users.map((u) => {
                    const roleName = getRoleName(u);
                    const isUserActive = u.isActive !== false;
                    const userId = u.id || (u as unknown as { _id?: string })._id || '';

                    return (
                      <tr key={userId} className="hover:bg-[var(--bg-hover)] transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <UserAvatar
                            name={u.name}
                            email={u.email}
                            avatar={u.avatar}
                            size="md"
                            showStatusDot
                            isActive={isUserActive}
                          />
                          <div>
                            <p className="font-semibold text-[var(--text-primary)]">{u.name}</p>
                            <p className="text-[10px] text-[var(--text-muted)] font-mono">
                              ID: {userId.slice(-6)}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-[var(--text-secondary)]">{u.email}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-semibold border ${
                            roleName === 'ADMIN'
                              ? 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/25'
                              : roleName === 'ENGINEER'
                              ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] border-[var(--accent-soft-border)]'
                              : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-default)]'
                          }`}
                        >
                          <ShieldCheck className="w-3 h-3" />
                          <span>{roleName}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                            isUserActive
                              ? 'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-[var(--status-success-border)]'
                              : 'bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border-[var(--status-critical-border)]'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isUserActive ? 'bg-emerald-500' : 'bg-red-500'
                            }`}
                          />
                          <span>{isUserActive ? 'ACTIVE' : 'DEACTIVATED'}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[var(--text-muted)] text-[11px]">
                        {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : 'N/A'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {isAdministrator && (
                            <>
                              <Link
                                href={`/dashboard/users/${userId}`}
                                title="Edit User Details"
                                className="p-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft)] text-[var(--accent-primary)] border border-[var(--border-default)] hover:border-[var(--accent-soft-border)] transition-colors"
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </Link>

                              <button
                                onClick={() => {
                                  setTargetUser(u);
                                  setStatusActionError(null);
                                }}
                                title={isUserActive ? 'Deactivate User' : 'Activate User'}
                                className={`p-1.5 rounded-lg border transition-colors ${
                                  isUserActive
                                    ? 'bg-[var(--bg-subtle)] hover:bg-[var(--status-critical-bg)] text-[var(--text-muted)] hover:text-[var(--status-critical-text)] border-[var(--border-default)] hover:border-[var(--status-critical-border)]'
                                    : 'bg-[var(--bg-subtle)] hover:bg-[var(--status-success-bg)] text-[var(--text-muted)] hover:text-[var(--status-success-text)] border-[var(--border-default)] hover:border-[var(--status-success-border)]'
                                }`}
                              >
                                {isUserActive ? (
                                  <PowerOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Power className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <PaginationFooter
          page={page}
          totalPages={totalPages}
          total={total}
          itemLabel="provisioned users"
          onPageChange={(nextPage) => setPage(nextPage)}
        />
        </DataTableContainer>
      </Reveal>

      {/* Confirmation Modal for Account Status Toggle */}
      <Modal
        isOpen={!!targetUser}
        onClose={() => setTargetUser(null)}
        title={targetUser?.isActive !== false ? 'Deactivate User Account' : 'Reactivate User Account'}
        maxWidth="md"
      >
        <div className="space-y-4">
          {statusActionError && <ErrorBanner message={statusActionError} />}

          <p className="text-xs text-[var(--text-primary)] leading-relaxed">
            {targetUser?.isActive !== false ? (
              <>
                Are you sure you want to deactivate{' '}
                <span className="font-bold text-[var(--text-primary)]">{targetUser?.name}</span> (
                <span className="font-mono text-[var(--accent-primary)]">{targetUser?.email}</span>)?
                <br />
                <span className="text-[var(--text-muted)] mt-2 block">
                  The user will be immediately rejected from authentication and all active sessions will be invalidated.
                </span>
              </>
            ) : (
              <>
                Are you sure you want to reactivate{' '}
                <span className="font-bold text-[var(--text-primary)]">{targetUser?.name}</span>?
                <br />
                <span className="text-[var(--text-muted)] mt-2 block">
                  The user will regain console access based on their assigned role permissions.
                </span>
              </>
            )}
          </p>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[var(--border-default)]">
            <Button type="button" variant="secondary" size="sm" onClick={() => setTargetUser(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant={targetUser?.isActive !== false ? 'danger' : 'success'}
              size="sm"
              isLoading={isUpdatingStatus}
              onClick={handleToggleStatus}
            >
              Confirm {targetUser?.isActive !== false ? 'Deactivation' : 'Reactivation'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
