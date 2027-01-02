const mongoose = require('mongoose');
const UserRepository = require('../repositories/UserRepository');
const AuditLogService = require('./AuditLogService');
const { signToken } = require('../utils/jwt');

const ensureDatabaseReady = () => {
  if (mongoose.connection.readyState !== 1) {
    const error = new Error(
      'Database connection is unavailable. Please retry in a few seconds.'
    );
    error.statusCode = 503;
    error.code = 'DATABASE_UNAVAILABLE';
    throw error;
  }
};

class AuthService {
  /**
   * Authenticate user credentials and issue JWT
   * @param {string} email 
   * @param {string} password 
   * @returns {Promise<Object>} Authentication result
   */
  async login(email, password) {
    ensureDatabaseReady();
    const user = await UserRepository.findByEmailWithPassword(email);

    if (!user) {
      const error = new Error('Invalid email or password');
      error.statusCode = 401;
      error.code = 'INVALID_CREDENTIALS';
      throw error;
    }

    if (!user.isActive) {
      const error = new Error('Account has been deactivated. Please contact an administrator.');
      error.statusCode = 403;
      error.code = 'ACCOUNT_DEACTIVATED';
      throw error;
    }

    const isPasswordValid = await user.comparePassword(password);
    if (!isPasswordValid) {
      const error = new Error('Invalid email or password');
      error.statusCode = 401;
      error.code = 'INVALID_CREDENTIALS';
      throw error;
    }

    // Generate JWT
    const token = signToken({
      id: user._id.toString(),
      email: user.email
    });

    const userObj = user.toJSON();

    return {
      token,
      user: {
        id: userObj.id,
        name: userObj.name,
        email: userObj.email,
        avatar: userObj.avatar || '',
        isActive: userObj.isActive,
        role: user.roleId
      }
    };
  }

  /**
   * Updates the authenticated user's own avatar (preset ID or validated image Data URL).
   * Strictly scoped to req.user._id so users/admins cannot mutate someone else's avatar via profile endpoint.
   */
  async updateOwnAvatar(userId, avatar, req = null) {
    ensureDatabaseReady();
    const existing = await UserRepository.findById(userId);
    if (!existing) {
      const error = new Error('User not found');
      error.statusCode = 404;
      error.code = 'NOT_FOUND';
      throw error;
    }

    const prevSummary = existing.avatar
      ? existing.avatar.startsWith('data:image/')
        ? '[custom image]'
        : existing.avatar
      : '[default]';

    const cleanAvatar = String(avatar || '').trim();
    await UserRepository.update(userId, { avatar: cleanAvatar });
    const updated = await UserRepository.findById(userId);
    const updatedObj = updated.toJSON();

    const nextSummary = cleanAvatar
      ? cleanAvatar.startsWith('data:image/')
        ? '[custom image]'
        : cleanAvatar
      : '[default]';

    await AuditLogService.recordLog({
      actor: updated,
      action: 'PROFILE_AVATAR_UPDATED',
      targetType: 'USER',
      targetId: updatedObj.id,
      targetName: updatedObj.name,
      previousValues: { avatar: prevSummary },
      updatedValues: { avatar: nextSummary },
      req
    });

    return {
      id: updatedObj.id,
      name: updatedObj.name,
      email: updatedObj.email,
      avatar: updatedObj.avatar || '',
      isActive: updatedObj.isActive,
      role: updated.roleId
    };
  }

  /**
   * Get current authenticated user details
   * @param {string} userId 
   * @returns {Promise<Object>} User details with role
   */
  async getCurrentUser(userId) {
    ensureDatabaseReady();
    const user = await UserRepository.findById(userId);

    if (!user) {
      const error = new Error('User not found');
      error.statusCode = 404;
      error.code = 'NOT_FOUND';
      throw error;
    }

    return user;
  }
}

module.exports = new AuthService();

