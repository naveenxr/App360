const mongoose = require('mongoose');

const ALLOWED_COPILOT_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_COPILOT_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB max upload

const imageReferenceSchema = new mongoose.Schema(
  {
    imageId: {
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
      enum: ALLOWED_COPILOT_IMAGE_TYPES
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
      max: MAX_COPILOT_IMAGE_BYTES
    },
    url: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200
    }
  },
  { _id: false }
);

const assistantMessageSchema = new mongoose.Schema(
  {
    messageId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true
    },
    conversationId: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: true
    },
    text: {
      type: String,
      required: true,
      trim: true,
      maxlength: 8000
    },
    imageReference: {
      type: imageReferenceSchema,
      default: null
    },
    intent: {
      type: String,
      trim: true,
      default: null
    },
    outOfScope: {
      type: Boolean,
      default: false
    },
    noData: {
      type: Boolean,
      default: false
    },
    structured: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    model: {
      type: String,
      trim: true,
      default: null
    },
    cached: {
      type: Boolean,
      default: false
    }
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'assistant_messages',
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

assistantMessageSchema.index({ conversationId: 1, createdAt: 1 });
assistantMessageSchema.index({ userId: 1, conversationId: 1, createdAt: 1 });

const AssistantMessage =
  mongoose.models.AssistantMessage ||
  mongoose.model('AssistantMessage', assistantMessageSchema);

module.exports = AssistantMessage;
module.exports.ALLOWED_COPILOT_IMAGE_TYPES = ALLOWED_COPILOT_IMAGE_TYPES;
module.exports.MAX_COPILOT_IMAGE_BYTES = MAX_COPILOT_IMAGE_BYTES;
