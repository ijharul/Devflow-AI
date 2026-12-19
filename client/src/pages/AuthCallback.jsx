import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import apiClient from '../api/apiClient';
import { getSafeAuthError } from '../utils/validation';
import { Loader2, AlertCircle, ArrowLeft } from 'lucide-react';

function safeClearAuthStorage() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('devflow_token');
      localStorage.removeItem('devflow_user');
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export default function AuthCallback() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { loginWithToken } = useAuth();

  // Capture callback parameters once before stripping them from the URL bar
  // so React StrictMode effect re-invocations can still complete verification.
  const [initialParams] = useState(() => ({
    oauthError: searchParams.get('error'),
    token: searchParams.get('token')?.trim() || '',
    fallbackName: searchParams.get('name')?.trim() || '',
  }));

  const [showFallback, setShowFallback] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const fallbackTimer = setTimeout(() => {
      setShowFallback(true);
    }, 4000);

    return () => {
      clearTimeout(fallbackTimer);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function completeAuth() {
      const { oauthError, token, fallbackName } = initialParams;

      if (typeof window !== 'undefined' && (window.location.search || window.location.hash)) {
        window.history.replaceState(null, '', '/auth/callback');
      }

      if (oauthError) {
        const safeMsg = getSafeAuthError(oauthError) || 'Authentication failed. Please try again.';
        if (active && !controller.signal.aborted) {
          setErrorMsg(safeMsg);
          navigate(`/login?error=${encodeURIComponent(oauthError)}`, { replace: true });
        }
        return;
      }

      if (!token) {
        if (active && !controller.signal.aborted) {
          setErrorMsg(getSafeAuthError('oauth_failed') || 'Authentication failed. Please try again.');
          navigate('/login?error=oauth_failed', { replace: true });
        }
        return;
      }

      try {
        const res = await apiClient.get('/auth/me', {
          headers: { Authorization: `Bearer ${token}` },
          cache: false,
          signal: controller.signal,
        });

        if (!active || controller.signal.aborted) return;

        const me = res?.data?.user || res?.data?.data || null;
        const userId = me?.id || me?._id;
        const userEmail = typeof me?.email === 'string' ? me.email.trim() : '';

        if (userId && userEmail) {
          loginWithToken(token, {
            id: userId,
            name: typeof me.name === 'string' && me.name.trim() ? me.name.trim() : fallbackName,
            email: userEmail,
          });
          navigate('/', { replace: true });
          return;
        }
      } catch (err) {
        if (
          !active ||
          controller.signal.aborted ||
          err?.code === 'ERR_CANCELED' ||
          err?.name === 'AbortError' ||
          err?.name === 'CanceledError'
        ) {
          return;
        }
      }

      if (!active || controller.signal.aborted) return;

      safeClearAuthStorage();
      setErrorMsg(getSafeAuthError('oauth_failed') || 'Authentication failed. Please try again.');
      navigate('/login?error=oauth_failed', { replace: true });
    }

    completeAuth();

    return () => {
      active = false;
      controller.abort();
    };
  }, [initialParams, loginWithToken, navigate]);

  return (
    <main
      style={{
        minHeight: '100vh',
        background: 'var(--bg)',
        color: 'var(--text-1)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.5rem',
      }}
    >
      <div
        role={errorMsg ? 'alert' : 'status'}
        aria-live={errorMsg ? 'assertive' : 'polite'}
        className="card"
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-xl)',
          padding: '2rem',
          width: '100%',
          maxWidth: 380,
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '0.875rem',
        }}
      >
        {errorMsg ? (
          <>
            <AlertCircle size={24} style={{ color: 'var(--red)' }} aria-hidden="true" />
            <p style={{ fontSize: '0.925rem', fontWeight: 600, color: 'var(--text-1)' }}>
              Sign-in could not be completed
            </p>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-3)', lineHeight: 1.5 }}>
              {errorMsg}
            </p>
            <Link
              to="/login"
              className="btn-secondary"
              style={{
                marginTop: '0.5rem',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                fontSize: '0.84rem',
                padding: '0.55rem 1rem',
              }}
            >
              <ArrowLeft size={14} aria-hidden="true" />
              <span>Return to sign in</span>
            </Link>
          </>
        ) : (
          <>
            <Loader2
              size={24}
              className="animate-spin"
              style={{ color: 'var(--accent)' }}
              aria-hidden="true"
            />
            <div>
              <p style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-1)', marginBottom: '0.25rem' }}>
                Signing you in…
              </p>
              <p
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.72rem',
                  color: 'var(--text-4)',
                }}
              >
                Completing session handoff
              </p>
            </div>
            {showFallback && (
              <Link
                to="/login"
                style={{
                  marginTop: '0.5rem',
                  fontSize: '0.8rem',
                  color: 'var(--accent)',
                  fontWeight: 500,
                  textDecoration: 'none',
                }}
              >
                Taking too long? Return to sign in
              </Link>
            )}
          </>
        )}
      </div>
    </main>
  );
}
