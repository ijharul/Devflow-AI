import { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import apiClient from '../api/apiClient';
import AuthShell from '../components/common/AuthShell';
import { buildApiUrl } from '../utils/apiBase';
import { EMAIL_RE, getSafeAuthError } from '../utils/validation';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  X,
  Loader2,
} from 'lucide-react';

const GoogleMark = () => (
  <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

const GitHubMark = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 0C5.374 0 0 5.373 0 12c0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0112 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576C20.566 21.797 24 17.3 24 12c0-6.627-5.373-12-12-12z" />
  </svg>
);

const errorBannerStyle = {
  display: 'flex',
  alignItems: 'flex-start',
  gap: '0.5rem',
  background: 'var(--red-soft)',
  border: '1px solid var(--red)',
  borderRadius: 'var(--radius-sm)',
  padding: '0.6875rem 0.875rem',
  fontSize: '0.825rem',
  lineHeight: 1.45,
  color: 'var(--red)',
  marginBottom: '1rem',
};

const fieldErrorStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '0.375rem',
  fontSize: '0.78rem',
  color: 'var(--red)',
  marginTop: '0.35rem',
};

const labelStyle = {
  display: 'block',
  fontSize: '0.8125rem',
  fontWeight: 600,
  color: 'var(--text-2)',
  marginBottom: '0.4rem',
};

const inputIconStyle = {
  position: 'absolute',
  left: '0.75rem',
  top: '50%',
  transform: 'translateY(-50%)',
  color: 'var(--text-4)',
  pointerEvents: 'none',
};

const pwToggleStyle = {
  position: 'absolute',
  right: '0.5rem',
  top: '50%',
  transform: 'translateY(-50%)',
  background: 'transparent',
  border: 'none',
  width: 30,
  height: 30,
  borderRadius: 'var(--radius-xs)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: 'var(--text-3)',
  cursor: 'pointer',
};

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function ForgotPasswordModal({ onClose, returnFocusRef }) {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState('idle'); // idle | loading | sent | error
  const [errMsg, setErrMsg] = useState('');
  const modalRef = useRef(null);
  const emailInputRef = useRef(null);
  const loadingRef = useRef(false);
  const isLoading = status === 'loading';

  useEffect(() => {
    loadingRef.current = isLoading;
  }, [isLoading]);

  useEffect(() => {
    const returnEl = returnFocusRef?.current;
    const previousActive = typeof document !== 'undefined' ? document.activeElement : null;
    emailInputRef.current?.focus();

    return () => {
      const target = returnEl || previousActive;
      if (target && typeof target.focus === 'function' && document.contains(target)) {
        target.focus();
      }
    };
  }, [returnFocusRef]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (!loadingRef.current) onClose();
        return;
      }

      if (e.key === 'Tab') {
        const container = modalRef.current;
        if (!container) return;
        const focusables = Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
          (el) => el.offsetParent !== null || el === document.activeElement
        );
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (e.shiftKey) {
          if (active === first || !container.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last || !container.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isLoading) return;
    const cleaned = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleaned)) {
      setErrMsg('Enter a valid email address.');
      return;
    }
    setErrMsg('');
    setStatus('loading');
    try {
      await apiClient.post('/auth/forgot-password', { email: cleaned });
      setStatus('sent');
    } catch (err) {
      setErrMsg(err?.message || 'Unable to send reset link. Please try again.');
      setStatus('error');
    }
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isLoading) onClose();
      }}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="forgot-password-title"
        className="modal"
        style={{
          padding: 'clamp(1.25rem, 4vw, 1.75rem)',
          maxWidth: 420,
          position: 'relative',
        }}
      >
        <button
          type="button"
          onClick={() => {
            if (!isLoading) onClose();
          }}
          disabled={isLoading}
          aria-label="Close modal"
          className="btn-ghost"
          style={{
            position: 'absolute',
            top: '1rem',
            right: '1rem',
            width: 32,
            height: 32,
            padding: 0,
            borderRadius: 'var(--radius-sm)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--text-3)',
          }}
        >
          <X size={16} aria-hidden="true" />
        </button>

        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: 'var(--radius-sm)',
            background: status === 'sent' ? 'var(--green-soft)' : 'var(--accent-soft)',
            border: `1px solid ${status === 'sent' ? 'var(--green)' : 'var(--accent-border)'}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '1.125rem',
          }}
        >
          {status === 'sent' ? (
            <CheckCircle2 size={19} style={{ color: 'var(--green)' }} aria-hidden="true" />
          ) : (
            <Mail size={19} style={{ color: 'var(--accent)' }} aria-hidden="true" />
          )}
        </div>

        {status === 'sent' ? (
          <div>
            <h2
              id="forgot-password-title"
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.5rem',
                fontWeight: 500,
                color: 'var(--text-1)',
                marginBottom: '0.5rem',
                paddingRight: '2rem',
              }}
            >
              Check your inbox.
            </h2>
            <p style={{ fontSize: '0.875rem', color: 'var(--text-3)', lineHeight: 1.6, marginBottom: '1.25rem' }}>
              If an account exists for <strong style={{ color: 'var(--text-1)', fontWeight: 600 }}>{email.trim().toLowerCase()}</strong>, we sent a password reset link. Check spam if it does not arrive within a minute.
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={onClose}
                className="btn-primary"
                style={{ padding: '0.6rem 1.1rem', fontSize: '0.85rem' }}
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => {
                  setStatus('idle');
                  setErrMsg('');
                }}
                className="btn-secondary"
                style={{ padding: '0.6rem 1rem', fontSize: '0.85rem' }}
              >
                Use another email
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            <h2
              id="forgot-password-title"
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.5rem',
                fontWeight: 500,
                color: 'var(--text-1)',
                marginBottom: '0.4rem',
                paddingRight: '2rem',
              }}
            >
              Reset your password.
            </h2>
            <p style={{ fontSize: '0.875rem', color: 'var(--text-3)', lineHeight: 1.55, marginBottom: '1.25rem' }}>
              Enter the email linked to your account and we will send a reset link.
            </p>

            {errMsg && (
              <div id="forgot-email-error" role="alert" style={errorBannerStyle}>
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
                <span>{errMsg}</span>
              </div>
            )}

            <div style={{ marginBottom: '1.125rem' }}>
              <label htmlFor="forgot-email" style={labelStyle}>
                Email address
              </label>
              <div style={{ position: 'relative' }}>
                <Mail size={15} style={inputIconStyle} aria-hidden="true" />
                <input
                  ref={emailInputRef}
                  id="forgot-email"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errMsg) setErrMsg('');
                  }}
                  placeholder="you@company.com"
                  autoComplete="email"
                  className="input"
                  aria-invalid={Boolean(errMsg)}
                  aria-describedby={errMsg ? 'forgot-email-error' : undefined}
                  style={{
                    width: '100%',
                    paddingLeft: '2.35rem',
                    borderColor: errMsg ? 'var(--red)' : undefined,
                  }}
                />
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', flexWrap: 'wrap' }}>
              <button
                type="submit"
                disabled={isLoading}
                className="btn-primary"
                style={{
                  flex: '1 1 160px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.45rem',
                  padding: '0.65rem 1rem',
                  fontSize: '0.875rem',
                }}
              >
                {isLoading ? (
                  <>
                    <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                    <span>Sending link…</span>
                  </>
                ) : (
                  <>
                    <span>Send reset link</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!isLoading) onClose();
                }}
                disabled={isLoading}
                className="btn-secondary"
                style={{ padding: '0.65rem 0.95rem', fontSize: '0.875rem' }}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default function Login() {
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [showPw, setShowPw] = useState(false);
  const [serverErr, setServerErr] = useState('');
  const [showForgot, setShowForgot] = useState(false);
  const forgotTriggerRef = useRef(null);

  const { login, loading } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawOAuthError = searchParams.get('error');
  const safeOAuthError = rawOAuthError ? getSafeAuthError(rawOAuthError) : '';
  const topErr = serverErr || safeOAuthError;

  const clearOAuthErrorParam = () => {
    if (searchParams.has('error')) {
      const next = new URLSearchParams(searchParams);
      next.delete('error');
      setSearchParams(next, { replace: true });
    }
  };

  const validate = () => {
    const next = {};
    if (!EMAIL_RE.test(form.email.trim())) next.email = 'Enter a valid email address.';
    if (!form.password) next.password = 'Password is required.';
    return next;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    clearOAuthErrorParam();
    const nextErrors = validate();
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    setServerErr('');
    const result = await login(form.email.trim().toLowerCase(), form.password);
    if (result?.success) {
      const fromPath = location.state?.from?.pathname;
      const redirectTo =
        typeof fromPath === 'string' && fromPath.startsWith('/') && !fromPath.startsWith('//')
          ? fromPath
          : '/';
      toast.success('Signed in.');
      navigate(redirectTo, { replace: true });
    } else {
      setServerErr(result?.message || 'Unable to sign in. Please try again.');
    }
  };

  const handleChange = (key) => (e) => {
    const value = e.target.value;
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: '' }));
    if (serverErr) setServerErr('');
    clearOAuthErrorParam();
  };

  return (
    <>
      {showForgot && (
        <ForgotPasswordModal
          onClose={() => setShowForgot(false)}
          returnFocusRef={forgotTriggerRef}
        />
      )}

      <AuthShell
        mode="login"
        title="Welcome back"
        subtitle="Sign in to access your diagrams, configs, and repos."
      >
        {topErr && (
          <div role="alert" style={errorBannerStyle}>
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
            <span>{topErr}</span>
          </div>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '0.5rem',
            marginBottom: '0.9rem',
          }}
        >
          <a
            href={buildApiUrl('/auth/google')}
            className="btn-secondary"
            style={{
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
              padding: '0.625rem 0.875rem',
              fontSize: '0.84rem',
              fontWeight: 500,
              width: '100%',
            }}
          >
            <GoogleMark />
            <span>Google</span>
          </a>
          <a
            href={buildApiUrl('/github/auth')}
            className="btn-secondary"
            style={{
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
              padding: '0.625rem 0.875rem',
              fontSize: '0.84rem',
              fontWeight: 500,
              width: '100%',
            }}
          >
            <GitHubMark />
            <span>GitHub</span>
          </a>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            marginBottom: '0.9rem',
          }}
        >
          <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.6875rem',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: 'var(--text-4)',
            }}
          >
            or email
          </span>
          <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
        </div>

        <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
          <div>
            <label htmlFor="login-email" style={labelStyle}>
              Email address
            </label>
            <div style={{ position: 'relative' }}>
              <Mail size={15} style={inputIconStyle} aria-hidden="true" />
              <input
                id="login-email"
                type="email"
                value={form.email}
                onChange={handleChange('email')}
                placeholder="you@company.com"
                autoComplete="email"
                className="input"
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'login-email-error' : undefined}
                style={{
                  width: '100%',
                  paddingLeft: '2.35rem',
                  borderColor: errors.email ? 'var(--red)' : undefined,
                }}
              />
            </div>
            {errors.email && (
              <p id="login-email-error" role="alert" style={fieldErrorStyle}>
                <AlertCircle size={13} aria-hidden="true" />
                <span>{errors.email}</span>
              </p>
            )}
          </div>

          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.5rem',
                marginBottom: '0.4rem',
              }}
            >
              <label htmlFor="login-password" style={{ ...labelStyle, marginBottom: 0 }}>
                Password
              </label>
              <button
                ref={forgotTriggerRef}
                type="button"
                onClick={() => setShowForgot(true)}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  fontSize: '0.78rem',
                  fontWeight: 500,
                  color: 'var(--accent)',
                  cursor: 'pointer',
                }}
              >
                Forgot password?
              </button>
            </div>
            <div style={{ position: 'relative' }}>
              <Lock size={15} style={inputIconStyle} aria-hidden="true" />
              <input
                id="login-password"
                type={showPw ? 'text' : 'password'}
                value={form.password}
                onChange={handleChange('password')}
                placeholder="Enter your password"
                autoComplete="current-password"
                className="input"
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'login-password-error' : undefined}
                style={{
                  width: '100%',
                  paddingLeft: '2.35rem',
                  paddingRight: '2.75rem',
                  borderColor: errors.password ? 'var(--red)' : undefined,
                }}
              />
              <button
                type="button"
                onClick={() => setShowPw((prev) => !prev)}
                aria-label={showPw ? 'Hide password' : 'Show password'}
                aria-pressed={showPw}
                style={pwToggleStyle}
              >
                {showPw ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
              </button>
            </div>
            {errors.password && (
              <p id="login-password-error" role="alert" style={fieldErrorStyle}>
                <AlertCircle size={13} aria-hidden="true" />
                <span>{errors.password}</span>
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary"
            style={{
              marginTop: '0.15rem',
              width: '100%',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.4rem',
              padding: '0.625rem 1rem',
              fontSize: '0.875rem',
            }}
          >
            {loading ? (
              <>
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                <span>Signing in…</span>
              </>
            ) : (
              <>
                <span>Sign in</span>
                <ArrowRight size={15} aria-hidden="true" />
              </>
            )}
          </button>
        </form>
      </AuthShell>
    </>
  );
}
