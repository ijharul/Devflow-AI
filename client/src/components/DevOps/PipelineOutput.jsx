import { ListChecks, Container } from 'lucide-react';
import CodeBlock from '../common/CodeBlock';

function normalizeText(value) {
  return typeof value === 'string' && value.trim().length > 0 ? value : '';
}

function formatStep(step) {
  if (typeof step === 'string') return step;
  if (step && typeof step === 'object') {
    return step.description || step.title || step.step || JSON.stringify(step);
  }
  return step == null ? '' : String(step);
}

export default function PipelineOutput({ data }) {
  if (!data) {
    return (
      <div className="card empty-state" style={{ marginTop: '1.5rem' }}>
        <Container size={24} style={{ color: 'var(--text-4)' }} aria-hidden="true" />
        <p style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-2)' }}>
          No pipeline generated yet
        </p>
        <p style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>
          Select an application stack above to generate Docker and CI/CD configuration files.
        </p>
      </div>
    );
  }

  const dockerfile = normalizeText(data.dockerfile);
  const dockerCompose = normalizeText(data.dockerCompose);
  const githubActionsYaml = normalizeText(data.githubActionsYaml);
  const deploymentSteps = Array.isArray(data.deploymentSteps)
    ? data.deploymentSteps.map(formatStep).filter(Boolean)
    : [];

  const artifacts = [
    dockerfile && {
      key: 'dockerfile',
      label: 'Dockerfile',
      title: 'Dockerfile',
      filename: 'Dockerfile',
      language: 'dockerfile',
      code: dockerfile,
    },
    dockerCompose && {
      key: 'dockerCompose',
      label: 'docker-compose.yml',
      title: 'docker-compose.yml',
      filename: 'docker-compose.yml',
      language: 'yaml',
      code: dockerCompose,
    },
    githubActionsYaml && {
      key: 'githubActionsYaml',
      label: 'ci-cd.yml',
      title: '.github/workflows/ci-cd.yml',
      filename: 'ci-cd.yml',
      language: 'yaml',
      code: githubActionsYaml,
    },
  ].filter(Boolean);

  if (artifacts.length === 0 && deploymentSteps.length === 0) {
    return (
      <div className="card empty-state" style={{ marginTop: '1.5rem' }}>
        <Container size={24} style={{ color: 'var(--text-4)' }} aria-hidden="true" />
        <p style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-2)' }}>
          Pipeline output is empty
        </p>
        <p style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>
          Try generating again with additional stack or deployment details.
        </p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1.5rem' }}>
      {/* Artifact summary bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.45rem',
        }}
      >
        <span className="eyebrow" style={{ marginRight: '0.25rem' }}>
          Generated artifacts
        </span>
        {artifacts.map((item) => (
          <span
            key={item.key}
            className="badge"
            style={{
              background: 'var(--bg-elevated)',
              color: 'var(--text-2)',
              borderColor: 'var(--border)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            {item.label}
          </span>
        ))}
        {deploymentSteps.length > 0 && (
          <span
            className="badge"
            style={{
              background: 'var(--green-soft)',
              color: 'var(--green)',
              borderColor: 'var(--green-border)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {deploymentSteps.length} step{deploymentSteps.length === 1 ? '' : 's'}
          </span>
        )}
      </div>

      {/* Config code blocks */}
      {artifacts.map((item) => (
        <CodeBlock
          key={item.key}
          title={item.title}
          filename={item.filename}
          language={item.language}
          code={item.code}
          showDownload={true}
          collapsible={true}
          defaultOpen={true}
        />
      ))}

      {/* Numbered deployment steps */}
      {deploymentSteps.length > 0 && (
        <section className="section" aria-label="Deployment steps">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              marginBottom: '1rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <ListChecks size={15} style={{ color: 'var(--green)' }} aria-hidden="true" />
              <p className="eyebrow">Deployment Steps</p>
            </div>
            <span
              className="badge"
              style={{
                background: 'var(--bg-muted)',
                color: 'var(--text-3)',
                borderColor: 'var(--border)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {deploymentSteps.length}
            </span>
          </div>

          <ol
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
              margin: 0,
              padding: 0,
              listStyle: 'none',
            }}
          >
            {deploymentSteps.map((step, i) => (
              <li
                key={i}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '0.75rem',
                  paddingBottom: i === deploymentSteps.length - 1 ? 0 : '0.75rem',
                  borderBottom:
                    i === deploymentSteps.length - 1 ? 'none' : '1px solid var(--border-sub)',
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    flexShrink: 0,
                    width: 26,
                    height: 26,
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-muted)',
                    border: '1px solid var(--border)',
                    color: 'var(--accent)',
                    fontSize: '0.7rem',
                    fontFamily: 'var(--font-mono)',
                    fontVariantNumeric: 'tabular-nums',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 700,
                    marginTop: 1,
                  }}
                >
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span
                  style={{
                    fontSize: '0.875rem',
                    color: 'var(--text-2)',
                    lineHeight: 1.65,
                    minWidth: 0,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {step}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
