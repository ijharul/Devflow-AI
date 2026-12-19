const ICON_TONES = {
  accent: {
    bg: 'var(--accent-soft)',
    color: 'var(--accent)',
    border: 'var(--accent-border)',
  },
  ink: {
    bg: 'var(--ink)',
    color: 'var(--ink-text)',
    border: 'var(--ink)',
  },
  green: {
    bg: 'var(--green-soft)',
    color: 'var(--green)',
    border: 'var(--green-border)',
  },
  blue: {
    bg: 'var(--blue-soft)',
    color: 'var(--blue)',
    border: 'var(--blue-border)',
  },
  yellow: {
    bg: 'var(--yellow-soft)',
    color: 'var(--yellow)',
    border: 'var(--yellow-border)',
  },
  red: {
    bg: 'var(--red-soft)',
    color: 'var(--red)',
    border: 'var(--red-border)',
  },
  teal: {
    bg: 'var(--teal-soft)',
    color: 'var(--teal)',
    border: 'var(--border)',
  },
};

export default function PageHeader({
  eyebrow,
  icon: Icon,
  iconTone = 'accent',
  title,
  subtitle,
  actions,
}) {
  const tone = ICON_TONES[iconTone] || ICON_TONES.accent;

  return (
    <header
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem',
        paddingBottom: '1.25rem',
        marginBottom: '1.5rem',
        borderBottom: '1px solid var(--border)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: '0.875rem',
          minWidth: 0,
          flex: '1 1 320px',
        }}
      >
        {Icon ? (
          <div
            aria-hidden="true"
            style={{
              width: 42,
              height: 42,
              borderRadius: 'var(--radius-sm)',
              background: tone.bg,
              border: `1px solid ${tone.border}`,
              color: tone.color,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              marginTop: eyebrow ? 4 : 2,
            }}
          >
            <Icon size={20} strokeWidth={1.85} />
          </div>
        ) : null}

        <div style={{ minWidth: 0 }}>
          {eyebrow ? (
            <div className="eyebrow" style={{ marginBottom: '0.3rem' }}>
              {eyebrow}
            </div>
          ) : null}

          <h1
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 'clamp(1.6rem, 2.4vw, 2.05rem)',
              fontWeight: 600,
              lineHeight: 1.15,
              letterSpacing: '-0.02em',
              color: 'var(--text-1)',
              margin: 0,
              overflowWrap: 'anywhere',
            }}
          >
            {title}
          </h1>

          {subtitle ? (
            <p
              style={{
                fontFamily: 'var(--font-sans)',
                fontSize: '0.9rem',
                color: 'var(--text-2)',
                lineHeight: 1.55,
                marginTop: '0.375rem',
                maxWidth: '62ch',
                overflowWrap: 'anywhere',
              }}
            >
              {subtitle}
            </p>
          ) : null}
        </div>
      </div>

      {actions ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            flexWrap: 'wrap',
            minWidth: 0,
            maxWidth: '100%',
          }}
        >
          {actions}
        </div>
      ) : null}
    </header>
  );
}
