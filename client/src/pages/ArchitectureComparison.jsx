import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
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
import { toDisplayText, toStringList } from '../utils/displayText';
import { useMediaQuery } from '../utils/useMediaQuery';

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
  color: 'var(--teal)',
  soft: 'var(--teal-soft)',
  border: 'var(--teal-border)',
};

function normalizeScore(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 0;
  return Math.min(10, Math.max(0, Math.round(num * 10) / 10));
}

function sumScores(dimensions, key) {
  return Math.round(dimensions.reduce((sum, d) => sum + normalizeScore(d?.[key]), 0) * 10) / 10;
}

function formatScore(val) {
  const safe = Number.isFinite(val) ? val : 0;
  return Number.isInteger(safe) ? String(safe) : safe.toFixed(1);
}

function normalizeDimWinner(raw, nameA, nameB) {
  const val = toDisplayText(raw).trim();
  if (!val) return 'Tie';
  const lower = val.toLowerCase();
  if (lower === 'a' || lower === 'architecture a' || (nameA && lower === nameA.toLowerCase())) return 'A';
  if (lower === 'b' || lower === 'architecture b' || (nameB && lower === nameB.toLowerCase())) return 'B';
  if (lower === 'tie' || lower === 'draw' || lower === 'equal' || lower === 'even') return 'Tie';
  return 'Tie';
}

function normalizeOverallWinner(raw, nameA, nameB) {
  const val = toDisplayText(raw).trim();
  if (!val) return 'Context-Dependent';
  const lower = val.toLowerCase();
  if (lower === 'a' || lower === 'architecture a' || (nameA && lower === nameA.toLowerCase())) return 'A';
  if (lower === 'b' || lower === 'architecture b' || (nameB && lower === nameB.toLowerCase())) return 'B';
  if (lower === 'tie' || lower === 'draw') return 'Tie';
  if (lower === 'context-dependent' || lower === 'context dependent' || lower === 'depends') {
    return 'Context-Dependent';
  }
  return val;
}

function escapeMdCell(value) {
  return toDisplayText(value)
    .replace(/\r\n?/g, '\n')
    .replace(/\|/g, '\\|')
    .replace(/\n+/g, '<br />')
    .trim();
}

function getCodeFence(content) {
  const matches = content.match(/`+/g);
  const maxRun = matches ? Math.max(...matches.map((m) => m.length)) : 0;
  return '`'.repeat(Math.max(3, maxRun + 1));
}

function isAbortError(err, controller) {
  return (
    Boolean(controller?.signal?.aborted) ||
    err?.code === 'ERR_CANCELED' ||
    err?.name === 'CanceledError' ||
    err?.name === 'AbortError'
  );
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

function buildComparisonMarkdown(result, snapshot) {
  if (!result) return '';
  const archAInput = toDisplayText(snapshot?.archA).trim();
  const archBInput = toDisplayText(snapshot?.archB).trim();
  const contextInput = toDisplayText(snapshot?.context).trim();

  const nameA = toDisplayText(result?.architectureA?.name).trim() || 'Architecture A';
  const nameB = toDisplayText(result?.architectureB?.name).trim() || 'Architecture B';
  const summaryA = toDisplayText(result?.architectureA?.summary).trim();
  const summaryB = toDisplayText(result?.architectureB?.summary).trim();
  const bestForA = toDisplayText(result?.architectureA?.bestFor).trim();
  const bestForB = toDisplayText(result?.architectureB?.bestFor).trim();
  const verdict = toDisplayText(result?.verdict).trim();
  const migrationPath = toDisplayText(result?.migrationPath).trim();
  const mermaidDiagram = toDisplayText(result?.mermaidDiagram).trim();
  const useCasesA = toStringList(result?.useCasesA);
  const useCasesB = toStringList(result?.useCasesB);
  const dimensions = Array.isArray(result?.dimensions) ? result.dimensions : [];
  const totalA = sumScores(dimensions, 'scoreA');
  const totalB = sumScores(dimensions, 'scoreB');
  const maxTotal = dimensions.length * 10;

  const overallWinner = normalizeOverallWinner(result?.overallWinner, nameA, nameB);
  const winnerText =
    overallWinner === 'A' ? nameA : overallWinner === 'B' ? nameB : overallWinner;

  const lines = [
    `# Architecture Comparison: ${nameA} vs ${nameB}`,
    '',
  ];

  if (contextInput) {
    lines.push(`**Context:** ${contextInput}`, '');
  }

  lines.push(
    '## Overview',
    '',
    `### A: ${nameA}`,
    summaryA || archAInput,
    bestForA ? `- **Best for:** ${bestForA}` : '',
    '',
    `### B: ${nameB}`,
    summaryB || archBInput,
    bestForB ? `- **Best for:** ${bestForB}` : '',
    '',
    `## Verdict: ${winnerText}`,
    verdict,
    ''
  );

  if (dimensions.length > 0) {
    lines.push(
      '## Dimension Scores',
      '',
      `| Dimension | ${escapeMdCell(nameA)} | ${escapeMdCell(nameB)} | Winner | Insight |`,
      '| --- | ---: | ---: | --- | --- |'
    );
    dimensions.forEach((d, idx) => {
      const winner = normalizeDimWinner(d?.winner, nameA, nameB);
      const winnerLabel = winner === 'A' ? nameA : winner === 'B' ? nameB : 'Tie';
      const category = toDisplayText(d?.category).trim() || `Dimension ${idx + 1}`;
      const insight = escapeMdCell(d?.insight);
      lines.push(
        `| ${escapeMdCell(category)} | ${formatScore(normalizeScore(d?.scoreA))}/10 | ${formatScore(normalizeScore(d?.scoreB))}/10 | ${escapeMdCell(winnerLabel)} | ${insight} |`
      );
    });
    lines.push(
      `| **Total** | **${formatScore(totalA)}/${maxTotal}** | **${formatScore(totalB)}/${maxTotal}** | — | — |`,
      ''
    );
  }

  if (useCasesA.length > 0) {
    lines.push(`## Ideal Use Cases for ${nameA}`, '', ...useCasesA.map((u) => `- ${u}`), '');
  }
  if (useCasesB.length > 0) {
    lines.push(`## Ideal Use Cases for ${nameB}`, '', ...useCasesB.map((u) => `- ${u}`), '');
  }
  if (migrationPath) {
    lines.push(`## Migration Path (${nameA} -> ${nameB})`, '', migrationPath, '');
  }
  if (mermaidDiagram) {
    const fence = getCodeFence(mermaidDiagram);
    lines.push('## Diagram', '', `${fence}mermaid`, mermaidDiagram, fence, '');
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
  const [resultSnapshot, setResultSnapshot] = useState(null);
  const [inputsOpen, setInputsOpen] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const abortRef = useRef(null);
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
      inFlightRef.current = false;
    };
  }, []);

  const cancelActiveRequest = useCallback(() => {
    requestIdRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    inFlightRef.current = false;
  }, []);

  const canSubmit = !loading && Boolean(archA.trim()) && Boolean(archB.trim());
  const hasAnyContent = Boolean(archA || archB || context || result || error);

  const compare = async () => {
    if (!archA.trim() || !archB.trim() || inFlightRef.current) return;
    cancelActiveRequest();
    const controller = new AbortController();
    const reqId = requestIdRef.current;
    abortRef.current = controller;
    inFlightRef.current = true;

    const snapshot = {
      archA: archA.trim(),
      archB: archB.trim(),
      context: context.trim(),
    };

    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.post('/compare/compare', snapshot, {
        signal: controller.signal,
      });
      if (!mountedRef.current || reqId !== requestIdRef.current || controller.signal.aborted) {
        return;
      }
      if (!data?.data || typeof data.data !== 'object') {
        throw new Error('Server returned an empty comparison result.');
      }
      setResult(data.data);
      setResultSnapshot(snapshot);
      setInputsOpen(false);
    } catch (err) {
      if (!mountedRef.current || reqId !== requestIdRef.current || isAbortError(err, controller)) {
        return;
      }
      setError(err?.response?.data?.message || err?.message || 'Comparison failed. Please try again.');
    } finally {
      if (reqId === requestIdRef.current) {
        abortRef.current = null;
        inFlightRef.current = false;
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    }
  };

  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && canSubmit) {
      e.preventDefault();
      compare();
    }
  };

  const loadPreset = (preset) => {
    cancelActiveRequest();
    setLoading(false);
    setArchA(preset.a);
    setArchB(preset.b);
    setResult(null);
    setResultSnapshot(null);
    setError('');
    setInputsOpen(true);
  };

  const swapArchitectures = () => {
    setArchA(archB);
    setArchB(archA);
    setError('');
  };

  const reset = () => {
    cancelActiveRequest();
    setLoading(false);
    setArchA('');
    setArchB('');
    setContext('');
    setResult(null);
    setResultSnapshot(null);
    setError('');
    setInputsOpen(true);
  };

  const nameA = toDisplayText(result?.architectureA?.name).trim() || 'Architecture A';
  const nameB = toDisplayText(result?.architectureB?.name).trim() || 'Architecture B';
  const summaryA = toDisplayText(result?.architectureA?.summary).trim();
  const summaryB = toDisplayText(result?.architectureB?.summary).trim();
  const bestForA = toDisplayText(result?.architectureA?.bestFor).trim();
  const bestForB = toDisplayText(result?.architectureB?.bestFor).trim();
  const verdictText = toDisplayText(result?.verdict).trim();
  const migrationPath = toDisplayText(result?.migrationPath).trim();
  const mermaidDiagram = toDisplayText(result?.mermaidDiagram).trim();

  const dimensions = useMemo(
    () => (Array.isArray(result?.dimensions) ? result.dimensions : []),
    [result]
  );
  const useCasesA = useMemo(() => toStringList(result?.useCasesA), [result]);
  const useCasesB = useMemo(() => toStringList(result?.useCasesB), [result]);

  const totalA = useMemo(() => sumScores(dimensions, 'scoreA'), [dimensions]);
  const totalB = useMemo(() => sumScores(dimensions, 'scoreB'), [dimensions]);
  const maxTotal = dimensions.length * 10;

  const overallWinner = normalizeOverallWinner(result?.overallWinner, nameA, nameB);
  const winnerTone = getWinnerTone(overallWinner);
  const winnerLabel =
    overallWinner === 'A'
      ? nameA
      : overallWinner === 'B'
        ? nameB
        : overallWinner;

  const markdownReport = useMemo(
    () => buildComparisonMarkdown(result, resultSnapshot),
    [result, resultSnapshot]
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
    <div className="page">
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
      <div id="comparison-inputs-panel" hidden={!inputsOpen}>
        {inputsOpen && (
          <section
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
              className="editor-card"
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
                  flexWrap: 'wrap',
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
                    color: 'var(--accent-text)',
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
                style={{
                  flex: 1,
                  width: '100%',
                  border: 'none',
                  outline: 'none',
                  borderRadius: 0,
                  background: 'var(--bg-surface)',
                  color: 'var(--text-1)',
                  fontSize: '0.875rem',
                  fontFamily: 'var(--font-sans)',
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
              className="editor-card"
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
                  flexWrap: 'wrap',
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
                    color: 'var(--accent-text)',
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
                style={{
                  flex: 1,
                  width: '100%',
                  border: 'none',
                  outline: 'none',
                  borderRadius: 0,
                  background: 'var(--bg-surface)',
                  color: 'var(--text-1)',
                  fontSize: '0.875rem',
                  fontFamily: 'var(--font-sans)',
                  padding: '0.875rem 1rem',
                  resize: 'vertical',
                  lineHeight: 1.6,
                }}
              />
            </div>
          </div>

          {/* Context */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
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
              {loading ? (
                <span className="spinner spinner-sm" aria-hidden="true" />
              ) : (
                <GitCompare size={15} aria-hidden="true" />
              )}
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
        )}
      </div>

      {!inputsOpen && (
        /* Collapsed Summary Bar */
        <div
          role="region"
          aria-label="Comparison summary"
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
          <div style={{ flex: 1, minWidth: 220, fontSize: '0.82rem', color: 'var(--text-2)', overflowWrap: 'anywhere' }}>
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
                  minWidth: 0,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      background: ARCH_A_STYLE.color,
                      color: 'var(--accent-text)',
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
                  <h2 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-1)', flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                    {nameA}
                  </h2>
                  {overallWinner === 'A' && (
                    <Trophy size={15} style={{ color: 'var(--yellow)', flexShrink: 0 }} aria-label="Recommended winner" />
                  )}
                </div>
                {summaryA && (
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-2)', lineHeight: 1.55, overflowWrap: 'anywhere' }}>
                    {summaryA}
                  </p>
                )}
                {bestForA && (
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-3)', marginTop: '0.5rem', overflowWrap: 'anywhere' }}>
                    Best for: <span style={{ color: 'var(--text-1)', fontWeight: 500 }}>{bestForA}</span>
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
                  minWidth: 0,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      background: ARCH_B_STYLE.color,
                      color: 'var(--accent-text)',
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
                  <h2 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-1)', flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                    {nameB}
                  </h2>
                  {overallWinner === 'B' && (
                    <Trophy size={15} style={{ color: 'var(--yellow)', flexShrink: 0 }} aria-label="Recommended winner" />
                  )}
                </div>
                {summaryB && (
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-2)', lineHeight: 1.55, overflowWrap: 'anywhere' }}>
                    {summaryB}
                  </p>
                )}
                {bestForB && (
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-3)', marginTop: '0.5rem', overflowWrap: 'anywhere' }}>
                    Best for: <span style={{ color: 'var(--text-1)', fontWeight: 500 }}>{bestForB}</span>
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
                    overflowWrap: 'anywhere',
                  }}
                >
                  <Trophy size={12} aria-hidden="true" style={{ flexShrink: 0 }} />
                  Verdict: {winnerLabel}
                </span>
              </div>
              {verdictText && (
                <p style={{ fontSize: '0.875rem', color: 'var(--text-2)', lineHeight: 1.65, overflowWrap: 'anywhere' }}>
                  {verdictText}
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
                  const category = toDisplayText(dim?.category).trim() || `Dimension ${idx + 1}`;
                  const insight = toDisplayText(dim?.insight).trim();
                  const winner = normalizeDimWinner(dim?.winner, nameA, nameB);
                  const badgeTone = getWinnerTone(winner);
                  const winnerTitle = winner === 'A' ? `${nameA} wins` : winner === 'B' ? `${nameB} wins` : 'Tie';

                  return (
                    <div
                      key={`${category}-${idx}`}
                      style={{
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border)',
                        borderRadius: 10,
                        padding: '0.875rem 1rem',
                        minWidth: 0,
                      }}
                    >
                      {isCompact ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-1)', overflowWrap: 'anywhere' }}>
                              {category}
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
                          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '0.4rem' }}>
                            <div>
                              <span style={{ fontSize: '0.72rem', fontWeight: 600, color: ARCH_A_STYLE.color, display: 'block', marginBottom: 2, overflowWrap: 'anywhere' }}>
                                {nameA}
                              </span>
                              <ScoreBar score={dim?.scoreA} color={ARCH_A_STYLE.color} label={`${nameA} score for ${category}`} />
                            </div>
                            <div>
                              <span style={{ fontSize: '0.72rem', fontWeight: 600, color: ARCH_B_STYLE.color, display: 'block', marginBottom: 2, overflowWrap: 'anywhere' }}>
                                {nameB}
                              </span>
                              <ScoreBar score={dim?.scoreB} color={ARCH_B_STYLE.color} label={`${nameB} score for ${category}`} />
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
                            marginBottom: insight ? '0.45rem' : 0,
                          }}
                        >
                          <span style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-1)', minWidth: 0, overflowWrap: 'anywhere' }}>
                            {category}
                          </span>
                          <ScoreBar
                            score={dim?.scoreA}
                            color={ARCH_A_STYLE.color}
                            flipped={true}
                            label={`${nameA} score for ${category}`}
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
                            label={`${nameB} score for ${category}`}
                          />
                        </div>
                      )}
                      {insight && (
                        <p style={{ fontSize: '0.78rem', color: 'var(--text-2)', lineHeight: 1.55, marginTop: isCompact ? '0.5rem' : 0, overflowWrap: 'anywhere' }}>
                          {insight}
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
                gridTemplateColumns: isCompact ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) minmax(0, 1fr)',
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
                      minWidth: 0,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', justifyContent: 'center', flexWrap: 'wrap', marginBottom: '0.625rem' }}>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: 6,
                          background: style.color,
                          color: 'var(--accent-text)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          flexShrink: 0,
                        }}
                      >
                        {badge}
                      </span>
                      <span style={{ fontSize: '0.875rem', fontWeight: 700, color: 'var(--text-1)', overflowWrap: 'anywhere' }}>{name}</span>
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
                gridTemplateColumns: isCompact ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) minmax(0, 1fr)',
                gap: '0.875rem',
              }}
            >
              {[
                { list: useCasesA, name: nameA, style: ARCH_A_STYLE, badge: 'A' },
                { list: useCasesB, name: nameB, style: ARCH_B_STYLE, badge: 'B' },
              ].map(
                ({ list, name, style, badge }) =>
                  list.length > 0 && (
                    <section
                      key={badge}
                      style={{
                        background: 'var(--bg-surface)',
                        border: `1px solid ${style.border}`,
                        borderRadius: 12,
                        padding: '1.125rem 1.25rem',
                        minWidth: 0,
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
                          overflowWrap: 'anywhere',
                        }}
                      >
                        Ideal Use Cases for {name}
                      </p>
                      <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', listStyle: 'none' }}>
                        {list.map((useCase, idx) => (
                          <li key={idx} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start', minWidth: 0 }}>
                            <CheckCircle size={14} style={{ color: style.color, flexShrink: 0, marginTop: 3 }} aria-hidden="true" />
                            <span style={{ fontSize: '0.82rem', color: 'var(--text-2)', lineHeight: 1.55, overflowWrap: 'anywhere' }}>{useCase}</span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )
              )}
            </div>
          )}

          {/* Migration Path */}
          {migrationPath && (
            <section className="section">
              <p
                style={{
                  fontSize: '0.6875rem',
                  fontWeight: 700,
                  color: 'var(--text-3)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  marginBottom: '0.625rem',
                  overflowWrap: 'anywhere',
                }}
              >
                Migration Path ({nameA} → {nameB})
              </p>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-2)', lineHeight: 1.7, whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
                {migrationPath}
              </p>
            </section>
          )}

          {/* Architecture Diagram */}
          {mermaidDiagram && (
            <section className="section">
              <MermaidDiagram
                source={mermaidDiagram}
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
