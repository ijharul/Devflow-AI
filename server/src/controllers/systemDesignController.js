const { validationResult } = require('express-validator');
const { callGroq } = require('../services/aiService');
const { buildSystemDesignPrompt } = require('../services/promptTemplates');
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

const sanitizeMermaid = (diagram) => {
  if (!diagram) return '';
  if (typeof diagram !== 'string') return diagram;

  let cleaned = diagram.trim();
  // Strip wrapping markdown code fences if present
  cleaned = cleaned.replace(/^```(?:mermaid)?\s*\r?\n?/i, '').replace(/\r?\n?```\s*$/, '').trim();

  const firstLine = cleaned.split(/\r?\n/).find((line) => line.trim().length > 0)?.trim() || '';
  const isSequenceDiagram = /^sequenceDiagram\b/i.test(firstLine);

  let out = '';
  let inQuotes = false;
  let escape = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];

    if (inQuotes) {
      out += ch;
      if (escape) {
        escape = false;
      } else if (ch === '\\') {
        escape = true;
      } else if (ch === '"') {
        inQuotes = false;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      out += ch;
      continue;
    }

    if (!isSequenceDiagram) {
      if (ch === '|' && cleaned[i + 1] === '>') {
        out += '|';
        i += 1;
        continue;
      }
      if (ch === ';') {
        out += '\n';
        while (cleaned[i + 1] === ' ' || cleaned[i + 1] === '\t') {
          i += 1;
        }
        continue;
      }
      if (ch === '-' && cleaned[i + 1] === '-' && cleaned[i + 2] === '>' && cleaned[i + 3] === '>') {
        out += '-->';
        i += 3;
        continue;
      }
      if (ch === '-' && cleaned[i + 1] === '>' && cleaned[i + 2] === '>') {
        out += '-->';
        i += 2;
        continue;
      }
    }

    out += ch;
  }

  return out.trim();
};

const generate = async (req, res, next) => {
  let aiInvoked = false;
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: formatValidationErrors(errors) });
    }

    const { prompt } = req.body;
    const { system, user } = buildSystemDesignPrompt(prompt);

    aiInvoked = true;
    const raw = await callGroq(user, system, [], true);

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
        console.error('[system-design] JSON Parse Error:', err.message, `(chars=${raw?.length || 0})`);
      } else {
        console.error('[system-design] JSON Parse Error:', err.message, `(preview=${String(raw).slice(0, 300)})`);
      }
      return res.status(502).json({ success: false, message: 'AI returned malformed response. Please try again.' });
    }

    History.create({
      user: req.user.id,
      type: 'system-design',
      title: String(result?.title || prompt).slice(0, 200),
      prompt: String(prompt).slice(0, 2000),
      result,
    }).catch((e) => console.warn('[history] Failed to save history:', e.message));

    res.json({ success: true, data: result });
  } catch (err) {
    if (aiInvoked) await safeRefund(req);
    next(err);
  }
};

const getHistory = async (req, res, next) => {
  try {
    const history = await History.find({ user: req.user.id, type: 'system-design' })
      .sort({ createdAt: -1 })
      .limit(20)
      .select('prompt result.title createdAt');
    res.json({ success: true, data: history });
  } catch (err) {
    next(err);
  }
};

module.exports = { generate, getHistory, sanitizeMermaid };
