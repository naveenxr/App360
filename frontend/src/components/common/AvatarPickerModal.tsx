'use client';

import React, { useState, useEffect } from 'react';
import Modal from './Modal';
import UserAvatar from './UserAvatar';
import Button from '../ui/Button';
import {
  PRESET_AVATARS,
  cropImageToAvatarDataUrl,
  getDefaultAvatarId,
  getPresetAvatar,
  isCustomAvatarDataUrl,
} from '../../constants/avatars';
import { Check, RotateCcw, Upload, Sparkles } from 'lucide-react';

interface AvatarPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  userName?: string;
  userEmail?: string;
  userRole?: string | null;
  currentAvatar?: string | null;
  onSave: (avatar: string) => Promise<void>;
}

export const AvatarPickerModal: React.FC<AvatarPickerModalProps> = ({
  isOpen,
  onClose,
  userName,
  userEmail,
  userRole,
  currentAvatar,
  onSave,
}) => {
  const defaultPreset = getDefaultAvatarId(userEmail || userName);
  const [selectedAvatar, setSelectedAvatar] = useState<string>(currentAvatar || defaultPreset);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedAvatar(currentAvatar || getDefaultAvatarId(userEmail || userName));
      setError(null);
    }
  }, [isOpen, currentAvatar, userEmail, userName]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const dataUrl = await cropImageToAvatarDataUrl(file);
      setSelectedAvatar(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process image.');
    }
  };

  const handleSubmit = async () => {
    setError(null);
    setIsSaving(true);
    try {
      await onSave(selectedAvatar);
      onClose();
    } catch (err) {
      const e = err as { response?: { data?: { error?: { message?: string } } }; message?: string };
      setError(e?.response?.data?.error?.message || e?.message || 'Failed to save avatar.');
    } finally {
      setIsSaving(false);
    }
  };

  const activePresetMeta = getPresetAvatar(selectedAvatar);
  const isCustom = isCustomAvatarDataUrl(selectedAvatar);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Choose Your Profile Avatar" maxWidth="lg">
      <div className="space-y-5 text-xs">
        {/* Live Preview Header */}
        <div className="glass-subtle rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <UserAvatar
              name={userName}
              email={userEmail}
              avatar={selectedAvatar}
              size="xl"
              showStatusDot
            />
            <div>
              <p className="text-sm font-bold text-[var(--text-primary)]">
                {userName || 'App360 User'}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] font-mono">{userEmail}</p>
              <div className="flex items-center gap-2 mt-1.5">
                {userRole && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--accent-soft)] text-[var(--accent-soft-text)] border border-[var(--accent-soft-border)]">
                    {userRole}
                  </span>
                )}
                <span className="text-[10px] text-[var(--text-secondary)]">
                  Selected:{' '}
                  <strong>
                    {isCustom ? 'Custom Upload' : activePresetMeta?.label || 'Preset'}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--glass-bg)] hover:bg-[var(--bg-hover)] border border-[var(--glass-border)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer transition-colors">
              <Upload className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              <span>Upload Photo</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileUpload}
                className="sr-only"
              />
            </label>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSelectedAvatar(defaultPreset)}
              leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
            >
              Reset Default
            </Button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3 text-xs text-[var(--status-critical-text)]">
            {error}
          </div>
        )}

        {/* Preset Gallery Grid */}
        <div className="space-y-2.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            <span>App360 Operator &amp; Admin Avatars</span>
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {PRESET_AVATARS.map((preset) => {
              const selected = selectedAvatar === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setSelectedAvatar(preset.id)}
                  className={`relative rounded-xl p-3 border flex flex-col items-center gap-2 transition-all active:scale-[0.98] ${
                    selected
                      ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)] shadow-sm ring-2 ring-[var(--accent-primary)]/20'
                      : 'glass-subtle hover:border-[var(--glass-border-hover)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <UserAvatar avatar={preset.id} name={preset.label} size="md" />
                  <span className="text-[11px] font-semibold text-[var(--text-primary)] truncate w-full text-center">
                    {preset.label}
                  </span>
                  {selected && (
                    <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-[var(--accent-btn)] text-white flex items-center justify-center">
                      <Check className="w-2.5 h-2.5" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[var(--glass-border)]">
          <span className="text-[11px] text-[var(--text-muted)]">
            Updates across your header, sidebar, profile, and user directory.
          </span>
          <div className="flex items-center justify-end gap-2 shrink-0">
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              isLoading={isSaving}
              onClick={handleSubmit}
            >
              Save Avatar
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
};

export default AvatarPickerModal;
