const crypto = require('crypto');
const AssistantConversation = require('../models/AssistantConversation');
const AssistantMessage = require('../models/AssistantMessage');
const AssistantImageService = require('./AssistantImageService');

const escapeRegex = (str) => String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const deriveConversationTitle = (text, imageReference) => {
  const cleaned = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length >= 3) {
    return cleaned.length > 64 ? `${cleaned.slice(0, 61)}...` : cleaned;
  }
  if (imageReference?.fileName) {
    return `Image: ${imageReference.fileName}`.slice(0, 64);
  }
  return 'New App360 Chat';
};

class AssistantConversationService {
  async listConversations({ userId, search = '', limit = 30 }) {
    const safeLimit = Math.min(50, Math.max(1, Number(limit) || 30));
    const filter = { userId };

    const trimmedSearch = String(search || '').trim();
    if (trimmedSearch) {
      const regex = new RegExp(escapeRegex(trimmedSearch), 'i');
      const matchingMsgs = await AssistantMessage.find({
        userId,
        text: regex
      })
        .select('conversationId')
        .limit(100)
        .lean();
      const matchedIds = [...new Set(matchingMsgs.map((m) => m.conversationId))];

      filter.$or = [
        { title: regex },
        { lastMessagePreview: regex },
        ...(matchedIds.length > 0 ? [{ conversationId: { $in: matchedIds } }] : [])
      ];
    }

    const conversations = await AssistantConversation.find(filter)
      .sort({ updatedAt: -1 })
      .limit(safeLimit)
      .lean();

    return conversations.map((c) => ({
      conversationId: c.conversationId,
      title: c.title,
      lastMessagePreview: c.lastMessagePreview || '',
      messageCount: c.messageCount || 0,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt
    }));
  }

  async createConversation({ userId, title }) {
    const conversationId = `conv-${crypto.randomUUID()}`;
    const cleanTitle =
      String(title || '').trim().slice(0, 140) || 'New App360 Chat';

    const created = await AssistantConversation.create({
      conversationId,
      userId,
      title: cleanTitle,
      lastMessagePreview: '',
      messageCount: 0
    });

    return {
      conversationId: created.conversationId,
      title: created.title,
      lastMessagePreview: created.lastMessagePreview,
      messageCount: created.messageCount,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt
    };
  }

  async assertOwnedConversation({ userId, conversationId }) {
    const conv = await AssistantConversation.findOne({ conversationId, userId }).lean();
    if (!conv) {
      const err = new Error('Conversation not found.');
      err.statusCode = 404;
      err.code = 'CONVERSATION_NOT_FOUND';
      throw err;
    }
    return conv;
  }

  async getConversationWithMessages({ userId, conversationId }) {
    const conv = await this.assertOwnedConversation({ userId, conversationId });
    const messages = await AssistantMessage.find({ conversationId, userId })
      .sort({ createdAt: 1 })
      .lean();

    return {
      conversation: {
        conversationId: conv.conversationId,
        title: conv.title,
        lastMessagePreview: conv.lastMessagePreview || '',
        messageCount: conv.messageCount || messages.length,
        createdAt: conv.createdAt,
        updatedAt: conv.updatedAt
      },
      messages: messages.map((m) => ({
        id: m.messageId,
        messageId: m.messageId,
        conversationId: m.conversationId,
        role: m.role,
        content: m.text,
        text: m.text,
        imageReference: m.imageReference || null,
        intent: m.intent || undefined,
        outOfScope: Boolean(m.outOfScope),
        noData: Boolean(m.noData),
        structured: m.structured || null,
        model: m.model || null,
        cached: Boolean(m.cached),
        timestamp: m.createdAt
      }))
    };
  }

  async getRecentHistoryForPrompt({ userId, conversationId, limit = 6 }) {
    if (!conversationId) return [];
    const conv = await AssistantConversation.findOne({ conversationId, userId }).lean();
    if (!conv) return [];

    const recent = await AssistantMessage.find({ conversationId, userId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    return recent
      .reverse()
      .map((m) => ({
        role: m.role,
        content: String(m.text || '').slice(0, 600)
      }));
  }

  async renameConversation({ userId, conversationId, title }) {
    const cleanTitle = String(title || '').trim().slice(0, 140);
    if (!cleanTitle) {
      const err = new Error('Conversation title cannot be empty.');
      err.statusCode = 400;
      err.code = 'INVALID_TITLE';
      throw err;
    }

    const updated = await AssistantConversation.findOneAndUpdate(
      { conversationId, userId },
      { $set: { title: cleanTitle } },
      { new: true }
    ).lean();

    if (!updated) {
      const err = new Error('Conversation not found.');
      err.statusCode = 404;
      err.code = 'CONVERSATION_NOT_FOUND';
      throw err;
    }

    return {
      conversationId: updated.conversationId,
      title: updated.title,
      lastMessagePreview: updated.lastMessagePreview || '',
      messageCount: updated.messageCount || 0,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt
    };
  }

  async deleteConversation({ userId, conversationId }) {
    const existing = await AssistantConversation.findOneAndDelete({
      conversationId,
      userId
    }).lean();

    if (!existing) {
      const err = new Error('Conversation not found.');
      err.statusCode = 404;
      err.code = 'CONVERSATION_NOT_FOUND';
      throw err;
    }

    await AssistantMessage.deleteMany({ conversationId, userId });
    await AssistantImageService.deleteImagesForConversation({ userId, conversationId });

    return { deleted: true, conversationId };
  }

  async appendTurn({
    userId,
    conversationId = null,
    userText,
    imageReference = null,
    assistantResult
  }) {
    let conv;
    if (conversationId) {
      conv = await this.assertOwnedConversation({ userId, conversationId });
    } else {
      conv = await this.createConversation({
        userId,
        title: deriveConversationTitle(userText, imageReference)
      });
    }

    const userMessageId = `msg-${crypto.randomUUID()}`;
    const assistantMessageId = `msg-${crypto.randomUUID()}`;
    const now = new Date();

    const userDoc = await AssistantMessage.create({
      messageId: userMessageId,
      conversationId: conv.conversationId,
      userId,
      role: 'user',
      text: String(userText || '').trim().slice(0, 8000) || 'Uploaded App360 screenshot',
      imageReference: imageReference || null,
      createdAt: now
    });

    const assistantDoc = await AssistantMessage.create({
      messageId: assistantMessageId,
      conversationId: conv.conversationId,
      userId,
      role: 'assistant',
      text: String(assistantResult?.reply || '').slice(0, 8000),
      intent: assistantResult?.intent || null,
      outOfScope: Boolean(assistantResult?.outOfScope),
      noData: Boolean(assistantResult?.noData),
      structured: assistantResult?.structured || null,
      model: assistantResult?.model || null,
      cached: Boolean(assistantResult?.cached),
      createdAt: new Date(now.getTime() + 1)
    });

    if (imageReference?.imageId) {
      await AssistantImageService.attachConversationId({
        userId,
        imageId: imageReference.imageId,
        conversationId: conv.conversationId
      });
    }

    const nextTitle =
      conv.title === 'New App360 Chat' && (conv.messageCount || 0) === 0
        ? deriveConversationTitle(userText, imageReference)
        : conv.title;

    const preview = String(assistantResult?.reply || userText || '').replace(/\s+/g, ' ').trim().slice(0, 180);

    const updatedConv = await AssistantConversation.findOneAndUpdate(
      { conversationId: conv.conversationId, userId },
      {
        $set: {
          title: nextTitle,
          lastMessagePreview: preview
        },
        $inc: { messageCount: 2 }
      },
      { new: true }
    ).lean();

    return {
      conversationId: conv.conversationId,
      conversationTitle: updatedConv?.title || nextTitle,
      userMessageId: userDoc.messageId,
      assistantMessageId: assistantDoc.messageId
    };
  }
}

module.exports = new AssistantConversationService();
