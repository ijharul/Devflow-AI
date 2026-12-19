export default function LoadingSpinner({
  message = 'Working on it…',
  detail = 'This usually takes a few seconds.',
  compact = false,
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      style={
        compact
          ? {
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'flex-start',
              padding: '0.25rem 0',
              gap: '0.75rem',
              textAlign: 'left',
              minWidth: 0,
            }
          : {
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '3rem 1.5rem',
              gap: '1rem',
              textAlign: 'center',
            }
      }
    >
      <span className={compact ? 'spinner' : 'spinner spinner-lg'} aria-hidden="true" />

      <div style={compact ? { minWidth: 0, flex: 1 } : undefined}>
        {message ? (
          <p
            style={{
              fontFamily: 'var(--font-sans)',
              fontSize: compact ? '0.84rem' : '0.9rem',
              fontWeight: 600,
              color: 'var(--text-1)',
              margin: 0,
              lineHeight: 1.4,
              overflowWrap: compact ? 'anywhere' : undefined,
            }}
          >
            {message}
          </p>
        ) : null}

        {detail ? (
          <p
            style={{
              fontFamily: 'var(--font-sans)',
              fontSize: compact ? '0.76rem' : '0.8rem',
              color: 'var(--text-3)',
              margin: compact ? '0.15rem 0 0' : '0.25rem 0 0',
              lineHeight: 1.45,
              overflowWrap: compact ? 'anywhere' : undefined,
            }}
          >
            {detail}
          </p>
        ) : null}
      </div>
    </div>
  );
}
