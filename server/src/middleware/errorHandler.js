const errorHandler = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  // ── express-validator errors array ────────────────────────────────────────
  // express-validator does not throw — controllers call next(err) manually, or
  // a downstream middleware may pass a synthetic error object with an errors
  // array attached. Exclude Mongoose ValidationError and JS AggregateError.
  if (
    Array.isArray(err.errors) &&
    err.errors.length > 0 &&
    err.name !== 'ValidationError' &&
    err.name !== 'AggregateError'
  ) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: err.errors.map((e) => ({ field: e.path || e.param, message: e.msg })),
    });
  }

  // ── Malformed JSON request body ───────────────────────────────────────────
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, message: 'Invalid JSON payload' });
  }

  // ── Mongoose duplicate-key error (e.g. unique email or compound Repo index)
  if (err.code === 11000) {
    const keys = Object.keys(err.keyPattern || err.keyValue || {});
    const errMsg = String(err.message || '');
    const isRepoDuplicate =
      keys.includes('fullName') ||
      keys.includes('repoUrl') ||
      (keys.includes('user') && keys.includes('name')) ||
      /user_1_fullName_1|fullName|repoUrl/i.test(errMsg);
    let friendlyMessage;
    if (isRepoDuplicate) {
      friendlyMessage = 'This repository is already imported';
    } else if (keys.includes('email') || /\bemail\b/i.test(errMsg)) {
      friendlyMessage = 'An account with this email already exists';
    } else {
      const field = keys[0] || 'field';
      friendlyMessage = `A record with this ${field} already exists`;
    }
    return res.status(409).json({ success: false, message: friendlyMessage });
  }

  // ── Mongoose schema validation error ─────────────────────────────────────
  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: messages,
    });
  }

  // ── Mongoose bad ObjectId ─────────────────────────────────────────────────
  if (err.name === 'CastError') {
    return res.status(400).json({ success: false, message: 'Invalid resource ID format' });
  }

  // ── JWT errors ────────────────────────────────────────────────────────────
  if (err.name === 'JsonWebTokenError') {
    return res.status(401).json({ success: false, message: 'Invalid token' });
  }
  if (err.name === 'TokenExpiredError') {
    return res.status(401).json({ success: false, message: 'Token has expired' });
  }

  // ── Generic fallback ──────────────────────────────────────────────────────
  const statusCode = err.statusCode || err.status || 500;
  const isDevelopment = process.env.NODE_ENV === 'development';

  // Always log 5xx server-side; log other errors in development
  if (statusCode >= 500 || isDevelopment) {
    console.error(`[error] ${req.method} ${req.originalUrl} →`, err);
  }

  // Fail closed: expose raw 500+ details and stack only in development,
  // unless the error is explicitly marked safe to expose.
  const message =
    statusCode >= 500 && !isDevelopment && err.expose !== true
      ? 'Internal server error'
      : err.message || 'Something went wrong';

  res.status(statusCode).json({
    success: false,
    message,
    ...(isDevelopment && { stack: err.stack }),
  });
};

module.exports = errorHandler;
