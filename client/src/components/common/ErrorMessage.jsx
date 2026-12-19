import { useState } from 'react';
import { AlertCircle, RefreshCw, X } from 'lucide-react';

export default function ErrorMessage({ message, onRetry, onDismiss }) {
  const [dismissed, setDismissed] = useState(false);
  const [prevMessage, setPrevMessage] = useState(message);

  if (message !== prevMessage) {
    setPrevMessage(message);
    setDismissed(false);
  }

  if (!message || dismissed) return null;

  const displayMessage =
    typeof message === 'string' ? message : message?.message || String(message);

  const handleDismiss = () => {
    setDismissed(true);
    if (typeof onDismiss === 'function') {
      onDismiss();
    }
  };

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

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', flexShrink: 0 }}>
        {typeof onRetry === 'function' ? (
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

        <button
          type="button"
          onClick={handleDismiss}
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
            opacity: 0.8,
          }}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
