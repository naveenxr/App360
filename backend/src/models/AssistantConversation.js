const mongoose = require('mongoose');

const assistantConversationSchema = new mongoose.Schema(
  {
    conversationId: {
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
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
      default: 'New App360 Chat'
    },
    lastMessagePreview: {
      type: String,
      trim: true,
      maxlength: 200,
      default: ''
    },
    messageCount: {
      type: Number,
      default: 0,
      min: 0
    }
  },
  {
    timestamps: true,
    collection: 'assistant_conversations',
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

assistantConversationSchema.index({ userId: 1, updatedAt: -1 });
assistantConversationSchema.index({ userId: 1, conversationId: 1 }, { unique: true });

const AssistantConversation =
  mongoose.models.AssistantConversation ||
  mongoose.model('AssistantConversation', assistantConversationSchema);

module.exports = AssistantConversation;
