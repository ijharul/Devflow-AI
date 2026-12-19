const { validationResult } = require('express-validator');
const { callGroq } = require('../services/aiService');
const { buildInterviewQuestionPrompt, buildInterviewEvaluatePrompt } = require('../services/promptTemplates');
const { safeRefund } = require('../middleware/quotaMiddleware');
const { parseAiJson } = require('../utils/parseAiJson');
const History = require('../models/History');

const formatValidationErrors = (errors) =>
  errors.array().map((e) => ({ field: e.path, message: e.msg }));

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
      result = parseAiJson(raw, 'interview question');
    } catch (err) {
      await safeRefund(req);
      if (process.env.NODE_ENV === 'development') {
        console.error('[interview:question] JSON Parse Error:', err.message, `(preview=${String(raw).slice(0, 300)})`);
      } else {
        console.error('[interview:question] JSON Parse Error:', err.message, `(chars=${raw?.length || 0})`);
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
      evaluation = parseAiJson(raw, 'interview evaluation');
    } catch (err) {
      await safeRefund(req);
      if (process.env.NODE_ENV === 'development') {
        console.error('[interview:evaluate] JSON Parse Error:', err.message, `(preview=${String(raw).slice(0, 300)})`);
      } else {
        console.error('[interview:evaluate] JSON Parse Error:', err.message, `(chars=${raw?.length || 0})`);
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
