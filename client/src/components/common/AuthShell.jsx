import { Link } from 'react-router-dom';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import AuthBackdrop from './AuthBackdrop';

function BrandMark() {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.55rem' }}>
      <svg
        width="26"
        height="26"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect width="32" height="32" rx="8" fill="var(--ink)" />
        <path
          d="M9.25 10H13C14.657 10 16 11.343 16 13V19C16 20.657 14.657 22 13 22H9.25"
          stroke="var(--ink-text)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M16 16H22.25"
          stroke="var(--ink-text)"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="9.25" cy="10" r="2.75" fill="var(--ink-text)" />
        <circle cx="9.25" cy="22" r="2.75" fill="var(--ink-text)" />
        <circle cx="22.25" cy="16" r="3.25" fill="var(--accent)" />
      </svg>
      <span
        style={{
          fontFamily: 'var(--font-sans)',
          fontSize: '0.975rem',
          fontWeight: 700,
          letterSpacing: '-0.02em',
          color: 'var(--text-1)',
        }}
      >
        DevFlow
      </span>
    </span>
  );
}

export default function AuthShell({
  title,
  subtitle,
  mode,
  children,
  footer,
}) {
  const { isDark, toggleTheme } = useTheme();
  const showSwitcher = mode === 'login' || mode === 'register';

  return (
    <div className="auth-canvas">
      <AuthBackdrop />

      <header className="auth-topbar">
        <Link to="/login" style={{ textDecoration: 'none' }} aria-label="DevFlow home">
          <BrandMark />
        </Link>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          className="icon-btn"
        >
          {isDark ? <Sun size={15} /> : <Moon size={15} />}
        </button>
      </header>

      <main className="auth-stage">
        <div key={mode || 'default'} className="auth-card-clean">
          {showSwitcher && (
            <nav className="auth-segmented" aria-label="Authentication mode">
              <Link
                to="/login"
                className={`auth-seg-btn${mode === 'login' ? ' active' : ''}`}
                aria-current={mode === 'login' ? 'page' : undefined}
              >
                Sign in
              </Link>
              <Link
                to="/register"
                className={`auth-seg-btn${mode === 'register' ? ' active' : ''}`}
                aria-current={mode === 'register' ? 'page' : undefined}
              >
                Create account
              </Link>
            </nav>
          )}

          <div style={{ marginBottom: '0.9rem' }}>
            <h1
              style={{
                fontFamily: 'var(--font-sans)',
                fontSize: '1.35rem',
                fontWeight: 700,
                lineHeight: 1.25,
                letterSpacing: '-0.025em',
                color: 'var(--text-1)',
                margin: 0,
              }}
            >
              {title}
            </h1>
            {subtitle ? (
              <p
                style={{
                  fontSize: '0.835rem',
                  color: 'var(--text-3)',
                  lineHeight: 1.45,
                  marginTop: '0.3rem',
                }}
              >
                {subtitle}
              </p>
            ) : null}
          </div>

          <div>{children}</div>

          {footer ? (
            <div
              style={{
                marginTop: '1rem',
                paddingTop: '0.875rem',
                borderTop: '1px solid var(--border-sub)',
                fontSize: '0.8rem',
                color: 'var(--text-3)',
                textAlign: 'center',
              }}
            >
              {footer}
            </div>
          ) : null}
        </div>
      </main>

      <footer className="auth-footer-bar">
        <span>DevFlow &middot; Architecture, DevOps &amp; Debugging Workspace</span>
      </footer>
    </div>
  );
}
