export default function LoadingSpinner({
  message = 'Working on it…',
  detail = 'This usually takes a few seconds.',
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '3rem 1.5rem',
        gap: '1rem',
        textAlign: 'center',
      }}
    >
      <span className="spinner spinner-lg" aria-hidden="true" />

      <div>
        {message ? (
          <p
            style={{
              fontFamily: 'var(--font-sans)',
              fontSize: '0.9rem',
              fontWeight: 600,
              color: 'var(--text-1)',
              margin: 0,
              lineHeight: 1.4,
            }}
          >
            {message}
          </p>
        ) : null}

        {detail ? (
          <p
            style={{
              fontFamily: 'var(--font-sans)',
              fontSize: '0.8rem',
              color: 'var(--text-3)',
              margin: '0.25rem 0 0',
              lineHeight: 1.45,
            }}
          >
            {detail}
          </p>
        ) : null}
      </div>
    </div>
  );
}
