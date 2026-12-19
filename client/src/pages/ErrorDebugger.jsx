import { useState, useId } from 'react';
import {
  Bug,
  CheckCircle,
  Lightbulb,
  Shield,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Edit3,
} from 'lucide-react';
import apiClient from '../api/apiClient';
import PageHeader from '../components/common/PageHeader';
import CodeBlock from '../components/common/CodeBlock';
import CopyButton from '../components/common/CopyButton';
import ErrorMessage from '../components/common/ErrorMessage';
import LoadingSpinner from '../components/common/LoadingSpinner';
import { useToast } from '../context/ToastContext';

const MAX_ERROR_LEN = 3000;
const MAX_CODE_LEN = 8000;

const LANGS = ['JavaScript', 'TypeScript', 'Python', 'Java', 'Go', 'Rust', 'PHP', 'C++'];

const EXT_BY_LANG = {
  javascript: 'js',
  typescript: 'ts',
  python: 'py',
  java: 'java',
  go: 'go',
  rust: 'rs',
  php: 'php',
  'c++': 'cpp',
  cpp: 'cpp',
};

const EXAMPLE_ERRORS = [
  {
    label: 'TypeError',
    error: "TypeError: Cannot read properties of undefined (reading 'map')",
    code: 'const result = data.items.map(item => item.name);',
    lang: 'JavaScript',
  },
  {
    label: 'CORS Error',
    error: "Access to XMLHttpRequest at 'http://localhost:5000/api' from origin 'http://localhost:3000' has been blocked by CORS policy",
    code: '',
    lang: 'JavaScript',
  },
  {
    label: 'Python KeyError',
    error: "KeyError: 'user_id'",
    code: "user_id = request.json['user_id']\nprint(user_id)",
    lang: 'Python',
  },
  {
    label: 'MongoError',
    error: 'MongoServerError: E11000 duplicate key error collection: test.users index: email_1 dup key: { email: "test@example.com" }',
    code: '',
    lang: 'JavaScript',
  },
];

const SEVERITY_CONFIG = {
  critical: { label: 'Critical', color: 'var(--red)', bg: 'var(--red-soft)', border: 'var(--red-border)' },
  high: { label: 'High', color: 'var(--red)', bg: 'var(--red-soft)', border: 'var(--red-border)' },
  warning: { label: 'Warning', color: 'var(--yellow)', bg: 'var(--yellow-soft)', border: 'var(--yellow-border)' },
  medium: { label: 'Medium', color: 'var(--yellow)', bg: 'var(--yellow-soft)', border: 'var(--yellow-border)' },
  info: { label: 'Info', color: 'var(--blue)', bg: 'var(--blue-soft)', border: 'var(--blue-border)' },
  low: { label: 'Low', color: 'var(--blue)', bg: 'var(--blue-soft)', border: 'var(--blue-border)' },
};

function CollapsibleSection({ icon: Icon, title, toneColor, children, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  const triggerId = useId();
  const panelId = useId();

  return (
    <section
      style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border)',
        borderRadius: 12,
        overflow: 'hidden',
      }}
    >
      <button
        type="button"
        id={triggerId}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls={panelId}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: '0.625rem',
          padding: '0.875rem 1.125rem',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          textAlign: 'left',
          fontFamily: 'inherit',
        }}
      >
        <Icon size={15} style={{ color: toneColor, flexShrink: 0 }} aria-hidden="true" />
        <span style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-1)', flex: 1 }}>
          {title}
        </span>
        {open ? (
          <ChevronUp size={15} style={{ color: 'var(--text-3)' }} aria-hidden="true" />
        ) : (
          <ChevronDown size={15} style={{ color: 'var(--text-3)' }} aria-hidden="true" />
        )}
      </button>
      {open && (
        <div
          id={panelId}
          role="region"
          aria-labelledby={triggerId}
          style={{
            padding: '0.875rem 1.125rem 1.125rem',
            borderTop: '1px solid var(--border)',
          }}
        >
          {children}
        </div>
      )}
    </section>
  );
}

function buildSummaryText(result) {
  if (!result) return '';
  const parts = [];
  if (result.errorType) parts.push(`Error Type: ${result.errorType}`);
  if (result.language) parts.push(`Language: ${result.language}`);
  if (result.rootCause) parts.push(`\nRoot Cause:\n${result.rootCause}`);
  if (result.explanation) parts.push(`\nExplanation:\n${result.explanation}`);
  if (result.quickFix) parts.push(`\nQuick Fix:\n${result.quickFix}`);
  if (result.fixedCode) parts.push(`\nFixed Code:\n${result.fixedCode}`);
  if (Array.isArray(result.preventionTips) && result.preventionTips.length > 0) {
    parts.push(`\nPrevention Tips:\n${result.preventionTips.map((t) => `- ${t}`).join('\n')}`);
  }
  return parts.join('\n').trim();
}

export default function ErrorDebugger() {
  const toast = useToast();

  const [errorMessage, setErrorMessage] = useState('');
  const [code, setCode] = useState('');
  const [language, setLanguage] = useState('');
  const [result, setResult] = useState(null);
  const [inputsOpen, setInputsOpen] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const canSubmit = !loading && Boolean(errorMessage.trim());
  const hasAnyContent = Boolean(errorMessage || code || language || result || error);

  const analyze = async () => {
    if (!errorMessage.trim() || loading) return;
    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.post('/debug/analyze', {
        errorMessage: errorMessage.trim(),
        code,
        language: language.trim(),
      });
      if (!data?.data) {
        throw new Error('Server returned an empty analysis result.');
      }
      setResult(data.data);
      setInputsOpen(false);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Analysis failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && canSubmit) {
      e.preventDefault();
      analyze();
    }
  };

  const loadExample = (example) => {
    setErrorMessage(example.error);
    setCode(example.code);
    setLanguage(example.lang);
    setResult(null);
    setError('');
    setInputsOpen(true);
    toast.info(`Loaded ${example.label} example`);
  };

  const reset = () => {
    setErrorMessage('');
    setCode('');
    setLanguage('');
    setResult(null);
    setError('');
    setInputsOpen(true);
  };

  const countColor = (len, max) => {
    if (len >= max) return 'var(--red)';
    if (len >= max * 0.9) return 'var(--yellow)';
    return 'var(--text-4)';
  };

  const resolvedLanguage = (result?.language || language || '').trim();
  const normalizedLangKey = resolvedLanguage.toLowerCase();
  const fixedExt = EXT_BY_LANG[normalizedLangKey] || 'txt';
  const severityKey = typeof result?.severity === 'string' ? result.severity.trim().toLowerCase() : '';
  const severityMeta = severityKey ? SEVERITY_CONFIG[severityKey] : null;
  const preventionTips = Array.isArray(result?.preventionTips) ? result.preventionTips : [];
  const relatedErrors = Array.isArray(result?.relatedErrors) ? result.relatedErrors : [];

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto' }}>
      <PageHeader
        eyebrow="Debugging"
        icon={Bug}
        iconTone="red"
        title="Error Debugger"
        subtitle="Paste an error message and optional code context to diagnose the root cause and review a concrete fix."
        actions={
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            {result && (
              <button
                type="button"
                onClick={() => setInputsOpen((prev) => !prev)}
                className="btn-secondary"
                aria-expanded={inputsOpen}
                aria-controls="debugger-inputs-panel"
              >
                <Edit3 size={14} aria-hidden="true" />
                {inputsOpen ? 'Hide Inputs' : 'Edit & Re-analyze'}
              </button>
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

      {/* Collapsible Editable Inputs */}
      {inputsOpen ? (
        <section
          id="debugger-inputs-panel"
          aria-label="Error debugger inputs"
          style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}
        >
          {/* Quick Examples */}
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
              Quick Examples
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
              {EXAMPLE_ERRORS.map((ex) => {
                const isActive = errorMessage === ex.error && code === ex.code && language === ex.lang;
                return (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => loadExample(ex)}
                    className={`chip${isActive ? ' active' : ''}`}
                    aria-pressed={isActive}
                  >
                    {ex.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Error Message Input */}
          <div
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.5rem',
                padding: '0.625rem 1rem',
                background: 'var(--bg-muted)',
                borderBottom: '1px solid var(--border)',
              }}
            >
              <label
                htmlFor="debugger-error-input"
                style={{ fontSize: '0.6875rem', fontWeight: 700, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.08em' }}
              >
                Error Message <span style={{ color: 'var(--red)' }} aria-hidden="true">*</span>
              </label>
              <span
                style={{
                  fontSize: '0.6875rem',
                  fontFamily: 'var(--font-mono)',
                  color: countColor(errorMessage.length, MAX_ERROR_LEN),
                }}
              >
                {errorMessage.length.toLocaleString()}/{MAX_ERROR_LEN.toLocaleString()}
              </span>
            </div>
            <textarea
              id="debugger-error-input"
              value={errorMessage}
              onChange={(e) => setErrorMessage(e.target.value)}
              onKeyDown={handleKeyDown}
              required
              aria-required="true"
              spellCheck={false}
              maxLength={MAX_ERROR_LEN}
              rows={5}
              placeholder={"Paste your error message or stack trace here...\n\ne.g. TypeError: Cannot read properties of undefined (reading 'map')"}
              style={{
                width: '100%',
                background: 'var(--bg-code)',
                color: 'var(--text-code)',
                border: 'none',
                outline: 'none',
                padding: '1rem',
                fontSize: '0.84rem',
                fontFamily: 'var(--font-mono)',
                resize: 'vertical',
                lineHeight: 1.65,
              }}
            />
          </div>

          {/* Language Selector */}
          <div role="group" aria-label="Language selection">
            <p
              style={{
                fontSize: '0.6875rem',
                fontWeight: 700,
                color: 'var(--text-3)',
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                marginBottom: '0.5rem',
              }}
            >
              Language{' '}
              <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>
                (optional — auto-detected if omitted)
              </span>
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
              {LANGS.map((lang) => {
                const isSelected = language === lang;
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setLanguage(isSelected ? '' : lang)}
                    className={`chip${isSelected ? ' active' : ''}`}
                    aria-pressed={isSelected}
                  >
                    {lang}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Code Context */}
          <div
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                padding: '0.625rem 1rem',
                background: 'var(--bg-muted)',
                borderBottom: '1px solid var(--border)',
                flexWrap: 'wrap',
              }}
            >
              <label
                htmlFor="debugger-code-input"
                style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-1)' }}
              >
                Code Context{' '}
                <span style={{ fontWeight: 400, color: 'var(--text-3)' }}>(optional)</span>
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
                <span
                  style={{
                    fontSize: '0.6875rem',
                    fontFamily: 'var(--font-mono)',
                    color: countColor(code.length, MAX_CODE_LEN),
                  }}
                >
                  {code.length.toLocaleString()}/{MAX_CODE_LEN.toLocaleString()}
                </span>
                {code && <CopyButton text={code} label="Copy" copiedLabel="Copied" className="btn-secondary" size={12} ariaLabel="Copy code context" />}
              </div>
            </div>
            <textarea
              id="debugger-code-input"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={handleKeyDown}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              maxLength={MAX_CODE_LEN}
              rows={8}
              placeholder="// Paste the code snippet around the failure (optional, improves diagnosis)..."
              style={{
                width: '100%',
                background: 'var(--bg-code)',
                color: 'var(--text-code)',
                border: 'none',
                outline: 'none',
                padding: '1rem',
                fontSize: '0.82rem',
                fontFamily: 'var(--font-mono)',
                resize: 'vertical',
                lineHeight: 1.7,
                tabSize: 2,
              }}
            />
          </div>

          <ErrorMessage
            message={error}
            onRetry={canSubmit ? analyze : undefined}
            onDismiss={() => setError('')}
          />

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={analyze}
              disabled={!canSubmit}
              className="btn-danger"
              style={{ flex: 1, minWidth: 220, padding: '0.8rem 1.25rem', justifyContent: 'center' }}
            >
              <Bug size={15} aria-hidden="true" />
              {loading ? 'Analyzing error...' : result ? 'Re-analyze Error' : 'Debug This Error'}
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
            Tip: press Ctrl+Enter (or Cmd+Enter) in either field to run the analysis.
          </p>
        </section>
      ) : (
        /* Collapsed Input Summary Bar */
        <div
          id="debugger-inputs-panel"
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
          <code
            style={{
              flex: 1,
              minWidth: 200,
              fontSize: '0.78rem',
              fontFamily: 'var(--font-mono)',
              color: 'var(--text-2)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
            title={errorMessage}
          >
            {errorMessage}
          </code>
          {language && (
            <span
              style={{
                fontSize: '0.7rem',
                fontWeight: 600,
                color: 'var(--text-2)',
                background: 'var(--bg-muted)',
                border: '1px solid var(--border)',
                padding: '2px 8px',
                borderRadius: 99,
              }}
            >
              {language}
            </span>
          )}
          <button
            type="button"
            onClick={() => setInputsOpen(true)}
            className="btn-secondary"
            aria-expanded={false}
            aria-controls="debugger-inputs-panel"
          >
            <ChevronDown size={14} aria-hidden="true" />
            Edit &amp; Re-analyze
          </button>
        </div>
      )}

      {loading && (
        <div className="section">
          <LoadingSpinner
            message="Analyzing error..."
            detail="Tracing root cause and drafting a fix"
          />
        </div>
      )}

      {/* Analysis Result */}
      {!loading && result && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
          {/* Summary Banner */}
          <section
            aria-label="Root cause summary"
            style={{
              background: 'var(--red-soft)',
              border: '1px solid var(--red-border)',
              borderRadius: 14,
              padding: '1.25rem 1.375rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.625rem' }}>
              {result.errorType && (
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    color: 'var(--red)',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--red-border)',
                    borderRadius: 6,
                    padding: '3px 9px',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                  }}
                >
                  {result.errorType}
                </span>
              )}
              {resolvedLanguage && (
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    color: 'var(--accent)',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--accent-border)',
                    borderRadius: 6,
                    padding: '3px 9px',
                  }}
                >
                  {resolvedLanguage}
                </span>
              )}
              {severityMeta && (
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    color: severityMeta.color,
                    background: severityMeta.bg,
                    border: `1px solid ${severityMeta.border}`,
                    borderRadius: 6,
                    padding: '3px 9px',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                  }}
                >
                  {severityMeta.label}
                </span>
              )}
            </div>
            {result.rootCause && (
              <h2 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-1)', marginBottom: '0.4rem', lineHeight: 1.4 }}>
                {result.rootCause}
              </h2>
            )}
            {result.explanation && (
              <p style={{ fontSize: '0.85rem', color: 'var(--text-2)', lineHeight: 1.65 }}>
                {result.explanation}
              </p>
            )}
          </section>

          {/* Quick Fix */}
          {result.quickFix && (
            <CollapsibleSection icon={CheckCircle} title="Quick Fix" toneColor="var(--green)" defaultOpen={true}>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-2)', lineHeight: 1.7, whiteSpace: 'pre-line' }}>
                {result.quickFix}
              </p>
            </CollapsibleSection>
          )}

          {/* Fixed Code */}
          {result.fixedCode && (
            <CodeBlock
              code={result.fixedCode}
              language={normalizedLangKey || 'text'}
              title="Fixed Code"
              filename={`fixed-code.${fixedExt}`}
              showDownload={true}
            />
          )}

          {/* Prevention Tips */}
          {preventionTips.length > 0 && (
            <CollapsibleSection icon={Shield} title="Prevention Tips" toneColor="var(--accent)" defaultOpen={true}>
              <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', listStyle: 'none' }}>
                {preventionTips.map((tip, idx) => (
                  <li key={idx} style={{ display: 'flex', gap: '0.625rem', alignItems: 'flex-start' }}>
                    <span
                      aria-hidden="true"
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: '50%',
                        background: 'var(--accent-soft)',
                        border: '1px solid var(--accent-border)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        marginTop: 2,
                      }}
                    >
                      <span style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--accent)' }} />
                    </span>
                    <span style={{ fontSize: '0.84rem', color: 'var(--text-2)', lineHeight: 1.6 }}>{tip}</span>
                  </li>
                ))}
              </ul>
            </CollapsibleSection>
          )}

          {/* Related Errors */}
          {relatedErrors.length > 0 && (
            <CollapsibleSection
              icon={Lightbulb}
              title="Related Errors to Watch Out For"
              toneColor="var(--yellow)"
              defaultOpen={false}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {relatedErrors.map((relErr, idx) => (
                  <div
                    key={idx}
                    style={{
                      background: 'var(--yellow-soft)',
                      border: '1px solid var(--yellow-border)',
                      borderRadius: 8,
                      padding: '0.625rem 0.875rem',
                    }}
                  >
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-1)', fontFamily: 'var(--font-mono)', lineHeight: 1.5 }}>
                      {relErr}
                    </p>
                  </div>
                ))}
              </div>
            </CollapsibleSection>
          )}

          {/* Bottom Actions */}
          <div style={{ display: 'flex', gap: '0.625rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" onClick={() => setInputsOpen(true)} className="btn-secondary">
              <Edit3 size={14} aria-hidden="true" />
              Edit &amp; Re-analyze
            </button>
            <CopyButton
              text={buildSummaryText(result)}
              label="Copy Summary"
              copiedLabel="Copied"
              className="btn-secondary"
              size={13}
              ariaLabel="Copy full debugging summary"
            />
            <button type="button" onClick={reset} className="btn-ghost">
              <Bug size={14} aria-hidden="true" />
              Debug Another Error
            </button>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
