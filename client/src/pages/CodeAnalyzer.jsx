import { useState, useRef, useEffect, useCallback } from 'react';
import { Code2, Send, RotateCcw, Undo2, AlertTriangle } from 'lucide-react';
import apiClient from '../api/apiClient';
import { useToast } from '../context/ToastContext';
import PageHeader from '../components/common/PageHeader';
import AnalysisOutput from '../components/CodeAnalyzer/AnalysisOutput';
import LoadingSpinner from '../components/common/LoadingSpinner';
import ErrorMessage from '../components/common/ErrorMessage';

const MAX_CODE_LENGTH = 10000;
const NEAR_LIMIT_THRESHOLD = 9000;

const LANGS = ['JavaScript', 'TypeScript', 'Python', 'Java', 'Go', 'Rust', 'C++', 'PHP'];

const PLACEHOLDERS = {
  JavaScript: '// Paste JavaScript code here...',
  TypeScript: '// Paste TypeScript code here...',
  Python: '# Paste Python code here...',
  Java: '// Paste Java code here...',
  Go: '// Paste Go code here...',
  Rust: '// Paste Rust code here...',
  'C++': '// Paste C++ code here...',
  PHP: '<?php\n// Paste PHP code here...',
};

const SAMPLE = `const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');

const app = express();
app.use(express.json());

mongoose.connect(process.env.MONGO_URI);

const UserSchema = new mongoose.Schema({
  email: { type: String, unique: true },
  password: String,
  createdAt: { type: Date, default: Date.now }
});
const User = mongoose.model('User', UserSchema);

app.post('/register', async (req, res) => {
  const user = await User.create(req.body);
  const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET);
  res.json({ token });
});

app.listen(3000);`;

export default function CodeAnalyzer() {
  const toast = useToast();
  const [code, setCode] = useState('');
  const [language, setLanguage] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [undoSnapshot, setUndoSnapshot] = useState(null);

  const textareaRef = useRef(null);
  const abortControllerRef = useRef(null);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      inFlightRef.current = false;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  const handleAnalyze = useCallback(async () => {
    const trimmed = code.trim();
    if (!trimmed || inFlightRef.current || loading) return;
    if (code.length > MAX_CODE_LENGTH) {
      setError(`Code exceeds the ${MAX_CODE_LENGTH.toLocaleString()} character limit.`);
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    inFlightRef.current = true;

    setLoading(true);
    setError('');
    setUndoSnapshot(null);

    try {
      const { data } = await apiClient.post(
        '/code/analyze',
        { code, language },
        { signal: controller.signal }
      );
      if (!mountedRef.current || controller.signal.aborted) return;
      if (!data?.data) {
        throw new Error('Server returned an empty analysis result. Please try again.');
      }
      setResult(data.data);
    } catch (err) {
      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        err?.name === 'AbortError' ||
        err?.name === 'CanceledError' ||
        err?.code === 'ERR_CANCELED'
      ) {
        return;
      }
      setError(err?.message || 'Failed to analyze code. Please try again.');
    } finally {
      if (mountedRef.current && abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        inFlightRef.current = false;
        setLoading(false);
      }
    }
  }, [code, language, loading]);

  const handleSubmit = (e) => {
    e.preventDefault();
    handleAnalyze();
  };

  const handleLoadSample = () => {
    if (code.trim() && code !== SAMPLE) {
      setUndoSnapshot({ code, language });
    } else {
      setUndoSnapshot(null);
    }
    setCode(SAMPLE);
    setLanguage('JavaScript');
    setError('');
    toast.info('Loaded JavaScript sample');
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  };

  const handleUndoSample = () => {
    if (!undoSnapshot) return;
    setCode(undoSnapshot.code);
    setLanguage(undoSnapshot.language);
    setUndoSnapshot(null);
    toast.info('Previous draft restored');
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  };

  const handleClear = () => {
    setCode('');
    setError('');
    setResult(null);
    setUndoSnapshot(null);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  };

  const handlePaste = useCallback(
    (e) => {
      const pasted = e.clipboardData?.getData('text') || '';
      if (!pasted) return;
      const target = e.currentTarget;
      const start = target.selectionStart ?? code.length;
      const end = target.selectionEnd ?? code.length;
      const nextLength = code.length - (end - start) + pasted.length;
      if (nextLength > MAX_CODE_LENGTH) {
        toast.warning(
          `Pasted code exceeds ${MAX_CODE_LENGTH.toLocaleString()} characters and will be truncated.`
        );
      }
    },
    [code.length, toast]
  );

  const handleKeyDown = (e) => {
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      const target = e.currentTarget;
      const currentValue = target.value;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const selectedLength = end - start;
      if (currentValue.length + 2 - selectedLength > MAX_CODE_LENGTH) return;

      const updated = `${currentValue.slice(0, start)}  ${currentValue.slice(end)}`;
      setCode(updated);

      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = start + 2;
          textareaRef.current.selectionEnd = start + 2;
        }
      });
      return;
    }

    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (code.trim() && !inFlightRef.current && !loading) {
        handleAnalyze();
      }
    }
  };

  const placeholder =
    PLACEHOLDERS[language] || '// Paste source code here to review architecture and structure...';

  const counterColor =
    code.length >= MAX_CODE_LENGTH
      ? 'var(--red)'
      : code.length >= NEAR_LIMIT_THRESHOLD
        ? 'var(--yellow)'
        : 'var(--text-3)';

  return (
    <div style={{ maxWidth: 1120, margin: '0 auto' }}>
      <PageHeader
        eyebrow="REVIEW"
        icon={Code2}
        iconTone="accent"
        title="Code Architecture Review"
        subtitle="Paste source code to inspect structure, components, and concrete improvements."
      />

      <form onSubmit={handleSubmit}>
        <div
          className="card editor-card"
          style={{
            overflow: 'hidden',
          }}
        >
          {/* Toolbar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              flexWrap: 'wrap',
              padding: '0.75rem 1rem',
              background: 'var(--bg-muted)',
              borderBottom: '1px solid var(--border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', flexWrap: 'wrap' }}>
              <span
                id="code-language-label"
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.6875rem',
                  fontWeight: 600,
                  color: 'var(--text-3)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                }}
              >
                Language
              </span>
              <div
                role="group"
                aria-labelledby="code-language-label"
                style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}
              >
                {LANGS.map((lang) => {
                  const active = language === lang;
                  return (
                    <button
                      key={lang}
                      type="button"
                      disabled={loading}
                      aria-pressed={active}
                      onClick={() => setLanguage(active ? '' : lang)}
                      style={{
                        padding: '0.28rem 0.65rem',
                        fontSize: '0.75rem',
                        fontWeight: active ? 600 : 500,
                        fontFamily: 'var(--font-sans)',
                        borderRadius: 'var(--radius-sm)',
                        border: `1px solid ${active ? 'var(--accent-border)' : 'var(--border)'}`,
                        background: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                        color: active ? 'var(--accent)' : 'var(--text-2)',
                        cursor: loading ? 'not-allowed' : 'pointer',
                        opacity: loading ? 0.55 : 1,
                      }}
                    >
                      {lang}
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
              {undoSnapshot && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleUndoSample}
                  className="btn-ghost"
                  style={{ padding: '0.35rem 0.625rem', fontSize: '0.75rem' }}
                >
                  <Undo2 size={13} />
                  Undo sample
                </button>
              )}
              <button
                type="button"
                disabled={loading}
                onClick={handleLoadSample}
                className="btn-secondary"
                style={{ padding: '0.35rem 0.75rem', fontSize: '0.75rem' }}
              >
                Load sample
              </button>
            </div>
          </div>

          {/* Code input header & textarea */}
          <div style={{ padding: '0.75rem 1rem 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
            <label
              htmlFor="code-review-input"
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.6875rem',
                fontWeight: 600,
                color: 'var(--text-3)',
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
              }}
            >
              Source code
            </label>
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.6875rem',
                color: 'var(--text-4)',
              }}
            >
              {language || 'Auto-detect'}
            </span>
          </div>

          <textarea
            ref={textareaRef}
            id="code-review-input"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onPaste={handlePaste}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            rows={16}
            maxLength={MAX_CODE_LENGTH}
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            style={{
              width: '100%',
              display: 'block',
              background: 'var(--bg-surface)',
              color: 'var(--text-1)',
              border: 'none',
              outline: 'none',
              padding: '0.75rem 1rem 1rem',
              fontSize: '0.8125rem',
              fontFamily: 'var(--font-mono)',
              lineHeight: 1.7,
              resize: 'vertical',
              minHeight: 280,
            }}
          />

          {/* Clean non-overlapping footer bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              flexWrap: 'wrap',
              padding: '0.75rem 1rem',
              background: 'var(--bg-muted)',
              borderTop: '1px solid var(--border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.875rem', flexWrap: 'wrap' }}>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.75rem',
                  color: counterColor,
                }}
              >
                {code.length.toLocaleString()} / {MAX_CODE_LENGTH.toLocaleString()}
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.6875rem',
                  color: 'var(--text-4)',
                }}
              >
                Tab: 2 spaces · Shift+Tab: exit · Ctrl/Cmd+Enter: review
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={handleClear}
                disabled={loading || (!code && !result && !error)}
                className="btn-secondary"
              >
                <RotateCcw size={13} />
                Clear
              </button>
              <button
                type="submit"
                disabled={loading || !code.trim()}
                className="btn-primary"
              >
                {loading ? (
                  <>
                    <span className="spinner spinner-sm" aria-hidden="true" />
                    Analyzing...
                  </>
                ) : (
                  <>
                    <Send size={13} />
                    Analyze Architecture
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </form>

      {loading && (
        <LoadingSpinner
          message="Reviewing code architecture..."
          detail="Inspecting structure, components, and trade-offs"
        />
      )}

      {error && (
        <ErrorMessage
          message={error}
          onRetry={code.trim() ? handleAnalyze : undefined}
          onDismiss={() => setError('')}
        />
      )}

      {error && result && (
        <div
          className="alert alert-warning"
          role="status"
          style={{ marginTop: '0.75rem', alignItems: 'center' }}
        >
          <AlertTriangle size={15} aria-hidden="true" style={{ flexShrink: 0 }} />
          <span>Showing the previous analysis below. Your latest request failed.</span>
        </div>
      )}

      {result && (
        <div
          aria-busy={loading}
          style={{
            opacity: loading ? 0.65 : 1,
            transition: 'opacity 0.15s ease',
          }}
        >
          <AnalysisOutput data={result} />
        </div>
      )}
    </div>
  );
}
