import { useState } from 'react';
import { User, Terminal } from 'lucide-react';
import SafeMarkdown from '../common/SafeMarkdown';
import CopyButton from '../common/CopyButton';

function formatTimestamp(raw) {
  if (!raw) return null;
  const date = raw instanceof Date ? raw : new Date(raw);
  if (Number.isNaN(date.getTime())) return null;
  return {
    iso: date.toISOString(),
    display: date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

export default function MessageBubble({ message }) {
  const [showActions, setShowActions] = useState(false);

  if (!message) return null;

  const isUser = message.role === 'user';
  const safeContent =
    typeof message.content === 'string'
      ? message.content
      : message.content == null
        ? ''
        : String(message.content);
  const timestamp = formatTimestamp(message.timestamp ?? message.createdAt);

  return (
    <article
      className="animate-fade-up"
      aria-label={isUser ? 'User message' : 'Assistant message'}
      onMouseEnter={() => setShowActions(true)}
      onMouseLeave={() => setShowActions(false)}
      onFocus={() => setShowActions(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setShowActions(false);
        }
      }}
      style={{
        display: 'flex',
        gap: '0.75rem',
        flexDirection: isUser ? 'row-reverse' : 'row',
        alignItems: 'flex-start',
      }}
    >
      {/* Role indicator */}
      <div
        aria-hidden="true"
        style={{
          width: 30,
          height: 30,
          borderRadius: 'var(--radius-sm)',
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: isUser ? 'var(--ink)' : 'var(--accent-soft)',
          border: `1px solid ${isUser ? 'var(--ink)' : 'var(--accent-border)'}`,
          color: isUser ? 'var(--ink-text)' : 'var(--accent)',
        }}
      >
        {isUser ? <User size={14} strokeWidth={2} /> : <Terminal size={14} strokeWidth={2} />}
      </div>

      {/* Bubble + metadata */}
      <div
        style={{
          maxWidth: 'min(78%, 48rem)',
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: isUser ? 'flex-end' : 'flex-start',
          gap: '0.3rem',
        }}
      >
        <div
          style={{
            width: '100%',
            borderRadius: isUser
              ? 'var(--radius-lg) var(--radius-xs) var(--radius-lg) var(--radius-lg)'
              : 'var(--radius-xs) var(--radius-lg) var(--radius-lg) var(--radius-lg)',
            padding: '0.75rem 1rem',
            fontSize: '0.875rem',
            lineHeight: 1.65,
            background: isUser ? 'var(--ink)' : 'var(--bg-elevated)',
            border: `1px solid ${isUser ? 'var(--ink)' : 'var(--border)'}`,
            color: isUser ? 'var(--ink-text)' : 'var(--text-1)',
            boxShadow: 'var(--shadow-xs)',
            overflowWrap: 'anywhere',
          }}
        >
          {isUser ? (
            <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{safeContent}</div>
          ) : (
            <SafeMarkdown content={safeContent} />
          )}
        </div>

        {/* Footer metadata & copy action */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0 0.25rem',
            flexDirection: isUser ? 'row-reverse' : 'row',
          }}
        >
          <span
            style={{
              fontSize: '0.68rem',
              fontWeight: 600,
              color: 'var(--text-4)',
              letterSpacing: '0.02em',
            }}
          >
            {isUser ? 'You' : 'DevFlow'}
          </span>

          {timestamp && (
            <time
              dateTime={timestamp.iso}
              style={{
                fontSize: '0.68rem',
                color: 'var(--text-4)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {timestamp.display}
            </time>
          )}

          {safeContent.length > 0 && (
            <div
              style={{
                opacity: showActions ? 1 : 0.62,
                transition: 'opacity 0.15s ease',
              }}
            >
              <CopyButton
                text={safeContent}
                label="Copy"
                copiedLabel="Copied"
                size={12}
                ariaLabel="Copy message"
                className="btn-ghost"
                style={{ padding: '0.2rem 0.45rem', fontSize: '0.68rem' }}
              />
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
