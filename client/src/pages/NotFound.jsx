import { Link } from 'react-router-dom';
import { ArrowLeft, History } from 'lucide-react';

export default function NotFound() {
  return (
    <section
      style={{
        minHeight: 'calc(100vh - 10rem)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem 1rem',
      }}
    >
      <div
        className="card"
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-xl)',
          padding: '2.5rem 2.25rem',
          width: '100%',
          maxWidth: 520,
        }}
      >
        <p
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: 'clamp(2.75rem, 8vw, 4.25rem)',
            fontWeight: 600,
            lineHeight: 1,
            letterSpacing: '-0.04em',
            color: 'var(--accent)',
            paddingBottom: '1rem',
            marginBottom: '1.25rem',
            borderBottom: '1px solid var(--border)',
          }}
        >
          404
        </p>

        <h1
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: 'clamp(1.5rem, 3vw, 2rem)',
            fontWeight: 500,
            lineHeight: 1.2,
            letterSpacing: '-0.02em',
            color: 'var(--text-1)',
            marginBottom: '0.625rem',
          }}
        >
          This page is not on the drafting table.
        </h1>

        <p
          style={{
            fontSize: '0.925rem',
            color: 'var(--text-3)',
            lineHeight: 1.6,
            marginBottom: '1.75rem',
          }}
        >
          The address you opened does not match any workspace view or may have been moved. Return to the overview or browse your saved runs.
        </p>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <Link
            to="/"
            className="btn-primary"
            style={{
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.625rem 1.1rem',
              fontSize: '0.875rem',
            }}
          >
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Back to overview</span>
          </Link>

          <Link
            to="/history"
            className="btn-secondary"
            style={{
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.625rem 1.1rem',
              fontSize: '0.875rem',
            }}
          >
            <History size={15} aria-hidden="true" />
            <span>Open history</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
