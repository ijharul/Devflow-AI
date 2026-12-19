import { Bug, Container, GitBranch, Network } from 'lucide-react';

const WORKFLOWS = [
  {
    icon: Network,
    title: 'Architecture diagrams',
    description: 'System blueprints exported as SVG or PNG',
  },
  {
    icon: Container,
    title: 'Config generators',
    description: 'Docker, Compose, and CI/CD pipelines',
  },
  {
    icon: Bug,
    title: 'Error debugging',
    description: 'Stack trace root-cause analysis and fixes',
  },
  {
    icon: GitBranch,
    title: 'GitHub analysis',
    description: 'Repository structure and deployment plans',
  },
];

function BrandMark() {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.625rem' }}>
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect
          x="1"
          y="1"
          width="26"
          height="26"
          rx="6"
          fill="var(--ink)"
          stroke="var(--border-hi)"
          strokeWidth="1"
        />
        <rect x="6.5" y="7" width="6" height="6" rx="1.5" stroke="var(--ink-text)" strokeWidth="1.6" />
        <rect x="15.5" y="7" width="6" height="6" rx="1.5" fill="var(--accent)" />
        <rect x="11" y="15.5" width="6" height="6" rx="1.5" stroke="var(--ink-text)" strokeWidth="1.6" />
        <path
          d="M12.5 10H15.5M9.5 13V18.5H11M18.5 13V18.5H17"
          stroke="var(--ink-text)"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span
        style={{
          fontFamily: 'var(--font-sans)',
          fontSize: '1.05rem',
          fontWeight: 700,
          letterSpacing: '-0.025em',
          color: 'var(--text-1)',
        }}
      >
        DevFlow
      </span>
    </span>
  );
}

function BlueprintPreview() {
  return (
    <div
      style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius)',
        padding: '1rem 1.125rem',
        boxShadow: 'var(--shadow-sm)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid var(--border-sub)',
          paddingBottom: '0.6rem',
          marginBottom: '0.85rem',
        }}
      >
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '0.68rem',
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            color: 'var(--text-3)',
          }}
        >
          blueprint / orders-service
        </span>
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '0.65rem',
            color: 'var(--accent)',
          }}
        >
          SVG · PNG
        </span>
      </div>

      <svg
        viewBox="0 0 460 148"
        width="100%"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="Sample architecture blueprint showing Client connected to API Gateway, fanning out to Service, Queue, and Postgres."
      >
        {/* Connectors */}
        <line x1="88" y1="74" x2="128" y2="74" stroke="var(--border-hi)" strokeWidth="1.5" />
        <polygon points="128,74 121,70 121,78" fill="var(--border-hi)" />

        <path d="M244 74H272V30H300" stroke="var(--border-hi)" strokeWidth="1.5" strokeLinejoin="round" />
        <polygon points="300,30 293,26 293,34" fill="var(--border-hi)" />

        <line x1="244" y1="74" x2="300" y2="74" stroke="var(--accent)" strokeWidth="1.5" />
        <polygon points="300,74 293,70 293,78" fill="var(--accent)" />

        <path d="M244 74H272V118H300" stroke="var(--border-hi)" strokeWidth="1.5" strokeLinejoin="round" />
        <polygon points="300,118 293,114 293,122" fill="var(--border-hi)" />

        {/* Client Node */}
        <rect x="8" y="50" width="80" height="48" rx="6" fill="var(--bg-elevated)" stroke="var(--border-hi)" strokeWidth="1.25" />
        <text x="48" y="71" textAnchor="middle" fill="var(--text-1)" fontSize="11" fontWeight="600" fontFamily="var(--font-sans)">
          Client
        </text>
        <text x="48" y="86" textAnchor="middle" fill="var(--text-3)" fontSize="8.5" fontFamily="var(--font-mono)">
          HTTPS / web
        </text>

        {/* API Gateway Node (highlighted) */}
        <rect x="130" y="46" width="114" height="56" rx="6" fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth="1.5" />
        <text x="187" y="70" textAnchor="middle" fill="var(--text-1)" fontSize="11" fontWeight="600" fontFamily="var(--font-sans)">
          API Gateway
        </text>
        <text x="187" y="86" textAnchor="middle" fill="var(--accent)" fontSize="8.5" fontFamily="var(--font-mono)">
          auth · rate limit
        </text>

        {/* Service Node */}
        <rect x="302" y="10" width="146" height="40" rx="6" fill="var(--bg-elevated)" stroke="var(--border-hi)" strokeWidth="1.25" />
        <text x="375" y="28" textAnchor="middle" fill="var(--text-1)" fontSize="11" fontWeight="600" fontFamily="var(--font-sans)">
          Service
        </text>
        <text x="375" y="42" textAnchor="middle" fill="var(--text-3)" fontSize="8.5" fontFamily="var(--font-mono)">
          stateless API
        </text>

        {/* Queue Node */}
        <rect x="302" y="54" width="146" height="40" rx="6" fill="var(--bg-elevated)" stroke="var(--border-hi)" strokeWidth="1.25" />
        <text x="375" y="72" textAnchor="middle" fill="var(--text-1)" fontSize="11" fontWeight="600" fontFamily="var(--font-sans)">
          Queue
        </text>
        <text x="375" y="86" textAnchor="middle" fill="var(--text-3)" fontSize="8.5" fontFamily="var(--font-mono)">
          async jobs
        </text>

        {/* Postgres Node */}
        <rect x="302" y="98" width="146" height="40" rx="6" fill="var(--bg-elevated)" stroke="var(--border-hi)" strokeWidth="1.25" />
        <text x="375" y="116" textAnchor="middle" fill="var(--text-1)" fontSize="11" fontWeight="600" fontFamily="var(--font-sans)">
          Postgres
        </text>
        <text x="375" y="130" textAnchor="middle" fill="var(--text-3)" fontSize="8.5" fontFamily="var(--font-mono)">
          primary store
        </text>
      </svg>
    </div>
  );
}

export default function AuthShell({
  title,
  subtitle,
  reverse = false,
  children,
  footer,
}) {
  return (
    <div className="auth-split">
      {/* Brand / drafting panel */}
      <aside
        className="auth-brand-panel"
        style={{
          order: reverse ? 2 : 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: '2rem',
        }}
      >
        <div>
          <BrandMark />

          <h2
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 'clamp(2rem, 3.2vw, 2.75rem)',
              fontWeight: 400,
              lineHeight: 1.1,
              letterSpacing: '-0.02em',
              color: 'var(--text-1)',
              marginTop: '2.25rem',
              maxWidth: '15ch',
            }}
          >
            Engineering blueprints,{' '}
            <span style={{ fontStyle: 'italic', color: 'var(--accent)' }}>drafted cleanly.</span>
          </h2>

          <p
            style={{
              fontFamily: 'var(--font-sans)',
              fontSize: '0.9375rem',
              lineHeight: 1.6,
              color: 'var(--text-2)',
              marginTop: '0.875rem',
              maxWidth: '42ch',
            }}
          >
            One workspace for architecture diagrams, infrastructure configs, debugging notes, and repository plans.
          </p>

          <ul
            style={{
              listStyle: 'none',
              display: 'grid',
              gridTemplateColumns: '1fr',
              gap: '0.875rem',
              marginTop: '2rem',
              padding: 0,
            }}
          >
            {WORKFLOWS.map((item) => {
              const WorkflowIcon = item.icon;
              return (
                <li
                  key={item.title}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.75rem',
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: 'var(--radius-xs)',
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border)',
                      color: 'var(--text-1)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      marginTop: 1,
                    }}
                  >
                    <WorkflowIcon size={14} strokeWidth={1.85} />
                  </span>
                  <span>
                    <span
                      style={{
                        display: 'block',
                        fontSize: '0.875rem',
                        fontWeight: 600,
                        color: 'var(--text-1)',
                        lineHeight: 1.35,
                      }}
                    >
                      {item.title}
                    </span>
                    <span
                      style={{
                        display: 'block',
                        fontSize: '0.8rem',
                        color: 'var(--text-3)',
                        lineHeight: 1.45,
                      }}
                    >
                      {item.description}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <BlueprintPreview />
          <div
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.68rem',
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              color: 'var(--text-4)',
            }}
          >
            DevFlow Engineering Studio
          </div>
        </div>
      </aside>

      {/* Form panel */}
      <main
        className="auth-form-panel"
        style={{
          order: reverse ? 1 : 2,
        }}
      >
        <div className="auth-form-card">
          <div className="lg:hidden" style={{ marginBottom: '1.5rem' }}>
            <BrandMark />
          </div>

          <div style={{ marginBottom: '1.5rem' }}>
            <h1
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.9rem',
                fontWeight: 400,
                lineHeight: 1.15,
                letterSpacing: '-0.02em',
                color: 'var(--text-1)',
                margin: 0,
              }}
            >
              {title}
            </h1>
            {subtitle ? (
              <p
                style={{
                  fontFamily: 'var(--font-sans)',
                  fontSize: '0.875rem',
                  color: 'var(--text-2)',
                  lineHeight: 1.55,
                  marginTop: '0.4rem',
                }}
              >
                {subtitle}
              </p>
            ) : null}
          </div>

          <div>{children}</div>

          {footer ? (
            <div
              style={{
                marginTop: '1.5rem',
                paddingTop: '1.125rem',
                borderTop: '1px solid var(--border)',
                fontSize: '0.8125rem',
                color: 'var(--text-3)',
              }}
            >
              {footer}
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
}
