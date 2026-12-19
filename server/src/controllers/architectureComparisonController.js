const { validationResult } = require('express-validator');
const { callGroq } = require('../services/aiService');
const { buildArchitectureComparisonPrompt } = require('../services/promptTemplates');
const { safeRefund } = require('../middleware/quotaMiddleware');
const { parseAiJson } = require('../utils/parseAiJson');
const { sanitizeMermaid } = require('./systemDesignController');
const History = require('../models/History');

const formatValidationErrors = (errors) =>
  errors.array().map((e) => ({ field: e.path, message: e.msg }));

const compare = async (req, res, next) => {
  let aiInvoked = false;
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: formatValidationErrors(errors) });
    }

    const { archA, archB, context } = req.body;

    const prompt = buildArchitectureComparisonPrompt(archA, archB, context);

    aiInvoked = true;
    const raw = await callGroq(prompt.user, prompt.system, [], true);

    let result;
    try {
      result = parseAiJson(raw, 'architecture comparison');
      if (result && typeof result.mermaidDiagram === 'string') {
        result.mermaidDiagram = sanitizeMermaid(result.mermaidDiagram);
      }
    } catch (err) {
      await safeRefund(req);
      if (process.env.NODE_ENV === 'development') {
        console.error('[comparison] JSON Parse Error:', err.message, `(preview=${String(raw).slice(0, 300)})`);
      } else {
        console.error('[comparison] JSON Parse Error:', err.message, `(chars=${raw?.length || 0})`);
      }
      return res.status(502).json({ success: false, message: 'AI returned malformed response. Please try again.' });
    }

    History.create({
      user: req.user.id,
      type: 'comparison',
      title: `${String(archA).slice(0, 40)} vs ${String(archB).slice(0, 40)}`.slice(0, 200),
      prompt: `${archA} vs ${archB}`.slice(0, 2000),
      result,
    }).catch((e) => console.warn('[history] Failed to save history:', e.message));

    res.json({ success: true, data: result });
  } catch (err) {
    if (aiInvoked) await safeRefund(req);
    next(err);
  }
};

module.exports = { compare };
