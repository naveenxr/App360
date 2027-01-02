'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import userService from '../../../../services/userService';
import roleService from '../../../../services/roleService';
import { ManagedUser, Role } from '../../../../types/rbac';
import { useAuth } from '../../../../context/AuthContext';
import UserAvatar from '../../../../components/common/UserAvatar';
import AvatarPickerModal from '../../../../components/common/AvatarPickerModal';
import Card from '../../../../components/ui/Card';
import Button from '../../../../components/ui/Button';
import { FieldLabel, Input, Select } from '../../../../components/ui/FormControls';
import { LoadingState, ErrorBanner } from '../../../../components/ui/StatusStates';
import { ArrowLeft, CheckCircle2, Power, PowerOff, Camera } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default function EditUserPage() {
  const params = useParams();
  const id = (params?.id as string) || '';
  const { role: currentUserRole } = useAuth();
  const isAdministrator = currentUserRole === 'ADMIN';

  const [user, setUser] = useState<ManagedUser | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [roleId, setRoleId] = useState('');
  const [avatar, setAvatar] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showAvatarModal, setShowAvatarModal] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isTogglingStatus, setIsTogglingStatus] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    const loadData = async () => {
      try {
        const [userData, rolesList] = await Promise.all([
          userService.getUserById(id),
          roleService.getRoles(),
        ]);
        setUser(userData);
        setRoles(rolesList);

        setName(userData.name);
        setEmail(userData.email);
        setAvatar(userData.avatar || '');

        const currentRoleId =
          typeof userData.roleId === 'object' && userData.roleId !== null
            ? (userData.roleId as Role).id || (userData.roleId as Role)._id
            : String(userData.roleId || '');
        setRoleId(currentRoleId || '');
      } catch (err: unknown) {
        console.error('Failed to load user profile:', err);
        setError('Failed to fetch user record from database.');
      } finally {
        setIsLoading(false);
      }
    };

    loadData();
  }, [id]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !roleId) {
      setError('Please provide all mandatory fields.');
      return;
    }

    if (newPassword && newPassword.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    setError(null);
    setSuccessMsg(null);
    setIsSaving(true);

    try {
      const payload: {
        name: string;
        email: string;
        roleId: string;
        password?: string;
        avatar?: string;
      } = {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        roleId,
        avatar,
      };
      if (newPassword) {
        payload.password = newPassword;
      }

      const updated = await userService.updateUser(id, payload);
      setUser(updated);
      setNewPassword('');
      setSuccessMsg('User profile updated successfully.');
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to update user profile. Check administrative restrictions.';
      setError(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!user) return;
    setError(null);
    setSuccessMsg(null);
    setIsTogglingStatus(true);
    try {
      const newStatus = !user.isActive;
      const updated = await userService.updateUserStatus(id, newStatus);
      setUser(updated);
      setSuccessMsg(`User account successfully ${newStatus ? 'reactivated' : 'deactivated'}.`);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Cannot alter status of this administrator.';
      setError(msg);
    } finally {
      setIsTogglingStatus(false);
    }
  };

  if (isLoading) {
    return <LoadingState label="Loading user record..." className="py-24" />;
  }

  if (!user) {
    return (
      <Card padded className="max-w-2xl mx-auto text-center space-y-4">
        <p className="text-sm font-medium text-[var(--text-primary)]">User record not found.</p>
        <Link
          href="/dashboard/users"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent-btn)] hover:bg-[var(--accent-btn-hover)] text-white text-xs font-semibold shadow-sm transition-all"
        >
          Return to User Directory
        </Link>
      </Card>
    );
  }

  const isUserActive = user.isActive !== false;

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <Link
          href="/dashboard/users"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to User Directory</span>
        </Link>
      </div>

      <Card padded className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[var(--border-default)]">
          <div className="flex items-center gap-3 min-w-0">
            <UserAvatar
              name={user.name}
              email={user.email}
              avatar={avatar}
              size="lg"
              showStatusDot
              isActive={isUserActive}
            />
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[var(--text-primary)] flex flex-wrap items-center gap-2">
                <span>{user.name}</span>
                <span className="font-mono text-xs text-[var(--text-muted)] font-normal truncate">
                  ({user.email})
                </span>
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Manage profile details, assign RBAC roles and control account lifecycle
              </p>
              {isAdministrator && (
                <div className="mt-1.5">
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => setShowAvatarModal(true)}
                    leftIcon={<Camera className="w-3 h-3 text-[var(--accent-primary)]" />}
                  >
                    Change Avatar
                  </Button>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold border ${
                isUserActive
                  ? 'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-[var(--status-success-border)]'
                  : 'bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border-[var(--status-critical-border)]'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${isUserActive ? 'bg-emerald-500' : 'bg-red-500'}`} />
              <span>{isUserActive ? 'ACTIVE ACCOUNT' : 'DEACTIVATED'}</span>
            </span>
          </div>
        </div>

        {error && <ErrorBanner message={error} />}

        {successMsg && (
          <div className="p-3.5 rounded-xl bg-[var(--status-success-bg)] border border-[var(--status-success-border)] text-[var(--status-success-text)] text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div>
            <FieldLabel>Full Name *</FieldLabel>
            <Input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="py-2.5"
            />
          </div>

          <div>
            <FieldLabel>Work Email Address *</FieldLabel>
            <Input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="py-2.5 font-mono"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                Assigned RBAC Role *
              </label>
              <span className="text-[var(--text-muted)] text-[11px]">Enforces dynamic module access</span>
            </div>
            <Select
              value={roleId}
              onChange={(e) => setRoleId(e.target.value)}
              required
              className="py-2.5"
            >
              {roles.map((r) => (
                <option key={r.id || r._id} value={r.id || r._id}>
                  {r.name} — {r.description || 'System Role'}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <FieldLabel>Reset Password (leave blank to keep current password)</FieldLabel>
            <Input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="••••••••••••"
              className="py-2.5"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-6 border-t border-[var(--border-default)]">
            {isAdministrator && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                isLoading={isTogglingStatus}
                onClick={handleToggleStatus}
                leftIcon={
                  isUserActive ? (
                    <PowerOff className="w-3.5 h-3.5 text-red-500" />
                  ) : (
                    <Power className="w-3.5 h-3.5 text-emerald-500" />
                  )
                }
                className={
                  isUserActive
                    ? 'hover:bg-[var(--status-critical-bg)] hover:text-[var(--status-critical-text)] hover:border-[var(--status-critical-border)]'
                    : 'hover:bg-[var(--status-success-bg)] hover:text-[var(--status-success-text)] hover:border-[var(--status-success-border)]'
                }
              >
                {isUserActive ? 'Deactivate Account' : 'Reactivate Account'}
              </Button>
            )}

            <div className="flex items-center gap-3">
              <Link
                href="/dashboard/users"
                className="px-4 py-2 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-canvas)] text-[var(--text-primary)] font-medium border border-[var(--border-default)] transition-colors"
              >
                Cancel
              </Link>
              <Button type="submit" variant="primary" size="md" isLoading={isSaving}>
                Save Changes
              </Button>
            </div>
          </div>
        </form>
      </Card>

      <AvatarPickerModal
        isOpen={showAvatarModal}
        onClose={() => setShowAvatarModal(false)}
        userName={user.name}
        userEmail={user.email}
        userRole={typeof user.roleId === 'object' ? user.roleId.name : undefined}
        currentAvatar={avatar}
        onSave={async (nextAvatar) => {
          const updated = await userService.updateUser(id, { avatar: nextAvatar });
          setUser(updated);
          setAvatar(updated.avatar || nextAvatar);
          setSuccessMsg('User profile avatar updated successfully.');
        }}
      />
    </div>
  );
}
