const { z } = require('zod');

const REPORT_TYPES = [
  'DAILY_ALERT_SUMMARY',
  'CRITICAL_ALERT_REPORT',
  'SITE_WISE_ALERT_REPORT',
  'INCIDENT_SUMMARY_REPORT',
  'ALERT_TREND_SUMMARY',
  'DEVICE_WISE_ALERT_ANALYSIS'
];

const assistantContextSchema = z
  .object({
    pathname: z.string().max(200).optional(),
    siteId: z.string().trim().max(64).optional(),
    deviceId: z.string().trim().max(64).optional(),
    alarmId: z.string().trim().max(64).optional(),
    eventId: z.string().trim().max(64).optional()
  })
  .optional();

const assistantQuerySchema = z.object({
  message: z
    .string({ required_error: 'Message is required' })
    .trim()
    .min(2, 'Please enter at least 2 characters')
    .max(1000, 'Query cannot exceed 1000 characters'),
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
});

const assistantReportSchema = z.object({
  reportType: z.enum(REPORT_TYPES),
  siteId: z.string().trim().max(64).optional(),
  deviceId: z.string().trim().max(64).optional(),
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

module.exports = {
  REPORT_TYPES,
  assistantQuerySchema,
  assistantReportSchema,
  assistantActionDecisionSchema
};
