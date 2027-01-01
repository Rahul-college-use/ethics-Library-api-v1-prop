const { messaging } = require('../config/firebaseAdmin');
const StudentModel = require('../models/StudentModel');

function normalizeData(data = {}) {
  return Object.fromEntries(
    Object.entries(data || {}).map(([k, v]) => [k, String(v)])
  );
}

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

async function sendToToken(token, { title, body, data = {} }) {
  if (!messaging) {
    return { success: false, reason: 'Firebase Admin not initialized' };
  }
  if (!token) {
    return { success: false, reason: 'No FCM token' };
  }

  try {
    const message = {
      token,
      notification: { title, body },
      data: normalizeData(data),
    };

    const messageId = await messaging.send(message);
    return { success: true, messageId };
  } catch (err) {
    const code = err?.code || err?.errorInfo?.code;
    if (INVALID_TOKEN_CODES.has(code)) {
      await StudentModel.updateOne(
        { fcmToken: token },
        { $unset: { fcmToken: 1 } }
      ).catch(() => {});
    }
    console.error('FCM send error:', code || err.message, err.message);
    return { success: false, code, error: err.message };
  }
}

async function sendToMultipleTokens(tokens, { title, body, data = {} }) {
  if (!messaging) {
    return { success: false, reason: 'Firebase Admin not initialized' };
  }

  const validTokens = [...new Set((tokens || []).filter(Boolean))];
  if (validTokens.length === 0) {
    return {
      success: false,
      sentCount: 0,
      failureCount: 0,
      invalidTokensCleared: 0,
    };
  }

  try {
    const response = await messaging.sendEachForMulticast({
      tokens: validTokens,
      notification: { title, body },
      data: normalizeData(data),
    });

    const invalidTokens = [];
    const errors = [];

    response.responses.forEach((res, idx) => {
      if (!res.success) {
        const code = res.error?.code;
        errors.push({
          tokenTail: validTokens[idx].slice(-12),
          code,
          message: res.error?.message,
        });
        if (INVALID_TOKEN_CODES.has(code)) {
          invalidTokens.push(validTokens[idx]);
        }
      }
    });

    if (invalidTokens.length > 0) {
      await StudentModel.updateMany(
        { fcmToken: { $in: invalidTokens } },
        { $unset: { fcmToken: 1 } }
      ).catch(() => {});
    }

    if (errors.length > 0) {
      console.warn('FCM multicast partial failures:', errors);
    }

    return {
      success: true,
      sentCount: response.successCount,
      failureCount: response.failureCount,
      invalidTokensCleared: invalidTokens.length,
    };
  } catch (err) {
    console.error('FCM multicast error:', err.message);
    return { success: false, error: err.message };
  }
}

module.exports = { sendToToken, sendToMultipleTokens };