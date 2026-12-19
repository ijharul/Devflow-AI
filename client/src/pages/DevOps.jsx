import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { Container, Send, Download, RotateCcw, Copy, Check, AlertTriangle } from 'lucide-react';
import apiClient from '../api/apiClient';
import { useToast } from '../context/ToastContext';
import { sanitizeFilename, downloadTextFile } from '../utils/download';
import { useClipboard } from '../utils/useClipboard';
import PageHeader from '../components/common/PageHeader';
import PipelineOutput, { formatStep } from '../components/DevOps/PipelineOutput';
import LoadingSpinner from '../components/common/LoadingSpinner';
import ErrorMessage from '../components/common/ErrorMessage';

const MAX_FRAMEWORK_LENGTH = 500;

const APP_TYPES = [
  { label: 'MERN', desc: 'MongoDB, Express, React, Node' },
  { label: 'Node.js', desc: 'Express or Fastify API' },
  { label: 'React', desc: 'Vite / SPA frontend' },
  { label: 'Next.js', desc: 'Full-stack React app' },
  { label: 'Python/FastAPI', desc: 'Async Python API' },
  { label: 'Python/Django', desc: 'Django / DRF service' },
  { label: 'Go', desc: 'Go HTTP / gRPC service' },
  { label: 'Java/Spring', desc: 'Spring Boot service' },
];

const buildArtifacts = (data) => {
  if (!data) return [];
  const items = [];
  if (typeof data.dockerfile === 'string' && data.dockerfile.trim()) {
    items.push({
      key: 'dockerfile',
      label: 'Dockerfile',
      filename: 'Dockerfile',
      mimeType: 'text/plain;charset=utf-8',
      fence: 'dockerfile',
      content: data.dockerfile,
    });
  }
  if (typeof data.dockerCompose === 'string' && data.dockerCompose.trim()) {
    items.push({
      key: 'dockerCompose',
      label: 'docker-compose.yml',
      filename: 'docker-compose.yml',
      mimeType: 'text/yaml;charset=utf-8',
      fence: 'yaml',
      content: data.dockerCompose,
    });
  }
  if (typeof data.githubActionsYaml === 'string' && data.githubActionsYaml.trim()) {
    items.push({
      key: 'githubActionsYaml',
      label: 'CI/CD YAML',
      filename: 'ci-cd.yml',
      mimeType: 'text/yaml;charset=utf-8',
      fence: 'yaml',
      content: data.githubActionsYaml,
    });
  }
  return items;
};

const getCodeFence = (content) => {
  const matches = String(content || '').match(/`{3,}/g);
  const maxRun = matches ? Math.max(...matches.map((m) => m.length)) : 0;
  return '`'.repeat(Math.max(3, maxRun + 1));
};

const buildBundleMarkdown = (artifacts, data, appType, framework) => {
  const heading = `# Deployment Config — ${appType || 'Application'}${framework ? ` (${framework})` : ''}`;
  const sections = [heading];

  for (const artifact of artifacts) {
    const title =
      artifact.key === 'githubActionsYaml'
        ? '.github/workflows/ci-cd.yml'
        : artifact.filename;
    const trimmedContent = artifact.content.trim();
    const fenceMarker = getCodeFence(trimmedContent);
    sections.push(
      `## ${title}\n\n${fenceMarker}${artifact.fence}\n${trimmedContent}\n${fenceMarker}`
    );
  }

  if (Array.isArray(data?.deploymentSteps) && data.deploymentSteps.length > 0) {
    const steps = data.deploymentSteps.map(formatStep).filter(Boolean);
    if (steps.length > 0) {
      sections.push(
        `## Deployment Steps\n\n${steps.map((step, i) => `${i + 1}. ${step}`).join('\n')}`
      );
    }
  }

  return sections.join('\n\n');
};

export default function DevOps() {
  const toast = useToast();
  const { copied, copy } = useClipboard(2000);

  const [appType, setAppType] = useState('');
  const [framework, setFramework] = useState('');
  const [result, setResult] = useState(null);
  const [resultMeta, setResultMeta] = useState({ appType: '', framework: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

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

  const artifacts = useMemo(() => buildArtifacts(result), [result]);

  const bundleMarkdown = useMemo(() => {
    if (artifacts.length < 2) return '';
    return buildBundleMarkdown(
      artifacts,
      result,
      resultMeta.appType || appType,
      resultMeta.framework
    );
  }, [appType, artifacts, result, resultMeta.appType, resultMeta.framework]);

  const handleGenerate = useCallback(async () => {
    if (!appType || inFlightRef.current || loading) return;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    inFlightRef.current = true;

    setLoading(true);
    setError('');
    const trimmedNotes = framework.trim();

    try {
      const { data } = await apiClient.post(
        '/devops/generate',
        {
          appType,
          framework: trimmedNotes,
        },
        { signal: controller.signal }
      );
      if (!mountedRef.current || controller.signal.aborted) return;
      if (!data?.data) {
        throw new Error('Server returned an empty deployment config. Please try again.');
      }
      setResult(data.data);
      setResultMeta({ appType, framework: trimmedNotes });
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
      setError(err?.message || 'Failed to generate deployment configs. Please try again.');
    } finally {
      if (mountedRef.current && abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        inFlightRef.current = false;
        setLoading(false);
      }
    }
  }, [appType, framework, loading]);

  const handleSubmit = (e) => {
    e.preventDefault();
    handleGenerate();
  };

  const handleReset = () => {
    setAppType('');
    setFramework('');
    setResult(null);
    setResultMeta({ appType: '', framework: '' });
    setError('');
  };

  const handleDownloadArtifact = (artifact) => {
    const filename = sanitizeFilename(artifact.filename);
    downloadTextFile(artifact.content, filename, artifact.mimeType);
    toast.success(`Downloaded ${filename}`);
  };

  const handleCopyBundle = async () => {
    if (!bundleMarkdown) return;
    const ok = await copy(bundleMarkdown);
    if (ok !== false) {
      toast.success('Bundle copied as Markdown');
    } else {
      toast.error('Could not copy to clipboard');
    }
  };

  const handleDownloadBundle = () => {
    if (!bundleMarkdown) return;
    const slug = (resultMeta.appType || appType || 'devops')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const filename = sanitizeFilename(`${slug || 'devops'}-deployment-bundle.md`);
    downloadTextFile(bundleMarkdown, filename, 'text/markdown;charset=utf-8');
    toast.success(`Downloaded ${filename}`);
  };

  const hasContent = Boolean(appType || framework || result || error);

  return (
    <div style={{ maxWidth: 1120, margin: '0 auto' }}>
      <PageHeader
        eyebrow="DEPLOYMENT"
        icon={Container}
        iconTone="blue"
        title="Deployment Config Generator"
        subtitle="Generate Dockerfiles, Compose specs, and CI/CD workflows."
      />

      <form onSubmit={handleSubmit} className="section" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        <div>
          <p
            id="stack-selector-label"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.6875rem',
              fontWeight: 600,
              color: 'var(--text-3)',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              marginBottom: '0.75rem',
            }}
          >
            Select Stack
          </p>
          <div
            role="group"
            aria-labelledby="stack-selector-label"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 155px), 1fr))',
              gap: '0.5rem',
            }}
          >
            {APP_TYPES.map(({ label, desc }) => {
              const selected = appType === label;
              return (
                <button
                  key={label}
                  type="button"
                  disabled={loading}
                  aria-pressed={selected}
                  onClick={() => setAppType(label)}
                  style={{
                    textAlign: 'left',
                    padding: '0.875rem',
                    borderRadius: 'var(--radius)',
                    border: `1px solid ${selected ? 'var(--accent-border)' : 'var(--border)'}`,
                    background: selected ? 'var(--accent-soft)' : 'var(--bg-surface)',
                    cursor: loading ? 'not-allowed' : 'pointer',
                    opacity: loading ? 0.55 : 1,
                    fontFamily: 'var(--font-sans)',
                  }}
                >
                  <p
                    style={{
                      fontSize: '0.8125rem',
                      fontWeight: 600,
                      color: selected ? 'var(--accent)' : 'var(--text-1)',
                      marginBottom: '0.2rem',
                    }}
                  >
                    {label}
                  </p>
                  <p style={{ fontSize: '0.72rem', color: 'var(--text-3)', lineHeight: 1.4 }}>
                    {desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <label
            htmlFor="devops-framework-input"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.6875rem',
              fontWeight: 600,
              color: 'var(--text-3)',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
            }}
          >
            Framework or deployment notes{' '}
            <span style={{ textTransform: 'none', fontWeight: 400, fontFamily: 'var(--font-sans)' }}>
              (optional)
            </span>
          </label>
          <input
            id="devops-framework-input"
            type="text"
            value={framework}
            onChange={(e) => setFramework(e.target.value)}
            maxLength={MAX_FRAMEWORK_LENGTH}
            className="input"
            style={{ padding: '0.6875rem 0.875rem' }}
            placeholder="e.g. PostgreSQL, Redis cache, deploys to AWS ECS or Fly.io"
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', flexWrap: 'wrap' }}>
          <button
            type="submit"
            disabled={loading || !appType}
            className="btn-primary"
            style={{ flex: '1 1 220px', padding: '0.72rem 1.25rem' }}
          >
            {loading ? (
              <>
                <span className="spinner spinner-sm" aria-hidden="true" />
                Generating...
              </>
            ) : (
              <>
                <Send size={14} />
                Generate Deployment Config
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleReset}
            disabled={loading || !hasContent}
            className="btn-secondary"
            style={{ padding: '0.72rem 1rem' }}
          >
            <RotateCcw size={13} />
            Clear
          </button>
        </div>
      </form>

      {loading && (
        <LoadingSpinner
          message="Generating deployment configs..."
          detail="Preparing Dockerfile, Compose spec, and CI/CD workflow"
        />
      )}

      {error && (
        <ErrorMessage
          message={error}
          onRetry={appType ? handleGenerate : undefined}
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
          <span>
            Showing the previous config{resultMeta.appType ? ` for ${resultMeta.appType}` : ''} below. Your latest request failed.
          </span>
        </div>
      )}

      {result && (
        <div
          aria-busy={loading}
          style={{
            marginTop: '1.25rem',
            opacity: loading ? 0.65 : 1,
            transition: 'opacity 0.15s ease',
          }}
        >
          {resultMeta.appType && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.5rem',
                marginBottom: '0.75rem',
              }}
            >
              <span className="badge badge-blue">{resultMeta.appType}</span>
              {resultMeta.framework && (
                <span
                  className="badge badge-neutral"
                  style={{
                    maxWidth: '100%',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                  title={resultMeta.framework}
                >
                  {resultMeta.framework}
                </span>
              )}
            </div>
          )}

          {artifacts.length > 0 && (
            <div
              className="card"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                flexWrap: 'wrap',
                padding: '0.75rem 1rem',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius)',
                marginBottom: '0.75rem',
              }}
            >
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.6875rem',
                  fontWeight: 600,
                  color: 'var(--text-3)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                }}
              >
                Export files
              </span>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                {artifacts.map((artifact) => (
                  <button
                    key={artifact.key}
                    type="button"
                    onClick={() => handleDownloadArtifact(artifact)}
                    className="btn-secondary"
                    style={{ fontSize: '0.75rem', padding: '0.4rem 0.75rem' }}
                  >
                    <Download size={12} />
                    {artifact.label}
                  </button>
                ))}

                {artifacts.length >= 2 && (
                  <>
                    <button
                      type="button"
                      onClick={handleCopyBundle}
                      className="btn-secondary"
                      aria-label="Copy all deployment configs as Markdown"
                      style={{ fontSize: '0.75rem', padding: '0.4rem 0.75rem' }}
                    >
                      {copied ? <Check size={12} /> : <Copy size={12} />}
                      {copied ? 'Copied bundle' : 'Copy Bundle'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadBundle}
                      className="btn-primary"
                      style={{ fontSize: '0.75rem', padding: '0.4rem 0.85rem' }}
                    >
                      <Download size={12} />
                      Download Bundle (.md)
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          <PipelineOutput data={result} />
        </div>
      )}
    </div>
  );
}
