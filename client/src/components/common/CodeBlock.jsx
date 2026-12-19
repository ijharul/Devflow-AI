import { useState } from 'react';
import { ChevronDown, ChevronRight, Download } from 'lucide-react';
import { downloadTextFile, sanitizeFilename } from '../../utils/download';
import CopyButton from './CopyButton';

const LANGUAGE_EXTENSIONS = {
  js: '.js',
  javascript: '.js',
  jsx: '.jsx',
  ts: '.ts',
  typescript: '.ts',
  tsx: '.tsx',
  py: '.py',
  python: '.py',
  yml: '.yml',
  yaml: '.yml',
  json: '.json',
  sh: '.sh',
  bash: '.sh',
  shell: '.sh',
  zsh: '.sh',
  sql: '.sql',
  md: '.md',
  markdown: '.md',
  html: '.html',
  xml: '.xml',
  svg: '.svg',
  css: '.css',
  scss: '.scss',
  go: '.go',
  rust: '.rs',
  rs: '.rs',
  java: '.java',
  kt: '.kt',
  kotlin: '.kt',
  rb: '.rb',
  ruby: '.rb',
  php: '.php',
  c: '.c',
  cpp: '.cpp',
  'c++': '.cpp',
  cs: '.cs',
  'c#': '.cs',
  'objective-c': '.m',
  toml: '.toml',
  ini: '.ini',
  env: '.env',
  tf: '.tf',
  hcl: '.hcl',
  terraform: '.tf',
  nginx: '.conf',
  conf: '.conf',
  mermaid: '.mmd',
  mmd: '.mmd',
  dockerfile: '',
  docker: '',
  text: '.txt',
  txt: '.txt',
};

const EQUIVALENT_EXTENSIONS = {
  '.js': ['.js', '.mjs', '.cjs'],
  '.jsx': ['.jsx'],
  '.ts': ['.ts', '.mts', '.cts'],
  '.tsx': ['.tsx'],
  '.py': ['.py'],
  '.yml': ['.yml', '.yaml'],
  '.json': ['.json'],
  '.sh': ['.sh', '.bash', '.zsh'],
  '.sql': ['.sql'],
  '.md': ['.md', '.markdown'],
  '.html': ['.html', '.htm'],
  '.xml': ['.xml'],
  '.svg': ['.svg'],
  '.css': ['.css'],
  '.scss': ['.scss'],
  '.go': ['.go'],
  '.rs': ['.rs'],
  '.java': ['.java'],
  '.kt': ['.kt', '.kts'],
  '.rb': ['.rb'],
  '.php': ['.php'],
  '.c': ['.c', '.h'],
  '.cpp': ['.cpp', '.cc', '.cxx', '.hpp', '.hh', '.hxx', '.c', '.h'],
  '.cs': ['.cs'],
  '.m': ['.m', '.mm'],
  '.toml': ['.toml'],
  '.ini': ['.ini'],
  '.env': ['.env'],
  '.tf': ['.tf', '.tfvars'],
  '.hcl': ['.hcl', '.tf', '.tfvars'],
  '.conf': ['.conf'],
  '.mmd': ['.mmd', '.mermaid'],
  '.txt': ['.txt'],
};

const ALL_KNOWN_EXTENSIONS = Object.values(EQUIVALENT_EXTENSIONS).flat();

const TOOLBAR_BUTTON_STYLE = {
  borderRadius: 'var(--radius-xs)',
  fontFamily: 'var(--font-mono)',
  fontSize: '0.7rem',
  fontWeight: 500,
  padding: '0.25rem 0.55rem',
  lineHeight: 1.4,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '0.35rem',
  whiteSpace: 'nowrap',
};

export default function CodeBlock({
  code,
  language = 'text',
  title,
  filename,
  collapsible = false,
  defaultOpen = true,
  showDownload = false,
  maxHeight,
}) {
  const [open, setOpen] = useState(defaultOpen);

  const safeCode = typeof code === 'string' ? code : code == null ? '' : String(code);
  const langKey = typeof language === 'string' ? language.trim().toLowerCase() : 'text';
  const langLabel = langKey || 'text';
  const isOpen = !collapsible || open;
  const headerLabel = title || filename || (langLabel !== 'text' ? langLabel : 'snippet');

  const handleDownload = () => {
    const ext = Object.prototype.hasOwnProperty.call(LANGUAGE_EXTENSIONS, langKey)
      ? LANGUAGE_EXTENSIONS[langKey]
      : '.txt';
    const baseName =
      !title && (langKey === 'dockerfile' || langKey === 'docker')
        ? 'Dockerfile'
        : sanitizeFilename(title || 'snippet') || 'snippet';
    const lowerBase = baseName.toLowerCase();
    const equivalentExts = EQUIVALENT_EXTENSIONS[ext] || (ext ? [ext] : []);
    const hasMatchingExt =
      !ext ||
      equivalentExts.some((candidate) => lowerBase.endsWith(candidate)) ||
      (ext === '.txt' && ALL_KNOWN_EXTENSIONS.some((candidate) => lowerBase.endsWith(candidate)));
    const targetName = filename || (hasMatchingExt ? baseName : `${baseName}${ext}`);
    downloadTextFile(safeCode, targetName);
  };

  return (
    <div
      className="code-card"
      style={{
        margin: '0.75rem 0',
        width: '100%',
        '--green': '#66B882',
        '--red': '#E07A74',
      }}
    >
      <div
        className="code-toolbar"
        style={{
          gap: '0.75rem',
          flexWrap: 'wrap',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            minWidth: 0,
            flex: '1 1 auto',
          }}
        >
          {collapsible ? (
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpen((prev) => !prev)}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                color: 'var(--text-code, #f0ebe3)',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                fontFamily: 'var(--font-mono)',
                fontSize: '0.75rem',
                fontWeight: 500,
                minWidth: 0,
                textAlign: 'left',
              }}
            >
              {isOpen ? (
                <ChevronDown size={14} aria-hidden="true" style={{ flexShrink: 0, opacity: 0.75 }} />
              ) : (
                <ChevronRight size={14} aria-hidden="true" style={{ flexShrink: 0, opacity: 0.75 }} />
              )}
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {headerLabel}
              </span>
            </button>
          ) : (
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.75rem',
                fontWeight: 500,
                color: 'var(--text-code, #f0ebe3)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {headerLabel}
            </span>
          )}

          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.625rem',
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: 'var(--text-code, #f0ebe3)',
              opacity: 0.72,
              background: 'rgba(255, 255, 255, 0.08)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              borderRadius: 'var(--radius-xs)',
              padding: '0.1rem 0.4rem',
              flexShrink: 0,
            }}
          >
            {langLabel}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
          {showDownload ? (
            <button
              type="button"
              className="code-toolbar-btn"
              onClick={handleDownload}
              aria-label={`Download ${filename || headerLabel}`}
              title="Download snippet"
              style={TOOLBAR_BUTTON_STYLE}
            >
              <Download size={12} aria-hidden="true" />
              <span>Download</span>
            </button>
          ) : null}

          <CopyButton
            text={safeCode}
            label="Copy"
            copiedLabel="Copied"
            className="code-toolbar-btn"
            size={12}
            style={TOOLBAR_BUTTON_STYLE}
          />
        </div>
      </div>

      {isOpen ? (
        <div
          className="code-body"
          style={{
            overflow: 'auto',
            maxHeight: maxHeight || undefined,
          }}
        >
          <pre
            style={{
              margin: 0,
              padding: '1rem 1.125rem',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.8125rem',
              lineHeight: 1.65,
              color: 'var(--text-code, #f0ebe3)',
              whiteSpace: 'pre',
              tabSize: 2,
            }}
          >
            <code>{safeCode}</code>
          </pre>
        </div>
      ) : null}
    </div>
  );
}
