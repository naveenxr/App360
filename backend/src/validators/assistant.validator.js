const { z } = require('zod');
const {
  ALLOWED_COPILOT_IMAGE_TYPES,
  MAX_COPILOT_IMAGE_BYTES
} = require('../models/AssistantMessage');

const REPORT_TYPES = [
  'DAILY_ALERT_SUMMARY',
  'CRITICAL_ALERT_REPORT',
  'SITE_WISE_ALERT_REPORT',
  'INCIDENT_SUMMARY_REPORT',
  'ALERT_TREND_SUMMARY',
  'DEVICE_WISE_ALERT_ANALYSIS'
];

const assistantMetricContextSchema = z
  .object({
    cardId: z.string().trim().min(1).max(64),
    metricName: z.string().trim().min(1).max(120),
    displayValue: z.union([z.string().max(120), z.number()]).optional(),
    subtitle: z.string().trim().max(200).optional(),
    timeRange: z.string().trim().max(120).optional()
  })
  .optional();

const assistantContextSchema = z
  .object({
    pathname: z.string().max(200).optional(),
    siteId: z.string().trim().max(64).optional(),
    deviceId: z.string().trim().max(64).optional(),
    alarmId: z.string().trim().max(64).optional(),
    eventId: z.string().trim().max(64).optional(),
    metricContext: assistantMetricContextSchema
  })
  .optional();

const assistantImagePayloadSchema = z.object({
  fileName: z.string().trim().min(1).max(120),
  mimeType: z.enum(ALLOWED_COPILOT_IMAGE_TYPES),
  sizeBytes: z.number().int().min(1).max(MAX_COPILOT_IMAGE_BYTES).optional(),
  dataUrl: z
    .string()
    .min(24)
    .max(5_800_000)
    .refine(
      (val) => /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=\r\n]+$/.test(val),
      'Image must be a valid base64 PNG, JPG, JPEG, or WEBP data URL.'
    )
});

const assistantQuerySchema = z
  .object({
    message: z
      .string()
      .trim()
      .max(1000, 'Query cannot exceed 1000 characters')
      .optional()
      .default(''),
    conversationId: z.string().trim().min(6).max(80).optional(),
    imageId: z.string().trim().min(6).max(80).optional(),
    imageAttachment: assistantImagePayloadSchema.optional(),
    context: assistantContextSchema,
    history: z
      .array(
        z.object({
          role: z.enum(['user', 'assistant']),
          content: z.string().max(1000)
        })
      )
      .max(10)
      .optional()
  })
  .refine(
    (val) => Boolean(val.imageId || val.imageAttachment || (val.message && val.message.length >= 2)),
    {
      message: 'Please enter at least 2 characters or upload an image.',
      path: ['message']
    }
  );

const assistantReportSchema = z.object({
  reportType: z.enum(REPORT_TYPES),
  siteId: z.string().trim().max(64).optional(),
  deviceId: z.string().trim().max(64).optional(),
  conversationId: z.string().trim().min(6).max(80).optional(),
  context: assistantContextSchema
});

const assistantActionDecisionSchema = z.object({
  proposalId: z.string().trim().min(3).max(100),
  decision: z.enum(['APPROVE', 'REJECT']),
  actionType: z.enum(['ACKNOWLEDGE_EVENT', 'RESOLVE_EVENT', 'REOPEN_EVENT']),
  targetId: z.string().trim().min(12).max(64),
  targetLabel: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(500).optional()
});

const uploadImageSchema = assistantImagePayloadSchema.extend({
  conversationId: z.string().trim().min(6).max(80).optional()
});

const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(140).optional()
});

const renameConversationSchema = z.object({
  title: z
    .string({ required_error: 'Title is required' })
    .trim()
    .min(1, 'Conversation title cannot be empty')
    .max(140, 'Conversation title cannot exceed 140 characters')
});

module.exports = {
  REPORT_TYPES,
  assistantQuerySchema,
  assistantReportSchema,
  assistantActionDecisionSchema,
  uploadImageSchema,
  createConversationSchema,
  renameConversationSchema
};
