'use client';

import React from 'react';
import Image from 'next/image';
import {
  Shield,
  Orbit,
  Activity,
  Cpu,
  Cloud,
  Radar,
  Compass,
  Radio,
  Layers,
  Zap,
  Globe,
  Sparkles,
} from 'lucide-react';
import {
  getDefaultAvatarId,
  getPresetAvatar,
  isCustomAvatarDataUrl,
  PresetAvatarMeta,
} from '../../constants/avatars';

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface UserAvatarProps {
  name?: string;
  email?: string;
  avatar?: string | null;
  size?: AvatarSize;
  showStatusDot?: boolean;
  isActive?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<AvatarSize, { wrap: string; px: number; icon: string; dot: string }> = {
  xs: { wrap: 'w-6 h-6 rounded-full', px: 24, icon: 'w-3 h-3', dot: 'w-1.5 h-1.5' },
  sm: { wrap: 'w-7 h-7 rounded-full', px: 28, icon: 'w-3.5 h-3.5', dot: 'w-2 h-2' },
  md: { wrap: 'w-9 h-9 rounded-xl', px: 36, icon: 'w-4 h-4', dot: 'w-2 h-2' },
  lg: { wrap: 'w-12 h-12 rounded-2xl', px: 48, icon: 'w-5 h-5', dot: 'w-2.5 h-2.5' },
  xl: { wrap: 'w-16 h-16 rounded-2xl', px: 64, icon: 'w-7 h-7', dot: 'w-3 h-3' },
};

const renderPresetIcon = (iconKey: PresetAvatarMeta['iconKey'], iconClass: string) => {
  switch (iconKey) {
    case 'orbit':
      return <Orbit className={iconClass} />;
    case 'activity':
      return <Activity className={iconClass} />;
    case 'cpu':
      return <Cpu className={iconClass} />;
    case 'cloud':
      return <Cloud className={iconClass} />;
    case 'radar':
      return <Radar className={iconClass} />;
    case 'compass':
      return <Compass className={iconClass} />;
    case 'radio':
      return <Radio className={iconClass} />;
    case 'layers':
      return <Layers className={iconClass} />;
    case 'zap':
      return <Zap className={iconClass} />;
    case 'globe':
      return <Globe className={iconClass} />;
    case 'sparkles':
      return <Sparkles className={iconClass} />;
    case 'shield':
    default:
      return <Shield className={iconClass} />;
  }
};

export const UserAvatar: React.FC<UserAvatarProps> = ({
  name,
  email,
  avatar,
  size = 'sm',
  showStatusDot = false,
  isActive = true,
  className = '',
}) => {
  const cfg = SIZE_CLASSES[size];
  const isCustom = isCustomAvatarDataUrl(avatar);
  const resolvedPreset =
    getPresetAvatar(avatar) || getPresetAvatar(getDefaultAvatarId(email || name || 'app360'));

  const initials = (name || email || 'U')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join('');

  return (
    <span className={`relative inline-flex shrink-0 ${className}`}>
      {isCustom && avatar ? (
        <span
          className={`${cfg.wrap} overflow-hidden border border-[var(--glass-border-hover)] shadow-xs bg-[var(--bg-subtle)] inline-flex items-center justify-center`}
          title={`${name || email || 'User'} Avatar`}
        >
          <Image
            src={avatar}
            alt={name ? `${name} avatar` : 'User avatar'}
            width={cfg.px}
            height={cfg.px}
            unoptimized
            className="w-full h-full object-cover"
          />
        </span>
      ) : (
        <span
          style={{
            background:
              resolvedPreset?.gradient || 'linear-gradient(135deg, #7C3AED 0%, #4F46E5 100%)',
          }}
          className={`${cfg.wrap} relative overflow-hidden border border-white/25 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] inline-flex items-center justify-center select-none`}
          title={`${name || email || 'User'} • ${resolvedPreset?.label || 'App360 Avatar'}`}
        >
          {resolvedPreset ? (
            renderPresetIcon(resolvedPreset.iconKey, `${cfg.icon} drop-shadow-xs`)
          ) : (
            <span className="font-bold text-[10px]">{initials}</span>
          )}
        </span>
      )}

      {showStatusDot && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 ${cfg.dot} rounded-full ring-2 ring-[var(--bg-surface)] ${
            isActive ? 'bg-emerald-500' : 'bg-red-500'
          }`}
        />
      )}
    </span>
  );
};

export default UserAvatar;
