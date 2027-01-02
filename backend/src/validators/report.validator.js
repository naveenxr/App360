const { z } = require('zod');
const {
  REPORT_TYPES,
  AFFECTED_MODULES,
  REPORT_PRIORITIES,
  REPORT_STATUSES,
  ALLOWED_ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENT_SIZE_BYTES
} = require('../models/Report');

const attachmentSchema = z.object({
  id: z.string().trim().min(1).max(80).optional(),
  fileName: z.string().trim().min(1).max(120),
  mimeType: z.enum(ALLOWED_ATTACHMENT_MIME_TYPES),
  sizeBytes: z.number().int().min(1).max(MAX_ATTACHMENT_SIZE_BYTES),
  dataUrl: z
    .string()
    .min(20)
    .max(2_200_000)
    .refine(
      (val) => /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(val),
      'Attachment must be a valid base64 PNG, JPEG, or WebP image.'
    )
});

const createReportSchema = z.object({
  reportType: z.enum(REPORT_TYPES),
  title: z
    .string({ required_error: 'Title is required' })
    .trim()
    .min(3, 'Title must be at least 3 characters')
    .max(160, 'Title cannot exceed 160 characters'),
  description: z
    .string({ required_error: 'Description is required' })
    .trim()
    .min(10, 'Please provide at least 10 characters describing the issue or suggestion')
    .max(4000, 'Description cannot exceed 4000 characters'),
  affectedModule: z.enum(AFFECTED_MODULES).default('Other'),
  priority: z.enum(REPORT_PRIORITIES).optional().default('MEDIUM'),
  sourceRoute: z.string().trim().max(200).optional(),
  sourceChannel: z.enum(['SETTINGS_UI', 'AI_COPILOT', 'API']).optional(),
  attachmentReferences: z.array(attachmentSchema).max(2).optional()
});

const updateReportStatusSchema = z.object({
  status: z.enum(REPORT_STATUSES),
  resolutionNotes: z.string().trim().max(4000).optional(),
  adminNotes: z.string().trim().max(4000).optional(),
  notes: z.string().trim().max(2000).optional()
});

const updateReportNotesSchema = z
  .object({
    adminNotes: z.string().trim().max(4000).optional(),
    resolutionNotes: z.string().trim().max(4000).optional()
  })
  .refine(
    (val) => val.adminNotes !== undefined || val.resolutionNotes !== undefined,
    'At least one of adminNotes or resolutionNotes must be provided.'
  );

module.exports = {
  createReportSchema,
  updateReportStatusSchema,
  updateReportNotesSchema
};
