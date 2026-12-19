const { validationResult } = require('express-validator');
const { callGroq, sanitizeHistory } = require('../services/aiService');
const { buildChatSystemPrompt } = require('../services/promptTemplates');
const { refundQuota } = require('../middleware/quotaMiddleware');

const formatValidationErrors = (errors) =>
  errors.array().map((e) => ({ field: e.path, message: e.msg }));

const safeRefund = async (req) => {
  if (req.user?.id && typeof refundQuota === 'function') {
    await refundQuota(req.user.id, req.quotaCharge?.cost || 1).catch((err) => {
      console.warn('[quota] Refund failed:', err.message);
    });
  }
};

const sendMessage = async (req, res, next) => {
  let aiInvoked = false;
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: formatValidationErrors(errors) });
    }

    const { message, history = [] } = req.body;
    const sanitizedHistory = sanitizeHistory(history);

    aiInvoked = true;
    const reply = await callGroq(message, buildChatSystemPrompt(), sanitizedHistory);

    res.json({ success: true, data: { reply } });
  } catch (err) {
    if (aiInvoked) await safeRefund(req);
    next(err);
  }
};

module.exports = { sendMessage };
