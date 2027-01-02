const { z } = require('zod');

const PRESET_AVATAR_IDS = [
  'noc-sentinel',
  'violet-orbit',
  'cyber-shield',
  'net-pulse',
  'cloud-node',
  'radar-core',
  'ops-pilot',
  'signal-wave',
  'matrix-hex',
  'quantum-link',
  'aurora-ring',
  'prism-star'
];

const MAX_AVATAR_BASE64_CHARS = 580000; // ~420 KB decoded image cap

const avatarSchema = z
  .string({ required_error: 'Avatar value is required' })
  .trim()
  .refine((val) => {
    if (val === '') return true;
    if (PRESET_AVATAR_IDS.includes(val)) return true;
    if (
      val.length <= MAX_AVATAR_BASE64_CHARS &&
      /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(val)
    ) {
      const base64Part = val.split(',')[1] || '';
      return Buffer.byteLength(base64Part, 'base64') <= 400 * 1024;
    }
    return false;
  }, 'Avatar must be a valid App360 preset ID or a PNG/JPEG/WebP image under 400 KB.');

const loginSchema = z.object({
  email: z.string().trim().email('A valid email address is required'),
  password: z.string().min(1, 'Password is required')
});

const createUserSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().email('A valid email address is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  roleId: z.string().trim().min(1, 'Role ID is required'),
  avatar: avatarSchema.optional()
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100).optional(),
  email: z.string().trim().email('A valid email address is required').optional(),
  roleId: z.string().trim().min(1, 'Role ID must be valid').optional(),
  avatar: avatarSchema.optional()
});

const updateProfileAvatarSchema = z.object({
  avatar: avatarSchema
});

const updateUserStatusSchema = z.object({
  isActive: z.boolean({ required_error: 'isActive status boolean is required' })
});

const actionsSchema = z.object({
  read: z.boolean().default(false),
  create: z.boolean().default(false),
  update: z.boolean().default(false),
  delete: z.boolean().default(false)
});

const updatePermissionsSchema = z.object({
  permissions: z.record(z.string(), actionsSchema)
});

const createRoleSchema = z.object({
  name: z.string().trim().min(2, 'Role name must be at least 2 characters').toUpperCase(),
  description: z.string().optional().default(''),
  permissions: z.record(z.string(), actionsSchema).optional()
});

module.exports = {
  PRESET_AVATAR_IDS,
  avatarSchema,
  loginSchema,
  createUserSchema,
  updateUserSchema,
  updateProfileAvatarSchema,
  updateUserStatusSchema,
  actionsSchema,
  updatePermissionsSchema,
  createRoleSchema
};
