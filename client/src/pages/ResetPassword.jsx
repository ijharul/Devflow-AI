import { useState, useMemo, useRef, useEffect } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import apiClient from '../api/apiClient';
import { useToast } from '../context/ToastContext';
import AuthShell from '../components/common/AuthShell';
import {
  getPasswordScore,
  STRENGTH_LABELS,
  STRENGTH_COLORS,
} from '../utils/validation';
import {
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  Loader2,
} from 'lucide-react';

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
};

export default function ResetPassword() {
  const { token } = useParams();
  const trimmedToken = (token || '').trim();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [errorField, setErrorField] = useState(''); // '' | 'password' | 'confirm'
  const [isTokenError, setIsTokenError] = useState(false);
  const [success, setSuccess] = useState(false);

  const redirectTimerRef = useRef(null);
  const toast = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  const rawScore = useMemo(() => getPasswordScore(password), [password]);
  const score = Math.max(0, Math.min(4, Number(rawScore) || 0));
  const strengthLabel = STRENGTH_LABELS[score] || '';
  const strengthColor = STRENGTH_COLORS[score] || 'var(--border-hi)';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    if (!trimmedToken) {
      setError('This reset link is missing or invalid.');
      setErrorField('');
      setIsTokenError(true);
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      setErrorField('password');
      setIsTokenError(false);
      return;
    }
    if (password.length > 72) {
      setError('Password must be 72 characters or fewer.');
      setErrorField('password');
      setIsTokenError(false);
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      setErrorField('confirm');
      setIsTokenError(false);
      return;
    }

    setLoading(true);
    setError('');
    setErrorField('');
    setIsTokenError(false);
    try {
      await apiClient.post('/auth/reset-password', { token: trimmedToken, password });
      setSuccess(true);
      toast.success('Password updated. Redirecting to sign in.');
      redirectTimerRef.current = setTimeout(() => {
        navigate('/login', { replace: true });
      }, 3000);
    } catch (err) {
      const status = err?.status ?? err?.response?.status;
      const msg = err?.message || 'Failed to reset password. The link may have expired.';
      const tokenRelated =
        status !== 429 &&
        typeof status === 'number' &&
        status < 500 &&
        /token|link|expired|invalid|purpose/i.test(msg);
      setIsTokenError(tokenRelated);
      setErrorField(
        status === 400 && !tokenRelated && /password/i.test(msg) ? 'password' : ''
      );
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Choose a new password."
      subtitle="Set a new password with at least 8 characters to restore access to your workspace."
      footer={
        <Link
          to="/login"
          style={{
            color: 'var(--accent)',
            fontWeight: 600,
            textDecoration: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
          }}
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span>Back to sign in</span>
        </Link>
      }
    >
      {!trimmedToken ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.125rem' }}>
          <div role="alert" style={errorBannerStyle}>
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
            <span>This password reset link is missing or invalid. Please request a new one from sign in.</span>
          </div>
          <Link
            to="/login"
            className="btn-primary"
            style={{
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.45rem',
              padding: '0.675rem 1rem',
              fontSize: '0.875rem',
              width: '100%',
            }}
          >
            <span>Request a new reset link</span>
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      ) : success ? (
        <div style={{ padding: '0.5rem 0' }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 'var(--radius-sm)',
              background: 'var(--green-soft)',
              border: '1px solid var(--green)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '1.125rem',
            }}
          >
            <CheckCircle2 size={21} style={{ color: 'var(--green)' }} aria-hidden="true" />
          </div>
          <h2
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: '1.5rem',
              fontWeight: 500,
              color: 'var(--text-1)',
              marginBottom: '0.5rem',
            }}
          >
            Password updated.
          </h2>
          <p
            style={{
              fontSize: '0.9rem',
              color: 'var(--text-3)',
              lineHeight: 1.6,
              marginBottom: '1.5rem',
            }}
          >
            Your password has been saved. Redirecting you to sign in…
          </p>
          <Link
            to="/login"
            className="btn-primary"
            style={{
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.45rem',
              padding: '0.675rem 1rem',
              fontSize: '0.9rem',
              width: '100%',
            }}
          >
            <span>Continue to sign in</span>
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {error && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div id="reset-password-error" role="alert" style={errorBannerStyle}>
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
                <span>{error}</span>
              </div>
              {isTokenError && (
                <Link
                  to="/login"
                  style={{
                    fontSize: '0.8rem',
                    fontWeight: 500,
                    color: 'var(--accent)',
                    textDecoration: 'none',
                  }}
                >
                  Request a new reset link
                </Link>
              )}
            </div>
          )}

          <div>
            <label htmlFor="reset-password" style={labelStyle}>
              New password
            </label>
            <div style={{ position: 'relative' }}>
              <Lock size={15} style={inputIconStyle} aria-hidden="true" />
              <input
                id="reset-password"
                type={showPw ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError('');
                  if (errorField) setErrorField('');
                  if (isTokenError) setIsTokenError(false);
                }}
                placeholder="Minimum 8 characters"
                autoComplete="new-password"
                maxLength={72}
                className="input"
                aria-invalid={errorField === 'password'}
                aria-describedby={errorField === 'password' ? 'reset-password-error' : undefined}
                style={{
                  width: '100%',
                  paddingLeft: '2.35rem',
                  paddingRight: '2.75rem',
                  borderColor: errorField === 'password' ? 'var(--red)' : undefined,
                }}
              />
              <button
                type="button"
                onClick={() => setShowPw((prev) => !prev)}
                aria-label={showPw ? 'Hide new password' : 'Show new password'}
                aria-pressed={showPw}
                style={pwToggleStyle}
              >
                {showPw ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
              </button>
            </div>

            {password.length > 0 && (
              <div style={{ marginTop: '0.55rem' }} aria-live="polite">
                <div style={{ display: 'flex', gap: '0.25rem' }}>
                  {[1, 2, 3, 4].map((step) => (
                    <span
                      key={step}
                      style={{
                        flex: 1,
                        height: 3,
                        borderRadius: 99,
                        background: step <= score ? strengthColor : 'var(--border)',
                      }}
                    />
                  ))}
                </div>
                {strengthLabel && (
                  <p
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.6875rem',
                      color: strengthColor,
                      marginTop: '0.3rem',
                    }}
                  >
                    Strength: {strengthLabel}
                  </p>
                )}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="reset-confirm-password" style={labelStyle}>
              Confirm new password
            </label>
            <div style={{ position: 'relative' }}>
              <Lock size={15} style={inputIconStyle} aria-hidden="true" />
              <input
                id="reset-confirm-password"
                type={showConfirmPw ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError('');
                  if (errorField) setErrorField('');
                  if (isTokenError) setIsTokenError(false);
                }}
                placeholder="Repeat new password"
                autoComplete="new-password"
                maxLength={72}
                className="input"
                aria-invalid={errorField === 'confirm'}
                aria-describedby={errorField === 'confirm' ? 'reset-password-error' : undefined}
                style={{
                  width: '100%',
                  paddingLeft: '2.35rem',
                  paddingRight: '2.75rem',
                  borderColor: errorField === 'confirm' ? 'var(--red)' : undefined,
                }}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPw((prev) => !prev)}
                aria-label={showConfirmPw ? 'Hide confirm password' : 'Show confirm password'}
                aria-pressed={showConfirmPw}
                style={pwToggleStyle}
              >
                {showConfirmPw ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary"
            style={{
              marginTop: '0.25rem',
              width: '100%',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.45rem',
              padding: '0.7rem 1rem',
              fontSize: '0.9rem',
            }}
          >
            {loading ? (
              <>
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                <span>Updating password…</span>
              </>
            ) : (
              <>
                <span>Reset password</span>
                <ArrowRight size={15} aria-hidden="true" />
              </>
            )}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
