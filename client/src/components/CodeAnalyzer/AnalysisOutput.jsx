import { useId, useRef, useState } from 'react';
import {
  Layers,
  Puzzle,
  Lightbulb,
  AlertTriangle,
  AlertCircle,
  Info,
  Code2,
} from 'lucide-react';
import { toDisplayText } from '../../utils/displayText';

const SEV = {
  critical: {
    icon: AlertCircle,
    color: 'var(--red)',
    bg: 'var(--red-soft)',
    border: 'var(--red-border)',
    label: 'Critical',
  },
  warning: {
    icon: AlertTriangle,
    color: 'var(--yellow)',
    bg: 'var(--yellow-soft)',
    border: 'var(--yellow-border)',
    label: 'Warning',
  },
  info: {
    icon: Info,
    color: 'var(--blue)',
    bg: 'var(--blue-soft)',
    border: 'var(--blue-border)',
    label: 'Info',
  },
};

const TABS = [
  { key: 'overview', label: 'Overview', icon: Layers },
  { key: 'components', label: 'Components', icon: Puzzle },
  { key: 'suggestions', label: 'Suggestions', icon: Lightbulb },
];

export default function AnalysisOutput({ data }) {
  const [tabState, setTabState] = useState({ data, tab: 'overview' });
  const baseId = useId();
  const tabRefs = useRef({});

  const tab = tabState.data === data ? tabState.tab : 'overview';
  const setTab = (nextTab) => setTabState({ data, tab: nextTab });

  if (!data) {
    return (
      <div className="card empty-state" style={{ marginTop: '1.5rem' }}>
        <Code2 size={24} style={{ color: 'var(--text-4)' }} aria-hidden="true" />
        <p style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-2)' }}>
          No analysis yet
        </p>
        <p style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>
          Paste source code above to inspect architecture, components, and suggestions.
        </p>
      </div>
    );
  }

  const isObjectData = Boolean(data && typeof data === 'object' && !Array.isArray(data));
  const languageText = isObjectData ? toDisplayText(data.language).trim() : '';
  const architectureText = isObjectData ? toDisplayText(data.architecture).trim() : '';
  const summaryText = isObjectData ? toDisplayText(data.summary).trim() : '';
  const hasExplicitSuggestions = isObjectData && Array.isArray(data.suggestions);
  const components =
    isObjectData && Array.isArray(data.components)
      ? data.components.filter((item) => item != null)
      : [];
  const suggestions = hasExplicitSuggestions
    ? data.suggestions.filter((item) => item != null)
    : [];
  const hasAnalysisContent = Boolean(
    languageText ||
      architectureText ||
      summaryText ||
      components.length > 0 ||
      suggestions.length > 0
  );

  if (!hasAnalysisContent) {
    return (
      <div className="card empty-state" style={{ marginTop: '1.5rem' }}>
        <Lightbulb size={24} style={{ color: 'var(--text-4)' }} aria-hidden="true" />
        <p style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-2)', overflowWrap: 'anywhere' }}>
          No suggestions returned
        </p>
        <p style={{ fontSize: '0.8rem', color: 'var(--text-3)', overflowWrap: 'anywhere' }}>
          The analyzer did not return any findings for this snippet. Try adding more context and run it again.
        </p>
      </div>
    );
  }

  const counts = suggestions.reduce(
    (acc, item) => {
      const rawSeverity =
        item && typeof item === 'object' && !Array.isArray(item)
          ? toDisplayText(item.severity) || 'info'
          : 'info';
      const key = rawSeverity.trim().toLowerCase();
      if (key === 'critical') acc.critical += 1;
      else if (key === 'warning') acc.warning += 1;
      else acc.info += 1;
      return acc;
    },
    { critical: 0, warning: 0, info: 0 }
  );

  const handleTabKeyDown = (e, currentIndex) => {
    let nextIndex = -1;
    if (e.key === 'ArrowRight') nextIndex = (currentIndex + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = TABS.length - 1;
    if (nextIndex === -1) return;

    e.preventDefault();
    const nextKey = TABS[nextIndex].key;
    setTab(nextKey);
    tabRefs.current[nextKey]?.focus();
  };

  const getSuggestionBadgeStyle = () => {
    if (counts.critical > 0) {
      return {
        background: 'var(--red-soft)',
        color: 'var(--red)',
        borderColor: 'var(--red-border)',
      };
    }
    if (counts.warning > 0) {
      return {
        background: 'var(--yellow-soft)',
        color: 'var(--yellow)',
        borderColor: 'var(--yellow-border)',
      };
    }
    return {
      background: 'var(--blue-soft)',
      color: 'var(--blue)',
      borderColor: 'var(--blue-border)',
    };
  };

  const activeTabId = `${baseId}-tab-${tab}`;
  const activePanelId = `${baseId}-panel-${tab}`;

  return (
    <section
      className="card"
      aria-label="Code architecture analysis"
      style={{ marginTop: '1.5rem', overflow: 'hidden' }}
    >
      {/* Tablist */}
      <div
        role="tablist"
        aria-label="Analysis views"
        className="tabs"
        style={{
          marginBottom: 0,
          padding: '0 0.75rem',
          background: 'var(--bg-muted)',
          overflowX: 'auto',
        }}
      >
        {TABS.map(({ key, label, icon: Icon }, index) => {
          const isActive = tab === key;
          const tabId = `${baseId}-tab-${key}`;
          const panelId = `${baseId}-panel-${key}`;
          return (
            <button
              key={key}
              ref={(el) => {
                tabRefs.current[key] = el;
              }}
              id={tabId}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={panelId}
              tabIndex={isActive ? 0 : -1}
              onClick={() => setTab(key)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
              className={`tab${isActive ? ' active' : ''}`}
              style={{ whiteSpace: 'nowrap', padding: '0.8rem 1rem' }}
            >
              <Icon size={14} aria-hidden="true" />
              <span>{label}</span>
              {key === 'components' && components.length > 0 && (
                <span
                  className="badge"
                  style={{
                    background: 'var(--bg-elevated)',
                    color: 'var(--text-3)',
                    borderColor: 'var(--border)',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {components.length}
                </span>
              )}
              {key === 'suggestions' && suggestions.length > 0 && (
                <span
                  className="badge"
                  style={{
                    ...getSuggestionBadgeStyle(),
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {suggestions.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tabpanel */}
      <div
        role="tabpanel"
        id={activePanelId}
        aria-labelledby={activeTabId}
        tabIndex={0}
        style={{ padding: '1.25rem 1.5rem', minWidth: 0 }}
      >
        {tab === 'overview' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
            <div
              className="grid-auto"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
                gap: '0.875rem',
              }}
            >
              <div className="panel-muted" style={{ padding: '1rem', minWidth: 0 }}>
                <p className="eyebrow" style={{ marginBottom: '0.4rem' }}>
                  Language
                </p>
                <p
                  style={{
                    color: 'var(--text-1)',
                    fontWeight: 600,
                    fontSize: '0.9375rem',
                    fontFamily: 'var(--font-display)',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {languageText || '—'}
                </p>
              </div>

              <div className="panel-muted" style={{ padding: '1rem', minWidth: 0 }}>
                <p className="eyebrow" style={{ marginBottom: '0.4rem' }}>
                  Architecture Pattern
                </p>
                <p
                  style={{
                    color: 'var(--text-1)',
                    fontWeight: 600,
                    fontSize: '0.9375rem',
                    fontFamily: 'var(--font-display)',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {architectureText || '—'}
                </p>
              </div>

              <div className="panel-muted" style={{ padding: '1rem', minWidth: 0 }}>
                <p className="eyebrow" style={{ marginBottom: '0.4rem' }}>
                  Findings
                </p>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: '0.45rem',
                    fontSize: '0.8125rem',
                    fontVariantNumeric: 'tabular-nums',
                    overflowWrap: 'anywhere',
                  }}
                >
                  <span style={{ fontWeight: 600, color: 'var(--text-1)' }}>
                    {components.length} component{components.length === 1 ? '' : 's'}
                  </span>
                  <span style={{ color: 'var(--text-4)' }} aria-hidden="true">
                    ·
                  </span>
                  <span
                    style={{
                      fontWeight: 600,
                      color:
                        counts.critical > 0
                          ? 'var(--red)'
                          : counts.warning > 0
                            ? 'var(--yellow)'
                            : !hasExplicitSuggestions
                              ? 'var(--text-3)'
                              : suggestions.length > 0
                                ? 'var(--blue)'
                                : 'var(--green)',
                    }}
                  >
                    {counts.critical > 0
                      ? `${counts.critical} critical`
                      : counts.warning > 0
                        ? `${counts.warning} warning${counts.warning === 1 ? '' : 's'}`
                        : suggestions.length > 0
                          ? `${counts.info} note${counts.info === 1 ? '' : 's'}`
                          : hasExplicitSuggestions
                            ? 'Clean'
                            : 'No suggestions returned'}
                  </span>
                </div>
              </div>
            </div>

            <div className="panel-muted" style={{ padding: '1.125rem', minWidth: 0 }}>
              <p className="eyebrow" style={{ marginBottom: '0.5rem' }}>
                Summary
              </p>
              <p
                style={{
                  color: 'var(--text-2)',
                  fontSize: '0.875rem',
                  lineHeight: 1.7,
                  whiteSpace: 'pre-wrap',
                  overflowWrap: 'anywhere',
                }}
              >
                {summaryText || 'No summary provided.'}
              </p>
            </div>
          </div>
        )}

        {tab === 'components' && (
          components.length === 0 ? (
            <div className="empty-state">
              <Puzzle size={20} style={{ color: 'var(--text-4)' }} aria-hidden="true" />
              <p style={{ fontSize: '0.85rem', color: 'var(--text-3)', overflowWrap: 'anywhere' }}>
                No components identified in this snippet.
              </p>
            </div>
          ) : (
            <div
              className="grid-auto"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
                gap: '0.875rem',
              }}
            >
              {components.map((c, i) => {
                const isObj = Boolean(c && typeof c === 'object' && !Array.isArray(c));
                const name = isObj ? toDisplayText(c.name) : toDisplayText(c);
                const type = isObj ? toDisplayText(c.type) : '';
                const lineReference = isObj ? toDisplayText(c.lineReference) : '';
                const description = isObj ? toDisplayText(c.description) : '';
                return (
                  <div
                    key={`${name || 'component'}-${i}`}
                    className="panel-muted"
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '0.875rem',
                      padding: '1rem',
                      minWidth: 0,
                      maxWidth: '100%',
                    }}
                  >
                    <div
                      style={{
                        width: 28,
                        height: 28,
                        background: 'var(--accent-soft)',
                        border: '1px solid var(--accent-border)',
                        borderRadius: 'var(--radius-sm)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        fontFamily: 'var(--font-mono)',
                        fontVariantNumeric: 'tabular-nums',
                        color: 'var(--accent)',
                      }}
                    >
                      {String(i + 1).padStart(2, '0')}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.45rem',
                          marginBottom: '0.375rem',
                          flexWrap: 'wrap',
                        }}
                      >
                        <span
                          style={{
                            fontSize: '0.875rem',
                            fontWeight: 600,
                            color: 'var(--text-1)',
                            fontFamily: 'var(--font-display)',
                            overflowWrap: 'anywhere',
                            minWidth: 0,
                          }}
                        >
                          {name || `Component ${i + 1}`}
                        </span>
                        {type && (
                          <span
                            className="badge"
                            style={{
                              background: 'var(--bg-elevated)',
                              color: 'var(--text-2)',
                              borderColor: 'var(--border)',
                              maxWidth: '100%',
                              whiteSpace: 'normal',
                              overflowWrap: 'anywhere',
                            }}
                          >
                            {type}
                          </span>
                        )}
                        {lineReference && (
                          <code
                            style={{
                              fontSize: '0.68rem',
                              color: 'var(--text-3)',
                              background: 'var(--bg-elevated)',
                              border: '1px solid var(--border-sub)',
                              borderRadius: 'var(--radius-xs)',
                              padding: '1px 6px',
                              fontFamily: 'var(--font-mono)',
                              maxWidth: '100%',
                              overflowWrap: 'anywhere',
                            }}
                          >
                            {lineReference}
                          </code>
                        )}
                      </div>
                      {description && (
                        <p
                          style={{
                            fontSize: '0.8125rem',
                            color: 'var(--text-3)',
                            lineHeight: 1.6,
                            overflowWrap: 'anywhere',
                          }}
                        >
                          {description}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}

        {tab === 'suggestions' && (
          suggestions.length === 0 ? (
            <div className="empty-state">
              <Lightbulb size={20} style={{ color: 'var(--text-4)' }} aria-hidden="true" />
              <p style={{ fontSize: '0.85rem', color: 'var(--text-3)', overflowWrap: 'anywhere' }}>
                {hasExplicitSuggestions
                  ? 'No improvement suggestions reported.'
                  : 'No suggestions returned.'}
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                  marginBottom: '0.125rem',
                }}
              >
                {['critical', 'warning', 'info'].map((level) => {
                  const value = counts[level];
                  if (value === 0) return null;
                  const meta = SEV[level];
                  return (
                    <span
                      key={level}
                      className="badge"
                      style={{
                        background: meta.bg,
                        color: meta.color,
                        borderColor: meta.border,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {value} {meta.label}
                    </span>
                  );
                })}
              </div>

              {suggestions.map((s, i) => {
                const isObj = Boolean(s && typeof s === 'object' && !Array.isArray(s));
                const rawSeverity = isObj ? toDisplayText(s.severity) || 'info' : 'info';
                const severityKey = rawSeverity.trim().toLowerCase();
                const { icon: Icon, color, bg, border, label } = SEV[severityKey] || SEV.info;
                const title = isObj ? toDisplayText(s.title) : '';
                const description = isObj ? toDisplayText(s.description) : toDisplayText(s);
                return (
                  <div
                    key={`${title || 'suggestion'}-${i}`}
                    style={{
                      background: bg,
                      border: `1px solid ${border}`,
                      borderLeft: `3px solid ${color}`,
                      borderRadius: 'var(--radius)',
                      padding: '0.95rem 1rem',
                      minWidth: 0,
                      maxWidth: '100%',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                        flexWrap: 'wrap',
                        marginBottom: description ? '0.4rem' : 0,
                      }}
                    >
                      <Icon size={14} style={{ color, flexShrink: 0 }} aria-hidden="true" />
                      <span
                        className="badge"
                        style={{
                          color,
                          background: 'var(--bg-elevated)',
                          borderColor: border,
                          textTransform: 'uppercase',
                          maxWidth: '100%',
                          whiteSpace: 'normal',
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {label}
                      </span>
                      <span
                        style={{
                          fontSize: '0.875rem',
                          fontWeight: 600,
                          color: 'var(--text-1)',
                          overflowWrap: 'anywhere',
                          minWidth: 0,
                        }}
                      >
                        {title || 'Recommendation'}
                      </span>
                    </div>
                    {description && (
                      <p
                        style={{
                          fontSize: '0.8125rem',
                          lineHeight: 1.65,
                          color: 'var(--text-2)',
                          marginLeft: '1.375rem',
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {description}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )
        )}
      </div>
    </section>
  );
}
