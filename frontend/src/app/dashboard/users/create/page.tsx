'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import userService from '../../../../services/userService';
import roleService from '../../../../services/roleService';
import { Role } from '../../../../types/rbac';
import Card from '../../../../components/ui/Card';
import Button from '../../../../components/ui/Button';
import { FieldLabel, Input, Select } from '../../../../components/ui/FormControls';
import { ErrorBanner } from '../../../../components/ui/StatusStates';
import { UserPlus, ArrowLeft, ShieldCheck } from 'lucide-react';

export default function CreateUserPage() {
  const router = useRouter();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [roleId, setRoleId] = useState('');
  const [roles, setRoles] = useState<Role[]>([]);

  const [isLoadingRoles, setIsLoadingRoles] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchRoles = async () => {
      try {
        const data = await roleService.getRoles();
        setRoles(data);
        if (data.length > 0) {
          const defaultRole = data.find((r) => r.name === 'ENGINEER') || data[0];
          setRoleId(defaultRole.id || defaultRole._id || '');
        }
      } catch (err) {
        console.error('Failed to load roles list:', err);
        setError('Failed to fetch roles from server.');
      } finally {
        setIsLoadingRoles(false);
      }
    };

    fetchRoles();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !password || !roleId) {
      setError('Please provide all required fields.');
      return;
    }

    if (password.length < 6) {
      setError('Password must contain at least 6 characters.');
      return;
    }

    setError(null);
    setIsSubmitting(true);

    try {
      await userService.createUser({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password,
        roleId,
      });
      router.push('/dashboard/users');
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to provision new user. Check email uniqueness or input format.';
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <Link
          href="/dashboard/users"
          className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] font-medium transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to User Directory</span>
        </Link>
      </div>

      <Card padded>
        <div className="flex items-center gap-3 pb-4 mb-6 border-b border-[var(--border-default)]">
          <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-soft-border)] flex items-center justify-center text-[var(--accent-primary)] shrink-0">
            <UserPlus className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">Provision New User</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Create a new authenticated operator account and assign enterprise module permissions
            </p>
          </div>
        </div>

        {error && <ErrorBanner message={error} className="mb-6" />}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <FieldLabel>Full Name *</FieldLabel>
            <Input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Maya Lin"
              className="py-2.5"
            />
          </div>

          <div>
            <FieldLabel>Email Address *</FieldLabel>
            <Input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="operator@app360.internal"
              className="py-2.5 font-mono"
            />
          </div>

          <div>
            <FieldLabel>Initial Password * (min 6 characters)</FieldLabel>
            <Input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="py-2.5"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                Assigned RBAC Role *
              </label>
              <span className="text-[var(--text-muted)] text-[11px]">
                Enforces dynamic module access
              </span>
            </div>
            {isLoadingRoles ? (
              <div className="py-2 text-[var(--text-muted)]">Loading roles...</div>
            ) : (
              <Select
                value={roleId}
                onChange={(e) => setRoleId(e.target.value)}
                required
                className="py-2.5"
              >
                {roles.map((r) => (
                  <option key={r.id || r._id} value={r.id || r._id}>
                    {r.name} — {r.description || 'Custom Enterprise Role'}
                  </option>
                ))}
              </Select>
            )}
          </div>

          <div className="p-3.5 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-soft-border)] text-[var(--text-secondary)] text-[11px] flex items-start gap-2.5 mt-4">
            <ShieldCheck className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
            <p>
              Passphrases are salted with 12 bcrypt rounds and stored as non-reversible cryptographic hashes.
              Credentials will be validated upon console authentication.
            </p>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[var(--border-default)]">
            <Link
              href="/dashboard/users"
              className="px-4 py-2 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-canvas)] text-[var(--text-primary)] border border-[var(--border-default)] font-medium transition-colors"
            >
              Cancel
            </Link>
            <Button type="submit" variant="primary" size="md" isLoading={isSubmitting} disabled={isLoadingRoles}>
              Create User
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
