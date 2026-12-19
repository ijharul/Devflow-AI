const axios = require('axios');
const mongoose = require('mongoose');
const { validationResult } = require('express-validator');
const { callGroq, sanitizeHistory } = require('../services/aiService');
const { analyzeRepo, mapGitHubError } = require('../services/githubService');
const {
  buildRepoSystemDesignPrompt,
  buildRepoDevOpsPrompt,
  buildDeployAssistantPrompt,
} = require('../services/promptTemplates');
const { safeRefund } = require('../middleware/quotaMiddleware');
const { parseAiJson } = require('../utils/parseAiJson');
const { sanitizeMermaid } = require('./systemDesignController');
const Repo = require('../models/Repo');
const User = require('../models/User');

const formatValidationErrors = (errors) =>
  errors.array().map((e) => ({ field: e.path, message: e.msg }));

const isValidObjectId = (id) => typeof id === 'string' && mongoose.Types.ObjectId.isValid(id);

const sanitizeGitHubToken = (rawToken) => {
  if (!rawToken) return null;
  const t = String(rawToken).trim();
  if (t === '' || t === 'your_github_pat_here' || t === 'null' || t === 'undefined') {
    return null;
  }
  return t;
};

const parseAI = (raw, label = 'GitHub AI response') => {
  const result = parseAiJson(raw, label);
  if (result && typeof result.mermaidDiagram === 'string') {
    result.mermaidDiagram = sanitizeMermaid(result.mermaidDiagram);
  }
  return result;
};

const logAiParseFailure = (label, err, raw) => {
  if (process.env.NODE_ENV === 'development') {
    console.error(`[github] ${label} parse error:`, err.message, `(preview=${String(raw).slice(0, 300)})`);
  } else {
    console.error(`[github] ${label} parse error:`, err.message, `(chars=${raw?.length || 0})`);
  }
};

// POST /api/github/repos/import — fetch repo info + key files
const importRepo = async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: formatValidationErrors(errors) });
    }

    const { repoUrl } = req.body;

    const user = await User.findById(req.user.id).select('+githubAccessToken');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const userToken = sanitizeGitHubToken(user.githubAccessToken);
    const serverToken = sanitizeGitHubToken(process.env.GITHUB_TOKEN);
    const usingServerFallback = !userToken && Boolean(serverToken);
    const token = userToken || serverToken;

    const repoData = await analyzeRepo(repoUrl, token, { rejectPrivate: usingServerFallback });
    if (usingServerFallback && repoData.info?.private) {
      return res.status(403).json({
        success: false,
        message: 'Connect your GitHub account to import private repositories.',
      });
    }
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
  try {
    if (!isValidObjectId(req.params.repoId)) {
      await safeRefund(req);
      return res.status(400).json({ success: false, message: 'Invalid repository ID' });
    }

    const repo = await Repo.findOne({ _id: req.params.repoId, user: req.user.id });
    if (!repo) {
      await safeRefund(req);
      return res.status(404).json({ success: false, message: 'Repo not found' });
    }

    const { system, user } = buildRepoSystemDesignPrompt({
      info: { fullName: repo.fullName, description: repo.description, language: repo.language },
      dirs: repo.structure?.dirs || [],
      keyFiles: repo.keyFiles || {},
    });

    const raw = await callGroq(user, system, [], true);
    let result;
    try {
      result = parseAI(raw, 'generateSystemDesign');
    } catch (err) {
      await safeRefund(req);
      logAiParseFailure('generateSystemDesign', err, raw);
      return res.status(502).json({ success: false, message: 'AI returned malformed response. Please retry.' });
    }

    repo.systemDesign = result;
    await repo.save();

    res.json({ success: true, data: result });
  } catch (err) {
    await safeRefund(req);
    next(err);
  }
};

// POST /api/github/repos/:repoId/devops
const generateDevOps = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.repoId)) {
      await safeRefund(req);
      return res.status(400).json({ success: false, message: 'Invalid repository ID' });
    }

    const repo = await Repo.findOne({ _id: req.params.repoId, user: req.user.id });
    if (!repo) {
      await safeRefund(req);
      return res.status(404).json({ success: false, message: 'Repo not found' });
    }

    const { system, user } = buildRepoDevOpsPrompt({
      info: { fullName: repo.fullName, description: repo.description, language: repo.language },
      dirs: repo.structure?.dirs || [],
      keyFiles: repo.keyFiles || {},
    });

    const raw = await callGroq(user, system, [], true);
    let result;
    try {
      result = parseAI(raw, 'generateDevOps');
    } catch (err) {
      await safeRefund(req);
      logAiParseFailure('generateDevOps', err, raw);
      return res.status(502).json({ success: false, message: 'AI returned malformed response. Please retry.' });
    }

    repo.devopsPipeline = result;
    await repo.save();

    res.json({ success: true, data: result });
  } catch (err) {
    await safeRefund(req);
    next(err);
  }
};

// POST /api/github/repos/:repoId/deploy-chat
const deployChat = async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      await safeRefund(req);
      return res.status(400).json({ success: false, errors: formatValidationErrors(errors) });
    }

    if (!isValidObjectId(req.params.repoId)) {
      await safeRefund(req);
      return res.status(400).json({ success: false, message: 'Invalid repository ID' });
    }

    const { message, history = [] } = req.body;
    const repo = await Repo.findOne({ _id: req.params.repoId, user: req.user.id });
    if (!repo) {
      await safeRefund(req);
      return res.status(404).json({ success: false, message: 'Repo not found' });
    }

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

    const reply = await callGroq(user, system, sanitizeHistory(history));

    res.json({ success: true, data: { reply } });
  } catch (err) {
    await safeRefund(req);
    next(err);
  }
};

// GET /api/github/repos — list user's imported repos (from DB)
const listRepos = async (req, res, next) => {
  try {
    const repos = await Repo.find({ user: req.user.id })
      .sort({ updatedAt: -1 })
      .limit(100)
      .select('name fullName repoUrl description language stars systemDesign devopsPipeline updatedAt');
    res.json({ success: true, data: repos });
  } catch (err) {
    next(err);
  }
};

// GET /api/github/user-repos — fetch repos directly from GitHub API
const listGitHubUserRepos = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id).select('+githubAccessToken');
    const token = sanitizeGitHubToken(user?.githubAccessToken);
    if (!user || !token) {
      return res.json({ success: true, connected: false, data: [] });
    }

    const rawPage = Number.parseInt(req.query.page, 10);
    const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
    const rawPerPage = Number.parseInt(req.query.per_page, 10);
    const perPage = Number.isFinite(rawPerPage) && rawPerPage > 0 ? Math.min(rawPerPage, 100) : 50;

    const { data } = await axios.get('https://api.github.com/user/repos', {
      headers: {
        Accept: 'application/vnd.github.v3+json',
        Authorization: `Bearer ${token}`,
      },
      params: { sort: 'updated', page, per_page: perPage },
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

    res.json({ success: true, connected: true, data: repos });
  } catch (err) {
    const mapped = mapGitHubError(err);
    console.error('[github] Fetch User Repos Error:', err.message);
    return res.status(mapped.statusCode).json({ success: false, message: mapped.message });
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
  const chargedCost = req.quotaCharge?.cost || 0;
  let refunded = 0;
  const refundAmount = async (amount) => {
    const toRefund = Math.min(amount, Math.max(0, chargedCost - refunded));
    if (toRefund > 0) {
      refunded += toRefund;
      await safeRefund(req, toRefund);
    }
  };

  try {
    if (!isValidObjectId(req.params.repoId)) {
      await refundAmount(chargedCost);
      return res.status(400).json({ success: false, message: 'Invalid repository ID' });
    }

    const repo = await Repo.findOne({ _id: req.params.repoId, user: req.user.id });
    if (!repo) {
      await refundAmount(chargedCost);
      return res.status(404).json({ success: false, message: 'Repo not found' });
    }

    const context = {
      info: { fullName: repo.fullName, description: repo.description, language: repo.language },
      dirs: repo.structure?.dirs || [],
      keyFiles: repo.keyFiles || {},
    };

    const [sdResult, doResult] = await Promise.allSettled([
      (async () => {
        const { system, user } = buildRepoSystemDesignPrompt(context);
        const raw = await callGroq(user, system, [], true);
        return parseAI(raw, 'autoGenerate systemDesign');
      })(),
      (async () => {
        const { system, user } = buildRepoDevOpsPrompt(context);
        const raw = await callGroq(user, system, [], true);
        return parseAI(raw, 'autoGenerate devopsPipeline');
      })(),
    ]);

    const sdFailed = sdResult.status === 'rejected';
    const doFailed = doResult.status === 'rejected';

    if (sdFailed) {
      console.error('[github] autoGenerate systemDesign failed:', sdResult.reason?.message || 'Unknown error');
    }
    if (doFailed) {
      console.error('[github] autoGenerate devopsPipeline failed:', doResult.reason?.message || 'Unknown error');
    }

    if (sdFailed && doFailed) {
      await refundAmount(chargedCost);
      return res.status(502).json({
        success: false,
        message: 'Failed to generate both system design and DevOps pipeline. Please retry.',
      });
    }

    if (sdFailed || doFailed) {
      if (chargedCost > 1) {
        await refundAmount(1);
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
    await refundAmount(Math.max(0, chargedCost - refunded));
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
