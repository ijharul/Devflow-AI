const { validationResult } = require('express-validator');
const { callGroq } = require('../services/aiService');
const { buildInterviewQuestionPrompt, buildInterviewEvaluatePrompt } = require('../services/promptTemplates');
const { refundQuota } = require('../middleware/quotaMiddleware');
const History = require('../models/History');

const formatValidationErrors = (errors) =>
  errors.array().map((e) => ({ field: e.path, message: e.msg }));

const extractJsonObject = (raw) => {
  if (typeof raw !== 'string') throw new Error('No JSON object found in response');
  const start = raw.indexOf('{');
  if (start === -1) throw new Error('No JSON object found in response');

  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = start; i < raw.length; i += 1) {
    const ch = raw[i];
    if (inString) {
      if (escape) {
        escape = false;
      } else if (ch === '\\') {
        escape = true;
      } else if (ch === '"') {
        inString = false;
      }
    } else if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return raw.slice(start, i + 1);
    }
  }

  const end = raw.lastIndexOf('}');
  if (end <= start) throw new Error('No JSON object found in response');
  return raw.slice(start, end + 1);
};

const safeRefund = async (req) => {
  if (req.user?.id && typeof refundQuota === 'function') {
    await refundQuota(req.user.id, req.quotaCharge?.cost || 1).catch((err) => {
      console.warn('[quota] Refund failed:', err.message);
    });
  }
};

const getQuestion = async (req, res, next) => {
  let aiInvoked = false;
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: formatValidationErrors(errors) });
    }

    const { topic, level, previousQuestions = [] } = req.body;

    const { system, user } = buildInterviewQuestionPrompt(topic, level, previousQuestions);

    aiInvoked = true;
    const raw = await callGroq(user, system, [], true);

    let result;
    try {
      const jsonStr = extractJsonObject(raw);
      result = JSON.parse(jsonStr);
    } catch (err) {
      await safeRefund(req);
      if (process.env.NODE_ENV === 'production') {
        console.error('[interview:question] JSON Parse Error:', err.message, `(chars=${raw?.length || 0})`);
      } else {
        console.error('[interview:question] JSON Parse Error:', err.message, `(preview=${String(raw).slice(0, 300)})`);
      }
      return res.status(502).json({ success: false, message: 'AI returned malformed response. Please try again.' });
    }

    res.json({ success: true, data: result });
  } catch (err) {
    if (aiInvoked) await safeRefund(req);
    next(err);
  }
};

const evaluateAnswer = async (req, res, next) => {
  let aiInvoked = false;
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: formatValidationErrors(errors) });
    }

    const { topic, level, question, answer } = req.body;

    const { system, user } = buildInterviewEvaluatePrompt(topic, question, answer, level);

    aiInvoked = true;
    const raw = await callGroq(user, system, [], true);

    let evaluation;
    try {
      const jsonStr = extractJsonObject(raw);
      evaluation = JSON.parse(jsonStr);
    } catch (err) {
      await safeRefund(req);
      if (process.env.NODE_ENV === 'production') {
        console.error('[interview:evaluate] JSON Parse Error:', err.message, `(chars=${raw?.length || 0})`);
      } else {
        console.error('[interview:evaluate] JSON Parse Error:', err.message, `(preview=${String(raw).slice(0, 300)})`);
      }
      return res.status(502).json({ success: false, message: 'AI returned malformed response. Please try again.' });
    }

    History.create({
      user: req.user.id,
      type: 'interview',
      title: `${topic} – ${level}`.slice(0, 200),
      prompt: String(question).slice(0, 2000),
      result: evaluation,
    }).catch((e) => console.warn('[history] Failed to save history:', e.message));

    res.json({ success: true, data: evaluation });
  } catch (err) {
    if (aiInvoked) await safeRefund(req);
    next(err);
  }
};

module.exports = { getQuestion, evaluateAnswer };
