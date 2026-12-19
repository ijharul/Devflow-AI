const { validationResult } = require('express-validator');
const { callGroq } = require('../services/aiService');
const { buildSystemDesignPrompt } = require('../services/promptTemplates');
const { safeRefund } = require('../middleware/quotaMiddleware');
const { parseAiJson } = require('../utils/parseAiJson');
const History = require('../models/History');

const formatValidationErrors = (errors) =>
  errors.array().map((e) => ({ field: e.path, message: e.msg }));

const HTML_ENTITY_RE = /&(?:lt|gt|amp|quot|apos|nbsp|#\d{1,7}|#x[0-9a-fA-F]{1,6});/iy;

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
      if (ch === '&') {
        HTML_ENTITY_RE.lastIndex = i;
        const entityMatch = HTML_ENTITY_RE.exec(cleaned);
        if (entityMatch) {
          out += entityMatch[0];
          i += entityMatch[0].length - 1;
          continue;
        }
      }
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
      result = parseAiJson(raw, 'system design');

      if (result && typeof result.mermaidDiagram === 'string') {
        result.mermaidDiagram = sanitizeMermaid(result.mermaidDiagram);
      }
    } catch (err) {
      await safeRefund(req);
      if (process.env.NODE_ENV === 'development') {
        console.error('[system-design] JSON Parse Error:', err.message, `(preview=${String(raw).slice(0, 300)})`);
      } else {
        console.error('[system-design] JSON Parse Error:', err.message, `(chars=${raw?.length || 0})`);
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
