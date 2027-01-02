export type PresetAvatarId =
  | 'noc-sentinel'
  | 'violet-orbit'
  | 'cyber-shield'
  | 'net-pulse'
  | 'cloud-node'
  | 'radar-core'
  | 'ops-pilot'
  | 'signal-wave'
  | 'matrix-hex'
  | 'quantum-link'
  | 'aurora-ring'
  | 'prism-star';

export interface PresetAvatarMeta {
  id: PresetAvatarId;
  label: string;
  gradient: string;
  iconKey:
    | 'shield'
    | 'orbit'
    | 'activity'
    | 'cpu'
    | 'cloud'
    | 'radar'
    | 'compass'
    | 'radio'
    | 'layers'
    | 'zap'
    | 'globe'
    | 'sparkles';
}

export const PRESET_AVATARS: PresetAvatarMeta[] = [
  {
    id: 'noc-sentinel',
    label: 'NOC Sentinel',
    gradient: 'linear-gradient(135deg, #7C3AED 0%, #4F46E5 100%)',
    iconKey: 'shield',
  },
  {
    id: 'violet-orbit',
    label: 'Violet Orbit',
    gradient: 'linear-gradient(135deg, #8B5CF6 0%, #EC4899 100%)',
    iconKey: 'orbit',
  },
  {
    id: 'cyber-shield',
    label: 'Cyber Defense',
    gradient: 'linear-gradient(135deg, #4338CA 0%, #0EA5E9 100%)',
    iconKey: 'cpu',
  },
  {
    id: 'net-pulse',
    label: 'Telemetry Pulse',
    gradient: 'linear-gradient(135deg, #6D28D9 0%, #10B981 100%)',
    iconKey: 'activity',
  },
  {
    id: 'cloud-node',
    label: 'Cloud Relay',
    gradient: 'linear-gradient(135deg, #0284C7 0%, #6366F1 100%)',
    iconKey: 'cloud',
  },
  {
    id: 'radar-core',
    label: 'Core Radar',
    gradient: 'linear-gradient(135deg, #0F766E 0%, #3B82F6 100%)',
    iconKey: 'radar',
  },
  {
    id: 'ops-pilot',
    label: 'Ops Pilot',
    gradient: 'linear-gradient(135deg, #7E22CE 0%, #F59E0B 100%)',
    iconKey: 'compass',
  },
  {
    id: 'signal-wave',
    label: 'Carrier Wave',
    gradient: 'linear-gradient(135deg, #2563EB 0%, #7C3AED 100%)',
    iconKey: 'radio',
  },
  {
    id: 'matrix-hex',
    label: 'Mesh Fabric',
    gradient: 'linear-gradient(135deg, #059669 0%, #0284C7 100%)',
    iconKey: 'layers',
  },
  {
    id: 'quantum-link',
    label: 'Quantum Link',
    gradient: 'linear-gradient(135deg, #9333EA 0%, #38BDF8 100%)',
    iconKey: 'zap',
  },
  {
    id: 'aurora-ring',
    label: 'Geo Topology',
    gradient: 'linear-gradient(135deg, #D97706 0%, #DB2777 100%)',
    iconKey: 'globe',
  },
  {
    id: 'prism-star',
    label: 'AIOps Copilot',
    gradient: 'linear-gradient(135deg, #5B21B6 0%, #A855F7 100%)',
    iconKey: 'sparkles',
  },
];

const PRESET_MAP = new Map<string, PresetAvatarMeta>(
  PRESET_AVATARS.map((item) => [item.id, item])
);

export function isCustomAvatarDataUrl(val?: string | null): boolean {
  return typeof val === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(val);
}

export function getPresetAvatar(id?: string | null): PresetAvatarMeta | null {
  if (!id) return null;
  return PRESET_MAP.get(id) || null;
}

/**
 * Generates a consistent preset avatar ID from a user's email or name
 * so every account displays a tailored avatar immediately.
 */
export function getDefaultAvatarId(seed?: string | null): PresetAvatarId {
  const input = String(seed || 'app360-user').toLowerCase();
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return PRESET_AVATARS[hash % PRESET_AVATARS.length].id;
}

/**
 * Center-crops and scales a PNG/JPEG/WEBP file cleanly into a 256x256 square Data URL
 * keeping storage fast and secure (< 350 KB).
 */
export async function cropImageToAvatarDataUrl(file: File): Promise<string> {
  const allowed = ['image/png', 'image/jpeg', 'image/webp'];
  if (!allowed.includes(file.type)) {
    throw new Error('Please upload a PNG, JPEG, or WebP image.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Image file must be smaller than 5 MB before compression.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read uploaded image.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new window.Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Invalid image file.'));
    image.src = rawDataUrl;
  });

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize canvas for avatar processing.');
  }

  const minSide = Math.min(img.width, img.height);
  const sx = (img.width - minSide) / 2;
  const sy = (img.height - minSide) / 2;
  ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

  let output = canvas.toDataURL('image/webp', 0.85);
  if (!output.startsWith('data:image/webp')) {
    output = canvas.toDataURL('image/png');
  }
  return output;
}
