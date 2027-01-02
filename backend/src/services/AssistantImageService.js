const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const AssistantImageAsset = require('../models/AssistantImageAsset');
const {
  ALLOWED_COPILOT_IMAGE_TYPES,
  MAX_COPILOT_IMAGE_BYTES
} = require('../models/AssistantMessage');

const STORAGE_DIR = path.resolve(__dirname, '../../storage/assistant-images');

const MIME_EXT_MAP = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp'
};

const ensureStorageDir = () => {
  if (!fs.existsSync(STORAGE_DIR)) {
    fs.mkdirSync(STORAGE_DIR, { recursive: true });
  }
};

const sanitizeFileName = (rawName) => {
  const base = path.basename(String(rawName || 'screenshot.png')).replace(/[^\w.\- ]+/g, '_').trim();
  return (base || 'screenshot.png').slice(0, 120);
};

const verifyMagicBytes = (buffer, mimeType) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;

  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }

  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  if (mimeType === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }

  return false;
};

class AssistantImageService {
  /**
   * Validates, stores an uploaded image on server disk, and persists a lightweight
   * user-scoped metadata record (never storing large binaries inside MongoDB).
   */
  async storeUploadedImage({ userId, fileName, mimeType, dataUrl, conversationId = null }) {
    if (!userId) {
      const err = new Error('Authenticated user required for image upload.');
      err.statusCode = 401;
      err.code = 'UNAUTHORIZED';
      throw err;
    }

    if (!ALLOWED_COPILOT_IMAGE_TYPES.includes(mimeType)) {
      const err = new Error('Unsupported image format. Only PNG, JPG, JPEG, and WEBP images are allowed.');
      err.statusCode = 400;
      err.code = 'UNSUPPORTED_IMAGE_TYPE';
      throw err;
    }

    const match = String(dataUrl || '').match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\r\n]+)$/);
    if (!match || match[1] !== mimeType) {
      const err = new Error('Invalid image payload. Expected a valid base64 PNG, JPEG, or WEBP data URL.');
      err.statusCode = 400;
      err.code = 'INVALID_IMAGE_DATA';
      throw err;
    }

    const buffer = Buffer.from(match[2].replace(/[\r\n]/g, ''), 'base64');
    if (buffer.length === 0 || buffer.length > MAX_COPILOT_IMAGE_BYTES) {
      const err = new Error(
        `Image size (${Math.round(buffer.length / 1024)} KB) exceeds the 4 MB maximum limit.`
      );
      err.statusCode = 400;
      err.code = 'IMAGE_TOO_LARGE';
      throw err;
    }

    if (!verifyMagicBytes(buffer, mimeType)) {
      const err = new Error('Uploaded file content does not match its declared PNG/JPEG/WEBP image type.');
      err.statusCode = 400;
      err.code = 'INVALID_IMAGE_SIGNATURE';
      throw err;
    }

    ensureStorageDir();

    const imageId = `img-${crypto.randomUUID()}`;
    const ext = MIME_EXT_MAP[mimeType] || 'png';
    const storageKey = `${imageId}.${ext}`;
    const targetPath = path.resolve(STORAGE_DIR, storageKey);

    // Ensure path stays strictly inside STORAGE_DIR
    if (!targetPath.startsWith(STORAGE_DIR + path.sep) && targetPath !== STORAGE_DIR) {
      const err = new Error('Invalid image storage path.');
      err.statusCode = 400;
      err.code = 'INVALID_PATH';
      throw err;
    }

    await fs.promises.writeFile(targetPath, buffer);

    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const cleanName = sanitizeFileName(fileName);

    await AssistantImageAsset.create({
      imageId,
      userId,
      conversationId: conversationId || null,
      fileName: cleanName,
      mimeType,
      sizeBytes: buffer.length,
      sha256,
      storageKey
    });

    return {
      imageReference: {
        imageId,
        fileName: cleanName,
        mimeType,
        sizeBytes: buffer.length,
        url: `/assistant/images/${imageId}`
      },
      dataUrl: `data:${mimeType};base64,${buffer.toString('base64')}`
    };
  }

  /**
   * Retrieves an image asset strictly verified against authenticated user ownership.
   */
  async getOwnedImage({ userId, imageId }) {
    const asset = await AssistantImageAsset.findOne({ imageId, userId }).lean();
    if (!asset) {
      const err = new Error('Image asset not found or access denied.');
      err.statusCode = 404;
      err.code = 'NOT_FOUND';
      throw err;
    }

    const filePath = path.resolve(STORAGE_DIR, path.basename(asset.storageKey));
    if (!filePath.startsWith(STORAGE_DIR + path.sep) || !fs.existsSync(filePath)) {
      const err = new Error('Stored image file is no longer available on disk.');
      err.statusCode = 404;
      err.code = 'NOT_FOUND';
      throw err;
    }

    const buffer = await fs.promises.readFile(filePath);
    return {
      asset,
      buffer,
      dataUrl: `data:${asset.mimeType};base64,${buffer.toString('base64')}`
    };
  }

  async attachConversationId({ userId, imageId, conversationId }) {
    if (!imageId || !conversationId) return;
    await AssistantImageAsset.updateOne(
      { imageId, userId, conversationId: null },
      { $set: { conversationId } }
    );
  }

  async deleteImagesForConversation({ userId, conversationId }) {
    const assets = await AssistantImageAsset.find({ userId, conversationId }).lean();
    for (const asset of assets) {
      const filePath = path.resolve(STORAGE_DIR, path.basename(asset.storageKey));
      if (filePath.startsWith(STORAGE_DIR + path.sep) && fs.existsSync(filePath)) {
        try {
          await fs.promises.unlink(filePath);
        } catch {
          // ignore cleanup failure
        }
      }
    }
    await AssistantImageAsset.deleteMany({ userId, conversationId });
  }
}

module.exports = new AssistantImageService();
