const axios = require('axios');
const mongoose = require('mongoose');
const { validationResult } = require('express-validator');
const { callGroq, sanitizeHistory } = require('../services/aiService');
const { analyzeRepo } = require('../services/githubService');
const {
  buildRepoSystemDesignPrompt,
  buildRepoDevOpsPrompt,
  buildDeployAssistantPrompt,
} = require('../services/promptTemplates');
const { refundQuota } = require('../middleware/quotaMiddleware');
const { sanitizeMermaid } = require('./systemDesignController');
const Repo = require('../models/Repo');
const User = require('../models/User');

const formatValidationErrors = (errors) =>
  errors.array().map((e) => ({ field: e.path, message: e.msg }));

const isValidObjectId = (id) => typeof id === 'string' && mongoose.Types.ObjectId.isValid(id);

const safeRefund = async (req, explicitCost) => {
  if (req.user?.id && typeof refundQuota === 'function') {
    const amount = explicitCost ?? req.quotaCharge?.cost ?? 1;
    await refundQuota(req.user.id, amount).catch((err) => {
      console.warn('[quota] Refund failed:', err.message);
    });
  }
};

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

const escapeControlCharsInJsonStrings = (str) => {
  let out = '';
  let inString = false;
  let escape = false;

  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i];
    if (inString) {
      if (escape) {
        out += ch;
        escape = false;
      } else if (ch === '\\') {
        out += ch;
        escape = true;
      } else if (ch === '"') {
        out += ch;
        inString = false;
      } else if (ch === '\n') {
        out += '\\n';
      } else if (ch === '\r') {
        out += '\\r';
      } else if (ch === '\t') {
        out += '\\t';
      } else {
        out += ch;
      }
    } else {
      if (ch === '"') inString = true;
      out += ch;
    }
  }

  return out;
};

const parseAI = (raw) => {
  const jsonString = extractJsonObject(raw);
  let result;

  try {
    result = JSON.parse(jsonString);
  } catch {
    try {
      const fixedJson = escapeControlCharsInJsonStrings(jsonString);
      result = JSON.parse(fixedJson);
    } catch {
      throw new Error('AI returned malformed response. Please retry.');
    }
  }

  if (result && typeof result.mermaidDiagram === 'string') {
    result.mermaidDiagram = sanitizeMermaid(result.mermaidDiagram);
  }
  return result;
};

const logAiParseFailure = (label, err, raw) => {
  if (process.env.NODE_ENV === 'production') {
    console.error(`[github] ${label} parse error:`, err.message, `(chars=${raw?.length || 0})`);
  } else {
    console.error(`[github] ${label} parse error:`, err.message, `(preview=${String(raw).slice(0, 300)})`);
  }
};

// POST /api/github/import — fetch repo info + key files
const importRepo = async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: formatValidationErrors(errors) });
    }

    const { repoUrl } = req.body;

    const user = await User.findById(req.user.id).select('+githubAccessToken');
    let token = user?.githubAccessToken || process.env.GITHUB_TOKEN || null;

    if (token) {
      const t = String(token).trim();
      if (t === 'your_github_pat_here' || t === '' || t === 'null' || t === 'undefined') {
        token = null;
      }
    }

    const repoData = await analyzeRepo(repoUrl, token);
    const canonicalUrl = `https://github.com/${repoData.info.fullName}`;

    const repo = await Repo.findOneAndUpdate(
      { user: req.user.id, fullName: repoData.info.fullName },
      {
        user: req.user.id,
        repoUrl: canonicalUrl,
        owner: repoData.owner,
        name: repoData.info.name,
        fullName: repoData.info.fullName,
        description: repoData.info.description,
        language: repoData.info.language,
        stars: repoData.info.stars,
        structure: { dirs: repoData.dirs, files: repoData.files },
        keyFiles: repoData.keyFiles,
      },
      { upsert: true, returnDocument: 'after' }
    );

    res.json({
      success: true,
      data: {
        id: repo._id,
        name: repo.name,
        fullName: repo.fullName,
        description: repo.description,
        language: repo.language,
        stars: repo.stars,
        dirs: repoData.dirs,
        fileCount: repoData.files.length,
        keyFilesFound: Object.keys(repoData.keyFiles),
      },
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/github/repos/:repoId/system-design
const generateSystemDesign = async (req, res, next) => {
  let aiInvoked = false;
  try {
    if (!isValidObjectId(req.params.repoId)) {
      return res.status(400).json({ success: false, message: 'Invalid repository ID' });
    }

    const repo = await Repo.findOne({ _id: req.params.repoId, user: req.user.id });
    if (!repo) return res.status(404).json({ success: false, message: 'Repo not found' });

    const { system, user } = buildRepoSystemDesignPrompt({
      info: { fullName: repo.fullName, description: repo.description, language: repo.language },
      dirs: repo.structure?.dirs || [],
      keyFiles: repo.keyFiles || {},
    });

    aiInvoked = true;
    const raw = await callGroq(user, system, [], true);
    let result;
    try {
      result = parseAI(raw);
    } catch (err) {
      await safeRefund(req);
      logAiParseFailure('generateSystemDesign', err, raw);
      return res.status(502).json({ success: false, message: 'AI returned malformed response. Please retry.' });
    }

    repo.systemDesign = result;
    await repo.save();

    res.json({ success: true, data: result });
  } catch (err) {
    if (aiInvoked) await safeRefund(req);
    next(err);
  }
};

// POST /api/github/repos/:repoId/devops
const generateDevOps = async (req, res, next) => {
  let aiInvoked = false;
  try {
    if (!isValidObjectId(req.params.repoId)) {
      return res.status(400).json({ success: false, message: 'Invalid repository ID' });
    }

    const repo = await Repo.findOne({ _id: req.params.repoId, user: req.user.id });
    if (!repo) return res.status(404).json({ success: false, message: 'Repo not found' });

    const { system, user } = buildRepoDevOpsPrompt({
      info: { fullName: repo.fullName, description: repo.description, language: repo.language },
      dirs: repo.structure?.dirs || [],
      keyFiles: repo.keyFiles || {},
    });

    aiInvoked = true;
    const raw = await callGroq(user, system, [], true);
    let result;
    try {
      result = parseAI(raw);
    } catch (err) {
      await safeRefund(req);
      logAiParseFailure('generateDevOps', err, raw);
      return res.status(502).json({ success: false, message: 'AI returned malformed response. Please retry.' });
    }

    repo.devopsPipeline = result;
    await repo.save();

    res.json({ success: true, data: result });
  } catch (err) {
    if (aiInvoked) await safeRefund(req);
    next(err);
  }
};

// POST /api/github/repos/:repoId/deploy-chat
const deployChat = async (req, res, next) => {
  let aiInvoked = false;
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: formatValidationErrors(errors) });
    }

    if (!isValidObjectId(req.params.repoId)) {
      return res.status(400).json({ success: false, message: 'Invalid repository ID' });
    }

    const { message, history = [] } = req.body;
    const repo = await Repo.findOne({ _id: req.params.repoId, user: req.user.id });
    if (!repo) return res.status(404).json({ success: false, message: 'Repo not found' });

    const { system, user } = buildDeployAssistantPrompt(
      {
        fullName: repo.fullName,
        detectedStack: repo.systemDesign?.detectedStack || repo.devopsPipeline?.detectedStack,
        language: repo.language,
        description: repo.description,
        structure: repo.structure?.dirs || [],
        keyFiles: Object.keys(repo.keyFiles || {}),
      },
      message
    );

    aiInvoked = true;
    const reply = await callGroq(user, system, sanitizeHistory(history));

    res.json({ success: true, data: { reply } });
  } catch (err) {
    if (aiInvoked) await safeRefund(req);
    next(err);
  }
};

// GET /api/github/repos — list user's imported repos (from DB)
const listRepos = async (req, res, next) => {
  try {
    const repos = await Repo.find({ user: req.user.id })
      .sort({ updatedAt: -1 })
      .select('name fullName description language stars systemDesign devopsPipeline updatedAt');
    res.json({ success: true, data: repos });
  } catch (err) {
    next(err);
  }
};

// GET /api/github/user-repos — fetch repos directly from GitHub API
const listGitHubUserRepos = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id).select('+githubAccessToken');
    if (!user || !user.githubAccessToken) {
      return res.status(400).json({ success: false, message: 'GitHub not connected' });
    }

    const { data } = await axios.get('https://api.github.com/user/repos', {
      headers: {
        Accept: 'application/vnd.github.v3+json',
        Authorization: `Bearer ${user.githubAccessToken}`,
      },
      params: { sort: 'updated', per_page: 30 },
      timeout: 15000,
    });

    const repos = Array.isArray(data)
      ? data.map((r) => ({
          id: r.id,
          name: r.name,
          full_name: r.full_name,
          description: r.description,
          html_url: r.html_url,
          language: r.language,
          stargazers_count: r.stargazers_count,
          private: r.private,
          updated_at: r.updated_at,
          default_branch: r.default_branch,
        }))
      : [];

    res.json({ success: true, data: repos });
  } catch (err) {
    console.error('[github] Fetch User Repos Error:', err.message);
    res.status(500).json({ success: false, message: 'Failed to fetch repositories from GitHub' });
  }
};

// GET /api/github/repos/:repoId
const getRepo = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.repoId)) {
      return res.status(400).json({ success: false, message: 'Invalid repository ID' });
    }

    const repo = await Repo.findOne({ _id: req.params.repoId, user: req.user.id });
    if (!repo) return res.status(404).json({ success: false, message: 'Repo not found' });
    res.json({ success: true, data: repo });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/github/repos/:repoId
const deleteRepo = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.repoId)) {
      return res.status(400).json({ success: false, message: 'Invalid repository ID' });
    }

    const repo = await Repo.findOneAndDelete({ _id: req.params.repoId, user: req.user.id });
    if (!repo) return res.status(404).json({ success: false, message: 'Repo not found' });
    res.json({ success: true, message: 'Repository deleted' });
  } catch (err) {
    next(err);
  }
};

// POST /api/github/repos/:repoId/auto-generate — run system design + devops in parallel
const autoGenerate = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.repoId)) {
      return res.status(400).json({ success: false, message: 'Invalid repository ID' });
    }

    const repo = await Repo.findOne({ _id: req.params.repoId, user: req.user.id });
    if (!repo) return res.status(404).json({ success: false, message: 'Repo not found' });

    const context = {
      info: { fullName: repo.fullName, description: repo.description, language: repo.language },
      dirs: repo.structure?.dirs || [],
      keyFiles: repo.keyFiles || {},
    };

    const [sdResult, doResult] = await Promise.allSettled([
      (async () => {
        const { system, user } = buildRepoSystemDesignPrompt(context);
        const raw = await callGroq(user, system, [], true);
        return parseAI(raw);
      })(),
      (async () => {
        const { system, user } = buildRepoDevOpsPrompt(context);
        const raw = await callGroq(user, system, [], true);
        return parseAI(raw);
      })(),
    ]);

    const sdFailed = sdResult.status === 'rejected';
    const doFailed = doResult.status === 'rejected';
    const chargedCost = req.quotaCharge?.cost || 2;

    if (sdFailed) {
      console.error('[github] autoGenerate systemDesign failed:', sdResult.reason?.message || 'Unknown error');
    }
    if (doFailed) {
      console.error('[github] autoGenerate devopsPipeline failed:', doResult.reason?.message || 'Unknown error');
    }

    if (sdFailed && doFailed) {
      await safeRefund(req, chargedCost);
      return res.status(502).json({
        success: false,
        message: 'Failed to generate both system design and DevOps pipeline. Please retry.',
      });
    }

    if (sdFailed || doFailed) {
      if (chargedCost > 1) {
        await safeRefund(req, 1);
      }
    }

    if (!sdFailed) repo.systemDesign = sdResult.value;
    if (!doFailed) repo.devopsPipeline = doResult.value;
    await repo.save();

    res.json({
      success: true,
      data: {
        systemDesign: sdFailed ? null : sdResult.value,
        devopsPipeline: doFailed ? null : doResult.value,
        errors: {
          systemDesign: sdFailed ? 'Failed to generate system design. Please retry.' : null,
          devopsPipeline: doFailed ? 'Failed to generate DevOps pipeline. Please retry.' : null,
        },
      },
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  importRepo,
  generateSystemDesign,
  generateDevOps,
  deployChat,
  listRepos,
  listGitHubUserRepos,
  getRepo,
  deleteRepo,
  autoGenerate,
};
