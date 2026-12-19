const { validationResult } = require('express-validator');
const { callGroq, sanitizeHistory } = require('../services/aiService');
const { buildChatSystemPrompt } = require('../services/promptTemplates');
const { safeRefund } = require('../middleware/quotaMiddleware');
const History = require('../models/History');

const formatValidationErrors = (errors) =>
  errors.array().map((e) => ({ field: e.path, message: e.msg }));

const sendMessage = async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      await safeRefund(req);
      return res.status(400).json({ success: false, errors: formatValidationErrors(errors) });
    }

    const { message, history = [] } = req.body;
    const sanitizedHistory = sanitizeHistory(history);

    const reply = await callGroq(message, buildChatSystemPrompt(), sanitizedHistory);

    const trimmedPrompt = typeof message === 'string' ? message.trim().slice(0, 2000) : String(message || '').slice(0, 2000);
    await History.create({
      user: req.user.id,
      type: 'chat',
      title: trimmedPrompt.slice(0, 80) || 'AI Chat',
      prompt: trimmedPrompt || 'AI Chat',
      result: { reply },
    }).catch((histErr) => {
      console.warn('[chat] Failed to save history:', histErr.message);
    });

    res.json({ success: true, data: { reply } });
  } catch (err) {
    await safeRefund(req);
    next(err);
  }
};

module.exports = { sendMessage };
