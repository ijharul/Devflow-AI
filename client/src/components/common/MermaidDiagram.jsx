import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Download,
  ExternalLink,
  FileImage,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { downloadBlob, downloadTextFile, sanitizeFilename } from '../../utils/download';
import { renderSafeMermaid, sanitizeMermaidSource } from '../../utils/mermaidConfig';
import CodeBlock from './CodeBlock';
import CopyButton from './CopyButton';

const FORBIDDEN_TAGS = new Set([
  'script',
  'iframe',
  'object',
  'embed',
  'link',
  'meta',
  'base',
  'form',
]);

const URL_ATTRS = new Set(['href', 'xlink:href', 'src', 'action', 'formaction', 'data']);

function stripControlAndWhitespace(raw) {
  const str = String(raw || '');
  let out = '';
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code > 32 && code !== 127) {
      out += str[i];
    }
  }
  return out.toLowerCase();
}

function isUnsafeSvgUrl(value) {
  const normalized = stripControlAndWhitespace(value);
  if (!normalized || normalized.startsWith('#')) return false;
  if (normalized.startsWith('http://') || normalized.startsWith('https://')) return false;
  if (/^data:image\/(png|jpe?g|webp|gif);/.test(normalized)) return false;
  return true;
}

function sanitizeSvgToNode(rawSvg) {
  const parser = new DOMParser();
  let doc = parser.parseFromString(rawSvg, 'image/svg+xml');
  let svgEl = doc.querySelector('svg');

  if (!svgEl || doc.querySelector('parsererror')) {
    doc = parser.parseFromString(rawSvg, 'text/html');
    svgEl = doc.querySelector('svg');
  }

  if (!svgEl || svgEl.localName.toLowerCase() !== 'svg') {
    throw new Error('Rendered diagram did not produce a valid SVG element.');
  }

  const allNodes = Array.from(svgEl.querySelectorAll('*'));
  for (const el of allNodes) {
    const tagName = (el.localName || el.tagName || '').toLowerCase();
    if (FORBIDDEN_TAGS.has(tagName)) {
      el.remove();
      continue;
    }

    const attrs = Array.from(el.attributes);
    for (const attr of attrs) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
      } else if (URL_ATTRS.has(name) && isUnsafeSvgUrl(attr.value)) {
        el.removeAttribute(attr.name);
      } else if (
        name === 'style' &&
        /(expression\s*\(|javascript:|vbscript:|url\s*\(\s*['"]?\s*javascript:)/i.test(attr.value)
      ) {
        el.removeAttribute(attr.name);
      }
    }
  }

  // Strip event handlers on root <svg> too
  for (const attr of Array.from(svgEl.attributes)) {
    const name = attr.name.toLowerCase();
    if (name.startsWith('on') || (URL_ATTRS.has(name) && isUnsafeSvgUrl(attr.value))) {
      svgEl.removeAttribute(attr.name);
    }
  }

  if (!svgEl.getAttribute('xmlns')) {
    svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  }

  return document.importNode(svgEl, true);
}

function getSvgDimensions(svgNode, fallback = { width: 1200, height: 800 }) {
  if (!svgNode) return fallback;

  const viewBox = svgNode.getAttribute('viewBox');
  if (viewBox) {
    const parts = viewBox.trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
      return { width: parts[2], height: parts[3] };
    }
  }

  try {
    const bbox = svgNode.getBBox();
    if (bbox && bbox.width > 0 && bbox.height > 0) {
      return { width: Math.ceil(bbox.width + 24), height: Math.ceil(bbox.height + 24) };
    }
  } catch {
    // getBBox can throw if node is hidden/detached
  }

  const w = parseFloat(svgNode.getAttribute('width'));
  const h = parseFloat(svgNode.getAttribute('height'));
  if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
    return { width: w, height: h };
  }

  return fallback;
}

export default function MermaidDiagram({
  source,
  title = 'diagram',
  height,
  showEditorLink = true,
  compact = false,
}) {
  const { theme, isDark } = useTheme();
  const navigate = useNavigate();
  const reactId = useId();
  const baseId = useMemo(() => `mermaid-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`, [reactId]);
  const renderSeqRef = useRef(0);
  const svgContainerRef = useRef(null);
  const sanitizedSvgRef = useRef('');

  const [status, setStatus] = useState('idle'); // 'empty' | 'loading' | 'ready' | 'error'
  const [renderError, setRenderError] = useState('');
  const [exportError, setExportError] = useState('');
  const [zoom, setZoom] = useState(1);

  const safeSource = useMemo(() => {
    const raw = typeof source === 'string' ? source : source == null ? '' : String(source);
    try {
      const cleaned = sanitizeMermaidSource ? sanitizeMermaidSource(raw) : raw;
      return typeof cleaned === 'string' ? cleaned.trim() : raw.trim();
    } catch {
      return raw.trim();
    }
  }, [source]);

  useEffect(() => {
    const container = svgContainerRef.current;
    if (!safeSource) {
      sanitizedSvgRef.current = '';
      if (container) container.replaceChildren();
      return;
    }

    let cancelled = false;
    const renderId = `${baseId}-${(renderSeqRef.current += 1)}`;

    const render = async () => {
      setStatus('loading');
      setRenderError('');
      setExportError('');

      try {
        const result = await renderSafeMermaid(renderId, safeSource, theme);
        if (cancelled) return;

        const rawSvg = typeof result === 'string' ? result : result?.svg || '';
        if (!rawSvg) {
          throw new Error('Diagram renderer returned empty SVG output.');
        }

        const cleanNode = sanitizeSvgToNode(rawSvg);
        const serialized = new XMLSerializer().serializeToString(cleanNode);
        sanitizedSvgRef.current = serialized;

        // Apply responsive sizing only on the live display node (export keeps intrinsic dimensions)
        cleanNode.style.width = '100%';
        cleanNode.style.height = 'auto';
        cleanNode.style.maxWidth = 'none';
        cleanNode.style.display = 'block';

        if (svgContainerRef.current) {
          svgContainerRef.current.replaceChildren(cleanNode);
        }
        setStatus('ready');
      } catch (err) {
        if (cancelled) return;
        sanitizedSvgRef.current = '';
        if (svgContainerRef.current) {
          svgContainerRef.current.replaceChildren();
        }
        setRenderError(err?.message || 'Unable to render Mermaid diagram.');
        setStatus('error');
      }
    };

    render();

    return () => {
      cancelled = true;
    };
  }, [safeSource, theme, baseId]);

  const effectiveStatus = safeSource ? status : 'empty';
  const normalizedHeight = typeof height === 'number' ? `${height}px` : height || undefined;
  const safeBaseName = sanitizeFilename(title || 'diagram') || 'diagram';

  const handleZoomOut = () => setZoom((prev) => Math.max(0.25, Math.round((prev - 0.25) * 100) / 100));
  const handleZoomIn = () => setZoom((prev) => Math.min(3, Math.round((prev + 0.25) * 100) / 100));
  const handleZoomReset = () => setZoom(1);

  const handleDownloadSvg = () => {
    if (!sanitizedSvgRef.current) return;
    setExportError('');
    downloadTextFile(sanitizedSvgRef.current, `${safeBaseName}.svg`, 'image/svg+xml;charset=utf-8');
  };

  const handleDownloadPng = () => {
    if (!sanitizedSvgRef.current) return;
    setExportError('');

    let url = '';
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(sanitizedSvgRef.current, 'image/svg+xml');
      const exportSvg = doc.querySelector('svg');
      const liveSvg = svgContainerRef.current?.querySelector('svg');
      const { width, height: svgHeight } = getSvgDimensions(liveSvg || exportSvg);

      const scale = Math.min(2, 4096 / Math.max(width, svgHeight, 1));
      const canvasW = Math.max(1, Math.round(width * scale));
      const canvasH = Math.max(1, Math.round(svgHeight * scale));

      let svgPayload = sanitizedSvgRef.current;
      if (exportSvg) {
        exportSvg.setAttribute('width', String(width));
        exportSvg.setAttribute('height', String(svgHeight));
        if (!exportSvg.getAttribute('xmlns')) {
          exportSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        }
        svgPayload = new XMLSerializer().serializeToString(exportSvg);
      }

      const svgBlob = new Blob([svgPayload], { type: 'image/svg+xml;charset=utf-8' });
      url = URL.createObjectURL(svgBlob);
      const revokeLater = () => {
        if (url) {
          const toRevoke = url;
          url = '';
          window.setTimeout(() => URL.revokeObjectURL(toRevoke), 1000);
        }
      };

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = canvasW;
          canvas.height = canvasH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            throw new Error('Canvas 2D context is unavailable.');
          }
          ctx.fillStyle = isDark ? '#141210' : '#ffffff';
          ctx.fillRect(0, 0, canvasW, canvasH);
          ctx.drawImage(img, 0, 0, canvasW, canvasH);

          canvas.toBlob((blob) => {
            revokeLater();
            if (blob) {
              downloadBlob(blob, `${safeBaseName}.png`);
            } else {
              setExportError('PNG export failed in this browser. Try downloading SVG instead.');
            }
          }, 'image/png');
        } catch {
          revokeLater();
          setExportError('PNG export is blocked by browser canvas restrictions. Download SVG instead.');
        }
      };
      img.onerror = () => {
        revokeLater();
        setExportError('Could not rasterize diagram to PNG. Download SVG instead.');
      };
      img.src = url;
    } catch {
      if (url) {
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setExportError('Could not prepare PNG export. Download SVG instead.');
    }
  };

  const handleOpenEditor = () => {
    navigate('/diagram-editor', { state: { code: safeSource, title } });
  };

  if (effectiveStatus === 'empty') {
    return (
      <div className="card empty-state" style={{ padding: compact ? '1.5rem' : '2.25rem' }}>
        <p style={{ fontSize: '0.875rem', color: 'var(--text-3)' }}>No diagram source provided yet.</p>
      </div>
    );
  }

  const toolBtnStyle = {
    padding: compact ? '0.25rem 0.4rem' : '0.3rem 0.55rem',
    fontSize: '0.72rem',
    minHeight: 28,
  };

  return (
    <div
      className="card"
      style={{
        overflow: 'hidden',
        width: '100%',
      }}
    >
      {/* Toolbar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          flexWrap: 'wrap',
          padding: compact ? '0.45rem 0.65rem' : '0.6rem 0.875rem',
          background: 'var(--bg-muted)',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', minWidth: 0 }}>
          {!compact ? (
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.72rem',
                fontWeight: 600,
                color: 'var(--text-2)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                marginRight: '0.35rem',
              }}
            >
              {title}
            </span>
          ) : null}

          <button
            type="button"
            className="btn-ghost"
            onClick={handleZoomOut}
            disabled={zoom <= 0.25}
            aria-label="Zoom out"
            title="Zoom out"
            style={toolBtnStyle}
          >
            <ZoomOut size={13} aria-hidden="true" />
          </button>

          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.7rem',
              color: 'var(--text-2)',
              minWidth: '3.2ch',
              textAlign: 'center',
            }}
          >
            {Math.round(zoom * 100)}%
          </span>

          <button
            type="button"
            className="btn-ghost"
            onClick={handleZoomIn}
            disabled={zoom >= 3}
            aria-label="Zoom in"
            title="Zoom in"
            style={toolBtnStyle}
          >
            <ZoomIn size={13} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="btn-ghost"
            onClick={handleZoomReset}
            disabled={zoom === 1}
            aria-label="Reset zoom"
            title="Reset zoom"
            style={toolBtnStyle}
          >
            <RotateCcw size={13} aria-hidden="true" />
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
          <CopyButton
            text={safeSource}
            label={compact ? '' : 'Copy Source'}
            copiedLabel={compact ? '' : 'Copied'}
            className="btn-ghost"
            size={13}
            ariaLabel="Copy Mermaid source"
            style={toolBtnStyle}
          />

          {!compact ? (
            <>
              <button
                type="button"
                className="btn-ghost"
                onClick={handleDownloadSvg}
                disabled={effectiveStatus !== 'ready'}
                aria-label="Download SVG"
                title="Download SVG"
                style={toolBtnStyle}
              >
                <Download size={13} aria-hidden="true" />
                <span>SVG</span>
              </button>

              <button
                type="button"
                className="btn-ghost"
                onClick={handleDownloadPng}
                disabled={effectiveStatus !== 'ready'}
                aria-label="Download PNG"
                title="Download PNG"
                style={toolBtnStyle}
              >
                <FileImage size={13} aria-hidden="true" />
                <span>PNG</span>
              </button>
            </>
          ) : null}

          {showEditorLink ? (
            <button
              type="button"
              className="btn-secondary"
              onClick={handleOpenEditor}
              style={{
                ...toolBtnStyle,
                padding: compact ? '0.25rem 0.5rem' : '0.3rem 0.65rem',
              }}
            >
              <ExternalLink size={12} aria-hidden="true" />
              <span>{compact ? 'Edit' : 'Open in Editor'}</span>
            </button>
          ) : null}
        </div>
      </div>

      {exportError ? (
        <div
          className="alert alert-error"
          role="alert"
          style={{ margin: '0.75rem 0.875rem 0', fontSize: '0.8rem' }}
        >
          <AlertCircle size={14} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{exportError}</span>
        </div>
      ) : null}

      {/* Viewport — keeps SVG container mounted across loading/error transitions */}
      <div
        style={{
          padding: compact ? '0.75rem' : '1.25rem',
          background: 'var(--bg-surface)',
          height: normalizedHeight,
          minHeight: normalizedHeight ? undefined : compact ? 180 : 240,
          overflow: 'auto',
          display: 'flex',
          flexDirection: 'column',
          alignItems: effectiveStatus === 'error' ? 'stretch' : 'center',
          justifyContent: effectiveStatus === 'loading' ? 'center' : 'flex-start',
        }}
      >
        {effectiveStatus === 'loading' ? (
          <div
            role="status"
            aria-live="polite"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.625rem',
              color: 'var(--text-3)',
              fontSize: '0.8125rem',
              padding: '2rem 0',
            }}
          >
            <span className="spinner spinner-sm" aria-hidden="true" />
            <span>Rendering diagram…</span>
          </div>
        ) : null}

        {effectiveStatus === 'error' ? (
          <div style={{ width: '100%' }}>
            <div className="alert alert-error" role="alert" style={{ marginBottom: '0.75rem' }}>
              <AlertCircle size={15} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{renderError || 'Unable to render Mermaid diagram.'}</span>
            </div>
            <CodeBlock
              code={safeSource}
              language="mermaid"
              title={title}
              showDownload
            />
          </div>
        ) : null}

        <div
          ref={svgContainerRef}
          className="mermaid-container"
          style={{
            display: effectiveStatus === 'ready' ? 'block' : 'none',
            width: `${Math.round(zoom * 100)}%`,
            maxWidth: zoom <= 1 ? '100%' : 'none',
            flexShrink: 0,
            margin: '0 auto',
          }}
        />
      </div>
    </div>
  );
}
