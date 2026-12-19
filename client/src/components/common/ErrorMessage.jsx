import { AlertCircle, RefreshCw, X } from 'lucide-react';

export default function ErrorMessage({ message, onRetry, onDismiss }) {
  if (!message) return null;

  const displayMessage =
    typeof message === 'string' ? message : message?.message || String(message);
  const hasRetry = typeof onRetry === 'function';
  const hasDismiss = typeof onDismiss === 'function';

  return (
    <div
      className="alert alert-error"
      role="alert"
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: '0.625rem',
        marginTop: '1rem',
      }}
    >
      <AlertCircle
        size={16}
        aria-hidden="true"
        style={{ flexShrink: 0, marginTop: 2, color: 'var(--red)' }}
      />

      <span style={{ flex: 1, minWidth: 0, lineHeight: 1.5, overflowWrap: 'anywhere' }}>
        {displayMessage}
      </span>

      {hasRetry || hasDismiss ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', flexShrink: 0 }}>
          {hasRetry ? (
            <button
              type="button"
              className="btn-secondary"
              onClick={onRetry}
              style={{
                padding: '0.25rem 0.6rem',
                fontSize: '0.75rem',
                minHeight: 30,
                gap: '0.35rem',
              }}
            >
              <RefreshCw size={12} aria-hidden="true" />
              <span>Retry</span>
            </button>
          ) : null}

          {hasDismiss ? (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss error"
              title="Dismiss error"
              style={{
                width: 32,
                height: 32,
                borderRadius: 'var(--radius-xs)',
                border: 'none',
                background: 'transparent',
                color: 'var(--red)',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <X size={15} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
