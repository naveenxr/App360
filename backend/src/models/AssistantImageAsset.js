const mongoose = require('mongoose');
const { ALLOWED_COPILOT_IMAGE_TYPES, MAX_COPILOT_IMAGE_BYTES } = require('./AssistantMessage');

const assistantImageAssetSchema = new mongoose.Schema(
  {
    imageId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    conversationId: {
      type: String,
      trim: true,
      default: null,
      index: true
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
    sha256: {
      type: String,
      required: true,
      trim: true
    },
    storageKey: {
      type: String,
      required: true,
      trim: true
    }
  },
  {
    timestamps: true,
    collection: 'assistant_image_assets'
  }
);

assistantImageAssetSchema.index({ userId: 1, imageId: 1 });

const AssistantImageAsset =
  mongoose.models.AssistantImageAsset ||
  mongoose.model('AssistantImageAsset', assistantImageAssetSchema);

module.exports = AssistantImageAsset;
