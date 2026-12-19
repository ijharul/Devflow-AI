import { useState, useRef, useEffect } from 'react';
import apiClient from '../api/apiClient';
import { useToast } from '../context/ToastContext';
import { sanitizeFilename, downloadTextFile } from '../utils/download';
import PageHeader from '../components/common/PageHeader';
import ErrorMessage from '../components/common/ErrorMessage';
import LoadingSpinner from '../components/common/LoadingSpinner';
import {
  GitBranch,
  Send,
  RotateCcw,
  TrendingUp,
  TrendingDown,
  Minus,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Lightbulb,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Download,
  Server,
} from 'lucide-react';

const MAX_SCENARIO_LENGTH = 1000;
const MAX_SYSTEM_LENGTH = 3000;

const IMPACT_META = {
  positive: {
    Icon: TrendingUp,
    color: 'var(--green)',
    bg: 'var(--green-soft)',
    border: 'color-mix(in srgb, var(--green) 28%, transparent)',
    label: 'Positive impact',
  },
  neutral: {
    Icon: Minus,
    color: 'var(--text-3)',
    bg: 'var(--bg-muted)',
    border: 'var(--border)',
    label: 'Neutral impact',
  },
  negative: {
    Icon: TrendingDown,
    color: 'var(--red)',
    bg: 'var(--red-soft)',
    border: 'color-mix(in srgb, var(--red) 28%, transparent)',
    label: 'Negative impact',
  },
};

const COMPLEXITY_RATING_LABELS = {
  positive: 'Lower complexity',
  neutral: 'Unchanged complexity',
  negative: 'Higher complexity',
};

const VERDICT_CONFIG = {
  Recommended: {
    color: 'var(--green)',
    bg: 'var(--green-soft)',
    border: 'color-mix(in srgb, var(--green) 30%, transparent)',
    Icon: CheckCircle,
  },
  Conditional: {
    color: 'var(--yellow)',
    bg: 'var(--yellow-soft)',
    border: 'color-mix(in srgb, var(--yellow) 30%, transparent)',
    Icon: AlertTriangle,
  },
  'Not Recommended': {
    color: 'var(--red)',
    bg: 'var(--red-soft)',
    border: 'color-mix(in srgb, var(--red) 30%, transparent)',
    Icon: XCircle,
  },
};

const COMPLEXITY_CONFIG = {
  Low: {
    color: 'var(--green)',
    bg: 'var(--green-soft)',
    border: 'color-mix(in srgb, var(--green) 28%, transparent)',
    label: 'Low migration complexity',
  },
  Medium: {
    color: 'var(--yellow)',
    bg: 'var(--yellow-soft)',
    border: 'color-mix(in srgb, var(--yellow) 28%, transparent)',
    label: 'Medium migration complexity',
  },
  High: {
    color: 'var(--accent)',
    bg: 'var(--accent-soft)',
    border: 'var(--accent-border)',
    label: 'High migration complexity',
  },
  'Very High': {
    color: 'var(--red)',
    bg: 'var(--red-soft)',
    border: 'color-mix(in srgb, var(--red) 28%, transparent)',
    label: 'Very high migration complexity',
  },
};

const DEFAULT_VERDICT = {
  color: 'var(--text-2)',
  bg: 'var(--bg-muted)',
  border: 'var(--border)',
  Icon: AlertTriangle,
};

const VERDICT_LOOKUP = Object.fromEntries(
  Object.entries(VERDICT_CONFIG).map(([key, cfg]) => [key.toLowerCase(), cfg])
);

const getVerdictMeta = (value) => {
  const normalized = toSafeText(value).trim().toLowerCase().replace(/[-_]+/g, ' ');
  if (!normalized) return DEFAULT_VERDICT;
  return VERDICT_LOOKUP[normalized] || DEFAULT_VERDICT;
};

const DEFAULT_COMPLEXITY = {
  color: 'var(--text-2)',
  bg: 'var(--bg-muted)',
  border: 'var(--border)',
  label: 'Unspecified migration complexity',
};

const COMPLEXITY_LOOKUP = Object.fromEntries(
  Object.entries(COMPLEXITY_CONFIG).map(([key, cfg]) => [key.toLowerCase(), cfg])
);

const getComplexityMeta = (value) => {
  if (typeof value !== 'string' || !value.trim()) return DEFAULT_COMPLEXITY;
  const normalized = value.trim().toLowerCase().replace(/[-_]+/g, ' ');
  return (
    COMPLEXITY_LOOKUP[normalized] || {
      ...DEFAULT_COMPLEXITY,
      label: `${value.trim()} migration complexity`,
    }
  );
};

const getLocalDateString = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const toSafeText = (value) => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
};

const formatImpactTitle = (key) =>
  key
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (ch) => ch.toUpperCase())
    .trim();

const EXAMPLES = [
  {
    id: 'ex-mongo-pg',
    scenario: 'What if I switch from MongoDB to PostgreSQL?',
    system: 'MERN stack e-commerce app with complex product catalog',
  },
  {
    id: 'ex-microservices',
    scenario: 'What if I break the monolith into microservices?',
    system: 'Node.js monolith serving 10k daily users',
  },
  {
    id: 'ex-graphql',
    scenario: 'What if I replace REST API with GraphQL?',
    system: 'React frontend consuming 15 different REST endpoints',
  },
  {
    id: 'ex-aws-gcp',
    scenario: 'What if I move from AWS to GCP?',
    system: 'Multi-service deployment on AWS EC2 + RDS + S3',
  },
  {
    id: 'ex-redis',
    scenario: 'What if I add Redis caching?',
    system: 'Express API with heavy database reads, 500ms avg response time',
  },
  {
    id: 'ex-ssr',
    scenario: 'What if I use server-side rendering instead of CSR?',
    system: 'React SPA with SEO requirements',
  },
];

const buildSingleAdrMarkdown = (entry, currentSystem) => {
  const result = entry?.result || {};
  const lines = [
    `# ADR: ${toSafeText(result.scenario || entry?.scenario || 'Architectural Change')}`,
    '',
    `- **Status:** ${toSafeText(result.verdict || 'Under review')}`,
    `- **Date:** ${getLocalDateString()}`,
    `- **Migration Complexity:** ${toSafeText(result.migrationComplexity || 'Unspecified')}`,
    '',
    '## Context',
    '',
  ];

  if (currentSystem && currentSystem.trim()) {
    lines.push('**Current System:**', '', currentSystem.trim(), '');
  }
  lines.push(`**Scenario:** ${toSafeText(result.scenario || entry?.scenario)}`);
  if (result.proposedChange) {
    lines.push('', `**Proposed Change:** ${toSafeText(result.proposedChange)}`);
  }

  lines.push('', '## Decision & Recommendation', '', toSafeText(result.recommendation || 'N/A'));

  if (result.impact && typeof result.impact === 'object' && !Array.isArray(result.impact)) {
    const entries = Object.entries(result.impact).filter(([, v]) => v && typeof v === 'object');
    if (entries.length > 0) {
      lines.push('', '## Impact Analysis', '', '| Dimension | Rating | Assessment |', '| --- | --- | --- |');
      entries.forEach(([key, val]) => {
        const desc = toSafeText(val.description).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
        lines.push(`| ${formatImpactTitle(key)} | ${toSafeText(val.rating || 'neutral')} | ${desc} |`);
      });
    }
  }

  if (Array.isArray(result.pros) && result.pros.length > 0) {
    lines.push('', '## Pros', '');
    result.pros.forEach((p) => lines.push(`- ${toSafeText(p)}`));
  }
  if (Array.isArray(result.cons) && result.cons.length > 0) {
    lines.push('', '## Cons', '');
    result.cons.forEach((c) => lines.push(`- ${toSafeText(c)}`));
  }
  if (Array.isArray(result.risks) && result.risks.length > 0) {
    lines.push('', '## Risks', '');
    result.risks.forEach((r) => lines.push(`- ${toSafeText(r)}`));
  }
  if (Array.isArray(result.alternatives) && result.alternatives.length > 0) {
    lines.push('', '## Alternatives Considered', '');
    result.alternatives.forEach((a) => lines.push(`- ${toSafeText(a)}`));
  }
  if (Array.isArray(result.migrationSteps) && result.migrationSteps.length > 0) {
    lines.push('', '## Migration Plan', '');
    result.migrationSteps.forEach((step, idx) => lines.push(`${idx + 1}. ${toSafeText(step)}`));
  }
  lines.push('');
  return lines.join('\n');
};

const ImpactCard = ({ rawKey, data }) => {
  if (!data || typeof data !== 'object') return null;
  const rating = typeof data.rating === 'string' ? data.rating.toLowerCase() : 'neutral';
  const cfg = IMPACT_META[rating] || IMPACT_META.neutral;
  const Icon = cfg.Icon;
  const ratingLabel =
    rawKey === 'complexity'
      ? COMPLEXITY_RATING_LABELS[rating] || cfg.label
      : cfg.label;

  return (
    <div
      style={{
        background: cfg.bg,
        border: `1px solid ${cfg.border}`,
        borderRadius: 'var(--radius-sm, 8px)',
        padding: '0.875rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.35rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <Icon size={14} style={{ color: cfg.color, flexShrink: 0 }} aria-hidden="true" />
          <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-1)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            {formatImpactTitle(rawKey)}
          </span>
        </div>
        <span style={{ fontSize: '0.68rem', fontWeight: 600, color: cfg.color }}>
          {ratingLabel}
        </span>
      </div>
      <p style={{ fontSize: '0.8rem', color: 'var(--text-2)', lineHeight: 1.55 }}>
        {toSafeText(data.description)}
      </p>
    </div>
  );
};

const ResultCard = ({ entryId, result, onExportAdr }) => {
  const verdictText = toSafeText(result?.verdict).trim() || 'Under review';
  const verdictCfg = getVerdictMeta(verdictText);
  const VerdictIcon = verdictCfg.Icon;
  const complexityMeta = getComplexityMeta(result?.migrationComplexity);
  const impactEntries =
    result?.impact && typeof result.impact === 'object' && !Array.isArray(result.impact)
      ? Object.entries(result.impact).filter(([, val]) => val && typeof val === 'object')
      : [];
  const pros = Array.isArray(result?.pros) ? result.pros : [];
  const cons = Array.isArray(result?.cons) ? result.cons : [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
      {/* Verdict & proposed change banner */}
      <div
        style={{
          background: verdictCfg.bg,
          border: `1px solid ${verdictCfg.border}`,
          borderRadius: 'var(--radius, 12px)',
          padding: '1.25rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
          <VerdictIcon size={18} style={{ color: verdictCfg.color }} aria-hidden="true" />
          <span style={{ fontSize: '0.925rem', fontWeight: 700, color: verdictCfg.color }}>
            {verdictText}
          </span>
          <span
            className="badge"
            style={{
              background: complexityMeta.bg,
              borderColor: complexityMeta.border,
              color: complexityMeta.color,
              fontSize: '0.72rem',
              padding: '0.2rem 0.6rem',
            }}
          >
            {complexityMeta.label}
          </span>
          <button
            type="button"
            className="btn-secondary"
            onClick={onExportAdr}
            style={{ marginLeft: 'auto', minHeight: 34, fontSize: '0.76rem', padding: '0.3rem 0.7rem' }}
          >
            <Download size={13} aria-hidden="true" />
            Export ADR
          </button>
        </div>

        {result?.scenario && (
          <p style={{ fontSize: '0.92rem', color: 'var(--text-1)', fontWeight: 600, marginBottom: '0.45rem' }}>
            {toSafeText(result.scenario)}
          </p>
        )}

        {result?.proposedChange && (
          <div
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-sm, 8px)',
              padding: '0.625rem 0.875rem',
              marginBottom: '0.625rem',
            }}
          >
            <p style={{ fontSize: '0.66rem', fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.2rem' }}>
              Proposed Change
            </p>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-1)', lineHeight: 1.5 }}>
              {toSafeText(result.proposedChange)}
            </p>
          </div>
        )}

        {result?.recommendation && (
          <p style={{ fontSize: '0.85rem', color: 'var(--text-2)', lineHeight: 1.65 }}>
            {toSafeText(result.recommendation)}
          </p>
        )}
      </div>

      {/* Impact grid */}
      {impactEntries.length > 0 && (
        <div>
          <p style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.09em', marginBottom: '0.625rem' }}>
            Impact Analysis
          </p>
          <div className="grid-3" style={{ gap: '0.625rem' }}>
            {impactEntries.map(([key, val]) => (
              <ImpactCard key={`${entryId}-impact-${key}`} rawKey={key} data={val} />
            ))}
          </div>
        </div>
      )}

      {/* Pros / Cons */}
      {(pros.length > 0 || cons.length > 0) && (
        <div className={pros.length > 0 && cons.length > 0 ? 'grid-2' : undefined} style={{ gap: '0.875rem' }}>
          {pros.length > 0 && (
            <div
              style={{
                background: 'var(--green-soft)',
                border: '1px solid color-mix(in srgb, var(--green) 28%, transparent)',
                borderRadius: 'var(--radius, 12px)',
                padding: '1rem',
              }}
            >
              <p style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--green)', textTransform: 'uppercase', letterSpacing: '0.09em', marginBottom: '0.625rem' }}>
                Pros
              </p>
              <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', listStyle: 'none', padding: 0, margin: 0 }}>
                {pros.map((p, i) => (
                  <li key={`${entryId}-pro-${i}`} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                    <CheckCircle size={13} style={{ color: 'var(--green)', flexShrink: 0, marginTop: 3 }} aria-hidden="true" />
                    <span style={{ fontSize: '0.82rem', color: 'var(--text-2)', lineHeight: 1.5 }}>{toSafeText(p)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {cons.length > 0 && (
            <div
              style={{
                background: 'var(--red-soft)',
                border: '1px solid color-mix(in srgb, var(--red) 28%, transparent)',
                borderRadius: 'var(--radius, 12px)',
                padding: '1rem',
              }}
            >
              <p style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--red)', textTransform: 'uppercase', letterSpacing: '0.09em', marginBottom: '0.625rem' }}>
                Cons
              </p>
              <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', listStyle: 'none', padding: 0, margin: 0 }}>
                {cons.map((c, i) => (
                  <li key={`${entryId}-con-${i}`} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                    <XCircle size={13} style={{ color: 'var(--red)', flexShrink: 0, marginTop: 3 }} aria-hidden="true" />
                    <span style={{ fontSize: '0.82rem', color: 'var(--text-2)', lineHeight: 1.5 }}>{toSafeText(c)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Migration steps */}
      {Array.isArray(result?.migrationSteps) && result.migrationSteps.length > 0 && (
        <div className="section">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.875rem' }}>
            <p style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.09em' }}>
              Migration Steps
            </p>
            <span
              className="badge"
              style={{
                background: complexityMeta.bg,
                borderColor: complexityMeta.border,
                color: complexityMeta.color,
              }}
            >
              {complexityMeta.label}
            </span>
          </div>
          <ol style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', listStyle: 'none', padding: 0, margin: 0 }}>
            {result.migrationSteps.map((step, i) => (
              <li key={`${entryId}-step-${i}`} style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
                <span
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: '50%',
                    background: 'var(--accent-soft)',
                    border: '1px solid var(--accent-border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    fontFamily: 'var(--font-mono)',
                    color: 'var(--accent)',
                    marginTop: 1,
                  }}
                >
                  {i + 1}
                </span>
                <span style={{ fontSize: '0.84rem', color: 'var(--text-2)', lineHeight: 1.55 }}>
                  {toSafeText(step)}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Risks & Alternatives */}
      {((Array.isArray(result?.risks) && result.risks.length > 0) ||
        (Array.isArray(result?.alternatives) && result.alternatives.length > 0)) && (
        <div className="grid-2" style={{ gap: '0.875rem' }}>
          {Array.isArray(result?.risks) && result.risks.length > 0 && (
            <div className="section">
              <p style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--yellow)', textTransform: 'uppercase', letterSpacing: '0.09em', marginBottom: '0.625rem' }}>
                Risks
              </p>
              <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', listStyle: 'none', padding: 0, margin: 0 }}>
                {result.risks.map((r, i) => (
                  <li key={`${entryId}-risk-${i}`} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                    <AlertTriangle size={13} style={{ color: 'var(--yellow)', flexShrink: 0, marginTop: 3 }} aria-hidden="true" />
                    <span style={{ fontSize: '0.82rem', color: 'var(--text-2)', lineHeight: 1.5 }}>{toSafeText(r)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {Array.isArray(result?.alternatives) && result.alternatives.length > 0 && (
            <div className="section">
              <p style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--blue)', textTransform: 'uppercase', letterSpacing: '0.09em', marginBottom: '0.625rem' }}>
                Alternatives to Consider
              </p>
              <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', listStyle: 'none', padding: 0, margin: 0 }}>
                {result.alternatives.map((alt, i) => (
                  <li key={`${entryId}-alt-${i}`} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                    <Lightbulb size={13} style={{ color: 'var(--blue)', flexShrink: 0, marginTop: 3 }} aria-hidden="true" />
                    <span style={{ fontSize: '0.82rem', color: 'var(--text-2)', lineHeight: 1.5 }}>{toSafeText(alt)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default function WhatIfSimulator() {
  const toast = useToast();
  const [currentSystem, setCurrentSystem] = useState('');
  const [scenario, setScenario] = useState('');
  const [results, setResults] = useState([]); // [{ id, scenario, systemContext, result }]
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showSystemPanel, setShowSystemPanel] = useState(false);
  const [lastScenario, setLastScenario] = useState('');
  const [systemUndo, setSystemUndo] = useState(null); // { system, scenario }
  const [systemIsExample, setSystemIsExample] = useState(false);

  const bottomRef = useRef(null);
  const scenarioRef = useRef(null);
  const prevCountRef = useRef(0);
  const entryIdRef = useRef(0);
  const requestSeqRef = useRef(0);
  const abortRef = useRef(null);
  const inFlightRef = useRef(false);

  useEffect(() => {
    if (results.length > 0 && results.length > prevCountRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    prevCountRef.current = results.length;
  }, [results.length]);

  useEffect(() => {
    const el = scenarioRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [scenario]);

  useEffect(() => {
    return () => {
      requestSeqRef.current += 1;
      inFlightRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const analyze = async (scenarioToAnalyze) => {
    const q = (scenarioToAnalyze ?? scenario).trim();
    if (!q || inFlightRef.current || loading) return;

    const trimmedSystem = currentSystem.trim();
    const seq = ++requestSeqRef.current;
    inFlightRef.current = true;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLastScenario(q);

    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.post(
        '/whatif/analyze',
        {
          currentSystem: trimmedSystem,
          scenario: q,
          history: results.slice(-5).map((entry) => entry.scenario),
        },
        { signal: controller.signal }
      );
      if (seq !== requestSeqRef.current) return;

      const payload = data?.data;
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        throw new Error('Analysis returned an unexpected response. Please try again.');
      }

      const id = `sim-${++entryIdRef.current}-${Date.now()}`;
      setResults((prev) => [
        ...prev,
        { id, scenario: q, systemContext: trimmedSystem, result: payload },
      ]);
      setScenario('');
      setSystemUndo(null);
    } catch (err) {
      if (err?.name === 'AbortError' || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
        return;
      }
      if (seq !== requestSeqRef.current) return;
      // Preserve scenario input so users can revise and retry without losing text.
      setError(err?.message || 'Analysis failed. Please try again.');
    } finally {
      if (seq === requestSeqRef.current) {
        inFlightRef.current = false;
        setLoading(false);
      }
    }
  };

  const reset = () => {
    requestSeqRef.current += 1;
    inFlightRef.current = false;
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setCurrentSystem('');
    setScenario('');
    setResults([]);
    setError('');
    setShowSystemPanel(false);
    setLastScenario('');
    setSystemUndo(null);
    setSystemIsExample(false);
    prevCountRef.current = 0;
  };

  const handleSelectExample = (ex) => {
    if (loading || inFlightRef.current) return;
    if (!systemIsExample && currentSystem.trim() && currentSystem.trim() !== ex.system.trim()) {
      setSystemUndo({ system: currentSystem, scenario });
      toast.info('Example replaced your Current System. Click Undo to restore.');
    }
    setScenario(ex.scenario);
    setCurrentSystem(ex.system);
    setSystemIsExample(true);
    scenarioRef.current?.focus();
  };

  const handleUndoExample = () => {
    if (!systemUndo) return;
    setCurrentSystem(systemUndo.system);
    setScenario(systemUndo.scenario);
    setSystemIsExample(false);
    setSystemUndo(null);
    scenarioRef.current?.focus();
  };

  const exportSingleAdr = (entry) => {
    const md = buildSingleAdrMarkdown(entry, entry?.systemContext);
    const filename = `${sanitizeFilename(`adr-${entry?.result?.scenario || entry?.scenario || 'simulation'}`)}.md`;
    downloadTextFile(md, filename, 'text/markdown');
    toast.success('ADR exported as Markdown.');
  };

  const exportSessionAdr = () => {
    const sections = results.map((entry) => buildSingleAdrMarkdown(entry, entry?.systemContext));
    const combined = sections.join('\n---\n\n');
    const filename = `${sanitizeFilename('impact-simulator-adrs')}.md`;
    downloadTextFile(combined, filename, 'text/markdown');
    toast.success(`Exported ${results.length} ADR${results.length === 1 ? '' : 's'} as Markdown.`);
  };

  return (
    <div className="page" style={{ maxWidth: 1120, margin: '0 auto' }}>
      <PageHeader
        eyebrow="Architecture"
        icon={GitBranch}
        iconTone="accent"
        title="Impact Simulator"
        subtitle="Explore architectural changes, trade-offs, and migration paths before committing."
        actions={
          results.length > 0 ? (
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={exportSessionAdr}
                style={{ minHeight: 36 }}
              >
                <Download size={14} aria-hidden="true" />
                Export All ADRs
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={reset}
                style={{ minHeight: 36 }}
              >
                <RotateCcw size={14} aria-hidden="true" />
                New Session
              </button>
            </div>
          ) : null
        }
      />

      {/* Before Q1: examples + Current System editor */}
      {results.length === 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.25rem' }}>
          <div className="section">
            <p style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.09em', marginBottom: '0.75rem' }}>
              Example Scenarios
            </p>
            <div className="grid-2" style={{ gap: '0.625rem' }}>
              {EXAMPLES.map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  className="card-hover"
                  disabled={loading}
                  onClick={() => handleSelectExample(ex)}
                  style={{
                    textAlign: 'left',
                    padding: '0.875rem 1rem',
                    background: 'var(--bg-surface)',
                    fontFamily: 'inherit',
                  }}
                >
                  <p style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--accent)', marginBottom: '0.2rem' }}>
                    {ex.scenario}
                  </p>
                  <p style={{ fontSize: '0.76rem', color: 'var(--text-3)', lineHeight: 1.45 }}>
                    {ex.system}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <div className="section">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
              <label htmlFor="current-system-input" style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.09em' }}>
                Current System <span style={{ fontWeight: 400, textTransform: 'none' }}>(optional — improves accuracy)</span>
              </label>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontFamily: 'var(--font-mono)',
                  color:
                    currentSystem.length >= MAX_SYSTEM_LENGTH
                      ? 'var(--red)'
                      : currentSystem.length >= 2700
                        ? 'var(--yellow)'
                        : 'var(--text-3)',
                }}
              >
                {currentSystem.length.toLocaleString()} / {MAX_SYSTEM_LENGTH.toLocaleString()}
              </span>
            </div>
            {systemUndo && (
              <div
                role="status"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                  flexWrap: 'wrap',
                  padding: '0.5rem 0.75rem',
                  marginBottom: '0.625rem',
                  background: 'var(--yellow-soft)',
                  border: '1px solid color-mix(in srgb, var(--yellow) 30%, transparent)',
                  borderRadius: 'var(--radius-sm, 8px)',
                  fontSize: '0.78rem',
                  color: 'var(--text-1)',
                }}
              >
                <span>Replaced your previous Current System with an example.</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handleUndoExample}
                    style={{ minHeight: 30, fontSize: '0.74rem', padding: '0.2rem 0.6rem' }}
                  >
                    <RotateCcw size={12} aria-hidden="true" />
                    Undo
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => setSystemUndo(null)}
                    aria-label="Dismiss undo notice"
                    style={{ minHeight: 30, fontSize: '0.74rem', padding: '0.2rem 0.5rem' }}
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}
            <textarea
              id="current-system-input"
              className="input"
              value={currentSystem}
              maxLength={MAX_SYSTEM_LENGTH}
              onChange={(e) => {
                setCurrentSystem(e.target.value);
                setSystemIsExample(false);
                setSystemUndo(null);
              }}
              placeholder={'Describe your current architecture, stack, scale, and constraints...\ne.g. MERN stack, 50k daily users, hosted on AWS, PostgreSQL for user data, MongoDB for product catalog'}
              rows={3}
              style={{ minHeight: 92, lineHeight: 1.6 }}
            />
          </div>
        </div>
      )}

      {/* After Q1: collapsible Current System bar */}
      {results.length > 0 && (
        <div
          className="card"
          style={{
            marginBottom: '1.25rem',
            overflow: 'hidden',
          }}
        >
          <button
            type="button"
            aria-expanded={showSystemPanel}
            aria-controls="current-system-panel"
            onClick={() => setShowSystemPanel((prev) => !prev)}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              gap: '0.625rem',
              padding: '0.75rem 1rem',
              background: 'var(--bg-surface)',
              border: 'none',
              cursor: 'pointer',
              textAlign: 'left',
              fontFamily: 'inherit',
            }}
          >
            <Server size={15} style={{ color: 'var(--accent)', flexShrink: 0 }} aria-hidden="true" />
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-1)', flexShrink: 0 }}>
              Current System
            </span>
            <span
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: '0.78rem',
                color: 'var(--text-3)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {currentSystem.trim() || 'No system context set — click to add'}
            </span>
            <span style={{ fontSize: '0.74rem', color: 'var(--text-3)', flexShrink: 0 }}>
              {showSystemPanel ? 'Hide' : 'Edit'}
            </span>
            {showSystemPanel ? (
              <ChevronUp size={15} style={{ color: 'var(--text-3)', flexShrink: 0 }} aria-hidden="true" />
            ) : (
              <ChevronDown size={15} style={{ color: 'var(--text-3)', flexShrink: 0 }} aria-hidden="true" />
            )}
          </button>

          {showSystemPanel && (
            <div
              id="current-system-panel"
              style={{
                padding: '0.875rem 1rem',
                borderTop: '1px solid var(--border)',
                background: 'var(--bg-elevated)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.4rem' }}>
                <label htmlFor="current-system-edit" style={{ fontSize: '0.74rem', color: 'var(--text-2)', fontWeight: 500 }}>
                  Updated context applies to subsequent simulations
                </label>
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontFamily: 'var(--font-mono)',
                    color:
                      currentSystem.length >= MAX_SYSTEM_LENGTH
                        ? 'var(--red)'
                        : currentSystem.length >= 2700
                          ? 'var(--yellow)'
                          : 'var(--text-3)',
                  }}
                >
                  {currentSystem.length.toLocaleString()} / {MAX_SYSTEM_LENGTH.toLocaleString()}
                </span>
              </div>
              <textarea
                id="current-system-edit"
                className="input"
                value={currentSystem}
                maxLength={MAX_SYSTEM_LENGTH}
                onChange={(e) => setCurrentSystem(e.target.value)}
                placeholder="Describe your current architecture, stack, scale, and constraints..."
                rows={3}
                style={{ minHeight: 84, lineHeight: 1.6 }}
              />
            </div>
          )}
        </div>
      )}

      {/* Results stream */}
      {results.map((entry, idx) => (
        <div key={entry.id} style={{ marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '0.875rem' }}>
            <div
              style={{
                maxWidth: 640,
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent-border)',
                borderRadius: '12px 12px 4px 12px',
                padding: '0.75rem 1rem',
              }}
            >
              <p style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-1)', whiteSpace: 'pre-wrap' }}>
                {entry.scenario}
              </p>
            </div>
          </div>

          <ResultCard
            entryId={entry.id}
            result={entry.result}
            onExportAdr={() => exportSingleAdr(entry)}
          />

          {idx < results.length - 1 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', margin: '1.5rem 0' }}>
              <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
              <ArrowRight size={14} style={{ color: 'var(--text-4)' }} aria-hidden="true" />
              <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
            </div>
          )}
        </div>
      ))}

      {loading && (
        <div className="section" style={{ marginBottom: '1rem' }}>
          <LoadingSpinner
            message="Analyzing trade-offs..."
            detail="Evaluating impact, risks, alternatives, and migration steps"
          />
        </div>
      )}

      <ErrorMessage
        message={error}
        onRetry={lastScenario ? () => analyze(lastScenario) : undefined}
        onDismiss={() => setError('')}
      />

      <div ref={bottomRef} />

      {/* Sticky scenario composer */}
      <div
        style={{
          position: 'sticky',
          bottom: 0,
          zIndex: 10,
          background: 'var(--bg)',
          borderTop: '1px solid var(--border)',
          paddingTop: '0.75rem',
          paddingBottom: '0.75rem',
          marginTop: '1.25rem',
          boxShadow: '0 2.5rem 0 0 var(--bg)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.4rem', flexWrap: 'wrap' }}>
          <label htmlFor="whatif-scenario-input" style={{ fontSize: '0.74rem', color: 'var(--text-3)', fontWeight: 500, minWidth: 0 }}>
            {results.length > 0
              ? `${results.length} scenario${results.length === 1 ? '' : 's'} explored · Follow-up (Enter sends, Shift+Enter newline)`
              : 'Describe a change (Enter sends, Shift+Enter newline)'}
          </label>
          <span
            style={{
              fontSize: '0.72rem',
              fontFamily: 'var(--font-mono)',
              flexShrink: 0,
              color:
                scenario.length >= MAX_SCENARIO_LENGTH
                  ? 'var(--red)'
                  : scenario.length >= 900
                    ? 'var(--yellow)'
                    : 'var(--text-3)',
            }}
          >
            {scenario.length.toLocaleString()} / {MAX_SCENARIO_LENGTH.toLocaleString()}
          </span>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <textarea
            ref={scenarioRef}
            id="whatif-scenario-input"
            className="input"
            value={scenario}
            disabled={loading}
            maxLength={MAX_SCENARIO_LENGTH}
            rows={2}
            onChange={(e) => setScenario(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                analyze();
              }
            }}
            placeholder={
              results.length === 0
                ? 'What if I switch from MongoDB to PostgreSQL?'
                : 'Ask a follow-up: What if I also add Redis caching?'
            }
            style={{
              flex: '1 1 200px',
              minWidth: 0,
              minHeight: 50,
              maxHeight: 160,
              resize: 'none',
              overflowY: 'auto',
              lineHeight: 1.55,
            }}
          />
          <button
            type="button"
            onClick={() => analyze()}
            disabled={loading || !scenario.trim()}
            className="btn-primary"
            style={{ minHeight: 44, height: 50, padding: '0 1rem', flexShrink: 0, marginLeft: 'auto', whiteSpace: 'nowrap' }}
          >
            {loading ? (
              <>
                <span className="spinner spinner-sm" aria-hidden="true" />
                Simulating...
              </>
            ) : (
              <>
                <Send size={15} aria-hidden="true" />
                Simulate
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
