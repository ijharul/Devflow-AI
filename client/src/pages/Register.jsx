import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import AuthShell from '../components/common/AuthShell';
import { buildApiUrl } from '../utils/apiBase';
import {
  EMAIL_RE,
  getPasswordScore,
  STRENGTH_LABELS,
  STRENGTH_COLORS,
} from '../utils/validation';
import {
  User,
  Mail,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  Check,
  ArrowRight,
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

const fieldErrorStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '0.375rem',
  fontSize: '0.78rem',
  color: 'var(--red)',
  marginTop: '0.35rem',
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
  marginBottom: '1rem',
};

export default function Register() {
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [showPw, setShowPw] = useState(false);
  const [serverErr, setServerErr] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);

  const { register, loading } = useAuth();
  const toast = useToast();

  const rawScore = useMemo(() => getPasswordScore(form.password), [form.password]);
  const score = Math.max(0, Math.min(4, Number(rawScore) || 0));
  const isTooWeak = form.password.length > 0 && score === 0;
  const strengthLabel = isTooWeak ? 'Too weak' : (STRENGTH_LABELS[score] || '');
  const strengthColor = isTooWeak ? 'var(--red)' : (STRENGTH_COLORS[score] || 'var(--border-hi)');

  const passwordRules = useMemo(
    () => [
      { id: 'len', label: '8+ characters', met: form.password.length >= 8 },
      { id: 'case', label: 'Upper & lowercase', met: /[a-z]/.test(form.password) && /[A-Z]/.test(form.password) },
      { id: 'num', label: 'Number', met: /[0-9]/.test(form.password) },
      { id: 'sym', label: 'Symbol', met: /[^A-Za-z0-9]/.test(form.password) },
    ],
    [form.password]
  );

  const validate = () => {
    const next = {};
    const trimmedName = form.name.trim();
    if (trimmedName.length < 2) next.name = 'Name must be at least 2 characters.';
    else if (trimmedName.length > 50) next.name = 'Name must be 50 characters or fewer.';
    if (!EMAIL_RE.test(form.email.trim())) next.email = 'Enter a valid email address.';
    if (form.password.length < 8) next.password = 'Password must be at least 8 characters.';
    else if (form.password.length > 72) next.password = 'Password must be 72 characters or fewer.';
    return next;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    const nextErrors = validate();
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    setServerErr('');
    const result = await register(
      form.name.trim(),
      form.email.trim().toLowerCase(),
      form.password
    );
    if (result?.success) {
      setIsSuccess(true);
      toast.success('Account created. You can sign in now.');
    } else {
      setServerErr(result?.message || 'Unable to create account. Please try again.');
    }
  };

  const handleChange = (key) => (e) => {
    const value = e.target.value;
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: '' }));
    if (serverErr) setServerErr('');
  };

  return (
    <AuthShell
      mode="register"
      title="Create your account"
      subtitle="Save diagrams, configs, debug notes, and GitHub repos."
    >
      {isSuccess ? (
        <div style={{ textAlign: 'left', padding: '0.5rem 0' }}>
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
            Account created.
          </h2>
          <p
            style={{
              fontSize: '0.9rem',
              color: 'var(--text-3)',
              lineHeight: 1.6,
              marginBottom: '1.5rem',
            }}
          >
            Your workspace account for <strong style={{ color: 'var(--text-1)', fontWeight: 600 }}>{form.email.trim().toLowerCase()}</strong> is ready. Sign in to continue.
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
              padding: '0.675rem 1.25rem',
              fontSize: '0.9rem',
              width: '100%',
            }}
          >
            <span>Go to sign in</span>
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <>
          {serverErr && (
            <div role="alert" style={errorBannerStyle}>
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              <span>{serverErr}</span>
            </div>
          )}

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '0.5rem',
              marginBottom: '0.65rem',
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
              marginBottom: '0.65rem',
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

          <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
            <div>
              <label htmlFor="register-name" style={labelStyle}>
                Full name
              </label>
              <div style={{ position: 'relative' }}>
                <User size={15} style={inputIconStyle} aria-hidden="true" />
                <input
                  id="register-name"
                  type="text"
                  value={form.name}
                  onChange={handleChange('name')}
                  placeholder="Alex Rivera"
                  autoComplete="name"
                  maxLength={50}
                  className="input"
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? 'register-name-error' : undefined}
                  style={{
                    width: '100%',
                    paddingLeft: '2.35rem',
                    borderColor: errors.name ? 'var(--red)' : undefined,
                  }}
                />
              </div>
              {errors.name && (
                <p id="register-name-error" role="alert" style={fieldErrorStyle}>
                  <AlertCircle size={13} aria-hidden="true" />
                  <span>{errors.name}</span>
                </p>
              )}
            </div>

            <div>
              <label htmlFor="register-email" style={labelStyle}>
                Email address
              </label>
              <div style={{ position: 'relative' }}>
                <Mail size={15} style={inputIconStyle} aria-hidden="true" />
                <input
                  id="register-email"
                  type="email"
                  value={form.email}
                  onChange={handleChange('email')}
                  placeholder="you@company.com"
                  autoComplete="email"
                  className="input"
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? 'register-email-error' : undefined}
                  style={{
                    width: '100%',
                    paddingLeft: '2.35rem',
                    borderColor: errors.email ? 'var(--red)' : undefined,
                  }}
                />
              </div>
              {errors.email && (
                <p id="register-email-error" role="alert" style={fieldErrorStyle}>
                  <AlertCircle size={13} aria-hidden="true" />
                  <span>{errors.email}</span>
                </p>
              )}
            </div>

            <div>
              <label htmlFor="register-password" style={labelStyle}>
                Password
              </label>
              <div style={{ position: 'relative' }}>
                <Lock size={15} style={inputIconStyle} aria-hidden="true" />
                <input
                  id="register-password"
                  type={showPw ? 'text' : 'password'}
                  value={form.password}
                  onChange={handleChange('password')}
                  placeholder="Minimum 8 characters"
                  autoComplete="new-password"
                  maxLength={72}
                  className="input"
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? 'register-password-error register-password-rules' : 'register-password-rules'}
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

              {form.password.length > 0 && (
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

              <ul
                id="register-password-rules"
                style={{
                  listStyle: 'none',
                  padding: 0,
                  margin: '0.35rem 0 0',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '0.2rem 0.7rem',
                }}
              >
                {passwordRules.map((rule) => (
                  <li
                    key={rule.id}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.25rem',
                      fontSize: '0.69rem',
                      color: rule.met ? 'var(--green)' : 'var(--text-4)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {rule.met ? (
                      <Check size={12} style={{ flexShrink: 0 }} aria-hidden="true" />
                    ) : (
                      <span
                        aria-hidden="true"
                        style={{
                          width: 6,
                          height: 6,
                          margin: '0 3px',
                          borderRadius: '50%',
                          background: 'var(--border-hi)',
                          flexShrink: 0,
                        }}
                      />
                    )}
                    <span>{rule.label}</span>
                  </li>
                ))}
              </ul>

              {errors.password && (
                <p id="register-password-error" role="alert" style={fieldErrorStyle}>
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
                marginTop: '0.2rem',
                width: '100%',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.4rem',
                padding: '0.6rem 1rem',
                fontSize: '0.875rem',
              }}
            >
              {loading ? (
                <>
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                  <span>Creating account…</span>
                </>
              ) : (
                <>
                  <span>Create account</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </>
              )}
            </button>

            <p
              style={{
                fontSize: '0.69rem',
                color: 'var(--text-4)',
                textAlign: 'center',
                lineHeight: 1.3,
              }}
            >
              Responsible workspace usage applies.
            </p>
          </form>
        </>
      )}
    </AuthShell>
  );
}
