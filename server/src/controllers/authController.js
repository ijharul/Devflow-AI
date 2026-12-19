const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const nodemailer = require('nodemailer');
const { validationResult } = require('express-validator');
const User = require('../models/User');

// RFC-5322-inspired email regex — catches obvious malformations beyond isEmail()
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const BCRYPT_ROUNDS = 12;
const UNIFORM_RESET_MESSAGE = 'If an account exists with this email, a reset link has been sent.';

const getClientUrl = () => (process.env.CLIENT_URL || '').trim().replace(/\/+$/, '');

// Valid 60-char bcrypt hash generated at runtime so missing-user login runs the
// same cost-12 bcrypt.compare work without blocking module load.
let dummyHashPromise = null;
const getDummyHash = () => {
  if (!dummyHashPromise) {
    dummyHashPromise = bcrypt
      .hash(crypto.randomBytes(32).toString('hex'), BCRYPT_ROUNDS)
      .catch((err) => {
        dummyHashPromise = null;
        throw err;
      });
  }
  return dummyHashPromise;
};
// Warm up at module load without risking an unhandled rejection
getDummyHash().catch(() => {});

const formatValidationErrors = (errors) =>
  errors.array().map((e) => ({ field: e.path, message: e.msg }));

const signToken = (user) =>
  jwt.sign(
    { id: user._id, email: user.email, name: user.name },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );

const sendResetEmail = async (toEmail, resetUrl) => {
  const html = `
          <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
            <h2 style="color: #0057B8;">Password Reset</h2>
            <p>You requested a password reset for your DevFlow account. Click the button below to set a new password:</p>
            <a href="${resetUrl}" style="display: inline-block; padding: 12px 24px; background-color: #0057B8; color: white; text-decoration: none; border-radius: 5px; font-weight: bold; margin: 20px 0;">Reset Password</a>
            <p>This link will expire in 1 hour. If you didn't request this, you can safely ignore this email.</p>
            <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;" />
            <p style="font-size: 12px; color: #666;">DevFlow - The intelligent developer playground.</p>
          </div>
        `;

  if (process.env.RESEND_API_KEY) {
    const { Resend } = require('resend');
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || 'DevFlow <onboarding@resend.dev>',
      to: toEmail,
      subject: 'Password Reset Request - DevFlow',
      html,
    });
    if (error) {
      throw new Error(error.message || 'Resend email delivery failed');
    }
    return true;
  }

  if (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) {
    const transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 587,
      secure: false,
      auth: {
        user: process.env.GMAIL_USER,
        pass: process.env.GMAIL_APP_PASSWORD,
      },
    });
    await transporter.sendMail({
      from: `"DevFlow" <${process.env.GMAIL_USER}>`,
      to: toEmail,
      subject: 'Password Reset Request - DevFlow',
      html,
    });
    return true;
  }

  console.warn('[auth] Password reset email service is not configured');
  return false;
};

const register = async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: formatValidationErrors(errors) });
    }

    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (name.length < 2) {
      return res.status(400).json({ success: false, message: 'Name must be at least 2 characters' });
    }

    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address' });
    }

    if (password.length < 8 || password.length > 72) {
      return res.status(400).json({ success: false, message: 'Password must be between 8 and 72 characters' });
    }

    const existing = await User.findOne({ email }).select('_id');
    if (existing) {
      return res.status(409).json({ success: false, message: 'An account with this email already exists' });
    }

    const user = await User.create({ name, email, password });
    const token = signToken(user);

    res.status(201).json({
      success: true,
      token,
      user: { id: user._id, name: user.name, email: user.email },
    });
  } catch (err) {
    next(err);
  }
};

const login = async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: formatValidationErrors(errors) });
    }

    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    const [user, dummyHash] = await Promise.all([
      User.findOne({ email }).select('+password'),
      getDummyHash(),
    ]);
    const hash = user ? user.password : dummyHash;
    const passwordMatch = await bcrypt.compare(password, hash);

    if (!user || !passwordMatch) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    const token = signToken(user);

    res.json({
      success: true,
      token,
      user: { id: user._id, name: user.name, email: user.email },
    });
  } catch (err) {
    next(err);
  }
};

const getMe = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id).select('-password');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    res.json({ success: true, user: { id: user._id, name: user.name, email: user.email } });
  } catch (err) {
    next(err);
  }
};

const forgotPassword = async (req, res, next) => {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!email || !EMAIL_REGEX.test(email)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address' });
    }

    const clientUrl = getClientUrl();
    if (!clientUrl) {
      console.error('[auth] CLIENT_URL is not configured; cannot send password reset email');
      return res.status(503).json({
        success: false,
        message: 'Password reset service is temporarily unavailable',
      });
    }

    const user = await User.findOne({ email }).select('_id');
    if (user) {
      const resetToken = jwt.sign(
        { id: user._id, purpose: 'reset' },
        process.env.JWT_SECRET,
        { algorithm: 'HS256', expiresIn: '1h' }
      );
      const resetUrl = `${clientUrl}/reset-password/${resetToken}`;

      // Dispatch asynchronously so response status and timing do not reveal account existence
      sendResetEmail(email, resetUrl)
        .then((sent) => {
          if (sent && process.env.NODE_ENV !== 'production') {
            console.log('[auth] Reset email dispatched');
          }
        })
        .catch((mailErr) => {
          console.error('[auth] Reset email delivery error:', mailErr.message);
        });
    }

    return res.json({ success: true, message: UNIFORM_RESET_MESSAGE });
  } catch (err) {
    console.error('[auth] Forgot password error:', err.message);
    return res.json({ success: true, message: UNIFORM_RESET_MESSAGE });
  }
};

const resetPassword = async (req, res, next) => {
  try {
    const { token, password } = req.body;
    if (typeof token !== 'string' || !token || typeof password !== 'string' || !password) {
      return res.status(400).json({ success: false, message: 'Token and password are required' });
    }

    if (password.length < 8 || password.length > 72) {
      return res.status(400).json({ success: false, message: 'Password must be between 8 and 72 characters' });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return res.status(400).json({ success: false, message: 'Reset link has expired' });
      }
      return res.status(400).json({ success: false, message: 'Invalid or expired reset link' });
    }

    if (decoded.purpose !== 'reset') {
      return res.status(400).json({ success: false, message: 'Invalid token purpose' });
    }

    const user = await User.findById(decoded.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    user.password = password;
    await user.save();

    res.json({ success: true, message: 'Password has been reset successfully. Please log in.' });
  } catch (err) {
    next(err);
  }
};

module.exports = { register, login, getMe, forgotPassword, resetPassword };
