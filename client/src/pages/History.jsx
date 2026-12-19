import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import apiClient, { invalidateCache } from '../api/apiClient';
import { useToast } from '../context/ToastContext';
import { sanitizeFilename, downloadTextFile } from '../utils/download';
import PageHeader from '../components/common/PageHeader';
import CodeBlock from '../components/common/CodeBlock';
import CopyButton from '../components/common/CopyButton';
import SafeMarkdown from '../components/common/SafeMarkdown';
import MermaidDiagram from '../components/common/MermaidDiagram';
import ErrorMessage from '../components/common/ErrorMessage';
import LoadingSpinner from '../components/common/LoadingSpinner';
import {
  History as HistoryIcon,
  Star,
  Trash2,
  Eye,
  Network,
  Container,
  MessageSquare,
  Code2,
  Bug,
  GraduationCap,
  GitBranch,
  Scale,
  X,
  Search,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  AlertTriangle,
  FileJson,
  LayoutList,
  CheckCircle,
  XCircle,
} from 'lucide-react';

const PAGE_LIMIT = 20;

const TYPE_CONFIG = {
  'system-design': {
    label: 'System Design',
    color: 'var(--accent)',
    bg: 'var(--accent-soft)',
    border: 'var(--accent-border)',
    icon: Network,
    route: '/system-design',
  },
  devops: {
    label: 'DevOps',
    color: 'var(--blue)',
    bg: 'var(--blue-soft)',
    border: 'color-mix(in srgb, var(--blue) 28%, transparent)',
    icon: Container,
    route: '/devops',
  },
  chat: {
    label: 'Chat',
    color: 'var(--teal)',
    bg: 'var(--teal-soft)',
    border: 'color-mix(in srgb, var(--teal) 28%, transparent)',
    icon: MessageSquare,
    route: '/chat',
  },
  'code-analyzer': {
    label: 'Code Analysis',
    color: 'var(--green)',
    bg: 'var(--green-soft)',
    border: 'color-mix(in srgb, var(--green) 28%, transparent)',
    icon: Code2,
    route: '/code-analyzer',
  },
  'error-debug': {
    label: 'Error Debug',
    color: 'var(--red)',
    bg: 'var(--red-soft)',
    border: 'color-mix(in srgb, var(--red) 28%, transparent)',
    icon: Bug,
    route: '/debug',
  },
  interview: {
    label: 'Interview',
    color: 'var(--yellow)',
    bg: 'var(--yellow-soft)',
    border: 'color-mix(in srgb, var(--yellow) 30%, transparent)',
    icon: GraduationCap,
    route: '/interview',
  },
  whatif: {
    label: 'What-if',
    color: 'var(--accent)',
    bg: 'var(--accent-soft)',
    border: 'var(--accent-border)',
    icon: GitBranch,
    route: '/whatif',
  },
  comparison: {
    label: 'Comparison',
    color: 'var(--blue)',
    bg: 'var(--blue-soft)',
    border: 'color-mix(in srgb, var(--blue) 28%, transparent)',
    icon: Scale,
    route: '/compare',
  },
};

const getTypeConfig = (type) => {
  if (type === 'code-analysis') return TYPE_CONFIG['code-analyzer'];
  return TYPE_CONFIG[type] || TYPE_CONFIG.chat;
};

const TABS = [
  { key: 'all', label: 'All' },
  { key: 'system-design', label: 'System Design' },
  { key: 'devops', label: 'DevOps' },
  { key: 'chat', label: 'Chat' },
  { key: 'code-analyzer', label: 'Code' },
  { key: 'error-debug', label: 'Error Debug' },
  { key: 'interview', label: 'Interview' },
  { key: 'whatif', label: 'What-if' },
  { key: 'comparison', label: 'Comparison' },
];

const formatDate = (value) => {
  if (!value) return 'Unknown date';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'Unknown date';
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const safeStringify = (value) => {
  try {
    return JSON.stringify(value, null, 2) || '';
  } catch {
    return String(value ?? '');
  }
};

const toSafeText = (value) => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return safeStringify(value);
};

const getVerdictColor = (verdict) => {
  const normalized = String(verdict ?? '').trim().toLowerCase().replace(/[-_]+/g, ' ');
  if (normalized.includes('not recommended')) return 'var(--red)';
  if (normalized.includes('conditional')) return 'var(--yellow)';
  if (normalized.includes('recommended')) return 'var(--green)';
  return 'var(--text-2)';
};

const sectionLabelStyle = {
  fontSize: '0.68rem',
  fontWeight: 700,
  color: 'var(--text-3)',
  textTransform: 'uppercase',
  letterSpacing: '0.08em',
  marginBottom: '0.5rem',
};

const subCardStyle = {
  background: 'var(--bg-muted)',
  border: '1px solid var(--border)',
  borderRadius: 'var(--radius-sm, 8px)',
  padding: '0.875rem 1rem',
};

const StringList = ({ title, items, toneColor = 'var(--text-2)', icon: ItemIcon }) => {
  if (!Array.isArray(items) || items.length === 0) return null;
  return (
    <div style={subCardStyle}>
      <p style={{ ...sectionLabelStyle, color: toneColor }}>{title}</p>
      <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', listStyle: 'none', padding: 0, margin: 0 }}>
        {items.map((entry, idx) => (
          <li key={`${title}-${idx}`} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
            {ItemIcon ? (
              <ItemIcon size={13} style={{ color: toneColor, flexShrink: 0, marginTop: 3 }} aria-hidden="true" />
            ) : (
              <span style={{ color: toneColor, fontWeight: 700, fontSize: '0.75rem', lineHeight: 1.5, flexShrink: 0 }}>
                {idx + 1}.
              </span>
            )}
            <span style={{ fontSize: '0.8125rem', color: 'var(--text-2)', lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>
              {toSafeText(entry)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

const FormattedResult = ({ item, rawJson }) => {
  const result = item?.result;

  if (result === null || result === undefined) {
    return (
      <p style={{ fontSize: '0.85rem', color: 'var(--text-3)', fontStyle: 'italic' }}>
        No result payload saved for this entry.
      </p>
    );
  }

  if (typeof result === 'string') {
    return <SafeMarkdown content={result} />;
  }

  if (typeof result !== 'object' || Array.isArray(result)) {
    return <CodeBlock code={rawJson} language="json" title="Result" maxHeight={420} />;
  }

  const baseName = sanitizeFilename(item.title || item.type || 'history-result');
  const renderedKeys = new Set();
  const blocks = [];

  // Summary / narrative fields
  const narrativeFields = [
    ['title', 'Title', false],
    ['overview', 'Overview', false],
    ['summary', 'Summary', false],
    ['scenario', 'Scenario', false],
    ['proposedChange', 'Proposed Change', false],
    ['verdict', 'Verdict', false],
    ['recommendation', 'Recommendation', false],
    ['architecture', 'Architecture Pattern', false],
    ['errorType', 'Error Type', false],
    ['rootCause', 'Root Cause', false],
    ['explanation', 'Explanation', true],
    ['quickFix', 'Quick Fix', true],
    ['feedback', 'Feedback', true],
    ['overallWinner', 'Overall Winner', false],
    ['migrationPath', 'Migration Path', true],
    ['migrationComplexity', 'Migration Complexity', false],
  ];

  const scalarChips = [];
  if (result.score !== undefined && result.score !== null) {
    scalarChips.push({ label: 'Score', value: `${toSafeText(result.score)}/10`, color: 'var(--accent)' });
    renderedKeys.add('score');
  }
  if (result.grade) {
    scalarChips.push({ label: 'Grade', value: toSafeText(result.grade), color: 'var(--blue)' });
    renderedKeys.add('grade');
  }
  if (result.language) {
    scalarChips.push({ label: 'Language', value: toSafeText(result.language), color: 'var(--teal)' });
    renderedKeys.add('language');
  }
  if (typeof result.verdict === 'string' && result.verdict.length < 28) {
    scalarChips.push({ label: 'Verdict', value: result.verdict, color: getVerdictColor(result.verdict) });
    renderedKeys.add('verdict');
  }
  if (result.migrationComplexity) {
    scalarChips.push({ label: 'Complexity', value: toSafeText(result.migrationComplexity), color: 'var(--yellow)' });
    renderedKeys.add('migrationComplexity');
  }

  if (scalarChips.length > 0) {
    blocks.push(
      <div key="meta-chips" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
        {scalarChips.map((chip) => (
          <span
            key={chip.label}
            className="badge"
            style={{
              color: chip.color,
              background: 'var(--bg-muted)',
              borderColor: 'color-mix(in srgb, currentColor 28%, transparent)',
              fontSize: '0.72rem',
              padding: '0.25rem 0.65rem',
            }}
          >
            {chip.label}: {chip.value}
          </span>
        ))}
      </div>
    );
  }

  narrativeFields.forEach(([key, label, useMarkdown]) => {
    if (renderedKeys.has(key)) return;
    if (result[key] === undefined || result[key] === null || result[key] === '') return;
    renderedKeys.add(key);
    blocks.push(
      <div key={key} style={subCardStyle}>
        <p style={sectionLabelStyle}>{label}</p>
        {useMarkdown ? (
          <SafeMarkdown content={toSafeText(result[key])} />
        ) : (
          <p style={{ fontSize: '0.85rem', color: 'var(--text-1)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
            {toSafeText(result[key])}
          </p>
        )}
      </div>
    );
  });

  // Markdown long-form fields
  const markdownKeys = [
    ['detailedExplanation', 'Detailed Explanation'],
    ['deploymentGuide', 'Deployment Guide'],
    ['modelAnswer', 'Model Answer'],
    ['followUpQuestion', 'Follow-up Question'],
    ['reply', 'Response'],
    ['response', 'Response'],
    ['answer', 'Answer'],
    ['content', 'Content'],
  ];

  markdownKeys.forEach(([key, label]) => {
    if (!result[key]) return;
    renderedKeys.add(key);
    blocks.push(
      <div key={key} style={subCardStyle}>
        <p style={sectionLabelStyle}>{label}</p>
        <SafeMarkdown content={toSafeText(result[key])} />
      </div>
    );
  });

  // Chat messages array
  if (Array.isArray(result.messages) && result.messages.length > 0) {
    renderedKeys.add('messages');
    blocks.push(
      <div key="messages" style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
        <p style={sectionLabelStyle}>Conversation</p>
        {result.messages.map((msg, idx) => {
          const role = msg?.role === 'user' ? 'You' : 'Assistant';
          return (
            <div
              key={`msg-${idx}`}
              style={{
                ...subCardStyle,
                background: msg?.role === 'user' ? 'var(--accent-soft)' : 'var(--bg-surface)',
                borderColor: msg?.role === 'user' ? 'var(--accent-border)' : 'var(--border)',
              }}
            >
              <p style={{ ...sectionLabelStyle, marginBottom: '0.35rem', color: msg?.role === 'user' ? 'var(--accent)' : 'var(--text-3)' }}>
                {role}
              </p>
              <SafeMarkdown content={toSafeText(msg?.content)} />
            </div>
          );
        })}
      </div>
    );
  }

  // Mermaid diagram
  if (typeof result.mermaidDiagram === 'string' && result.mermaidDiagram.trim()) {
    renderedKeys.add('mermaidDiagram');
    blocks.push(
      <div key="mermaid">
        <p style={sectionLabelStyle}>Architecture Diagram</p>
        <MermaidDiagram
          source={result.mermaidDiagram}
          title={item.title || 'Architecture Diagram'}
          height={320}
          showEditorLink
        />
      </div>
    );
  }

  // Code blocks
  const codeFields = [
    ['dockerfile', 'dockerfile', 'Dockerfile', 'Dockerfile'],
    ['dockerCompose', 'yaml', 'Docker Compose', 'docker-compose.yml'],
    ['githubActionsYaml', 'yaml', 'GitHub Actions CI', 'ci.yml'],
    ['fixedCode', toSafeText(result.language || 'text').toLowerCase(), 'Fixed Code', `${baseName}-fixed.txt`],
  ];

  codeFields.forEach(([key, language, title, filename]) => {
    if (typeof result[key] !== 'string' || !result[key].trim()) return;
    renderedKeys.add(key);
    blocks.push(
      <CodeBlock
        key={key}
        code={result[key]}
        language={language}
        title={title}
        filename={filename}
        showDownload
        collapsible
        defaultOpen
        maxHeight={320}
      />
    );
  });

  // Impact matrix (whatif)
  if (result.impact && typeof result.impact === 'object' && !Array.isArray(result.impact)) {
    renderedKeys.add('impact');
    const impactEntries = Object.entries(result.impact).filter(([, v]) => v && typeof v === 'object');
    if (impactEntries.length > 0) {
      blocks.push(
        <div key="impact">
          <p style={sectionLabelStyle}>Impact Analysis</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.5rem' }}>
            {impactEntries.map(([key, val]) => {
              const rating = typeof val.rating === 'string' ? val.rating : 'neutral';
              const normalizedRating = rating.trim().toLowerCase();
              const tone =
                normalizedRating === 'positive'
                  ? 'var(--green)'
                  : normalizedRating === 'negative'
                    ? 'var(--red)'
                    : 'var(--text-3)';
              return (
                <div key={key} style={subCardStyle}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.35rem' }}>
                    <span style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-1)' }}>
                      {key.replace(/([A-Z])/g, ' $1').trim()}
                    </span>
                    <span
                      className="badge"
                      style={{ color: tone, background: 'var(--bg-surface)', borderColor: 'var(--border)', textTransform: 'capitalize' }}
                    >
                      {rating}
                    </span>
                  </div>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-2)', lineHeight: 1.5 }}>
                    {toSafeText(val.description)}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      );
    }
  }

  // Tech stack (system design)
  if (result.techStack && typeof result.techStack === 'object' && !Array.isArray(result.techStack)) {
    renderedKeys.add('techStack');
    blocks.push(
      <div key="techStack" style={subCardStyle}>
        <p style={sectionLabelStyle}>Tech Stack</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem' }}>
          {Object.entries(result.techStack).map(([group, list]) => (
            <div key={group}>
              <p style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-1)', textTransform: 'capitalize', marginBottom: '0.3rem' }}>
                {group}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                {(Array.isArray(list) ? list : [list]).filter(Boolean).map((tech, idx) => (
                  <span key={`${group}-${idx}`} className="badge" style={{ color: 'var(--text-2)', borderColor: 'var(--border)', background: 'var(--bg-surface)' }}>
                    {toSafeText(tech)}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Components array
  if (Array.isArray(result.components) && result.components.length > 0) {
    renderedKeys.add('components');
    blocks.push(
      <div key="components">
        <p style={sectionLabelStyle}>Components ({result.components.length})</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.5rem' }}>
          {result.components.map((comp, idx) => (
            <div key={`comp-${idx}`} style={subCardStyle}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.25rem' }}>
                <span style={{ fontSize: '0.825rem', fontWeight: 600, color: 'var(--text-1)' }}>
                  {toSafeText(comp?.name || `Component ${idx + 1}`)}
                </span>
                {comp?.type && (
                  <span className="badge" style={{ color: 'var(--accent)', background: 'var(--accent-soft)', borderColor: 'var(--accent-border)' }}>
                    {toSafeText(comp.type)}
                  </span>
                )}
              </div>
              {comp?.technology && (
                <p style={{ fontSize: '0.72rem', color: 'var(--text-3)', marginBottom: '0.25rem', fontFamily: 'var(--font-mono)' }}>
                  {toSafeText(comp.technology)}
                </p>
              )}
              {comp?.description && (
                <p style={{ fontSize: '0.8rem', color: 'var(--text-2)', lineHeight: 1.5 }}>
                  {toSafeText(comp.description)}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Suggestions (code-analyzer)
  if (Array.isArray(result.suggestions) && result.suggestions.length > 0) {
    renderedKeys.add('suggestions');
    blocks.push(
      <div key="suggestions" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        <p style={sectionLabelStyle}>Suggestions ({result.suggestions.length})</p>
        {result.suggestions.map((sug, idx) => {
          const sev = sug?.severity || 'info';
          const sevColor = sev === 'critical' ? 'var(--red)' : sev === 'warning' ? 'var(--yellow)' : 'var(--blue)';
          return (
            <div key={`sug-${idx}`} style={subCardStyle}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem', flexWrap: 'wrap' }}>
                <span className="badge" style={{ color: sevColor, background: 'var(--bg-surface)', borderColor: 'var(--border)', textTransform: 'uppercase' }}>
                  {toSafeText(sev)}
                </span>
                <span style={{ fontSize: '0.825rem', fontWeight: 600, color: 'var(--text-1)' }}>
                  {toSafeText(sug?.title)}
                </span>
              </div>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-2)', lineHeight: 1.5 }}>
                {toSafeText(sug?.description)}
              </p>
            </div>
          );
        })}
      </div>
    );
  }

  // Comparison dimensions table
  if (Array.isArray(result.dimensions) && result.dimensions.length > 0) {
    renderedKeys.add('dimensions');
    blocks.push(
      <div key="dimensions" style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm, 8px)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
          <thead>
            <tr style={{ background: 'var(--bg-muted)', borderBottom: '1px solid var(--border)' }}>
              <th style={{ textAlign: 'left', padding: '0.6rem 0.75rem', color: 'var(--text-3)', fontWeight: 600 }}>Dimension</th>
              <th style={{ textAlign: 'center', padding: '0.6rem 0.75rem', color: 'var(--text-3)', fontWeight: 600 }}>A</th>
              <th style={{ textAlign: 'center', padding: '0.6rem 0.75rem', color: 'var(--text-3)', fontWeight: 600 }}>B</th>
              <th style={{ textAlign: 'left', padding: '0.6rem 0.75rem', color: 'var(--text-3)', fontWeight: 600 }}>Insight</th>
            </tr>
          </thead>
          <tbody>
            {result.dimensions.map((dim, idx) => (
              <tr key={`dim-${idx}`} style={{ borderBottom: idx < result.dimensions.length - 1 ? '1px solid var(--border-sub)' : 'none' }}>
                <td style={{ padding: '0.6rem 0.75rem', color: 'var(--text-1)', fontWeight: 500 }}>{toSafeText(dim?.category)}</td>
                <td style={{ padding: '0.6rem 0.75rem', textAlign: 'center', fontFamily: 'var(--font-mono)', color: 'var(--text-2)' }}>{toSafeText(dim?.scoreA)}</td>
                <td style={{ padding: '0.6rem 0.75rem', textAlign: 'center', fontFamily: 'var(--font-mono)', color: 'var(--text-2)' }}>{toSafeText(dim?.scoreB)}</td>
                <td style={{ padding: '0.6rem 0.75rem', color: 'var(--text-2)', lineHeight: 1.45 }}>{toSafeText(dim?.insight)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // String list fields
  const listFields = [
    ['pros', 'Pros', 'var(--green)', CheckCircle],
    ['cons', 'Cons', 'var(--red)', XCircle],
    ['strengths', 'Strengths', 'var(--green)', CheckCircle],
    ['improvements', 'Improvements', 'var(--yellow)', AlertTriangle],
    ['risks', 'Risks', 'var(--yellow)', AlertTriangle],
    ['alternatives', 'Alternatives', 'var(--blue)', null],
    ['migrationSteps', 'Migration Steps', 'var(--accent)', null],
    ['deploymentSteps', 'Deployment Steps', 'var(--blue)', null],
    ['scalabilityNotes', 'Scalability Notes', 'var(--teal)', null],
    ['preventionTips', 'Prevention Tips', 'var(--green)', CheckCircle],
    ['relatedErrors', 'Related Errors', 'var(--red)', null],
    ['useCasesA', 'Use Cases (A)', 'var(--accent)', null],
    ['useCasesB', 'Use Cases (B)', 'var(--blue)', null],
    ['detectedStack', 'Detected Stack', 'var(--teal)', null],
  ];

  listFields.forEach(([key, label, tone, icon]) => {
    if (!Array.isArray(result[key]) || result[key].length === 0) return;
    renderedKeys.add(key);
    blocks.push(<StringList key={key} title={label} items={result[key]} toneColor={tone} icon={icon} />);
  });

  // Any unrendered keys fallback
  const remainingEntries = Object.entries(result).filter(([key, val]) => !renderedKeys.has(key) && val !== undefined && val !== null && val !== '');
  if (remainingEntries.length > 0) {
    const remainingObj = Object.fromEntries(remainingEntries);
    blocks.push(
      <CodeBlock
        key="additional-fields"
        code={safeStringify(remainingObj)}
        language="json"
        title="Additional Fields"
        collapsible
        defaultOpen={blocks.length === 0}
        maxHeight={300}
      />
    );
  }

  if (blocks.length === 0) {
    return <CodeBlock code={rawJson} language="json" title="Result JSON" maxHeight={420} />;
  }

  return <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>{blocks}</div>;
};

const HistoryItem = ({ item, onDelete, onStar, onView, isLoadingDetail, isStarring, isDeleting }) => {
  const cfg = getTypeConfig(item.type);
  const Icon = cfg.icon;
  const dateLabel = formatDate(item.createdAt);

  return (
    <div
      className="card-hover"
      style={{
        padding: '0.875rem 1.125rem',
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '0.875rem',
        cursor: 'default',
      }}
    >
      <div
        style={{
          width: 38,
          height: 38,
          background: cfg.bg,
          border: `1px solid ${cfg.border}`,
          borderRadius: 'var(--radius-sm, 8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
        aria-hidden="true"
      >
        <Icon size={16} style={{ color: cfg.color }} />
      </div>

      <div style={{ flex: '1 1 180px', minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <p
            style={{
              fontSize: '0.875rem',
              fontWeight: 600,
              color: 'var(--text-1)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              maxWidth: '100%',
            }}
          >
            {item.title || item.prompt?.slice(0, 90) || 'Untitled'}
          </p>
          <span
            className="badge"
            style={{
              background: cfg.bg,
              borderColor: cfg.border,
              color: cfg.color,
              flexShrink: 0,
            }}
          >
            {cfg.label}
          </span>
        </div>
        {item.prompt && item.title && item.prompt !== item.title && (
          <p
            style={{
              fontSize: '0.78rem',
              color: 'var(--text-2)',
              marginTop: '0.15rem',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {item.prompt}
          </p>
        )}
        <p style={{ fontSize: '0.72rem', color: 'var(--text-3)', marginTop: '0.2rem', fontFamily: 'var(--font-mono)' }}>
          {dateLabel}
        </p>
      </div>

      <div style={{ display: 'flex', gap: '0.375rem', flexShrink: 0, marginLeft: 'auto', flexWrap: 'wrap' }}>
        <button
          type="button"
          className="icon-btn"
          onClick={() => onStar(item._id, Boolean(item.starred))}
          disabled={isStarring || isDeleting}
          aria-label={item.starred ? 'Remove star' : 'Star item'}
          aria-pressed={Boolean(item.starred)}
          title={item.starred ? 'Unstar' : 'Star'}
          style={{
            minWidth: 36,
            minHeight: 36,
            borderColor: item.starred ? 'color-mix(in srgb, var(--yellow) 45%, transparent)' : 'var(--border)',
            background: item.starred ? 'var(--yellow-soft)' : 'var(--bg-surface)',
            color: item.starred ? 'var(--yellow)' : 'var(--text-3)',
          }}
        >
          <Star size={15} fill={item.starred ? 'currentColor' : 'none'} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={() => onView(item._id)}
          disabled={isLoadingDetail || isDeleting}
          aria-label="View saved result"
          title="View full result"
          style={{
            minWidth: 36,
            minHeight: 36,
            color: 'var(--text-2)',
          }}
        >
          {isLoadingDetail ? (
            <span className="spinner spinner-sm" aria-label="Loading result" />
          ) : (
            <Eye size={15} aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={() => onDelete(item._id)}
          disabled={isDeleting}
          aria-label="Delete history item"
          title="Delete"
          style={{
            minWidth: 36,
            minHeight: 36,
            borderColor: 'color-mix(in srgb, var(--red) 28%, transparent)',
            background: 'var(--red-soft)',
            color: 'var(--red)',
          }}
        >
          {isDeleting ? (
            <span className="spinner spinner-sm" aria-label="Deleting item" />
          ) : (
            <Trash2 size={15} aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
};

const ResultModal = ({ item, onClose, onToggleStar, isStarring }) => {
  const toast = useToast();
  const [viewMode, setViewMode] = useState('formatted');
  const closeBtnRef = useRef(null);
  const previousFocusRef = useRef(null);

  const itemId = item?._id ?? (item ? '__open__' : null);

  useEffect(() => {
    if (!itemId) return undefined;
    previousFocusRef.current = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeBtnRef.current?.focus();

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, [itemId, onClose]);

  const rawJson = useMemo(() => {
    if (!item || item.result === null || item.result === undefined) return '';
    return safeStringify(item.result);
  }, [item]);

  if (!item) return null;

  const cfg = getTypeConfig(item.type);
  const Icon = cfg.icon;
  const filename = `${sanitizeFilename(item.title || item.type || 'history-result')}.json`;

  const handleDownloadJson = () => {
    if (!rawJson) return;
    downloadTextFile(rawJson, filename, 'application/json');
    toast.success('JSON file downloaded.');
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="history-modal-title"
        style={{
          width: '100%',
          maxWidth: 840,
          maxHeight: '88vh',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '1rem 1.25rem',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            flexWrap: 'wrap',
          }}
        >
          <span
            className="badge"
            style={{
              background: cfg.bg,
              borderColor: cfg.border,
              color: cfg.color,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.25rem 0.65rem',
            }}
          >
            <Icon size={12} aria-hidden="true" />
            {cfg.label}
          </span>

          <h2
            id="history-modal-title"
            style={{
              fontSize: '0.95rem',
              fontWeight: 600,
              color: 'var(--text-1)',
              flex: 1,
              minWidth: 160,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {item.title || item.prompt?.slice(0, 90) || 'Saved Result'}
          </h2>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', flexShrink: 0 }}>
            <button
              type="button"
              className="icon-btn"
              onClick={() => onToggleStar(item._id, Boolean(item.starred))}
              disabled={isStarring}
              aria-label={item.starred ? 'Remove star' : 'Star item'}
              aria-pressed={Boolean(item.starred)}
              style={{
                minWidth: 36,
                minHeight: 36,
                borderColor: item.starred ? 'color-mix(in srgb, var(--yellow) 45%, transparent)' : 'var(--border)',
                background: item.starred ? 'var(--yellow-soft)' : 'var(--bg-surface)',
                color: item.starred ? 'var(--yellow)' : 'var(--text-3)',
              }}
            >
              <Star size={15} fill={item.starred ? 'currentColor' : 'none'} aria-hidden="true" />
            </button>

            <Link
              to={cfg.route}
              state={{
                fromHistory: true,
                historyId: item._id,
                title: item.title,
                prompt: item.prompt,
                result: item.result,
              }}
              className="btn-secondary"
              style={{ minHeight: 36, textDecoration: 'none', whiteSpace: 'nowrap' }}
            >
              <ExternalLink size={13} aria-hidden="true" />
              Open in tool
            </Link>

            <button
              ref={closeBtnRef}
              type="button"
              className="icon-btn"
              onClick={onClose}
              aria-label="Close modal"
              style={{ minWidth: 36, minHeight: 36, color: 'var(--text-2)' }}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Toolbar */}
        <div
          style={{
            padding: '0.75rem 1.25rem',
            borderBottom: '1px solid var(--border-sub)',
            background: 'var(--bg-surface)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'inline-flex', gap: '0.375rem' }} role="group" aria-label="Result view mode">
            <button
              type="button"
              className={`chip${viewMode === 'formatted' ? ' active' : ''}`}
              aria-pressed={viewMode === 'formatted'}
              onClick={() => setViewMode('formatted')}
              style={{ minHeight: 34, gap: '0.35rem' }}
            >
              <LayoutList size={13} aria-hidden="true" />
              Formatted
            </button>
            <button
              type="button"
              className={`chip${viewMode === 'raw' ? ' active' : ''}`}
              aria-pressed={viewMode === 'raw'}
              onClick={() => setViewMode('raw')}
              style={{ minHeight: 34, gap: '0.35rem' }}
            >
              <FileJson size={13} aria-hidden="true" />
              Raw JSON
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <CopyButton
              text={rawJson}
              label="Copy JSON"
              copiedLabel="Copied"
              size={13}
              disabled={!rawJson}
              ariaLabel="Copy result JSON to clipboard"
            />
            <button
              type="button"
              className="btn-secondary"
              onClick={handleDownloadJson}
              disabled={!rawJson}
              style={{ minHeight: 34, fontSize: '0.78rem', padding: '0.35rem 0.75rem' }}
            >
              <Download size={13} aria-hidden="true" />
              Download JSON
            </button>
          </div>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1.125rem' }}>
          <div style={{ ...subCardStyle, background: 'var(--bg-surface)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.35rem', flexWrap: 'wrap' }}>
              <p style={{ ...sectionLabelStyle, marginBottom: 0 }}>Prompt</p>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-3)', fontFamily: 'var(--font-mono)' }}>
                {formatDate(item.createdAt)}
              </span>
            </div>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-2)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
              {item.prompt}
            </p>
          </div>

          <div>
            <p style={sectionLabelStyle}>Result</p>
            {viewMode === 'raw' ? (
              <CodeBlock
                code={rawJson}
                language="json"
                title="Raw JSON"
                filename={filename}
                showDownload
                maxHeight={460}
              />
            ) : (
              <FormattedResult item={item} rawJson={rawJson} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const ClearConfirmModal = ({ open, activeTabLabel, isAll, clearing, onCancel, onConfirm }) => {
  const cancelBtnRef = useRef(null);
  const clearingRef = useRef(clearing);

  useEffect(() => {
    clearingRef.current = clearing;
  }, [clearing]);

  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    cancelBtnRef.current?.focus();

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !clearingRef.current) onCancel();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !clearing) onCancel();
      }}
    >
      <div
        className="modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="clear-modal-title"
        aria-describedby="clear-modal-desc"
        style={{ width: '100%', maxWidth: 440, padding: '1.5rem' }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', marginBottom: '1rem' }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 'var(--radius-sm, 8px)',
              background: 'var(--red-soft)',
              border: '1px solid color-mix(in srgb, var(--red) 28%, transparent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
            aria-hidden="true"
          >
            <AlertTriangle size={18} style={{ color: 'var(--red)' }} />
          </div>
          <div>
            <h2 id="clear-modal-title" style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-1)', marginBottom: '0.35rem' }}>
              {isAll ? 'Clear all non-starred history?' : `Clear non-starred ${activeTabLabel} history?`}
            </h2>
            <p id="clear-modal-desc" style={{ fontSize: '0.84rem', color: 'var(--text-2)', lineHeight: 1.55 }}>
              {isAll
                ? 'This permanently deletes all non-starred items across every tool. Starred items are kept.'
                : `This permanently deletes all non-starred items in the "${activeTabLabel}" tab. Starred items and other categories are kept.`}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.625rem', marginTop: '1.25rem', flexWrap: 'wrap' }}>
          <button
            ref={cancelBtnRef}
            type="button"
            className="btn-secondary"
            onClick={onCancel}
            disabled={clearing}
            style={{ minHeight: 38 }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={clearing}
            style={{
              minHeight: 38,
              padding: '0.5rem 1rem',
              borderRadius: 'var(--radius-sm, 8px)',
              border: '1px solid var(--red)',
              background: 'var(--red)',
              color: 'var(--danger-text)',
              fontSize: '0.84rem',
              fontWeight: 600,
              fontFamily: 'inherit',
              cursor: clearing ? 'not-allowed' : 'pointer',
              opacity: clearing ? 0.65 : 1,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            {clearing ? (
              <>
                <span className="spinner spinner-sm" aria-hidden="true" />
                Clearing...
              </>
            ) : (
              <>
                <Trash2 size={14} aria-hidden="true" />
                Delete non-starred
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default function History() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const starredOnly = searchParams.get('starred') === 'true';

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [viewItem, setViewItem] = useState(null);
  const [loadingItem, setLoadingItem] = useState(null);
  const [starringIds, setStarringIds] = useState(() => new Set());
  const [deletingIds, setDeletingIds] = useState(() => new Set());
  const [error, setError] = useState('');
  const [clearing, setClearing] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const fetchSeqRef = useRef(0);
  const viewSeqRef = useRef(0);
  const fetchAbortRef = useRef(null);
  const viewAbortRef = useRef(null);
  const loadingItemIdRef = useRef(null);
  const starringIdsRef = useRef(new Set());
  const deletingIdsRef = useRef(new Set());
  const clearingRef = useRef(false);
  const tabRefs = useRef({});
  const listKeyRef = useRef(`${activeTab}|${starredOnly}|${page}`);

  useEffect(() => {
    clearingRef.current = clearing;
  }, [clearing]);

  useEffect(() => {
    listKeyRef.current = `${activeTab}|${starredOnly}|${page}`;
  }, [activeTab, starredOnly, page]);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput), 200);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    return () => {
      fetchAbortRef.current?.abort();
      viewAbortRef.current?.abort();
    };
  }, []);

  const performFetch = useCallback(async (showSpinner = true) => {
    const seq = ++fetchSeqRef.current;
    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;

    if (showSpinner) {
      setLoading(true);
    }
    setError('');
    let adjustingPage = false;
    try {
      const params = new URLSearchParams({
        type: activeTab,
        page: String(page),
        limit: String(PAGE_LIMIT),
      });
      if (starredOnly) params.set('starred', 'true');

      const { data } = await apiClient.get(`/history?${params.toString()}`, {
        cache: false,
        signal: controller.signal,
      });
      if (seq !== fetchSeqRef.current) return;

      const payload = data?.data || {};
      const nextItems = Array.isArray(payload.items) ? payload.items : [];
      const nextTotal = Number.isFinite(payload.total) ? payload.total : nextItems.length;
      const computedPages = Math.max(1, Number.isFinite(payload.totalPages) && payload.totalPages > 0 ? payload.totalPages : Math.ceil(nextTotal / PAGE_LIMIT));

      setItems(nextItems);
      setTotal(nextTotal);
      setTotalPages(computedPages);

      if (page > computedPages) {
        adjustingPage = true;
        setLoading(true);
        setPage(computedPages);
      }
    } catch (err) {
      if (err?.name === 'AbortError' || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
        return;
      }
      if (seq !== fetchSeqRef.current) return;
      setError(err?.message || 'Failed to load history.');
    } finally {
      if (seq === fetchSeqRef.current && !adjustingPage) {
        setLoading(false);
      }
    }
  }, [activeTab, page, starredOnly]);

  const fetchHistory = useCallback(() => {
    return performFetch(true);
  }, [performFetch]);

  useEffect(() => {
    const seq = ++fetchSeqRef.current;
    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;

    const params = new URLSearchParams({
      type: activeTab,
      page: String(page),
      limit: String(PAGE_LIMIT),
    });
    if (starredOnly) params.set('starred', 'true');

    let adjustingPage = false;
    apiClient
      .get(`/history?${params.toString()}`, {
        cache: false,
        signal: controller.signal,
      })
      .then(({ data }) => {
        if (seq !== fetchSeqRef.current) return;
        const payload = data?.data || {};
        const nextItems = Array.isArray(payload.items) ? payload.items : [];
        const nextTotal = Number.isFinite(payload.total) ? payload.total : nextItems.length;
        const computedPages = Math.max(
          1,
          Number.isFinite(payload.totalPages) && payload.totalPages > 0
            ? payload.totalPages
            : Math.ceil(nextTotal / PAGE_LIMIT)
        );
        setItems(nextItems);
        setTotal(nextTotal);
        setTotalPages(computedPages);
        setError('');
        if (page > computedPages) {
          adjustingPage = true;
          setLoading(true);
          setPage(computedPages);
        }
      })
      .catch((err) => {
        if (err?.name === 'AbortError' || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return;
        }
        if (seq !== fetchSeqRef.current) return;
        setError(err?.message || 'Failed to load history.');
      })
      .finally(() => {
        if (seq === fetchSeqRef.current && !adjustingPage) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [activeTab, page, starredOnly]);

  const handleTabChange = (nextTab) => {
    if (nextTab === activeTab) return;
    setLoading(true);
    setError('');
    setActiveTab(nextTab);
    setPage(1);
  };

  const handleTabKeyDown = (e, currentIndex) => {
    let nextIndex = -1;
    if (e.key === 'ArrowRight') nextIndex = (currentIndex + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = TABS.length - 1;
    if (nextIndex === -1) return;

    e.preventDefault();
    const nextTab = TABS[nextIndex];
    handleTabChange(nextTab.key);
    tabRefs.current[nextTab.key]?.focus();
  };

  const handleToggleStarredOnly = () => {
    setLoading(true);
    setError('');
    setPage(1);
    const nextParams = new URLSearchParams(searchParams);
    if (starredOnly) {
      nextParams.delete('starred');
    } else {
      nextParams.set('starred', 'true');
    }
    setSearchParams(nextParams, { replace: true });
  };

  const handleCloseModal = useCallback(() => {
    setViewItem(null);
  }, []);

  const handleCancelClear = useCallback(() => {
    if (!clearingRef.current) setConfirmClearOpen(false);
  }, []);

  const handleDelete = async (id) => {
    if (deletingIdsRef.current.has(id)) return;
    deletingIdsRef.current.add(id);
    setDeletingIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });

    if (loadingItemIdRef.current === id) {
      viewAbortRef.current?.abort();
      viewSeqRef.current += 1;
      loadingItemIdRef.current = null;
      setLoadingItem(null);
    }

    try {
      await apiClient.delete(`/history/${encodeURIComponent(id)}`);
      invalidateCache('/history');

      setViewItem((prev) => (prev?._id === id ? null : prev));

      const remainingOnPage = items.filter((item) => item._id !== id).length;
      setTotal((prev) => Math.max(0, prev - 1));
      setItems((prev) => prev.filter((item) => item._id !== id));
      toast.success('History item deleted.');

      if (remainingOnPage === 0 && page > 1) {
        setLoading(true);
        setPage((p) => Math.max(1, p - 1));
      } else {
        fetchHistory();
      }
    } catch (err) {
      const msg = err?.message || 'Failed to delete item.';
      setError(msg);
      toast.error(msg);
    } finally {
      deletingIdsRef.current.delete(id);
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const handleStar = async (id, currentStarred) => {
    if (starringIdsRef.current.has(id) || deletingIdsRef.current.has(id)) return;

    const requestListKey = `${activeTab}|${starredOnly}|${page}`;
    const targetIndex = items.findIndex((item) => item._id === id);
    const targetItem = targetIndex >= 0 ? items[targetIndex] : null;
    const optimisticallyRemoved = Boolean(starredOnly && currentStarred && targetItem);
    const shouldShiftPageOnRemove = starredOnly && items.length === 1 && page > 1;

    starringIdsRef.current.add(id);
    setStarringIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });

    if (optimisticallyRemoved) {
      setItems((prev) => prev.filter((item) => item._id !== id));
      setTotal((prev) => Math.max(0, prev - 1));
    } else {
      setItems((prev) =>
        prev.map((item) => (item._id === id ? { ...item, starred: !currentStarred } : item))
      );
    }
    setViewItem((prev) => (prev && prev._id === id ? { ...prev, starred: !currentStarred } : prev));

    try {
      const { data } = await apiClient.patch(`/history/${encodeURIComponent(id)}/star`);
      invalidateCache('/history');
      const serverStarred =
        typeof data?.data?.starred === 'boolean' ? data.data.starred : !currentStarred;

      setViewItem((prev) => (prev && prev._id === id ? { ...prev, starred: serverStarred } : prev));

      if (listKeyRef.current === requestListKey) {
        if (starredOnly) {
          if (!serverStarred) {
            if (!optimisticallyRemoved && targetItem) {
              setItems((prev) => prev.filter((item) => item._id !== id));
              setTotal((prev) => Math.max(0, prev - 1));
            }
            if (shouldShiftPageOnRemove) {
              setLoading(true);
              setPage((p) => Math.max(1, p - 1));
            }
          } else if (optimisticallyRemoved && targetItem) {
            setItems((prev) => {
              if (prev.some((item) => item._id === id)) {
                return prev.map((item) => (item._id === id ? { ...item, starred: true } : item));
              }
              const next = [...prev];
              next.splice(Math.min(targetIndex, next.length), 0, { ...targetItem, starred: true });
              return next;
            });
            setTotal((prev) => prev + 1);
          } else {
            setItems((prev) =>
              prev.map((item) => (item._id === id ? { ...item, starred: serverStarred } : item))
            );
          }
        } else {
          setItems((prev) =>
            prev.map((item) => (item._id === id ? { ...item, starred: serverStarred } : item))
          );
        }
      }
    } catch (err) {
      setViewItem((prev) => (prev && prev._id === id ? { ...prev, starred: currentStarred } : prev));
      if (listKeyRef.current === requestListKey) {
        if (optimisticallyRemoved && targetItem) {
          setItems((prev) => {
            if (prev.some((item) => item._id === id)) {
              return prev.map((item) =>
                item._id === id ? { ...item, starred: currentStarred } : item
              );
            }
            const next = [...prev];
            next.splice(Math.min(targetIndex, next.length), 0, { ...targetItem, starred: currentStarred });
            return next;
          });
          setTotal((prev) => prev + 1);
        } else {
          setItems((prev) =>
            prev.map((item) => (item._id === id ? { ...item, starred: currentStarred } : item))
          );
        }
      }
      toast.error(err?.message || 'Failed to update star status.');
    } finally {
      starringIdsRef.current.delete(id);
      setStarringIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const handleView = async (id) => {
    if (deletingIdsRef.current.has(id)) return;
    const seq = ++viewSeqRef.current;
    viewAbortRef.current?.abort();
    const controller = new AbortController();
    viewAbortRef.current = controller;
    loadingItemIdRef.current = id;

    setLoadingItem(id);
    setError('');
    try {
      const { data } = await apiClient.get(`/history/${encodeURIComponent(id)}`, {
        cache: false,
        signal: controller.signal,
      });
      if (seq !== viewSeqRef.current) return;
      const detail = data?.data || null;
      if (!detail) {
        setViewItem(null);
        toast.error('This history item could not be found or has no saved details.');
        return;
      }
      setViewItem(detail);
    } catch (err) {
      if (err?.name === 'AbortError' || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
        return;
      }
      if (seq !== viewSeqRef.current) return;
      const msg = err?.message || 'Failed to load item details.';
      setError(msg);
      toast.error(msg);
    } finally {
      if (seq === viewSeqRef.current) {
        loadingItemIdRef.current = null;
        setLoadingItem(null);
      }
    }
  };

  const handleClearConfirm = async () => {
    setClearing(true);
    setError('');
    try {
      const { data } = await apiClient.delete(`/history/clear?type=${encodeURIComponent(activeTab)}`);
      invalidateCache('/history');
      setConfirmClearOpen(false);
      const count = data?.data?.deletedCount;
      toast.success(
        Number.isFinite(count)
          ? `Cleared ${count} non-starred item${count === 1 ? '' : 's'}.`
          : 'Cleared non-starred history items.'
      );
      if (page !== 1) {
        setLoading(true);
        setPage(1);
      } else {
        fetchHistory();
      }
    } catch (err) {
      const msg = err?.message || 'Failed to clear history.';
      setError(msg);
      toast.error(msg);
    } finally {
      setClearing(false);
    }
  };

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((item) => {
      const title = (item.title || '').toLowerCase();
      const prompt = (item.prompt || '').toLowerCase();
      return title.includes(needle) || prompt.includes(needle);
    });
  }, [items, search]);

  const activeTabLabel = TABS.find((tab) => tab.key === activeTab)?.label || 'All';
  const countLabel = total === 1 ? '1 saved item' : `${total} saved items`;
  const subtitle = search.trim()
    ? `${filtered.length} match${filtered.length === 1 ? '' : 'es'} on page ${page} · ${countLabel}`
    : `${countLabel}${starredOnly ? ' (starred)' : ''}${activeTab !== 'all' ? ` in ${activeTabLabel}` : ''}`;

  const rangeStart = total === 0 ? 0 : (page - 1) * PAGE_LIMIT + 1;
  const rangeEnd = Math.min(total, (page - 1) * PAGE_LIMIT + items.length);
  const clearDisabled = clearing || total === 0 || starredOnly;

  return (
    <div className="page" style={{ maxWidth: 1200, margin: '0 auto' }}>
      <PageHeader
        eyebrow="Archive"
        icon={HistoryIcon}
        title="History"
        subtitle={subtitle}
        actions={
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setConfirmClearOpen(true)}
            disabled={clearDisabled}
            title={
              starredOnly
                ? 'Clear only deletes non-starred items. Turn off the Starred filter to clear.'
                : 'Delete all non-starred items in this view'
            }
            style={{
              minHeight: 36,
              color: clearDisabled ? 'var(--text-4)' : 'var(--red)',
              borderColor: clearDisabled ? 'var(--border)' : 'color-mix(in srgb, var(--red) 28%, transparent)',
              background: clearDisabled ? 'var(--bg-surface)' : 'var(--red-soft)',
              opacity: clearDisabled ? 0.55 : 1,
            }}
          >
            <Trash2 size={14} aria-hidden="true" />
            {starredOnly ? 'Clear (non-starred only)' : 'Clear'}
          </button>
        }
      />

      {/* Search & Star filter */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 220, position: 'relative' }}>
          <Search
            size={14}
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-3)',
              pointerEvents: 'none',
            }}
          />
          <input
            type="text"
            className="input"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Filter items on this page by title or prompt..."
            aria-label="Filter history items on this page"
            style={{
              paddingLeft: '2.25rem',
              paddingRight: searchInput ? '2.5rem' : '0.875rem',
              minHeight: 40,
            }}
          />
          {searchInput && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setSearchInput('');
                setSearch('');
              }}
              aria-label="Clear search"
              style={{
                position: 'absolute',
                right: 4,
                top: '50%',
                transform: 'translateY(-50%)',
                width: 32,
                height: 32,
                border: 'none',
                background: 'transparent',
                color: 'var(--text-3)',
              }}
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>

        <button
          type="button"
          className={`chip${starredOnly ? ' active' : ''}`}
          aria-pressed={starredOnly}
          onClick={handleToggleStarredOnly}
          style={{
            minHeight: 40,
            padding: '0 0.9rem',
            gap: '0.4rem',
            fontWeight: 600,
            borderColor: starredOnly ? 'color-mix(in srgb, var(--yellow) 45%, transparent)' : 'var(--border)',
            background: starredOnly ? 'var(--yellow-soft)' : 'var(--bg-surface)',
            color: starredOnly ? 'var(--yellow)' : 'var(--text-2)',
          }}
        >
          <Star size={14} fill={starredOnly ? 'currentColor' : 'none'} aria-hidden="true" />
          Starred
        </button>
      </div>

      {/* Category tabs */}
      <div
        className="tabs"
        role="tablist"
        aria-label="Filter history by tool"
        style={{ overflowX: 'auto', flexWrap: 'nowrap', WebkitOverflowScrolling: 'touch' }}
      >
        {TABS.map((tab, idx) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              ref={(el) => {
                if (el) tabRefs.current[tab.key] = el;
                else delete tabRefs.current[tab.key];
              }}
              id={`history-tab-${tab.key}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls="history-tabpanel"
              tabIndex={isActive ? 0 : -1}
              className={`tab${isActive ? ' active' : ''}`}
              onClick={() => handleTabChange(tab.key)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              style={{ whiteSpace: 'nowrap', flexShrink: 0, minHeight: 40 }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        id="history-tabpanel"
        role="tabpanel"
        aria-labelledby={`history-tab-${activeTab}`}
      >
        <ErrorMessage
          message={error}
          onRetry={fetchHistory}
          onDismiss={() => setError('')}
        />

        {/* List */}
        {loading ? (
          <LoadingSpinner message="Loading history..." detail="Fetching saved results" />
        ) : filtered.length === 0 ? (
          error ? null : (
            <div className="section" style={{ textAlign: 'center', padding: '3.5rem 1.5rem' }}>
              <HistoryIcon
                size={36}
                aria-hidden="true"
                style={{ margin: '0 auto 0.875rem', display: 'block', color: 'var(--text-4)' }}
              />
              <p style={{ fontSize: '0.925rem', fontWeight: 600, color: 'var(--text-1)', marginBottom: '0.35rem' }}>
                {search.trim()
                  ? 'No matching items on this page'
                  : starredOnly
                    ? 'No starred items in this view'
                    : 'No saved history yet'}
              </p>
              <p style={{ fontSize: '0.825rem', color: 'var(--text-3)' }}>
                {search.trim()
                  ? 'Try clearing the filter or browsing another page.'
                  : 'Results generated across the workspace will appear here.'}
              </p>
            </div>
          )
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
            {filtered.map((item) => (
              <HistoryItem
                key={item._id}
                item={item}
                onDelete={handleDelete}
                onStar={handleStar}
                onView={handleView}
                isLoadingDetail={loadingItem === item._id}
                isStarring={starringIds.has(item._id)}
                isDeleting={deletingIds.has(item._id)}
              />
            ))}
          </div>
        )}

        {/* Server-side pagination */}
        {!loading && total > 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              marginTop: '1.25rem',
              paddingTop: '1rem',
              borderTop: '1px solid var(--border-sub)',
              flexWrap: 'wrap',
            }}
          >
            <p style={{ fontSize: '0.78rem', color: 'var(--text-3)', fontFamily: 'var(--font-mono)' }}>
              Showing {rangeStart}–{rangeEnd} of {total}
            </p>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setLoading(true);
                  setError('');
                  setPage((p) => Math.max(1, p - 1));
                }}
                disabled={loading || page <= 1}
                aria-label="Previous page"
                style={{ minHeight: 36 }}
              >
                <ChevronLeft size={14} aria-hidden="true" />
                Previous
              </button>

              <span
                style={{
                  fontSize: '0.8rem',
                  color: 'var(--text-2)',
                  fontWeight: 600,
                  padding: '0 0.5rem',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                Page {page} of {totalPages}
              </span>

              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setLoading(true);
                  setError('');
                  setPage((p) => Math.min(totalPages, p + 1));
                }}
                disabled={loading || page >= totalPages}
                aria-label="Next page"
                style={{ minHeight: 36 }}
              >
                Next
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>

      <ResultModal
        key={viewItem?._id || 'none'}
        item={viewItem}
        onClose={handleCloseModal}
        onToggleStar={handleStar}
        isStarring={viewItem ? starringIds.has(viewItem._id) : false}
      />

      <ClearConfirmModal
        open={confirmClearOpen}
        activeTabLabel={activeTabLabel}
        isAll={activeTab === 'all'}
        clearing={clearing}
        onCancel={handleCancelClear}
        onConfirm={handleClearConfirm}
      />
    </div>
  );
}
