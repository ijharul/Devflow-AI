import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import apiClient from '../api/apiClient';
import { getSafeAuthError } from '../utils/validation';
import { Loader2, AlertCircle, ArrowLeft } from 'lucide-react';

export default function AuthCallback() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { loginWithToken, refreshUser } = useAuth();
  const handledRef = useRef(false);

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
    if (handledRef.current) return;
    handledRef.current = true;

    let active = true;

    async function completeAuth() {
      const oauthError = searchParams.get('error');
      if (oauthError) {
        const safeMsg = getSafeAuthError(oauthError) || 'Authentication failed. Please try again.';
        if (active) setErrorMsg(safeMsg);
        navigate(`/login?error=${encodeURIComponent(oauthError)}`, { replace: true });
        return;
      }

      const token = searchParams.get('token')?.trim();
      const id = searchParams.get('id')?.trim() || '';
      const name = searchParams.get('name')?.trim() || '';
      const email = searchParams.get('email')?.trim() || '';

      if (!token) {
        if (active) setErrorMsg(getSafeAuthError('oauth_failed') || 'Authentication failed. Please try again.');
        navigate('/login?error=oauth_failed', { replace: true });
        return;
      }

      if (id && name && email) {
        loginWithToken(token, { id, name, email });
        if (active) navigate('/', { replace: true });
        return;
      }

      const partialUser = (id || name || email)
        ? { ...(id ? { id } : {}), ...(name ? { name } : {}), ...(email ? { email } : {}) }
        : null;

      try {
        localStorage.setItem('devflow_token', token);
        const res = await apiClient.get('/auth/me', {
          headers: { Authorization: `Bearer ${token}` },
          cache: false,
        });
        const me = res?.data?.user || res?.data?.data || null;
        if (me && (me.id || me._id)) {
          loginWithToken(token, {
            id: me.id || me._id,
            name: me.name || name,
            email: me.email || email,
          });
          if (active) navigate('/', { replace: true });
          return;
        }
      } catch {
        // Fall through to partial-user / refreshUser recovery
      }

      if (typeof refreshUser === 'function') {
        try {
          loginWithToken(token, partialUser);
          await refreshUser();
          if (localStorage.getItem('devflow_user') && localStorage.getItem('devflow_user') !== 'null') {
            if (active) navigate('/', { replace: true });
            return;
          }
        } catch {
          // Clear invalid session below
        }
      }

      localStorage.removeItem('devflow_token');
      localStorage.removeItem('devflow_user');
      if (active) {
        setErrorMsg(getSafeAuthError('oauth_failed') || 'Authentication failed. Please try again.');
        navigate('/login?error=oauth_failed', { replace: true });
      }
    }

    completeAuth();

    return () => {
      active = false;
    };
  }, [searchParams, loginWithToken, refreshUser, navigate]);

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
        aria-live="polite"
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
