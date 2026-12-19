import {
  Server,
  Database,
  Cpu,
  Globe,
  Layers,
  Download,
  Compass,
  Scale,
} from 'lucide-react';
import MermaidDiagram from '../common/MermaidDiagram';
import SafeMarkdown from '../common/SafeMarkdown';
import CopyButton from '../common/CopyButton';
import { sanitizeFilename, downloadTextFile } from '../../utils/download';
import { toDisplayText, toStringList } from '../../utils/displayText';

const TYPE_CONFIG = {
  'api gateway': {
    icon: Globe,
    color: 'var(--blue)',
    bg: 'var(--blue-soft)',
    border: 'var(--blue-border)',
  },
  database: {
    icon: Database,
    color: 'var(--green)',
    bg: 'var(--green-soft)',
    border: 'var(--green-border)',
  },
  cache: {
    icon: Cpu,
    color: 'var(--yellow)',
    bg: 'var(--yellow-soft)',
    border: 'var(--yellow-border)',
  },
  'load balancer': {
    icon: Server,
    color: 'var(--accent)',
    bg: 'var(--accent-soft)',
    border: 'var(--accent-border)',
  },
  default: {
    icon: Layers,
    color: 'var(--teal)',
    bg: 'var(--teal-soft)',
    border: 'var(--border)',
  },
};

function getTypeConfig(type) {
  const key = toDisplayText(type).trim().toLowerCase();
  return TYPE_CONFIG[key] || TYPE_CONFIG.default;
}

function normalizeComponents(rawComponents) {
  if (!Array.isArray(rawComponents)) return [];
  return rawComponents
    .filter((item) => item != null)
    .map((c) => {
      if (c && typeof c === 'object' && !Array.isArray(c)) {
        return {
          name: toDisplayText(c.name).trim(),
          type: toDisplayText(c.type).trim(),
          description: toDisplayText(c.description).trim(),
          technology: toDisplayText(c.technology).trim(),
        };
      }
      return {
        name: toDisplayText(c).trim(),
        type: '',
        description: '',
        technology: '',
      };
    });
}

function normalizeTechStack(techStack) {
  if (!techStack || typeof techStack !== 'object' || Array.isArray(techStack)) {
    return [];
  }
  return Object.entries(techStack)
    .map(([layer, rawTechs]) => {
      const safeLayer = toDisplayText(layer).trim();
      const items = toStringList(rawTechs)
        .map((t) => t.trim())
        .filter(Boolean);
      return [safeLayer, items];
    })
    .filter(([layer, items]) => Boolean(layer) && items.length > 0);
}

function normalizeNotes(notes) {
  return toStringList(notes)
    .map((text) => text.trim())
    .filter(Boolean);
}

function getCodeFence(content) {
  const matches = String(content || '').match(/`+/g);
  const maxRun = matches ? Math.max(...matches.map((m) => m.length)) : 0;
  return '`'.repeat(Math.max(3, maxRun + 1));
}

function buildMarkdownSummary({
  title,
  overview,
  components,
  techStackEntries,
  scalabilityNotes,
  detailedExplanation,
  mermaidDiagram,
}) {
  const parts = [`# ${title || 'System Architecture'}`];
  if (overview) parts.push(`\n${overview}`);

  if (components.length > 0) {
    parts.push('\n## Components');
    components.forEach((c) => {
      const heading = `- **${c?.name || 'Component'}**${c?.type ? ` (${c.type})` : ''}`;
      const tech = c?.technology ? ` — \`${c.technology}\`` : '';
      const desc = c?.description ? `: ${c.description}` : '';
      parts.push(`${heading}${tech}${desc}`);
    });
  }

  if (techStackEntries.length > 0) {
    parts.push('\n## Tech Stack');
    techStackEntries.forEach(([layer, items]) => {
      parts.push(`- **${layer}**: ${items.join(', ')}`);
    });
  }

  if (scalabilityNotes.length > 0) {
    parts.push('\n## Scalability Notes');
    scalabilityNotes.forEach((note) => parts.push(`- ${note}`));
  }

  if (detailedExplanation) {
    parts.push(`\n## Architecture Deep Dive\n\n${detailedExplanation}`);
  }

  if (mermaidDiagram) {
    const fence = getCodeFence(mermaidDiagram);
    parts.push(`\n## Architecture Diagram\n\n${fence}mermaid\n${mermaidDiagram}\n${fence}`);
  }

  return parts.join('\n');
}

function SectionLabel({ text, count, action }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '0.5rem',
        marginBottom: '1rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
        <p className="eyebrow" style={{ overflowWrap: 'anywhere' }}>{text}</p>
        {typeof count === 'number' && count > 0 && (
          <span
            className="badge"
            style={{
              background: 'var(--bg-muted)',
              color: 'var(--text-3)',
              borderColor: 'var(--border)',
              fontVariantNumeric: 'tabular-nums',
              maxWidth: '100%',
            }}
          >
            {count}
          </span>
        )}
      </div>
      {action}
    </div>
  );
}

export default function DiagramOutput({ data, showEditorLink = true }) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return (
      <div className="card empty-state" style={{ marginTop: '1.5rem' }}>
        <Compass size={24} style={{ color: 'var(--text-4)' }} aria-hidden="true" />
        <p style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-2)' }}>
          No architecture diagram yet
        </p>
        <p style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>
          Describe a system above to generate a component breakdown, tech stack, and Mermaid diagram.
        </p>
      </div>
    );
  }

  const title = toDisplayText(data.title).trim() || 'System Architecture';
  const overview = toDisplayText(data.overview);
  const components = normalizeComponents(data.components);
  const techStackEntries = normalizeTechStack(data.techStack);
  const scalabilityNotes = normalizeNotes(data.scalabilityNotes);
  const detailedExplanation = toDisplayText(data.detailedExplanation);
  const mermaidDiagram = typeof data.mermaidDiagram === 'string' ? data.mermaidDiagram.trim() : '';

  const baseFilename = sanitizeFilename(title.toLowerCase().replace(/\s+/g, '-')) || 'architecture';
  const markdownSummary = buildMarkdownSummary({
    title,
    overview,
    components,
    techStackEntries,
    scalabilityNotes,
    detailedExplanation,
    mermaidDiagram,
  });

  const handleDownloadMarkdown = () => {
    downloadTextFile(markdownSummary, `${baseFilename}.md`, 'text/markdown');
  };

  const handleDownloadMermaid = () => {
    if (!mermaidDiagram) return;
    downloadTextFile(mermaidDiagram, `${baseFilename}.mmd`, 'text/plain');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1.5rem' }}>
      {/* Overview header card */}
      <section className="section" aria-label="Architecture overview">
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.875rem', flex: '1 1 240px', minWidth: 0, maxWidth: '100%' }}>
            <div
              aria-hidden="true"
              style={{
                width: 38,
                height: 38,
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent-border)',
                borderRadius: 'var(--radius)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                color: 'var(--accent)',
              }}
            >
              <Layers size={17} strokeWidth={2} />
            </div>
            <div style={{ minWidth: 0 }}>
              <h2
                style={{
                  fontSize: '1.125rem',
                  fontWeight: 700,
                  color: 'var(--text-1)',
                  fontFamily: 'var(--font-display)',
                  letterSpacing: '-0.015em',
                  marginBottom: overview ? '0.375rem' : 0,
                  overflowWrap: 'anywhere',
                }}
              >
                {title}
              </h2>
              {overview && (
                <p
                  style={{
                    fontSize: '0.875rem',
                    color: 'var(--text-2)',
                    lineHeight: 1.65,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {overview}
                </p>
              )}
            </div>
          </div>

          {/* Export actions */}
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.45rem' }}>
            <CopyButton
              text={markdownSummary}
              label="Copy Markdown"
              copiedLabel="Copied"
              size={13}
              ariaLabel="Copy architecture summary as Markdown"
              className="btn-secondary"
              style={{ fontSize: '0.75rem', padding: '0.375rem 0.68rem' }}
            />
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="btn-secondary"
              style={{ fontSize: '0.75rem', padding: '0.375rem 0.68rem' }}
            >
              <Download size={13} aria-hidden="true" />
              <span>Export .md</span>
            </button>
          </div>
        </div>
      </section>

      {/* Mermaid Diagram */}
      {mermaidDiagram && (
        <section className="section" aria-label="Architecture diagram">
          <SectionLabel
            text="Architecture Diagram"
            action={
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.45rem' }}>
                <CopyButton
                  text={mermaidDiagram}
                  label="Copy Mermaid"
                  copiedLabel="Copied"
                  size={13}
                  ariaLabel="Copy Mermaid diagram source"
                  className="btn-secondary"
                  style={{ fontSize: '0.75rem', padding: '0.375rem 0.68rem' }}
                />
                <button
                  type="button"
                  onClick={handleDownloadMermaid}
                  className="btn-secondary"
                  style={{ fontSize: '0.75rem', padding: '0.375rem 0.68rem' }}
                >
                  <Download size={13} aria-hidden="true" />
                  <span>Export .mmd</span>
                </button>
              </div>
            }
          />
          <MermaidDiagram
            source={mermaidDiagram}
            title={title}
            showEditorLink={showEditorLink !== false}
          />
        </section>
      )}

      {/* Components */}
      {components.length > 0 && (
        <section className="section" aria-label="System components">
          <SectionLabel text="Components" count={components.length} />
          <div
            className="grid-auto"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
              gap: '0.875rem',
            }}
          >
            {components.map((c, i) => {
              const { icon: Icon, color, bg, border } = getTypeConfig(c.type);
              return (
                <article
                  key={`${c.name || 'component'}-${i}`}
                  style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border)',
                    borderTop: `2px solid ${border}`,
                    borderRadius: 'var(--radius)',
                    padding: '1rem',
                    minWidth: 0,
                    maxWidth: '100%',
                    overflowWrap: 'anywhere',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      marginBottom: '0.4rem',
                    }}
                  >
                    <div
                      aria-hidden="true"
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: 'var(--radius-xs)',
                        background: bg,
                        border: `1px solid ${border}`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color,
                        flexShrink: 0,
                      }}
                    >
                      <Icon size={13} strokeWidth={2} />
                    </div>
                    <h3
                      style={{
                        fontSize: '0.875rem',
                        fontWeight: 600,
                        color: 'var(--text-1)',
                        fontFamily: 'var(--font-display)',
                        minWidth: 0,
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {c.name || `Component ${i + 1}`}
                    </h3>
                  </div>

                  {c.type && (
                    <span
                      style={{
                        display: 'inline-block',
                        fontSize: '0.65rem',
                        fontWeight: 700,
                        color,
                        textTransform: 'uppercase',
                        letterSpacing: '0.07em',
                        marginBottom: '0.35rem',
                        maxWidth: '100%',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {c.type}
                    </span>
                  )}

                  {c.description && (
                    <p
                      style={{
                        fontSize: '0.8rem',
                        color: 'var(--text-3)',
                        lineHeight: 1.6,
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {c.description}
                    </p>
                  )}

                  {c.technology && (
                    <code
                      style={{
                        display: 'inline-block',
                        marginTop: '0.6rem',
                        fontSize: '0.7rem',
                        color: 'var(--text-2)',
                        background: 'var(--bg-muted)',
                        border: '1px solid var(--border-sub)',
                        padding: '2px 7px',
                        borderRadius: 'var(--radius-xs)',
                        fontFamily: 'var(--font-mono)',
                        maxWidth: '100%',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {c.technology}
                    </code>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Tech Stack + Scalability */}
      {(techStackEntries.length > 0 || scalabilityNotes.length > 0) && (
        <div
          className="grid-auto"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
            gap: '0.875rem',
          }}
        >
          {techStackEntries.length > 0 && (
            <section className="section" aria-label="Technology stack" style={{ minWidth: 0, maxWidth: '100%' }}>
              <SectionLabel text="Tech Stack" count={techStackEntries.length} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
                {techStackEntries.map(([layer, items]) => (
                  <div key={layer}>
                    <p
                      style={{
                        fontSize: '0.66rem',
                        fontWeight: 700,
                        color: 'var(--text-4)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.09em',
                        marginBottom: '0.45rem',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {layer}
                    </p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.375rem' }}>
                      {items.map((tech, idx) => (
                        <span
                          key={`${layer}-${tech}-${idx}`}
                          style={{
                            fontSize: '0.75rem',
                            background: 'var(--bg-muted)',
                            border: '1px solid var(--border)',
                            color: 'var(--text-2)',
                            padding: '3px 9px',
                            borderRadius: 'var(--radius-xs)',
                            fontFamily: 'var(--font-mono)',
                            fontWeight: 500,
                            maxWidth: '100%',
                            overflowWrap: 'anywhere',
                          }}
                        >
                          {tech}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {scalabilityNotes.length > 0 && (
            <section className="section" aria-label="Scalability notes" style={{ minWidth: 0, maxWidth: '100%' }}>
              <SectionLabel
                text="Scalability Notes"
                count={scalabilityNotes.length}
                action={<Scale size={14} style={{ color: 'var(--text-4)' }} aria-hidden="true" />}
              />
              <ul
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.65rem',
                  margin: 0,
                  padding: 0,
                  listStyle: 'none',
                }}
              >
                {scalabilityNotes.map((note, i) => (
                  <li
                    key={i}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '0.65rem',
                      fontSize: '0.85rem',
                      color: 'var(--text-2)',
                      lineHeight: 1.6,
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: 'var(--radius-xs)',
                        background: 'var(--accent-soft)',
                        border: '1px solid var(--accent-border)',
                        color: 'var(--accent)',
                        fontSize: '0.65rem',
                        fontWeight: 700,
                        fontFamily: 'var(--font-mono)',
                        fontVariantNumeric: 'tabular-nums',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        marginTop: 2,
                      }}
                    >
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{note}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {/* Detailed Explanation */}
      {detailedExplanation && (
        <section className="section" aria-label="Architecture deep dive">
          <SectionLabel
            text="Architecture Deep Dive"
            action={
              <CopyButton
                text={detailedExplanation}
                label="Copy Notes"
                copiedLabel="Copied"
                size={13}
                ariaLabel="Copy architecture deep dive"
                className="btn-secondary"
                style={{ fontSize: '0.75rem', padding: '0.375rem 0.68rem' }}
              />
            }
          />
          <SafeMarkdown content={detailedExplanation} />
        </section>
      )}
    </div>
  );
}
