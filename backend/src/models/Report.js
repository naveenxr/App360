const mongoose = require('mongoose');

const REPORT_TYPES = ['BUG', 'FEATURE_SUGGESTION'];

const AFFECTED_MODULES = [
  'Dashboard',
  'Network Topology',
  'Live Alarms',
  'Correlated Incidents',
  'Ingestion',
  'User Management',
  'RBAC',
  'AI Copilot',
  'Settings',
  'Other'
];

const REPORT_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

const REPORT_STATUSES = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'IN_PROGRESS',
  'RESOLVED',
  'REJECTED'
];

const ALLOWED_ATTACHMENT_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_ATTACHMENT_SIZE_BYTES = 1.5 * 1024 * 1024; // 1.5 MB per image

const attachmentReferenceSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      trim: true
    },
    fileName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120
    },
    mimeType: {
      type: String,
      required: true,
      enum: ALLOWED_ATTACHMENT_MIME_TYPES
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
      max: MAX_ATTACHMENT_SIZE_BYTES
    },
    dataUrl: {
      type: String,
      required: true
    }
  },
  { _id: false }
);

const statusHistoryEntrySchema = new mongoose.Schema(
  {
    previousStatus: {
      type: String,
      enum: [...REPORT_STATUSES, null],
      default: null
    },
    newStatus: {
      type: String,
      enum: REPORT_STATUSES,
      required: true
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    actorName: {
      type: String,
      required: true,
      trim: true
    },
    actorRole: {
      type: String,
      required: true,
      trim: true
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: ''
    },
    changedAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: false }
);

const reportCounterSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      required: true
    },
    seq: {
      type: Number,
      default: 0
    }
  },
  { collection: 'report_counters' }
);

const ReportCounter =
  mongoose.models.ReportCounter || mongoose.model('ReportCounter', reportCounterSchema);

const reportSchema = new mongoose.Schema(
  {
    reportId: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true
    },
    reporterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    reporterName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120
    },
    reporterEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: ''
    },
    reporterRole: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    reportType: {
      type: String,
      enum: REPORT_TYPES,
      required: true,
      index: true
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 160
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 4000
    },
    affectedModule: {
      type: String,
      enum: AFFECTED_MODULES,
      required: true,
      default: 'Other',
      index: true
    },
    priority: {
      type: String,
      enum: REPORT_PRIORITIES,
      default: 'MEDIUM',
      index: true
    },
    status: {
      type: String,
      enum: REPORT_STATUSES,
      default: 'SUBMITTED',
      index: true
    },
    sourceRoute: {
      type: String,
      trim: true,
      maxlength: 200,
      default: ''
    },
    sourceChannel: {
      type: String,
      enum: ['SETTINGS_UI', 'AI_COPILOT', 'API'],
      default: 'SETTINGS_UI'
    },
    attachmentReferences: {
      type: [attachmentReferenceSchema],
      default: [],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length <= 2,
        message: 'A maximum of 2 screenshot attachments are permitted per report.'
      }
    },
    adminNotes: {
      type: String,
      trim: true,
      maxlength: 4000,
      default: ''
    },
    resolutionNotes: {
      type: String,
      trim: true,
      maxlength: 4000,
      default: ''
    },
    statusHistory: {
      type: [statusHistoryEntrySchema],
      default: []
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, ret) => {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      }
    }
  }
);

reportSchema.index({ reporterId: 1, createdAt: -1 });
reportSchema.index({ status: 1, reportType: 1, createdAt: -1 });
reportSchema.index({ affectedModule: 1, priority: 1, createdAt: -1 });
reportSchema.index({ createdAt: -1 });

const Report = mongoose.models.Report || mongoose.model('Report', reportSchema);

module.exports = {
  Report,
  ReportCounter,
  REPORT_TYPES,
  AFFECTED_MODULES,
  REPORT_PRIORITIES,
  REPORT_STATUSES,
  ALLOWED_ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENT_SIZE_BYTES
};
