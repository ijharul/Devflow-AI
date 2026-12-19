import { useId } from 'react';
import { Compass, Send, Lightbulb } from 'lucide-react';

const MAX_CHARS = 500;

const EXAMPLES = [
  {
    label: 'Real-time chat app',
    prompt: 'Design a real-time chat app like WhatsApp',
  },
  {
    label: 'URL shortener',
    prompt: 'Design a URL shortener like Bitly',
  },
  {
    label: 'Video streaming platform',
    prompt: 'Design a video streaming platform like YouTube',
  },
  {
    label: 'E-commerce platform',
    prompt: 'Design an e-commerce platform like Amazon',
  },
  {
    label: 'Ride-sharing service',
    prompt: 'Design a ride-sharing service like Uber',
  },
];

function getShortcutHint() {
  if (typeof navigator === 'undefined') return 'Ctrl+↵';
  const uaPlatform = navigator.userAgentData?.platform;
  if (typeof uaPlatform === 'string' && uaPlatform) {
    return /mac|iphone|ipad|ipod/i.test(uaPlatform) ? '⌘↵' : 'Ctrl+↵';
  }
  return /Mac|iPhone|iPad|iPod/i.test(navigator.userAgent || '') ? '⌘↵' : 'Ctrl+↵';
}

export default function PromptInput({ value, onChange, onSubmit, loading }) {
  const inputId = useId();
  const counterId = useId();
  const safeValue = typeof value === 'string' ? value : '';
  const charPct = Math.min(100, Math.max(0, Math.round((safeValue.length / MAX_CHARS) * 100)));
  const shortcutHint = getShortcutHint();
  const canSubmit = !loading && safeValue.trim().length > 0;

  const meterColor =
    charPct >= 95 ? 'var(--red)' : charPct > 80 ? 'var(--yellow)' : 'var(--accent)';

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (canSubmit && typeof onSubmit === 'function') {
        onSubmit();
      }
    }
  };

  return (
    <div className="section" style={{ marginBottom: '1.5rem' }}>
      {/* Header row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.625rem',
          marginBottom: '0.875rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
          <div
            aria-hidden="true"
            style={{
              width: 28,
              height: 28,
              background: 'var(--accent-soft)',
              border: '1px solid var(--accent-border)',
              borderRadius: 'var(--radius-sm)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--accent)',
              flexShrink: 0,
            }}
          >
            <Compass size={14} strokeWidth={2} />
          </div>
          <label
            htmlFor={inputId}
            className="eyebrow"
            style={{
              color: 'var(--text-1)',
              cursor: 'pointer',
              letterSpacing: '0.07em',
            }}
          >
            Describe your system
          </label>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <div
            aria-hidden="true"
            style={{
              width: 64,
              height: 4,
              background: 'var(--bg-muted)',
              border: '1px solid var(--border-sub)',
              borderRadius: 99,
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                height: '100%',
                width: `${charPct}%`,
                background: meterColor,
                borderRadius: 99,
                transition: 'width 0.18s ease, background-color 0.18s ease',
              }}
            />
          </div>
          <span
            id={counterId}
            style={{
              fontSize: '0.7rem',
              fontFamily: 'var(--font-mono)',
              color: charPct >= 95 ? 'var(--red)' : 'var(--text-4)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {safeValue.length}/{MAX_CHARS}
          </span>
        </div>
      </div>

      <textarea
        id={inputId}
        aria-describedby={counterId}
        value={safeValue}
        onChange={(e) => typeof onChange === 'function' && onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="e.g. Design a real-time chat application with message delivery receipts, user presence, media sharing, and group chats..."
        maxLength={MAX_CHARS}
        rows={4}
        className="textarea"
        style={{ marginBottom: '1rem', width: '100%', lineHeight: 1.65 }}
      />

      {/* Example prompts */}
      <div style={{ marginBottom: '1.25rem' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.375rem',
            marginBottom: '0.55rem',
          }}
        >
          <Lightbulb size={12} style={{ color: 'var(--text-4)' }} aria-hidden="true" />
          <span className="eyebrow">Quick examples</span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
          {EXAMPLES.map((example) => {
            const isSelected = safeValue.trim() === example.prompt;
            return (
              <button
                key={example.label}
                type="button"
                aria-pressed={isSelected}
                onClick={() => typeof onChange === 'function' && onChange(example.prompt)}
                className={`chip${isSelected ? ' active' : ''}`}
              >
                {example.label}
              </button>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        onClick={() => canSubmit && typeof onSubmit === 'function' && onSubmit()}
        disabled={!canSubmit}
        aria-busy={Boolean(loading)}
        className="btn-accent"
        style={{ width: '100%', padding: '0.78rem 1rem', fontSize: '0.875rem' }}
      >
        {loading ? (
          <>
            <span className="spinner spinner-sm" aria-hidden="true" />
            <span>Generating architecture…</span>
          </>
        ) : (
          <>
            <Send size={14} aria-hidden="true" />
            <span>Generate Architecture</span>
            <kbd
              className="hidden sm:inline-flex"
              style={{
                alignItems: 'center',
                fontSize: '0.68rem',
                fontFamily: 'var(--font-mono)',
                color: 'inherit',
                fontWeight: 600,
                marginLeft: 4,
                padding: '1px 5px',
                borderRadius: 'var(--radius-xs)',
                background: 'color-mix(in srgb, currentColor 10%, transparent)',
                border: '1px solid color-mix(in srgb, currentColor 38%, transparent)',
              }}
            >
              {shortcutHint}
            </kbd>
          </>
        )}
      </button>
    </div>
  );
}
