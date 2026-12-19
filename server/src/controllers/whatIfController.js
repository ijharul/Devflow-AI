const { validationResult } = require('express-validator');
const { callGroq } = require('../services/aiService');
const { buildWhatIfPrompt } = require('../services/promptTemplates');
const { safeRefund } = require('../middleware/quotaMiddleware');
const { parseAiJson } = require('../utils/parseAiJson');
const History = require('../models/History');

const formatValidationErrors = (errors) =>
  errors.array().map((e) => ({ field: e.path, message: e.msg }));

const analyze = async (req, res, next) => {
  let aiInvoked = false;
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: formatValidationErrors(errors) });
    }

    const { currentSystem, scenario, history = [] } = req.body;

    const prompt = buildWhatIfPrompt(currentSystem, scenario, history);

    aiInvoked = true;
    const raw = await callGroq(prompt.user, prompt.system, [], true);

    let result;
    try {
      result = parseAiJson(raw, 'what-if analysis');
    } catch (err) {
      await safeRefund(req);
      if (process.env.NODE_ENV === 'development') {
        console.error('[whatif] JSON Parse Error:', err.message, `(preview=${String(raw).slice(0, 300)})`);
      } else {
        console.error('[whatif] JSON Parse Error:', err.message, `(chars=${raw?.length || 0})`);
      }
      return res.status(502).json({ success: false, message: 'AI returned malformed response. Please try again.' });
    }

    History.create({
      user: req.user.id,
      type: 'whatif',
      title: String(scenario).slice(0, 200),
      prompt: String(scenario).slice(0, 2000),
      result,
    }).catch((e) => console.warn('[history] Failed to save history:', e.message));

    res.json({ success: true, data: result });
  } catch (err) {
    if (aiInvoked) await safeRefund(req);
    next(err);
  }
};

module.exports = { analyze };
