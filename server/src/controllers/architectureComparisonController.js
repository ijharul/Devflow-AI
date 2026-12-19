const { validationResult } = require('express-validator');
const { callGroq } = require('../services/aiService');
const { buildArchitectureComparisonPrompt } = require('../services/promptTemplates');
const { refundQuota } = require('../middleware/quotaMiddleware');
const { sanitizeMermaid } = require('./systemDesignController');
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
      const jsonStr = extractJsonObject(raw);
      result = JSON.parse(jsonStr);
      if (result && typeof result.mermaidDiagram === 'string') {
        result.mermaidDiagram = sanitizeMermaid(result.mermaidDiagram);
      }
    } catch (err) {
      await safeRefund(req);
      if (process.env.NODE_ENV === 'production') {
        console.error('[comparison] JSON Parse Error:', err.message, `(chars=${raw?.length || 0})`);
      } else {
        console.error('[comparison] JSON Parse Error:', err.message, `(preview=${String(raw).slice(0, 300)})`);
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
