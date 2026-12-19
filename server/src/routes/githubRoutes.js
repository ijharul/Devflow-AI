const router = require('express').Router();
const { body, param, validationResult } = require('express-validator');
const passport = require('passport');
const jwt = require('jsonwebtoken');
const { protect } = require('../middleware/authMiddleware');
const { checkQuota, createQuotaMiddleware } = require('../middleware/quotaMiddleware');
const {
  importRepo, generateSystemDesign, generateDevOps,
  deployChat, listRepos, listGitHubUserRepos, getRepo, deleteRepo, autoGenerate,
} = require('../controllers/githubController');

const getClientUrl = () => (process.env.CLIENT_URL || '').trim().replace(/\/+$/, '');

const hasStrategy = (name) =>
  typeof passport._strategy === 'function' && Boolean(passport._strategy(name));

const ensureOAuthStrategy = (name) => (req, res, next) => {
  if (!hasStrategy(name)) {
    res.set('Referrer-Policy', 'no-referrer');
    return res.redirect(`${getClientUrl()}/login?error=oauth_unavailable`);
  }
  return next();
};

const handleValidation = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: errors.array().map((e) => ({ field: e.path, message: e.msg })),
    });
  }
  next();
};

const repoIdValidation = [
  param('repoId').isMongoId().withMessage('Invalid repository ID'),
];

// ── GitHub OAuth ──────────────────────────────────────────────────────────────
router.get('/auth', ensureOAuthStrategy('github'), passport.authenticate('github', { session: false }));

router.get(
  '/auth/callback',
  (req, res, next) => {
    res.set('Referrer-Policy', 'no-referrer');
    return next();
  },
  ensureOAuthStrategy('github'),
  (req, res, next) =>
    passport.authenticate('github', {
      failureRedirect: `${getClientUrl()}/login?error=github_failed`,
      session: false,
    })(req, res, next),
  (req, res, next) => {
    if (!process.env.JWT_SECRET) {
      return next(Object.assign(new Error('Server authentication is misconfigured'), { statusCode: 500 }));
    }
    const token = jwt.sign(
      { id: req.user._id, email: req.user.email, name: req.user.name },
      process.env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );
    const baseUrl = getClientUrl();
    const query = `token=${encodeURIComponent(token)}&name=${encodeURIComponent(req.user.name || '')}&email=${encodeURIComponent(req.user.email || '')}&id=${encodeURIComponent(String(req.user._id))}`;
    res.redirect(`${baseUrl}/auth/callback?${query}`);
  }
);

// ── Repo APIs (all protected) ─────────────────────────────────────────────────
router.get('/repos', protect, listRepos);
router.get('/user-repos', protect, listGitHubUserRepos);

router.post(
  '/repos/import',
  protect,
  [body('repoUrl').isString().withMessage('GitHub repo URL is required').trim().notEmpty().withMessage('GitHub repo URL is required').isLength({ max: 500 })],
  handleValidation,
  importRepo
);

router.get('/repos/:repoId', protect, repoIdValidation, handleValidation, getRepo);
router.delete('/repos/:repoId', protect, repoIdValidation, handleValidation, deleteRepo);
router.post('/repos/:repoId/auto-generate', protect, repoIdValidation, handleValidation, createQuotaMiddleware(2), autoGenerate);
router.post('/repos/:repoId/system-design', protect, repoIdValidation, handleValidation, checkQuota, generateSystemDesign);
router.post('/repos/:repoId/devops', protect, repoIdValidation, handleValidation, checkQuota, generateDevOps);

router.post(
  '/repos/:repoId/deploy-chat',
  protect,
  [
    ...repoIdValidation,
    body('message').isString().withMessage('Message is required').trim().notEmpty().withMessage('Message is required').isLength({ max: 2000 }),
    body('history').optional().isArray({ max: 50 }).withMessage('History must be an array with at most 50 messages'),
    body('history.*.role').isIn(['user', 'assistant']).withMessage('History message role must be user or assistant'),
    body('history.*.content').isString().isLength({ max: 4000 }).withMessage('History message content must be a string up to 4000 characters'),
  ],
  handleValidation,
  checkQuota,
  deployChat
);

module.exports = router;
