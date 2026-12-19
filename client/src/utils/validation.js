export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function getPasswordScore(pw) {
  if (!pw || typeof pw !== 'string') return 0;
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 1;
  if (/[0-9]/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  if (pw.length < 6) return Math.min(score, 1);
  if (pw.length >= 12 && score >= 2 && score < 4) score += 1;
  return Math.min(4, score);
}

export const STRENGTH_LABELS = ['', 'Weak', 'Fair', 'Good', 'Strong'];

export const STRENGTH_COLORS = [
  'var(--border)',
  'var(--red)',
  'var(--yellow)',
  'var(--blue)',
  'var(--green)',
];

export const AUTH_ERROR_MESSAGES = Object.freeze({
  oauth_failed: 'Single sign-on could not be completed. Please try again.',
  oauth_denied: 'Sign-in was denied by the provider.',
  oauth_cancelled: 'Sign-in was cancelled before completion.',
  access_denied: 'Authentication was cancelled.',
  invalid_state: 'Your sign-in session could not be verified. Please try again.',
  email_missing: 'Your provider account did not share an email address.',
  email_in_use: 'An account with this email already exists. Try signing in with your password.',
  account_exists: 'An account with this email already exists. Try signing in with your password.',
  account_disabled: 'This account has been disabled. Please contact support.',
  token_expired: 'Your session has expired. Please sign in again.',
  invalid_token: 'Invalid or expired authentication link.',
  no_token: 'Missing authentication credentials. Please try again.',
  missing_code: 'Authorization code was missing. Please try signing in again.',
  rate_limited: 'Too many attempts. Please wait a moment and try again.',
  server_error: 'Something went wrong on our end. Please try again shortly.',
  unauthorized: 'Please sign in to continue.',
  github_failed: 'GitHub sign-in failed. Please try again.',
  google_failed: 'Google sign-in failed. Please try again.',
});

const GENERIC_AUTH_ERROR = 'Authentication failed. Please try again.';

export function getSafeAuthError(code) {
  if (!code || typeof code !== 'string') return '';
  const key = code.trim().toLowerCase();
  if (!key) return '';
  if (Object.prototype.hasOwnProperty.call(AUTH_ERROR_MESSAGES, key)) {
    return AUTH_ERROR_MESSAGES[key];
  }
  return GENERIC_AUTH_ERROR;
}
