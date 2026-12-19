const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');

require('./config/passport'); // initialize OAuth strategies when configured
const passport = require('passport');
const authRoutes = require('./routes/authRoutes');
const systemDesignRoutes = require('./routes/systemDesignRoutes');
const devopsRoutes = require('./routes/devopsRoutes');
const chatRoutes = require('./routes/chatRoutes');
const codeAnalyzerRoutes = require('./routes/codeAnalyzerRoutes');
const githubRoutes = require('./routes/githubRoutes');
const historyRoutes = require('./routes/historyRoutes');
const errorDebuggerRoutes = require('./routes/errorDebuggerRoutes');
const interviewRoutes = require('./routes/interviewRoutes');
const whatIfRoutes = require('./routes/whatIfRoutes');
const architectureComparisonRoutes = require('./routes/architectureComparisonRoutes');
const errorHandler = require('./middleware/errorHandler');

const app = express();

// Trust proxy for secure cookies and correct redirect URIs in production (Render/Vercel)
app.set('trust proxy', 1);

// Security headers
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'none'"],
      frameAncestors: ["'none'"],
    },
  },
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  crossOriginEmbedderPolicy: false,
}));

// CORS — allow configured frontend origins (and localhost only outside production)
const DEV_LOCAL_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:3000',
];
const VERCEL_PREVIEW_ORIGIN_RE = /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.vercel\.app$/i;

const normalizeOrigin = (value) => value.trim().replace(/\/+$/, '').toLowerCase();

const getAllowedOriginsSet = () => {
  const origins = new Set();

  if (process.env.CLIENT_URL && process.env.CLIENT_URL.trim()) {
    origins.add(normalizeOrigin(process.env.CLIENT_URL));
  }

  if (process.env.ALLOWED_ORIGINS) {
    for (const raw of process.env.ALLOWED_ORIGINS.split(',')) {
      if (raw.trim()) {
        origins.add(normalizeOrigin(raw));
      }
    }
  }

  if (process.env.NODE_ENV !== 'production') {
    for (const localOrigin of DEV_LOCAL_ORIGINS) {
      origins.add(localOrigin);
    }
  }

  return origins;
};

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (like mobile apps, curl, or health checks)
    if (!origin) return callback(null, true);

    const normalized = normalizeOrigin(origin);
    const allowedOrigins = getAllowedOriginsSet();
    const isExactMatch = allowedOrigins.has(normalized);
    const isAllowedPreview =
      process.env.ALLOW_PREVIEW_ORIGINS === 'true' && VERCEL_PREVIEW_ORIGIN_RE.test(normalized);

    if (isExactMatch || isAllowedPreview) {
      return callback(null, true);
    }

    console.warn(`[cors] Blocked request from origin: ${origin}`);
    const err = new Error('Not allowed by CORS');
    err.statusCode = 403;
    return callback(err);
  },
  credentials: true,
}));

// Request logging (skip in test)
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// Supplemental security headers for every API response
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Root route
app.get('/', (_req, res) => res.json({
  success: true,
  message: 'DevFlow AI API is live!',
  documentation: 'Check /api/health for system status',
}));

// Health & readiness probes (exempt from global rate limiter)
app.get('/api/health', (_req, res) => res.json({ success: true, message: 'DevFlow AI API is running' }));

app.get('/api/ready', (_req, res) => {
  if (mongoose.connection.readyState === 1) {
    return res.status(200).json({ success: true, status: 'ready' });
  }
  return res.status(503).json({ success: false, status: 'not_ready' });
});

// Rate limiters mounted BEFORE express.json so malformed/oversized floods are throttled
const AUTH_LIMITED_PATHS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/forgot-password',
  '/auth/reset-password',
]);
const SKIP_GLOBAL_LIMITER_PATHS = new Set([
  '/health',
  '/ready',
  ...AUTH_LIMITED_PATHS,
]);
const normalizeRateLimitPath = (p) => (p || '').toLowerCase().replace(/\/+$/, '') || '/';

// Dedicated auth rate limiters — skipSuccessfulRequests only on login & reset-password
const loginResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many authentication attempts. Please wait 15 minutes.' },
  skipSuccessfulRequests: true,
});
const forgotPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: false,
  message: { success: false, message: 'Too many password reset requests. Please wait 15 minutes.' },
});
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: false,
  message: { success: false, message: 'Too many registration attempts. Please try again later.' },
});

app.use('/api/auth/login', loginResetLimiter);
app.use('/api/auth/reset-password', loginResetLimiter);
app.use('/api/auth/forgot-password', forgotPasswordLimiter);
app.use('/api/auth/register', registerLimiter);

// Global rate limiter (skip health/readiness probes and auth-limited endpoints to avoid duplicate RateLimit-* headers)
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => SKIP_GLOBAL_LIMITER_PATHS.has(normalizeRateLimitPath(req.path)),
  message: { success: false, message: 'Too many requests, please try again later.' },
});
app.use('/api/', limiter);

// AI endpoints get a tighter limiter to protect Groq quota (POST requests only)
const aiLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'AI rate limit reached. Please wait a moment.' },
});
const aiPostOnlyLimiter = (req, res, next) => (req.method === 'POST' ? aiLimiter(req, res, next) : next());
const GITHUB_REPO_AI_PATH_RE = /^\/[^/]+\/(auto-generate|system-design|devops|deploy-chat)\/?$/i;
const githubRepoAiLimiter = (req, res, next) =>
  req.method === 'POST' && GITHUB_REPO_AI_PATH_RE.test(req.path) ? aiLimiter(req, res, next) : next();

app.use('/api/system-design', aiPostOnlyLimiter);
app.use('/api/devops', aiPostOnlyLimiter);
app.use('/api/chat', aiPostOnlyLimiter);
app.use('/api/code', aiPostOnlyLimiter);
// Apply AI limiter only to POST GitHub repo AI operations (excludes /import, GET/DELETE & /auth routes)
app.use('/api/github/repos', githubRepoAiLimiter);
app.use('/api/debug', aiPostOnlyLimiter);
app.use('/api/interview', aiPostOnlyLimiter);
app.use('/api/whatif', aiPostOnlyLimiter);
app.use('/api/compare', aiPostOnlyLimiter);

// Body parsing
app.use(express.json({ limit: '100kb' }));

// Request sanitizer — strip null bytes, Mongo operators, and prototype-pollution keys
// without trimming strings (passwords!) or stripping `${` from code/prompt inputs.
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_SANITIZE_DEPTH = 12;

const sanitizeInput = (value, depth = 0, seen = new WeakSet()) => {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    return value.replace(/\0/g, '');
  }

  if (typeof value !== 'object') {
    return value;
  }

  if (value instanceof Date || Buffer.isBuffer(value)) {
    return value;
  }

  if (depth >= MAX_SANITIZE_DEPTH) {
    return Array.isArray(value) ? [] : {};
  }

  if (seen.has(value)) {
    return undefined;
  }

  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => sanitizeInput(item, depth + 1, seen));
    }

    const clean = {};
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key) || key.startsWith('$')) {
        continue;
      }
      clean[key] = sanitizeInput(value[key], depth + 1, seen);
    }
    return clean;
  } finally {
    seen.delete(value);
  }
};

app.sanitizeInput = sanitizeInput;

app.use((req, _res, next) => {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeInput(req.body);
  }
  if (req.params && typeof req.params === 'object') {
    for (const key of Object.keys(req.params)) {
      if (FORBIDDEN_KEYS.has(key) || key.startsWith('$')) {
        delete req.params[key];
      } else {
        req.params[key] = sanitizeInput(req.params[key]);
      }
    }
  }
  // Note: Express 5 defines req.query as a getter; do not reassign it here.
  next();
});

// Passport (no session — we use JWT)
app.use(passport.initialize());

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/system-design', systemDesignRoutes);
app.use('/api/devops', devopsRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/code', codeAnalyzerRoutes);
app.use('/api/github', githubRoutes);
app.use('/api/history', historyRoutes);
app.use('/api/debug', errorDebuggerRoutes);
app.use('/api/interview', interviewRoutes);
app.use('/api/whatif', whatIfRoutes);
app.use('/api/compare', architectureComparisonRoutes);

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ success: false, message: 'Route not found' });
});

// Central error handler (must be last)
app.use(errorHandler);

module.exports = app;
