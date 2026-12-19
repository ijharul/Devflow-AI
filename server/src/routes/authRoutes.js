const router = require('express').Router();
const { body, validationResult } = require('express-validator');
const passport = require('passport');
const jwt = require('jsonwebtoken');
const { register, login, getMe, forgotPassword, resetPassword } = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');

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

const registerValidation = [
  body('name').isString().trim().notEmpty().withMessage('Name is required').isLength({ min: 2, max: 50 }).withMessage('Name must be between 2 and 50 characters'),
  body('email').isString().trim().toLowerCase().isEmail().withMessage('Valid email is required'),
  body('password').isString().isLength({ min: 8, max: 72 }).withMessage('Password must be between 8 and 72 characters'),
];

const loginValidation = [
  body('email').isString().trim().toLowerCase().isEmail().withMessage('Valid email is required'),
  body('password').isString().notEmpty().withMessage('Password is required'),
];

const forgotPasswordValidation = [
  body('email').isString().trim().toLowerCase().isEmail().withMessage('Valid email is required'),
];

const resetPasswordValidation = [
  body('token').isString().notEmpty().withMessage('Token is required'),
  body('password').isString().isLength({ min: 8, max: 72 }).withMessage('Password must be between 8 and 72 characters'),
];

router.post('/register', registerValidation, handleValidation, register);
router.post('/login', loginValidation, handleValidation, login);
router.get('/me', protect, getMe);
router.post('/forgot-password', forgotPasswordValidation, handleValidation, forgotPassword);
router.post('/reset-password', resetPasswordValidation, handleValidation, resetPassword);

// Google OAuth
router.get(
  '/google',
  ensureOAuthStrategy('google'),
  passport.authenticate('google', { scope: ['profile', 'email'], session: false })
);

router.get(
  '/google/callback',
  (req, res, next) => {
    res.set('Referrer-Policy', 'no-referrer');
    return next();
  },
  ensureOAuthStrategy('google'),
  (req, res, next) =>
    passport.authenticate('google', {
      failureRedirect: `${getClientUrl()}/login?error=google_failed`,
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
    // Redirect to frontend with token in query — frontend stores it
    const baseUrl = getClientUrl();
    const query = `token=${encodeURIComponent(token)}&name=${encodeURIComponent(req.user.name || '')}&email=${encodeURIComponent(req.user.email || '')}&id=${encodeURIComponent(String(req.user._id))}`;
    res.redirect(`${baseUrl}/auth/callback?${query}`);
  }
);

module.exports = router;
