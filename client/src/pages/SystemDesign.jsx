import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Check,
  Copy,
  Download,
  FileJson,
  FileText,
  Network,
  PenSquare,
} from 'lucide-react';
import apiClient from '../api/apiClient';
import { useToast } from '../context/ToastContext';
import { sanitizeFilename, downloadTextFile } from '../utils/download';
import { sanitizeSvgElement } from '../utils/svgSanitizer';
import { useClipboard } from '../utils/useClipboard';
import PageHeader from '../components/common/PageHeader';
import PromptInput from '../components/SystemDesign/PromptInput';
import DiagramOutput from '../components/SystemDesign/DiagramOutput';
import LoadingSpinner from '../components/common/LoadingSpinner';
import ErrorMessage from '../components/common/ErrorMessage';

function formatValue(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function escapeHtml(value) {
  return formatValue(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function humanizeKey(key) {
  return String(key)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function getSanitizedDiagramSvg(containerEl) {
  if (!containerEl) return '';
  const svgEl = containerEl.querySelector('.mermaid-container svg');
  if (!svgEl) return '';

  const sanitized = sanitizeSvgElement(svgEl.cloneNode(true));
  if (!sanitized) return '';

  if (!sanitized.getAttribute('xmlns')) {
    sanitized.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  }
  sanitized.style.maxWidth = '100%';
  sanitized.style.height = 'auto';
  sanitized.style.display = 'block';
  sanitized.style.margin = '0 auto';

  try {
    return new XMLSerializer().serializeToString(sanitized);
  } catch {
    return sanitized.outerHTML || '';
  }
}

function renderSafeValue(value) {
  if (value === null || value === undefined || value === '') return '';
  if (Array.isArray(value)) {
    const items = value
      .filter((item) => item !== null && item !== undefined && item !== '')
      .map((item) => {
        if (typeof item === 'object') {
          const entries = Object.entries(item)
            .filter(([, v]) => v !== null && v !== undefined && v !== '')
            .map(
              ([k, v]) =>
                `<div><span class="kv-key">${escapeHtml(humanizeKey(k))}:</span> ${escapeHtml(v)}</div>`
            )
            .join('');
          return entries ? `<li class="item-card">${entries}</li>` : '';
        }
        return `<li>${escapeHtml(item)}</li>`;
      })
      .filter(Boolean)
      .join('');
    return items ? `<ul>${items}</ul>` : '';
  }

  if (typeof value === 'object') {
    const rows = Object.entries(value)
      .filter(([, v]) =>
        v !== null && v !== undefined && (Array.isArray(v) ? v.length > 0 : v !== '')
      )
      .map(([k, v]) => {
        if (Array.isArray(v)) {
          const chips = v.map((entry) => `<span class="chip">${escapeHtml(entry)}</span>`).join('');
          return `<div class="stack-row"><div class="stack-label">${escapeHtml(
            humanizeKey(k)
          )}</div><div class="chip-wrap">${chips}</div></div>`;
        }
        return `<div class="kv-row"><span class="kv-key">${escapeHtml(
          humanizeKey(k)
        )}:</span> ${escapeHtml(v)}</div>`;
      })
      .join('');
    return rows;
  }

  return `<p class="prose">${escapeHtml(value)}</p>`;
}

function renderSection(title, contentHtml) {
  if (!contentHtml) return '';
  return `<section><h2>${escapeHtml(title)}</h2>${contentHtml}</section>`;
}

function buildReportHtml(data, promptText, diagramSvg) {
  const title = data.title || 'Architecture Design';
  const generatedAt = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const isDarkTheme = document.documentElement.dataset.theme === 'dark';
  const diagramBg = isDarkTheme ? '#262B33' : '#FFFFFF';

  const detectedStackHtml =
    Array.isArray(data.detectedStack) && data.detectedStack.length > 0
      ? `<div class="chip-wrap">${data.detectedStack
          .map((item) => `<span class="chip">${escapeHtml(item)}</span>`)
          .join('')}</div>`
      : '';

  const componentsHtml =
    Array.isArray(data.components) && data.components.length > 0
      ? `<div class="comp-grid">${data.components
          .map((comp) => {
            const extraEntries =
              comp && typeof comp === 'object'
                ? Object.entries(comp).filter(
                    ([k, v]) =>
                      !['name', 'type', 'description', 'technology'].includes(k) &&
                      v !== null &&
                      v !== undefined &&
                      v !== ''
                  )
                : [];
            return `<div class="comp-card">
              <div class="comp-head">
                <strong>${escapeHtml(comp?.name || (typeof comp === 'string' ? comp : 'Component'))}</strong>
                ${comp?.type ? `<span class="comp-type">${escapeHtml(comp.type)}</span>` : ''}
              </div>
              ${comp?.description ? `<p class="comp-desc">${escapeHtml(comp.description)}</p>` : ''}
              ${comp?.technology ? `<code class="comp-tech">${escapeHtml(comp.technology)}</code>` : ''}
              ${extraEntries
                .map(
                  ([k, v]) =>
                    `<div class="comp-meta"><span class="kv-key">${escapeHtml(
                      humanizeKey(k)
                    )}:</span> ${escapeHtml(v)}</div>`
                )
                .join('')}
            </div>`;
          })
          .join('')}</div>`
      : '';

  const mermaidDiagram =
    typeof data.mermaidDiagram === 'string' ? data.mermaidDiagram.trim() : '';

  const diagramHtml = diagramSvg
    ? `<div class="diagram-svg-frame" style="background:${diagramBg}">${diagramSvg}</div>`
    : mermaidDiagram
      ? `<pre><code>${escapeHtml(mermaidDiagram)}</code></pre>`
      : '';

  const sections = [
    renderSection('Prompt', promptText ? `<p class="prose">${escapeHtml(promptText)}</p>` : ''),
    renderSection('Detected Stack', detectedStackHtml),
    renderSection('Components', componentsHtml),
    renderSection('Tech Stack', renderSafeValue(data.techStack)),
    renderSection('Data Flow', renderSafeValue(data.dataFlow)),
    renderSection('Scalability', renderSafeValue(data.scalabilityNotes ?? data.scalability)),
    renderSection('Security', renderSafeValue(data.security ?? data.securityNotes)),
    renderSection('APIs', renderSafeValue(data.apis ?? data.apiEndpoints)),
    renderSection('Databases', renderSafeValue(data.databases ?? data.dataModels)),
    renderSection('Trade-offs', renderSafeValue(data.tradeOffs ?? data.tradeoffs)),
    renderSection('Improvements', renderSafeValue(data.improvements)),
    renderSection('Architecture Deep Dive', renderSafeValue(data.detailedExplanation)),
    renderSection('Architecture Diagram', diagramHtml),
  ]
    .filter(Boolean)
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline';" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} — Architecture Specification</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 2rem 1.5rem 3rem;
      background: #FFFFFF;
      color: #111317;
      font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
      line-height: 1.55;
    }
    .report {
      max-width: 900px;
      margin: 0 auto;
    }
    .print-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 1rem;
      padding: 0.75rem 1rem;
      margin-bottom: 1.75rem;
      background: #F8F9FA;
      border: 1px solid #E1E4E8;
      border-radius: 10px;
    }
    .print-note {
      font-size: 0.8125rem;
      color: #5A616B;
    }
    .print-btn {
      appearance: none;
      background: #0057B8;
      color: #FFFFFF;
      border: 1px solid #004494;
      border-radius: 7px;
      padding: 0.45rem 0.9rem;
      font-size: 0.8125rem;
      font-weight: 600;
      font-family: inherit;
      cursor: pointer;
    }
    .report-header {
      border-bottom: 2px solid #111317;
      padding-bottom: 1rem;
      margin-bottom: 1.5rem;
    }
    .eyebrow {
      font-size: 0.6875rem;
      font-weight: 700;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: #0057B8;
      margin-bottom: 0.35rem;
    }
    h1 {
      margin: 0 0 0.5rem;
      font-family: 'Inter', system-ui, -apple-system, sans-serif;
      font-size: 1.85rem;
      line-height: 1.2;
      color: #111317;
    }
    .overview {
      margin: 0;
      font-size: 0.95rem;
      color: #3A3F47;
    }
    .meta {
      margin-top: 0.65rem;
      font-size: 0.75rem;
      color: #5A616B;
    }
    section {
      margin: 1.25rem 0;
      padding: 1.125rem 1.25rem;
      background: #FFFFFF;
      border: 1px solid #E1E4E8;
      border-radius: 10px;
      break-inside: avoid;
    }
    h2 {
      margin: 0 0 0.85rem;
      font-size: 0.72rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: #0057B8;
    }
    .prose {
      margin: 0;
      font-size: 0.875rem;
      color: #3A3F47;
      white-space: pre-wrap;
    }
    .comp-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
      gap: 0.75rem;
    }
    .comp-card {
      padding: 0.85rem;
      background: #F8F9FA;
      border: 1px solid #E1E4E8;
      border-radius: 8px;
      break-inside: avoid;
    }
    .comp-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 0.5rem;
      flex-wrap: wrap;
      margin-bottom: 0.3rem;
    }
    .comp-head strong {
      font-size: 0.9rem;
      color: #111317;
    }
    .comp-type {
      font-size: 0.65rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #0057B8;
    }
    .comp-desc {
      margin: 0;
      font-size: 0.8rem;
      color: #3A3F47;
    }
    .comp-tech {
      display: inline-block;
      margin-top: 0.5rem;
      padding: 0.1rem 0.45rem;
      font-size: 0.72rem;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      background: #FFFFFF;
      border: 1px solid #E1E4E8;
      border-radius: 5px;
      color: #111317;
    }
    .comp-meta, .kv-row {
      margin-top: 0.35rem;
      font-size: 0.8rem;
      color: #3A3F47;
    }
    .kv-key {
      font-weight: 600;
      color: #111317;
    }
    .stack-row {
      margin-bottom: 0.75rem;
    }
    .stack-row:last-child {
      margin-bottom: 0;
    }
    .stack-label {
      font-size: 0.7rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #5A616B;
      margin-bottom: 0.35rem;
    }
    .chip-wrap {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
    }
    .chip {
      display: inline-block;
      padding: 0.18rem 0.55rem;
      font-size: 0.75rem;
      font-weight: 500;
      background: #F8F9FA;
      border: 1px solid #E1E4E8;
      border-radius: 99px;
      color: #111317;
    }
    ul {
      margin: 0;
      padding-left: 1.25rem;
    }
    li {
      margin-bottom: 0.4rem;
      font-size: 0.85rem;
      color: #3A3F47;
    }
    li:last-child {
      margin-bottom: 0;
    }
    .item-card {
      list-style: none;
      margin-left: -1.25rem;
      padding: 0.65rem 0.8rem;
      background: #F8F9FA;
      border: 1px solid #E1E4E8;
      border-radius: 8px;
      break-inside: avoid;
    }
    pre {
      margin: 0;
      padding: 0.9rem 1rem;
      background: #F1F3F5;
      border: 1px solid #E1E4E8;
      border-radius: 8px;
      overflow-x: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 0.75rem;
      line-height: 1.5;
      color: #111317;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .diagram-svg-frame {
      padding: 1rem;
      border: 1px solid #E1E4E8;
      border-radius: 8px;
      overflow-x: auto;
      break-inside: avoid;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .diagram-svg-frame svg {
      max-width: 100%;
      height: auto;
    }
    @page {
      margin: 16mm;
    }
    @media print {
      body {
        padding: 0;
      }
      .print-toolbar {
        display: none !important;
      }
      section {
        border-color: #E1E4E8;
      }
    }
  </style>
</head>
<body>
  <div class="report">
    <div class="print-toolbar">
      <span class="print-note">Ready to print or save as PDF. Close this tab when finished.</span>
      <button id="print-report-btn" type="button" class="print-btn">Print / Save as PDF</button>
    </div>
    <header class="report-header">
      <div class="eyebrow">Architecture Specification</div>
      <h1>${escapeHtml(title)}</h1>
      ${data.overview ? `<p class="overview">${escapeHtml(data.overview)}</p>` : ''}
      <div class="meta">Generated ${escapeHtml(generatedAt)}</div>
    </header>
    ${sections}
  </div>
</body>
</html>`;
}

function formatMarkdownValue(value) {
  if (value === null || value === undefined || value === '') return '';
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== null && item !== undefined && item !== '')
      .map((item) =>
        typeof item === 'object' ? `- ${JSON.stringify(item)}` : `- ${String(item)}`
      )
      .join('\n');
  }
  if (typeof value === 'object') {
    return Object.entries(value)
      .filter(([, v]) =>
        v !== null && v !== undefined && (Array.isArray(v) ? v.length > 0 : v !== '')
      )
      .map(([k, v]) => {
        if (Array.isArray(v)) {
          return `### ${humanizeKey(k)}\n${v.map((entry) => `- ${formatValue(entry)}`).join('\n')}`;
        }
        return `- **${humanizeKey(k)}:** ${formatValue(v)}`;
      })
      .join('\n\n');
  }
  return String(value);
}

function buildMarkdown(data, promptText) {
  const parts = [`# ${data.title || 'Architecture Design'}`];

  if (data.overview) parts.push('', data.overview);
  if (promptText) parts.push('', '## Prompt', '', promptText);

  if (Array.isArray(data.detectedStack) && data.detectedStack.length > 0) {
    parts.push('', '## Detected Stack', '', data.detectedStack.map((item) => `- ${item}`).join('\n'));
  }

  if (Array.isArray(data.components) && data.components.length > 0) {
    const compLines = data.components.map((comp) => {
      if (typeof comp !== 'object' || !comp) return `- ${formatValue(comp)}`;
      const heading = comp.type ? `### ${comp.name || 'Component'} (${comp.type})` : `### ${comp.name || 'Component'}`;
      const details = [];
      if (comp.description) details.push(comp.description);
      if (comp.technology) details.push(`**Technology:** \`${comp.technology}\``);
      return [heading, ...details].join('\n\n');
    });
    parts.push('', '## Components', '', compLines.join('\n\n'));
  }

  const optionalSections = [
    ['Tech Stack', data.techStack],
    ['Data Flow', data.dataFlow],
    ['Scalability', data.scalabilityNotes ?? data.scalability],
    ['Security', data.security ?? data.securityNotes],
    ['APIs', data.apis ?? data.apiEndpoints],
    ['Databases', data.databases ?? data.dataModels],
    ['Trade-offs', data.tradeOffs ?? data.tradeoffs],
    ['Improvements', data.improvements],
    ['Architecture Deep Dive', data.detailedExplanation],
  ];

  for (const [heading, value] of optionalSections) {
    const formatted = formatMarkdownValue(value);
    if (formatted) {
      parts.push('', `## ${heading}`, '', formatted);
    }
  }

  const mermaidDiagram =
    typeof data.mermaidDiagram === 'string' ? data.mermaidDiagram.trim() : '';
  if (mermaidDiagram) {
    parts.push('', '## Architecture Diagram', '', '```mermaid', mermaidDiagram, '```');
  }

  return `${parts.join('\n')}\n`;
}

function getExportStem(title) {
  return sanitizeFilename(title, 'architecture').replace(/\.(json|md|pdf)$/i, '') || 'architecture';
}

export default function SystemDesign() {
  const [prompt, setPrompt] = useState('');
  const [generatedPrompt, setGeneratedPrompt] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const navigate = useNavigate();
  const toast = useToast();
  const { copied, copy } = useClipboard(2000);

  const abortControllerRef = useRef(null);
  const mountedRef = useRef(true);
  const outputRef = useRef(null);
  const printTimerRef = useRef(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortControllerRef.current?.abort();
      if (printTimerRef.current !== null) {
        window.clearTimeout(printTimerRef.current);
        printTimerRef.current = null;
      }
    };
  }, []);

  const mermaidDiagram =
    typeof result?.mermaidDiagram === 'string' ? result.mermaidDiagram.trim() : '';
  const hasDiagram = Boolean(mermaidDiagram);

  const handleGenerate = async () => {
    const trimmedPrompt = prompt.trim();
    if (!trimmedPrompt) return;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    setError('');

    try {
      const { data } = await apiClient.post(
        '/system-design/generate',
        { prompt: trimmedPrompt },
        { signal: controller.signal, cache: false }
      );
      if (!mountedRef.current || controller.signal.aborted) return;

      const payload = data?.data;
      if (!payload || typeof payload !== 'object') {
        throw new Error('Received an unexpected response from the server.');
      }

      setResult(payload);
      setGeneratedPrompt(trimmedPrompt);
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
      setError(err?.message || 'Failed to generate system architecture. Please try again.');
    } finally {
      if (mountedRef.current && abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setLoading(false);
      }
    }
  };

  const handleExportPDF = () => {
    if (!result) return;
    if (printTimerRef.current !== null) {
      window.clearTimeout(printTimerRef.current);
      printTimerRef.current = null;
    }

    const win = window.open('', '_blank');
    if (!win) {
      toast.error('Pop-up blocked. Please allow pop-ups to export a PDF report.');
      return;
    }
    try {
      win.opener = null;
    } catch {
      // Ignore environments where opener is read-only.
    }

    try {
      const diagramSvg = getSanitizedDiagramSvg(outputRef.current);
      const html = buildReportHtml(result, generatedPrompt || prompt.trim(), diagramSvg);
      win.document.open();
      win.document.write(html);
      win.document.close();
    } catch {
      try {
        win.close();
      } catch {
        // Ignore close errors.
      }
      toast.error('Could not generate PDF report. Try exporting Markdown or JSON instead.');
      return;
    }

    let timerId = null;
    const cancelScheduledPrint = () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
        if (printTimerRef.current === timerId) {
          printTimerRef.current = null;
        }
        timerId = null;
      }
    };

    try {
      const printBtn = win.document.getElementById('print-report-btn');
      if (printBtn) {
        printBtn.addEventListener('click', () => {
          cancelScheduledPrint();
          try {
            win.focus();
            win.print();
          } catch {
            // Keep the report tab open so the user can print manually.
          }
        });
      }

      win.addEventListener('beforeunload', cancelScheduledPrint);
      win.addEventListener('pagehide', cancelScheduledPrint);

      timerId = window.setTimeout(() => {
        if (printTimerRef.current === timerId) {
          printTimerRef.current = null;
        }
        timerId = null;
        try {
          if (!win.closed) {
            win.focus();
            win.print();
          }
        } catch {
          // Keep the report tab open so the user can print manually.
        }
      }, 350);
      printTimerRef.current = timerId;
    } catch {
      cancelScheduledPrint();
      toast.error('Report opened, but automatic print failed. Use your browser Print command.');
    }
  };

  const handleExportJSON = () => {
    if (!result) return;
    try {
      const filename = `${getExportStem(result.title)}.json`;
      downloadTextFile(
        JSON.stringify(result, null, 2),
        filename,
        'application/json;charset=utf-8'
      );
      toast.success(`Exported ${filename}`);
    } catch (err) {
      toast.error(err?.message || 'Failed to export JSON file. Please try again.');
    }
  };

  const handleExportMarkdown = () => {
    if (!result) return;
    try {
      const filename = `${getExportStem(result.title)}.md`;
      const markdown = buildMarkdown(result, generatedPrompt || prompt.trim());
      downloadTextFile(markdown, filename, 'text/markdown;charset=utf-8');
      toast.success(`Exported ${filename}`);
    } catch (err) {
      toast.error(err?.message || 'Failed to export Markdown file. Please try again.');
    }
  };

  const handleCopyMermaid = async () => {
    if (!hasDiagram) return;
    const ok = await copy(mermaidDiagram);
    if (ok === false) {
      toast.error('Could not copy Mermaid source to clipboard.');
    } else {
      toast.success('Mermaid source copied to clipboard.');
    }
  };

  const handleOpenEditor = () => {
    if (!hasDiagram) return;
    navigate('/diagram-editor', {
      state: {
        code: mermaidDiagram,
        title: result.title || 'Architecture Diagram',
      },
    });
  };

  const headerActions = result ? (
    <div
      role="group"
      aria-label="Architecture export and editor actions"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '0.5rem',
      }}
    >
      <button
        type="button"
        onClick={handleExportPDF}
        className="btn-secondary"
      >
        <Download size={14} aria-hidden="true" />
        Export PDF
      </button>
      <button
        type="button"
        onClick={handleExportJSON}
        className="btn-secondary"
      >
        <FileJson size={14} aria-hidden="true" />
        Export JSON
      </button>
      <button
        type="button"
        onClick={handleExportMarkdown}
        className="btn-secondary"
      >
        <FileText size={14} aria-hidden="true" />
        Export MD
      </button>
      <button
        type="button"
        onClick={handleCopyMermaid}
        disabled={!hasDiagram}
        className="btn-ghost"
        title={hasDiagram ? 'Copy Mermaid diagram source' : 'No Mermaid diagram available'}
      >
        {copied ? (
          <Check size={14} aria-hidden="true" />
        ) : (
          <Copy size={14} aria-hidden="true" />
        )}
        {copied ? 'Copied' : 'Copy Mermaid'}
      </button>
      <button
        type="button"
        onClick={handleOpenEditor}
        disabled={!hasDiagram}
        className="btn-primary"
        title={hasDiagram ? 'Open diagram in editor' : 'No Mermaid diagram available to edit'}
      >
        <PenSquare size={14} aria-hidden="true" />
        Open in Editor
      </button>
    </div>
  ) : null;

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto' }}>
      <PageHeader
        eyebrow="ARCHITECTURE"
        icon={Network}
        iconTone="accent"
        title="System Design"
        subtitle="Specify functional goals and scale constraints to draft a structured architecture document with component responsibilities, stack layers, and an editable Mermaid diagram."
        actions={headerActions}
      />

      <PromptInput
        value={prompt}
        onChange={setPrompt}
        onSubmit={handleGenerate}
        loading={loading}
      />

      {error && (
        <ErrorMessage
          message={error}
          onRetry={prompt.trim() ? handleGenerate : undefined}
          onDismiss={() => setError('')}
        />
      )}

      {loading && !result && (
        <section
          className="section"
          aria-live="polite"
          aria-busy="true"
          style={{ marginTop: '1.25rem' }}
        >
          <LoadingSpinner
            message="Drafting system architecture..."
            detail="Mapping component boundaries, stack recommendations, scalability notes, and the Mermaid diagram."
          />
        </section>
      )}

      {loading && result && (
        <div
          className="card"
          style={{
            marginTop: '1.25rem',
            padding: '0.875rem 1.25rem',
            background: 'var(--accent-soft)',
            borderColor: 'var(--accent-border)',
          }}
        >
          <LoadingSpinner
            compact
            message="Regenerating system architecture..."
            detail="Your previous specification stays visible below until the updated draft finishes."
          />
        </div>
      )}

      {result && (
        <div
          ref={outputRef}
          aria-busy={loading}
          style={{
            opacity: loading ? 0.65 : 1,
            transition: 'opacity 0.2s ease',
          }}
        >
          <DiagramOutput data={result} showEditorLink={false} />
        </div>
      )}

      {!loading && !result && !error && (
        <section
          className="card"
          aria-label="System design output preview"
          style={{
            marginTop: '1.25rem',
            padding: '2rem 1.5rem',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
          }}
        >
          <div style={{ maxWidth: 680 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.625rem' }}>
              <span
                className="badge"
                style={{
                  background: 'var(--bg-muted)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-3)',
                  fontFamily: 'var(--font-mono)',
                  textTransform: 'uppercase',
                }}
              >
                Spec Sheet
              </span>
              <span style={{ fontSize: '0.8125rem', color: 'var(--text-3)' }}>
                No architecture drafted yet
              </span>
            </div>
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.25rem',
                fontWeight: 600,
                color: 'var(--text-1)',
                marginBottom: '0.5rem',
              }}
            >
              Describe a system above to generate a blueprint
            </h2>
            <p
              style={{
                fontSize: '0.875rem',
                color: 'var(--text-2)',
                lineHeight: 1.65,
                marginBottom: '1.25rem',
              }}
            >
              Include key workflows, expected traffic, or storage constraints for a more concrete specification. Each draft includes:
            </p>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: '0.75rem',
              }}
            >
              {[
                { label: 'Components', detail: 'Services, gateways, caches, and databases with roles' },
                { label: 'Tech Stack', detail: 'Layered recommendations across client, API, and infra' },
                { label: 'Scalability', detail: 'Bottlenecks, partitioning, and resilience notes' },
                { label: 'Diagram', detail: 'Mermaid graph ready to export or edit interactively' },
              ].map((item) => (
                <div
                  key={item.label}
                  style={{
                    padding: '0.875rem',
                    background: 'var(--bg-muted)',
                    border: '1px solid var(--border-sub)',
                    borderRadius: 'var(--radius-sm)',
                  }}
                >
                  <div
                    style={{
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      color: 'var(--text-1)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                      marginBottom: '0.25rem',
                    }}
                  >
                    {item.label}
                  </div>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-3)', lineHeight: 1.5, margin: 0 }}>
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
