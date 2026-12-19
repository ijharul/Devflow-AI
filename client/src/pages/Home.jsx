import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import apiClient from '../api/apiClient';
import {
  Network,
  Container,
  MessageSquare,
  Code2,
  Bug,
  PenTool,
  FlaskConical,
  GitCompare,
  GraduationCap,
  GitBranch,
  History,
  Star,
  FolderGit2,
  Layers,
  ArrowRight,
  Clock,
  Search,
  AlertCircle,
} from 'lucide-react';

const IS_MAC =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');

const CORE_TOOLS_COUNT = 10;

const ENGINEERING_TOOLS = [
  {
    index: '01',
    to: '/system-design',
    icon: Network,
    title: 'System Design',
    desc: 'Draft service boundaries, Mermaid diagrams, component maps, and stack tradeoffs.',
    tone: 'accent',
  },
  {
    index: '02',
    to: '/devops',
    icon: Container,
    title: 'DevOps Configs',
    desc: 'Produce Dockerfiles, Compose stacks, CI/CD workflows, and deployment checklists.',
    tone: 'blue',
  },
  {
    index: '03',
    to: '/chat',
    icon: MessageSquare,
    title: 'Assistant',
    desc: 'Work through architecture questions, incident debugging, and delivery patterns.',
    tone: 'teal',
  },
  {
    index: '04',
    to: '/code-analyzer',
    icon: Code2,
    title: 'Code Review',
    desc: 'Review pasted code for structural patterns, risks, and targeted refactors.',
    tone: 'yellow',
  },
  {
    index: '05',
    to: '/debug',
    icon: Bug,
    title: 'Error Debugger',
    desc: 'Trace stack errors with context to isolate root causes and patched code.',
    tone: 'red',
  },
  {
    index: '06',
    to: '/diagram-editor',
    icon: PenTool,
    title: 'Diagram Editor',
    desc: 'Edit Mermaid diagrams live with instant rendering and SVG or PNG export.',
    tone: 'green',
  },
];

const ARCHITECTURE_TOOLS = [
  {
    index: '07',
    to: '/whatif',
    icon: FlaskConical,
    title: 'Impact Simulator',
    desc: 'Stress-test architectural changes before committing to a migration path.',
    tone: 'accent',
  },
  {
    index: '08',
    to: '/compare',
    icon: GitCompare,
    title: 'Compare Designs',
    desc: 'Evaluate two system designs side by side across operational dimensions.',
    tone: 'blue',
  },
  {
    index: '09',
    to: '/interview',
    icon: GraduationCap,
    title: 'Interview Prep',
    desc: 'Rehearse system design prompts with structured hints, rubrics, and review.',
    tone: 'yellow',
  },
];

const TONE_STYLES = {
  accent: { color: 'var(--accent)', bg: 'var(--accent-soft)', border: 'var(--accent-border)' },
  blue:   { color: 'var(--blue)',   bg: 'var(--blue-soft)',   border: 'var(--border)' },
  teal:   { color: 'var(--teal)',   bg: 'var(--teal-soft)',   border: 'var(--border)' },
  green:  { color: 'var(--green)',  bg: 'var(--green-soft)',  border: 'var(--border)' },
  yellow: { color: 'var(--yellow)', bg: 'var(--yellow-soft)', border: 'var(--border)' },
  red:    { color: 'var(--red)',    bg: 'var(--red-soft)',    border: 'var(--border)' },
  muted:  { color: 'var(--text-2)', bg: 'var(--bg-muted)',    border: 'var(--border)' },
};

const HISTORY_META = {
  'system-design': { label: 'System Design', icon: Network, tone: 'accent' },
  'devops':        { label: 'DevOps',        icon: Container, tone: 'blue' },
  'chat':          { label: 'Chat',          icon: MessageSquare, tone: 'teal' },
  'code-analyzer': { label: 'Code Analysis', icon: Code2, tone: 'yellow' },
  'error-debug':   { label: 'Error Debug',   icon: Bug, tone: 'red' },
  'interview':     { label: 'Interview',     icon: GraduationCap, tone: 'yellow' },
  'whatif':        { label: 'What-if',       icon: FlaskConical, tone: 'accent' },
  'comparison':    { label: 'Comparison',    icon: GitCompare, tone: 'blue' },
};

function formatFirstName(name) {
  if (!name || typeof name !== 'string') return '';
  const raw = name.trim().split(/\s+/)[0] || '';
  if (!raw) return '';
  if (raw === raw.toUpperCase()) {
    return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
  }
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function triggerQuickJump() {
  window.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'k', ctrlKey: !IS_MAC, metaKey: IS_MAC, bubbles: true })
  );
}

function SectionHeading({ label, meta }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.875rem' }}>
      <h2
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: '0.6875rem',
          fontWeight: 600,
          letterSpacing: '0.1em',
          textTransform: 'uppercase',
          color: 'var(--text-3)',
          margin: 0,
          whiteSpace: 'nowrap',
        }}
      >
        {label}
      </h2>
      <div style={{ flex: 1, height: 1, background: 'var(--border-sub)' }} />
      {meta && (
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '0.6875rem',
            color: 'var(--text-4)',
            whiteSpace: 'nowrap',
          }}
        >
          {meta}
        </span>
      )}
    </div>
  );
}

function MetricCard({ label, value, icon: Icon, to, loading }) {
  const display = loading ? '…' : (value === null ? '—' : value);

  const content = (
    <div
      className={to ? 'card card-hover' : 'card'}
      style={{
        padding: '1.125rem 1.25rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
        height: '100%',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '0.6875rem',
            fontWeight: 500,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            color: 'var(--text-3)',
          }}
        >
          {label}
        </span>
        <Icon size={15} style={{ color: 'var(--text-4)', flexShrink: 0 }} aria-hidden="true" />
      </div>
      <span
        style={{
          fontFamily: 'var(--font-display)',
          fontSize: '2rem',
          fontWeight: 500,
          lineHeight: 1,
          letterSpacing: '-0.02em',
          color: 'var(--text-1)',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {display}
      </span>
    </div>
  );

  if (to) {
    return (
      <Link to={to} style={{ textDecoration: 'none', color: 'inherit', display: 'block', height: '100%' }}>
        {content}
      </Link>
    );
  }
  return content;
}

function ToolCard({ index, to, icon: Icon, title, desc, tone }) {
  const t = TONE_STYLES[tone] || TONE_STYLES.muted;

  return (
    <Link to={to} style={{ textDecoration: 'none', color: 'inherit', display: 'block', height: '100%' }}>
      <article
        className="card card-hover"
        style={{
          padding: '1.375rem',
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '1rem',
          }}
        >
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 'var(--radius-sm)',
              background: t.bg,
              border: `1px solid ${t.border}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon size={18} style={{ color: t.color }} strokeWidth={1.75} aria-hidden="true" />
          </div>
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.6875rem',
              color: 'var(--text-4)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {index}
          </span>
        </div>

        <h3
          style={{
            fontFamily: 'var(--font-sans)',
            fontSize: '0.975rem',
            fontWeight: 600,
            color: 'var(--text-1)',
            letterSpacing: '-0.01em',
            marginBottom: '0.4rem',
          }}
        >
          {title}
        </h3>

        <p
          style={{
            fontSize: '0.84rem',
            color: 'var(--text-3)',
            lineHeight: 1.55,
            marginBottom: '1.25rem',
          }}
        >
          {desc}
        </p>

        <div
          style={{
            marginTop: 'auto',
            paddingTop: '0.75rem',
            borderTop: '1px solid var(--border-sub)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '0.8rem',
            fontWeight: 500,
            color: 'var(--text-2)',
          }}
        >
          <span>Open tool</span>
          <ArrowRight size={14} style={{ color: 'var(--text-4)' }} aria-hidden="true" />
        </div>
      </article>
    </Link>
  );
}

export default function Home() {
  const { user } = useAuth();
  const firstName = formatFirstName(user?.name);

  const [snapshot, setSnapshot] = useState({
    loading: true,
    error: null,
    totalRuns: null,
    starredCount: null,
    reposCount: null,
    recentRuns: [],
  });
  const [retryCount, setRetryCount] = useState(0);

  const handleRetry = () => {
    setSnapshot((prev) => ({ ...prev, loading: true, error: null }));
    setRetryCount((count) => count + 1);
  };

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function loadSnapshot() {
      const [historyRes, starredRes, reposRes] = await Promise.allSettled([
        apiClient.get('/history?limit=5&sort=recent', { cache: false, signal: controller.signal }),
        apiClient.get('/history?starred=true&limit=1', { cache: false, signal: controller.signal }),
        apiClient.get('/github/repos', { cache: false, signal: controller.signal }),
      ]);

      if (cancelled || controller.signal.aborted) return;

      let totalRuns = null;
      let recentRuns = [];
      let derivedStarred = null;
      let historyError = null;

      if (historyRes.status === 'fulfilled') {
        const body = historyRes.value?.data;
        const payload = body?.data ?? body;
        const items = Array.isArray(payload?.items) ? payload.items : [];
        recentRuns = items.slice(0, 5);
        totalRuns = typeof payload?.total === 'number' ? payload.total : items.length;
        if (items.length === totalRuns) {
          derivedStarred = items.filter((item) => Boolean(item.starred ?? item.isStarred)).length;
        }
      } else {
        historyError = historyRes.reason?.message || 'Unable to load recent activity.';
      }

      let starredCount = derivedStarred;
      if (starredRes.status === 'fulfilled') {
        const body = starredRes.value?.data;
        const payload = body?.data ?? body;
        if (typeof payload?.total === 'number') {
          starredCount = payload.total;
        }
      }

      let reposCount = null;
      if (reposRes.status === 'fulfilled') {
        const body = reposRes.value?.data;
        const list = body?.data ?? body?.repos ?? body;
        if (Array.isArray(list)) {
          reposCount = list.length;
        }
      }

      setSnapshot({
        loading: false,
        error: historyError,
        totalRuns,
        starredCount,
        reposCount,
        recentRuns,
      });
    }

    loadSnapshot();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [retryCount]);

  const kbdStyle = {
    fontFamily: 'var(--font-mono)',
    fontSize: '0.6875rem',
    fontWeight: 500,
    color: 'var(--text-2)',
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-xs)',
    padding: '0.1rem 0.4rem',
    lineHeight: 1.4,
  };

  return (
    <div style={{ maxWidth: 1180, margin: '0 auto', width: '100%' }}>
      {/* Editorial Greeting Header */}
      <header
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: '1.5rem',
          flexWrap: 'wrap',
          paddingBottom: '1.75rem',
          marginBottom: '1.75rem',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div style={{ minWidth: 0, flex: '1 1 420px' }}>
          <p
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.6875rem',
              fontWeight: 600,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: 'var(--accent)',
              marginBottom: '0.625rem',
            }}
          >
            WORKSPACE OVERVIEW
          </p>
          <h1
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 'clamp(1.85rem, 3.6vw, 2.75rem)',
              fontWeight: 500,
              lineHeight: 1.12,
              letterSpacing: '-0.025em',
              color: 'var(--text-1)',
              marginBottom: '0.625rem',
            }}
          >
            {firstName ? `Welcome back, ${firstName}.` : 'Welcome back.'}
          </h1>
          <p
            style={{
              fontSize: '0.9375rem',
              color: 'var(--text-3)',
              lineHeight: 1.55,
              maxWidth: 560,
            }}
          >
            Plan system architectures, assemble deployment configs, inspect code, and revisit saved engineering notes.
          </p>
        </div>

        <button
          type="button"
          onClick={triggerQuickJump}
          className="btn-secondary"
          title={IS_MAC ? 'Open quick jump (⌘K)' : 'Open quick jump (Ctrl+K)'}
          style={{
            padding: '0.5rem 0.75rem',
            fontSize: '0.8rem',
            flexShrink: 0,
          }}
        >
          <Search size={14} style={{ color: 'var(--text-4)' }} aria-hidden="true" />
          <span>Quick jump</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', marginLeft: '0.25rem' }}>
            {IS_MAC ? (
              <kbd style={kbdStyle}>⌘K</kbd>
            ) : (
              <>
                <kbd style={kbdStyle}>Ctrl</kbd>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-4)' }}>+</span>
                <kbd style={kbdStyle}>K</kbd>
              </>
            )}
          </span>
        </button>
      </header>

      {/* Live Workspace Metrics */}
      <section aria-label="Workspace metrics" style={{ marginBottom: '2rem' }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
            gap: '0.875rem',
          }}
        >
          <MetricCard
            label="Saved Runs"
            value={snapshot.totalRuns}
            icon={History}
            to="/history"
            loading={snapshot.loading}
          />
          <MetricCard
            label="Starred"
            value={snapshot.starredCount}
            icon={Star}
            to="/history?starred=true"
            loading={snapshot.loading}
          />
          <MetricCard
            label="Imported Repos"
            value={snapshot.reposCount}
            icon={FolderGit2}
            to="/github"
            loading={snapshot.loading}
          />
          <MetricCard
            label="Core Tools"
            value={CORE_TOOLS_COUNT}
            icon={Layers}
            loading={false}
          />
        </div>
      </section>

      {/* GitHub Repository Workspace Feature Card */}
      <section aria-label="Repository workspace" style={{ marginBottom: '2.25rem' }}>
        <Link to="/github" style={{ textDecoration: 'none', color: 'inherit', display: 'block' }}>
          <div
            className="card card-hover"
            style={{
              borderLeft: '3px solid var(--accent)',
              padding: '1.25rem 1.5rem',
              display: 'flex',
              alignItems: 'center',
              gap: '1.125rem',
              flexWrap: 'wrap',
            }}
          >
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 'var(--radius-sm)',
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <GitBranch size={20} style={{ color: 'var(--accent)' }} strokeWidth={1.75} aria-hidden="true" />
            </div>

            <div style={{ flex: '1 1 280px', minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', flexWrap: 'wrap', marginBottom: '0.25rem' }}>
                <h2
                  style={{
                    fontFamily: 'var(--font-sans)',
                    fontSize: '1rem',
                    fontWeight: 600,
                    color: 'var(--text-1)',
                    letterSpacing: '-0.01em',
                  }}
                >
                  GitHub Repository Workspace
                </h2>
                {typeof snapshot.reposCount === 'number' && snapshot.reposCount > 0 && (
                  <span
                    className="badge"
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.6875rem',
                      color: 'var(--text-2)',
                      background: 'var(--bg-muted)',
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--radius-xs)',
                      padding: '0.15rem 0.45rem',
                    }}
                  >
                    {snapshot.reposCount} imported
                  </span>
                )}
              </div>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-3)', lineHeight: 1.5 }}>
                Import a repository to generate its architecture diagram, Docker and CI/CD drafts, and deployment notes.
              </p>
            </div>

            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                fontSize: '0.825rem',
                fontWeight: 600,
                color: 'var(--accent)',
                flexShrink: 0,
              }}
            >
              <span>Open repositories</span>
              <ArrowRight size={15} aria-hidden="true" />
            </div>
          </div>
        </Link>
      </section>

      {/* Recent Activity */}
      <section aria-label="Recent activity" style={{ marginBottom: '2.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', marginBottom: '0.875rem' }}>
          <h2
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.6875rem',
              fontWeight: 600,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              color: 'var(--text-3)',
              margin: 0,
            }}
          >
            Recent Activity
          </h2>
          <Link
            to="/history"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
              fontSize: '0.8rem',
              fontWeight: 500,
              color: 'var(--text-2)',
              textDecoration: 'none',
            }}
          >
            <span>View history</span>
            <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </div>

        <div
          className="card"
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-lg)',
            overflow: 'hidden',
          }}
        >
          {snapshot.loading ? (
            <div style={{ padding: '1.75rem 1.25rem', fontSize: '0.85rem', color: 'var(--text-3)' }}>
              Loading recent runs…
            </div>
          ) : snapshot.error ? (
            <div
              role="alert"
              style={{
                padding: '1.5rem 1.25rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '1rem',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.625rem', minWidth: 0 }}>
                <AlertCircle size={17} style={{ color: 'var(--red)', flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                <div>
                  <p style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-1)', marginBottom: '0.2rem' }}>
                    Could not load recent activity.
                  </p>
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-3)', lineHeight: 1.5 }}>
                    {snapshot.error}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRetry}
                className="btn-secondary"
                style={{ fontSize: '0.825rem', padding: '0.5rem 0.95rem', flexShrink: 0 }}
              >
                Retry
              </button>
            </div>
          ) : snapshot.recentRuns.length === 0 ? (
            <div
              style={{
                padding: '2rem 1.5rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '1.25rem',
                flexWrap: 'wrap',
              }}
            >
              <div>
                <p style={{ fontSize: '0.925rem', fontWeight: 600, color: 'var(--text-1)', marginBottom: '0.25rem' }}>
                  No saved runs yet.
                </p>
                <p style={{ fontSize: '0.84rem', color: 'var(--text-3)', lineHeight: 1.5 }}>
                  Start a system design blueprint or open Assistant to build your chat history.
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', flexWrap: 'wrap' }}>
                <Link
                  to="/system-design"
                  className="btn-primary"
                  style={{
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    fontSize: '0.825rem',
                    padding: '0.55rem 1rem',
                  }}
                >
                  <span>New system design</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
                <Link
                  to="/chat"
                  className="btn-secondary"
                  style={{
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    fontSize: '0.825rem',
                    padding: '0.55rem 1rem',
                  }}
                >
                  <span>Open chat</span>
                </Link>
              </div>
            </div>
          ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {snapshot.recentRuns.map((item, idx) => {
                const meta = HISTORY_META[item.type] || { label: item.type || 'Run', icon: Clock, tone: 'muted' };
                const Icon = meta.icon;
                const t = TONE_STYLES[meta.tone] || TONE_STYLES.muted;
                const starred = Boolean(item.starred ?? item.isStarred);
                const title = item.title || item.prompt?.slice(0, 96) || 'Untitled run';
                const dateStr = formatDate(item.createdAt);

                return (
                  <li
                    key={item._id || `${item.type}-${idx}`}
                    style={{
                      borderTop: idx > 0 ? '1px solid var(--border-sub)' : 'none',
                    }}
                  >
                    <Link
                      to="/history"
                      className="activity-row"
                      style={{
                        textDecoration: 'none',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.875rem',
                        padding: '0.875rem 1.25rem',
                      }}
                    >
                      <div
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 'var(--radius-sm)',
                          background: t.bg,
                          border: `1px solid ${t.border}`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <Icon size={15} style={{ color: t.color }} strokeWidth={1.75} aria-hidden="true" />
                      </div>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p
                          style={{
                            fontSize: '0.875rem',
                            fontWeight: 500,
                            color: 'var(--text-1)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {title}
                        </p>
                        <p
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: '0.6875rem',
                            color: 'var(--text-4)',
                            marginTop: '0.15rem',
                          }}
                        >
                          {meta.label}
                          {dateStr ? ` · ${dateStr}` : ''}
                        </p>
                      </div>

                      {starred && (
                        <Star
                          size={14}
                          style={{ color: 'var(--yellow)', flexShrink: 0 }}
                          fill="currentColor"
                          role="img"
                          aria-label="Starred"
                        />
                      )}
                      <ArrowRight size={14} style={{ color: 'var(--text-4)', flexShrink: 0 }} aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {/* Tool Directory */}
      <section aria-label="Engineering tools" style={{ marginBottom: '2.25rem' }}>
        <SectionHeading label="Engineering Tools" meta="01 – 06" />
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
            gap: '1rem',
          }}
        >
          {ENGINEERING_TOOLS.map((tool) => (
            <ToolCard key={tool.to} {...tool} />
          ))}
        </div>
      </section>

      <section aria-label="Architecture and practice tools" style={{ marginBottom: '2rem' }}>
        <SectionHeading label="Architecture & Practice" meta="07 – 09" />
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
            gap: '1rem',
          }}
        >
          {ARCHITECTURE_TOOLS.map((tool) => (
            <ToolCard key={tool.to} {...tool} />
          ))}
        </div>
      </section>
    </div>
  );
}
