import { useState, useCallback, useMemo, useSyncExternalStore } from 'react';
import {
  GitCompare,
  RotateCcw,
  CheckCircle,
  Trophy,
  ArrowLeftRight,
  Download,
  Edit3,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';
import apiClient from '../api/apiClient';
import PageHeader from '../components/common/PageHeader';
import CopyButton from '../components/common/CopyButton';
import MermaidDiagram from '../components/common/MermaidDiagram';
import ErrorMessage from '../components/common/ErrorMessage';
import LoadingSpinner from '../components/common/LoadingSpinner';
import { useToast } from '../context/ToastContext';
import { sanitizeFilename, downloadTextFile } from '../utils/download';

const MAX_ARCH_LEN = 2000;
const MAX_CONTEXT_LEN = 1000;

const PRESETS = [
  {
    label: 'Monolith vs Microservices',
    a: 'Monolithic architecture — single Node.js app, single PostgreSQL database, deployed as one unit',
    b: 'Microservices — separate services for auth, users, orders, notifications; each with own database; communicate via REST/message queue',
  },
  {
    label: 'REST vs GraphQL',
    a: 'REST API — multiple endpoints, versioned routes, JSON responses, standard HTTP caching',
    b: 'GraphQL API — single endpoint, schema-defined queries, client-driven data fetching, subscriptions support',
  },
  {
    label: 'SQL vs NoSQL',
    a: 'PostgreSQL relational database — ACID transactions, normalized schema, complex JOINs, strong consistency',
    b: 'MongoDB NoSQL database — document model, flexible schema, horizontal sharding, eventual consistency',
  },
  {
    label: 'Serverless vs Containers',
    a: 'AWS Lambda serverless — event-driven, auto-scaling, pay-per-invocation, managed infrastructure',
    b: 'Docker containers on ECS — always-on, predictable latency, full control, fixed compute cost',
  },
  {
    label: 'SSR vs CSR',
    a: 'Server-Side Rendering with Next.js — HTML generated on server, SEO-friendly, faster first paint',
    b: 'Client-Side React SPA — all rendering in browser, rich interactivity, faster subsequent navigation',
  },
  {
    label: 'Message Queue vs Direct API',
    a: 'Synchronous REST API calls between services — simple, direct, immediate response, tight coupling',
    b: 'Async message queue (RabbitMQ/Kafka) — decoupled services, retry logic, eventual consistency, higher complexity',
  },
];

const ARCH_A_STYLE = {
  color: 'var(--accent)',
  soft: 'var(--accent-soft)',
  border: 'var(--accent-border)',
};

const ARCH_B_STYLE = {
  color: 'var(--blue)',
  soft: 'var(--blue-soft)',
  border: 'var(--blue-border)',
};

function useMediaQuery(query) {
  const subscribe = useCallback(
    (onStoreChange) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return () => {};
      }
      const mql = window.matchMedia(query);
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', onStoreChange);
        return () => mql.removeEventListener('change', onStoreChange);
      }
      mql.addListener(onStoreChange);
      return () => mql.removeListener(onStoreChange);
    },
    [query]
  );

  const getSnapshot = useCallback(
    () =>
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia(query).matches
        : false,
    [query]
  );

  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

function normalizeScore(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 0;
  return Math.min(10, Math.max(0, Math.round(num * 10) / 10));
}

function formatScore(val) {
  const safe = Number.isFinite(val) ? val : 0;
  return Number.isInteger(safe) ? String(safe) : safe.toFixed(1);
}

function getWinnerTone(winner) {
  if (winner === 'A') return ARCH_A_STYLE;
  if (winner === 'B') return ARCH_B_STYLE;
  if (winner === 'Context-Dependent') {
    return {
      color: 'var(--yellow)',
      soft: 'var(--yellow-soft)',
      border: 'var(--yellow-border)',
    };
  }
  return {
    color: 'var(--text-2)',
    soft: 'var(--bg-muted)',
    border: 'var(--border)',
  };
}

function ScoreBar({ score, color, flipped = false, label }) {
  const safeScore = normalizeScore(score);
  const pct = Math.min(100, Math.max(0, (safeScore / 10) * 100));

  return (
    <div
      aria-label={label ? `${label}: ${formatScore(safeScore)} out of 10` : `${formatScore(safeScore)} out of 10`}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '0.5rem',
        flexDirection: flipped ? 'row-reverse' : 'row',
        width: '100%',
      }}
    >
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={10}
        aria-valuenow={safeScore}
        aria-label={label || 'Score'}
        style={{
          flex: 1,
          height: 7,
          background: 'var(--bg-muted)',
          borderRadius: 99,
          overflow: 'hidden',
          border: '1px solid var(--border-sub)',
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${pct}%`,
            marginLeft: flipped ? 'auto' : 0,
            borderRadius: 99,
            background: color,
            transition: 'width 0.45s ease',
          }}
        />
      </div>
      <span
        style={{
          fontSize: '0.78rem',
          fontWeight: 700,
          fontFamily: 'var(--font-mono)',
          color,
          minWidth: '1.75rem',
          textAlign: flipped ? 'left' : 'right',
        }}
      >
        {formatScore(safeScore)}
      </span>
    </div>
  );
}

function buildComparisonMarkdown(result, archAInput, archBInput, contextInput) {
  if (!result) return '';
  const nameA = result.architectureA?.name?.trim() || 'Architecture A';
  const nameB = result.architectureB?.name?.trim() || 'Architecture B';
  const dimensions = Array.isArray(result.dimensions) ? result.dimensions : [];
  const totalA = dimensions.reduce((sum, d) => sum + normalizeScore(d?.scoreA), 0);
  const totalB = dimensions.reduce((sum, d) => sum + normalizeScore(d?.scoreB), 0);
  const maxTotal = dimensions.length * 10;

  const winnerText =
    result.overallWinner === 'A'
      ? nameA
      : result.overallWinner === 'B'
        ? nameB
        : result.overallWinner || 'Context-Dependent';

  const lines = [
    `# Architecture Comparison: ${nameA} vs ${nameB}`,
    '',
  ];

  if (contextInput?.trim()) {
    lines.push(`**Context:** ${contextInput.trim()}`, '');
  }

  lines.push(
    '## Overview',
    '',
    `### A: ${nameA}`,
    result.architectureA?.summary || archAInput,
    result.architectureA?.bestFor ? `- **Best for:** ${result.architectureA.bestFor}` : '',
    '',
    `### B: ${nameB}`,
    result.architectureB?.summary || archBInput,
    result.architectureB?.bestFor ? `- **Best for:** ${result.architectureB.bestFor}` : '',
    '',
    `## Verdict: ${winnerText}`,
    result.verdict || '',
    ''
  );

  if (dimensions.length > 0) {
    lines.push(
      '## Dimension Scores',
      '',
      `| Dimension | ${nameA} | ${nameB} | Winner | Insight |`,
      '| --- | ---: | ---: | --- | --- |'
    );
    dimensions.forEach((d) => {
      const winnerLabel = d?.winner === 'A' ? nameA : d?.winner === 'B' ? nameB : d?.winner || 'Tie';
      lines.push(
        `| ${d?.category || 'Dimension'} | ${formatScore(normalizeScore(d?.scoreA))}/10 | ${formatScore(normalizeScore(d?.scoreB))}/10 | ${winnerLabel} | ${(d?.insight || '').replace(/\|/g, '\\|')} |`
      );
    });
    lines.push(
      `| **Total** | **${formatScore(totalA)}/${maxTotal}** | **${formatScore(totalB)}/${maxTotal}** | — | — |`,
      ''
    );
  }

  if (Array.isArray(result.useCasesA) && result.useCasesA.length > 0) {
    lines.push(`## Ideal Use Cases for ${nameA}`, '', ...result.useCasesA.map((u) => `- ${u}`), '');
  }
  if (Array.isArray(result.useCasesB) && result.useCasesB.length > 0) {
    lines.push(`## Ideal Use Cases for ${nameB}`, '', ...result.useCasesB.map((u) => `- ${u}`), '');
  }
  if (result.migrationPath) {
    lines.push(`## Migration Path (${nameA} -> ${nameB})`, '', result.migrationPath, '');
  }
  if (result.mermaidDiagram) {
    lines.push('## Diagram', '', '```mermaid', result.mermaidDiagram.trim(), '```', '');
  }

  return lines.filter((line, idx, arr) => !(line === '' && arr[idx - 1] === '')).join('\n').trim() + '\n';
}

export default function ArchitectureComparison() {
  const toast = useToast();
  const isCompact = useMediaQuery('(max-width: 860px)');

  const [archA, setArchA] = useState('');
  const [archB, setArchB] = useState('');
  const [context, setContext] = useState('');
  const [result, setResult] = useState(null);
  const [inputsOpen, setInputsOpen] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const canSubmit = !loading && Boolean(archA.trim()) && Boolean(archB.trim());
  const hasAnyContent = Boolean(archA || archB || context || result || error);

  const compare = async () => {
    if (!archA.trim() || !archB.trim() || loading) return;
    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.post('/compare/compare', {
        archA: archA.trim(),
        archB: archB.trim(),
        context: context.trim(),
      });
      if (!data?.data) {
        throw new Error('Server returned an empty comparison result.');
      }
      setResult(data.data);
      setInputsOpen(false);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Comparison failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && canSubmit) {
      e.preventDefault();
      compare();
    }
  };

  const loadPreset = (preset) => {
    setArchA(preset.a);
    setArchB(preset.b);
    setError('');
    setInputsOpen(true);
  };

  const swapArchitectures = () => {
    setArchA(archB);
    setArchB(archA);
    setError('');
  };

  const reset = () => {
    setArchA('');
    setArchB('');
    setContext('');
    setResult(null);
    setError('');
    setInputsOpen(true);
  };

  const nameA = result?.architectureA?.name?.trim() || 'Architecture A';
  const nameB = result?.architectureB?.name?.trim() || 'Architecture B';
  const dimensions = useMemo(
    () => (Array.isArray(result?.dimensions) ? result.dimensions : []),
    [result]
  );
  const useCasesA = Array.isArray(result?.useCasesA) ? result.useCasesA : [];
  const useCasesB = Array.isArray(result?.useCasesB) ? result.useCasesB : [];

  const totalA = useMemo(
    () => Math.round(dimensions.reduce((sum, d) => sum + normalizeScore(d?.scoreA), 0) * 10) / 10,
    [dimensions]
  );
  const totalB = useMemo(
    () => Math.round(dimensions.reduce((sum, d) => sum + normalizeScore(d?.scoreB), 0) * 10) / 10,
    [dimensions]
  );
  const maxTotal = dimensions.length * 10;

  const overallWinner = result?.overallWinner || 'Context-Dependent';
  const winnerTone = getWinnerTone(overallWinner);
  const winnerLabel =
    overallWinner === 'A'
      ? nameA
      : overallWinner === 'B'
        ? nameB
        : overallWinner === 'Tie'
          ? 'Tie'
          : overallWinner === 'Context-Dependent'
            ? 'Context-Dependent'
            : String(overallWinner);

  const markdownReport = useMemo(
    () => buildComparisonMarkdown(result, archA, archB, context),
    [result, archA, archB, context]
  );

  const handleExportMarkdown = () => {
    if (!markdownReport) return;
    const filename = `${sanitizeFilename(`${nameA}-vs-${nameB}`, 'architecture-comparison')}.md`;
    downloadTextFile(markdownReport, filename, 'text/markdown;charset=utf-8');
    toast.success(filename, { title: 'Report exported' });
  };

  const countColor = (len, max) => {
    if (len >= max) return 'var(--red)';
    if (len >= max * 0.9) return 'var(--yellow)';
    return 'var(--text-4)';
  };

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto' }}>
      <PageHeader
        eyebrow="Architecture"
        icon={GitCompare}
        iconTone="blue"
        title="Architecture Comparison"
        subtitle="Compare two architectures across 8 engineering dimensions with scores, trade-offs, and a recommendation."
        actions={
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            {result && (
              <>
                <button
                  type="button"
                  onClick={() => setInputsOpen((prev) => !prev)}
                  className="btn-secondary"
                  aria-expanded={inputsOpen}
                  aria-controls="comparison-inputs-panel"
                >
                  <Edit3 size={14} aria-hidden="true" />
                  {inputsOpen ? 'Hide Inputs' : 'Edit & Re-compare'}
                </button>
                <CopyButton
                  text={markdownReport}
                  label="Copy Report"
                  copiedLabel="Copied"
                  className="btn-secondary"
                  size={13}
                  ariaLabel="Copy comparison report as Markdown"
                />
                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  className="btn-secondary"
                  aria-label="Export comparison report as Markdown"
                >
                  <Download size={14} aria-hidden="true" />
                  Export .md
                </button>
              </>
            )}
            {hasAnyContent && (
              <button type="button" onClick={reset} className="btn-ghost">
                <RotateCcw size={14} aria-hidden="true" />
                Reset
              </button>
            )}
          </div>
        }
      />

      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>

      {/* Collapsible Inputs Panel */}
      {inputsOpen ? (
        <section
          id="comparison-inputs-panel"
          aria-label="Comparison inputs"
          style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
        >
          {/* Presets */}
          <div className="section">
            <p
              style={{
                fontSize: '0.6875rem',
                fontWeight: 700,
                color: 'var(--text-3)',
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                marginBottom: '0.625rem',
              }}
            >
              Quick Comparisons
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
              {PRESETS.map((preset) => {
                const active = archA === preset.a && archB === preset.b;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => loadPreset(preset)}
                    className={`chip${active ? ' active' : ''}`}
                    aria-pressed={active}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Two-column inputs with Swap control */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: isCompact ? '1fr' : 'minmax(0, 1fr) auto minmax(0, 1fr)',
              gap: '0.875rem',
              alignItems: 'stretch',
            }}
          >
            {/* Architecture A */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                background: 'var(--bg-surface)',
                border: `1px solid ${ARCH_A_STYLE.border}`,
                borderRadius: 12,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.625rem 0.875rem',
                  background: ARCH_A_STYLE.soft,
                  borderBottom: `1px solid ${ARCH_A_STYLE.border}`,
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 6,
                    background: ARCH_A_STYLE.color,
                    color: '#fff',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                  }}
                >
                  A
                </span>
                <label
                  htmlFor="arch-a-input"
                  style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-1)', flex: 1 }}
                >
                  Architecture A
                </label>
                <span
                  style={{
                    fontSize: '0.6875rem',
                    fontFamily: 'var(--font-mono)',
                    color: countColor(archA.length, MAX_ARCH_LEN),
                  }}
                >
                  {archA.length.toLocaleString()}/{MAX_ARCH_LEN.toLocaleString()}
                </span>
              </div>
              <textarea
                id="arch-a-input"
                value={archA}
                onChange={(e) => setArchA(e.target.value)}
                onKeyDown={handleKeyDown}
                maxLength={MAX_ARCH_LEN}
                rows={5}
                placeholder="Describe option A — e.g. Monolithic Node.js app with PostgreSQL on a single VPS..."
                className="input"
                style={{
                  flex: 1,
                  border: 'none',
                  borderRadius: 0,
                  background: 'var(--bg-surface)',
                  padding: '0.875rem 1rem',
                  resize: 'vertical',
                  lineHeight: 1.6,
                }}
              />
            </div>

            {/* Swap Button */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <button
                type="button"
                onClick={swapArchitectures}
                disabled={!archA && !archB}
                className="icon-btn"
                title="Swap Architecture A and Architecture B"
                aria-label="Swap Architecture A and Architecture B"
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 99,
                  transform: isCompact ? 'rotate(90deg)' : 'none',
                  opacity: !archA && !archB ? 0.45 : 1,
                  cursor: !archA && !archB ? 'not-allowed' : 'pointer',
                }}
              >
                <ArrowLeftRight size={15} aria-hidden="true" />
              </button>
            </div>

            {/* Architecture B */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                background: 'var(--bg-surface)',
                border: `1px solid ${ARCH_B_STYLE.border}`,
                borderRadius: 12,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.625rem 0.875rem',
                  background: ARCH_B_STYLE.soft,
                  borderBottom: `1px solid ${ARCH_B_STYLE.border}`,
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 6,
                    background: ARCH_B_STYLE.color,
                    color: '#fff',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                  }}
                >
                  B
                </span>
                <label
                  htmlFor="arch-b-input"
                  style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-1)', flex: 1 }}
                >
                  Architecture B
                </label>
                <span
                  style={{
                    fontSize: '0.6875rem',
                    fontFamily: 'var(--font-mono)',
                    color: countColor(archB.length, MAX_ARCH_LEN),
                  }}
                >
                  {archB.length.toLocaleString()}/{MAX_ARCH_LEN.toLocaleString()}
                </span>
              </div>
              <textarea
                id="arch-b-input"
                value={archB}
                onChange={(e) => setArchB(e.target.value)}
                onKeyDown={handleKeyDown}
                maxLength={MAX_ARCH_LEN}
                rows={5}
                placeholder="Describe option B — e.g. Microservices with Docker, separate databases, message queue..."
                className="input"
                style={{
                  flex: 1,
                  border: 'none',
                  borderRadius: 0,
                  background: 'var(--bg-surface)',
                  padding: '0.875rem 1rem',
                  resize: 'vertical',
                  lineHeight: 1.6,
                }}
              />
            </div>
          </div>

          {/* Context */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
              <label
                htmlFor="arch-context-input"
                style={{ fontSize: '0.6875rem', fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.08em' }}
              >
                Project Context{' '}
                <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>
                  (optional — team size, traffic, budget, timeline)
                </span>
              </label>
              <span
                style={{
                  fontSize: '0.6875rem',
                  fontFamily: 'var(--font-mono)',
                  color: countColor(context.length, MAX_CONTEXT_LEN),
                }}
              >
                {context.length.toLocaleString()}/{MAX_CONTEXT_LEN.toLocaleString()}
              </span>
            </div>
            <input
              id="arch-context-input"
              type="text"
              value={context}
              onChange={(e) => setContext(e.target.value)}
              onKeyDown={handleKeyDown}
              maxLength={MAX_CONTEXT_LEN}
              placeholder="e.g. 3-person team, 10k users, early-stage startup, 3-month timeline, tight budget"
              className="input"
            />
          </div>

          <ErrorMessage
            message={error}
            onRetry={canSubmit ? compare : undefined}
            onDismiss={() => setError('')}
          />

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={compare}
              disabled={!canSubmit}
              className="btn-primary"
              style={{ flex: 1, minWidth: 220, padding: '0.8rem 1.25rem' }}
            >
              <GitCompare size={15} aria-hidden="true" />
              {loading ? 'Analyzing architectures...' : result ? 'Re-compare Architectures' : 'Compare Architectures'}
            </button>
            {result && (
              <button
                type="button"
                onClick={() => setInputsOpen(false)}
                className="btn-secondary"
                style={{ padding: '0.8rem 1rem' }}
              >
                <ChevronUp size={14} aria-hidden="true" />
                Collapse
              </button>
            )}
          </div>
          <p style={{ fontSize: '0.7rem', color: 'var(--text-4)' }}>
            Tip: press Ctrl+Enter (or Cmd+Enter) in any input to run the comparison.
          </p>
        </section>
      ) : (
        /* Collapsed Summary Bar */
        <div
          id="comparison-inputs-panel"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            flexWrap: 'wrap',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: 12,
            padding: '0.75rem 1rem',
          }}
        >
          <div style={{ flex: 1, minWidth: 220, fontSize: '0.82rem', color: 'var(--text-2)' }}>
            <strong style={{ color: ARCH_A_STYLE.color }}>{nameA}</strong>
            <span style={{ margin: '0 0.5rem', color: 'var(--text-4)' }}>vs</span>
            <strong style={{ color: ARCH_B_STYLE.color }}>{nameB}</strong>
          </div>
          <button
            type="button"
            onClick={() => setInputsOpen(true)}
            className="btn-secondary"
            aria-expanded={false}
            aria-controls="comparison-inputs-panel"
          >
            <ChevronDown size={14} aria-hidden="true" />
            Edit &amp; Re-compare
          </button>
        </div>
      )}

      {loading && (
        <div className="section">
          <LoadingSpinner
            message="Comparing architectures..."
            detail="Scoring trade-offs across 8 engineering dimensions"
          />
        </div>
      )}

      {/* Results */}
      {!loading && result && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.125rem' }}>
          {/* Verdict Banner */}
          <section
            aria-label="Comparison verdict"
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 14,
              padding: '1.5rem',
            }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isCompact ? '1fr' : 'minmax(0, 1fr) auto minmax(0, 1fr)',
                gap: '1.25rem',
                alignItems: 'stretch',
              }}
            >
              {/* Arch A summary */}
              <div
                style={{
                  background: ARCH_A_STYLE.soft,
                  border: `1px solid ${ARCH_A_STYLE.border}`,
                  borderRadius: 10,
                  padding: '1rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      background: ARCH_A_STYLE.color,
                      color: '#fff',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    A
                  </span>
                  <h2 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-1)', flex: 1 }}>
                    {nameA}
                  </h2>
                  {overallWinner === 'A' && (
                    <Trophy size={15} style={{ color: 'var(--yellow)', flexShrink: 0 }} aria-label="Recommended winner" />
                  )}
                </div>
                {result.architectureA?.summary && (
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-2)', lineHeight: 1.55 }}>
                    {result.architectureA.summary}
                  </p>
                )}
                {result.architectureA?.bestFor && (
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-3)', marginTop: '0.5rem' }}>
                    Best for: <span style={{ color: 'var(--text-1)', fontWeight: 500 }}>{result.architectureA.bestFor}</span>
                  </p>
                )}
              </div>

              {/* VS Marker */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 800,
                    color: 'var(--text-3)',
                    letterSpacing: '0.12em',
                    padding: '0.35rem 0.6rem',
                    background: 'var(--bg-muted)',
                    border: '1px solid var(--border)',
                    borderRadius: 99,
                  }}
                >
                  VS
                </span>
              </div>

              {/* Arch B summary */}
              <div
                style={{
                  background: ARCH_B_STYLE.soft,
                  border: `1px solid ${ARCH_B_STYLE.border}`,
                  borderRadius: 10,
                  padding: '1rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      background: ARCH_B_STYLE.color,
                      color: '#fff',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    B
                  </span>
                  <h2 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-1)', flex: 1 }}>
                    {nameB}
                  </h2>
                  {overallWinner === 'B' && (
                    <Trophy size={15} style={{ color: 'var(--yellow)', flexShrink: 0 }} aria-label="Recommended winner" />
                  )}
                </div>
                {result.architectureB?.summary && (
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-2)', lineHeight: 1.55 }}>
                    {result.architectureB.summary}
                  </p>
                )}
                {result.architectureB?.bestFor && (
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-3)', marginTop: '0.5rem' }}>
                    Best for: <span style={{ color: 'var(--text-1)', fontWeight: 500 }}>{result.architectureB.bestFor}</span>
                  </p>
                )}
              </div>
            </div>

            {/* Overall Recommendation */}
            <div
              style={{
                marginTop: '1.25rem',
                paddingTop: '1.125rem',
                borderTop: '1px solid var(--border)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.375rem',
                    padding: '0.25rem 0.625rem',
                    borderRadius: 99,
                    background: winnerTone.soft,
                    border: `1px solid ${winnerTone.border}`,
                    color: winnerTone.color,
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                  }}
                >
                  <Trophy size={12} aria-hidden="true" />
                  Verdict: {winnerLabel}
                </span>
              </div>
              {result.verdict && (
                <p style={{ fontSize: '0.875rem', color: 'var(--text-2)', lineHeight: 1.65 }}>
                  {result.verdict}
                </p>
              )}
            </div>
          </section>

          {/* Dimension Comparison */}
          {dimensions.length > 0 && (
            <section className="section" aria-label="Dimension-by-dimension comparison">
              <p
                style={{
                  fontSize: '0.6875rem',
                  fontWeight: 700,
                  color: 'var(--text-3)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  marginBottom: '1rem',
                }}
              >
                Dimension-by-Dimension Comparison
              </p>

              {!isCompact && (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(160px, 1.1fr) minmax(130px, 185px) 84px minmax(130px, 185px)',
                    gap: '0.75rem',
                    alignItems: 'center',
                    padding: '0 1rem 0.625rem',
                  }}
                >
                  <span style={{ fontSize: '0.6875rem', fontWeight: 700, color: 'var(--text-4)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    Dimension
                  </span>
                  <span
                    title={nameA}
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      color: ARCH_A_STYLE.color,
                      textAlign: 'right',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {nameA}
                  </span>
                  <span style={{ fontSize: '0.6875rem', fontWeight: 700, color: 'var(--text-4)', textAlign: 'center', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    Edge
                  </span>
                  <span
                    title={nameB}
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      color: ARCH_B_STYLE.color,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {nameB}
                  </span>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {dimensions.map((dim, idx) => {
                  const winner = dim?.winner === 'A' || dim?.winner === 'B' ? dim.winner : 'Tie';
                  const badgeTone = getWinnerTone(winner);
                  const winnerTitle = winner === 'A' ? `${nameA} wins` : winner === 'B' ? `${nameB} wins` : 'Tie';

                  return (
                    <div
                      key={`${dim?.category || 'dim'}-${idx}`}
                      style={{
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border)',
                        borderRadius: 10,
                        padding: '0.875rem 1rem',
                      }}
                    >
                      {isCompact ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-1)' }}>
                              {dim?.category || `Dimension ${idx + 1}`}
                            </span>
                            <span
                              title={winnerTitle}
                              style={{
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                color: badgeTone.color,
                                background: badgeTone.soft,
                                border: `1px solid ${badgeTone.border}`,
                                padding: '2px 8px',
                                borderRadius: 99,
                              }}
                            >
                              {winner === 'Tie' ? 'Tie' : `${winner} wins`}
                            </span>
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '0.4rem' }}>
                            <div>
                              <span style={{ fontSize: '0.72rem', fontWeight: 600, color: ARCH_A_STYLE.color, display: 'block', marginBottom: 2 }}>
                                {nameA}
                              </span>
                              <ScoreBar score={dim?.scoreA} color={ARCH_A_STYLE.color} label={`${nameA} score for ${dim?.category}`} />
                            </div>
                            <div>
                              <span style={{ fontSize: '0.72rem', fontWeight: 600, color: ARCH_B_STYLE.color, display: 'block', marginBottom: 2 }}>
                                {nameB}
                              </span>
                              <ScoreBar score={dim?.scoreB} color={ARCH_B_STYLE.color} label={`${nameB} score for ${dim?.category}`} />
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'minmax(160px, 1.1fr) minmax(130px, 185px) 84px minmax(130px, 185px)',
                            gap: '0.75rem',
                            alignItems: 'center',
                            marginBottom: dim?.insight ? '0.45rem' : 0,
                          }}
                        >
                          <span style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-1)' }}>
                            {dim?.category || `Dimension ${idx + 1}`}
                          </span>
                          <ScoreBar
                            score={dim?.scoreA}
                            color={ARCH_A_STYLE.color}
                            flipped={true}
                            label={`${nameA} score for ${dim?.category}`}
                          />
                          <div style={{ textAlign: 'center' }}>
                            <span
                              title={winnerTitle}
                              style={{
                                display: 'inline-block',
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                color: badgeTone.color,
                                background: badgeTone.soft,
                                border: `1px solid ${badgeTone.border}`,
                                padding: '2px 8px',
                                borderRadius: 99,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {winner === 'Tie' ? 'Tie' : `${winner} wins`}
                            </span>
                          </div>
                          <ScoreBar
                            score={dim?.scoreB}
                            color={ARCH_B_STYLE.color}
                            label={`${nameB} score for ${dim?.category}`}
                          />
                        </div>
                      )}
                      {dim?.insight && (
                        <p style={{ fontSize: '0.78rem', color: 'var(--text-2)', lineHeight: 1.55, marginTop: isCompact ? '0.5rem' : 0 }}>
                          {dim.insight}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Score Totals */}
          {dimensions.length > 0 && maxTotal > 0 && (
            <div
              className="responsive-grid"
              style={{
                display: 'grid',
                gridTemplateColumns: isCompact ? '1fr' : '1fr 1fr',
                gap: '0.875rem',
              }}
            >
              {[
                { name: nameA, total: totalA, style: ARCH_A_STYLE, badge: 'A' },
                { name: nameB, total: totalB, style: ARCH_B_STYLE, badge: 'B' },
              ].map(({ name, total, style, badge }) => {
                const pct = Math.min(100, Math.max(0, (total / maxTotal) * 100));
                return (
                  <div
                    key={badge}
                    style={{
                      background: 'var(--bg-surface)',
                      border: `1px solid ${style.border}`,
                      borderRadius: 12,
                      padding: '1.125rem 1.25rem',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', justifyContent: 'center', marginBottom: '0.625rem' }}>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: 6,
                          background: style.color,
                          color: '#fff',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '0.68rem',
                          fontWeight: 700,
                        }}
                      >
                        {badge}
                      </span>
                      <span style={{ fontSize: '0.875rem', fontWeight: 700, color: 'var(--text-1)' }}>{name}</span>
                    </div>
                    <div style={{ fontSize: '2rem', fontWeight: 800, fontFamily: 'var(--font-mono)', color: style.color, lineHeight: 1.1 }}>
                      {formatScore(total)}
                      <span style={{ fontSize: '1rem', color: 'var(--text-3)', fontWeight: 500 }}>/{maxTotal}</span>
                    </div>
                    <div
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={maxTotal}
                      aria-valuenow={total}
                      aria-label={`Total score for ${name}`}
                      style={{
                        marginTop: '0.75rem',
                        height: 8,
                        background: 'var(--bg-muted)',
                        borderRadius: 99,
                        overflow: 'hidden',
                        border: '1px solid var(--border-sub)',
                      }}
                    >
                      <div
                        style={{
                          height: '100%',
                          width: `${pct}%`,
                          background: style.color,
                          borderRadius: 99,
                          transition: 'width 0.5s ease',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Ideal Use Cases */}
          {(useCasesA.length > 0 || useCasesB.length > 0) && (
            <div
              className="responsive-grid"
              style={{
                display: 'grid',
                gridTemplateColumns: isCompact ? '1fr' : '1fr 1fr',
                gap: '0.875rem',
              }}
            >
              {[
                { list: useCasesA, name: nameA, style: ARCH_A_STYLE },
                { list: useCasesB, name: nameB, style: ARCH_B_STYLE },
              ].map(
                ({ list, name, style }) =>
                  list.length > 0 && (
                    <section
                      key={name}
                      style={{
                        background: 'var(--bg-surface)',
                        border: `1px solid ${style.border}`,
                        borderRadius: 12,
                        padding: '1.125rem 1.25rem',
                      }}
                    >
                      <p
                        style={{
                          fontSize: '0.6875rem',
                          fontWeight: 700,
                          color: style.color,
                          textTransform: 'uppercase',
                          letterSpacing: '0.08em',
                          marginBottom: '0.75rem',
                        }}
                      >
                        Ideal Use Cases for {name}
                      </p>
                      <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', listStyle: 'none' }}>
                        {list.map((useCase, idx) => (
                          <li key={idx} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                            <CheckCircle size={14} style={{ color: style.color, flexShrink: 0, marginTop: 3 }} aria-hidden="true" />
                            <span style={{ fontSize: '0.82rem', color: 'var(--text-2)', lineHeight: 1.55 }}>{useCase}</span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )
              )}
            </div>
          )}

          {/* Migration Path */}
          {result.migrationPath && (
            <section className="section">
              <p
                style={{
                  fontSize: '0.6875rem',
                  fontWeight: 700,
                  color: 'var(--text-3)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  marginBottom: '0.625rem',
                }}
              >
                Migration Path ({nameA} → {nameB})
              </p>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-2)', lineHeight: 1.7, whiteSpace: 'pre-line' }}>
                {result.migrationPath}
              </p>
            </section>
          )}

          {/* Architecture Diagram */}
          {result.mermaidDiagram && (
            <section className="section">
              <MermaidDiagram
                source={result.mermaidDiagram}
                title={`${nameA} vs ${nameB}`}
                showEditorLink={true}
              />
            </section>
          )}

          {/* Bottom Actions */}
          <div style={{ display: 'flex', gap: '0.625rem', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => setInputsOpen(true)} className="btn-secondary">
              <Edit3 size={14} aria-hidden="true" />
              Edit &amp; Re-compare
            </button>
            <button type="button" onClick={reset} className="btn-ghost">
              <GitCompare size={14} aria-hidden="true" />
              Compare Another
            </button>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
