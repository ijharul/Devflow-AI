import { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  PenSquare,
  Eye,
  Download,
  RotateCcw,
  Maximize2,
  Minimize2,
  AlertCircle,
  ZoomIn,
  ZoomOut,
  Maximize,
  ChevronDown,
  ChevronUp,
  FileCode2,
} from 'lucide-react';
import PageHeader from '../components/common/PageHeader';
import CopyButton from '../components/common/CopyButton';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { sanitizeMermaidSource, renderSafeMermaid } from '../utils/mermaidConfig';
import { sanitizeSvgElement } from '../utils/svgSanitizer';
import { useMediaQuery } from '../utils/useMediaQuery';
import { sanitizeFilename, downloadBlob } from '../utils/download';

const DRAFT_STORAGE_KEY = 'devflow_diagram_draft';
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.25;

const TEMPLATES = [
  {
    label: 'Microservices',
    code: `graph TD
    Client[Client App] --> Gateway[API Gateway]
    Gateway --> Auth[Auth Service]
    Gateway --> Users[User Service]
    Gateway --> Orders[Order Service]
    Users --> UserDB[(User DB)]
    Orders --> OrderDB[(Order DB)]
    Orders --> Queue[Message Queue]
    Queue --> Notify[Notification Service]`,
  },
  {
    label: 'CI/CD Pipeline',
    code: `graph LR
    Dev[Developer] --> Push[Git Push]
    Push --> CI[CI Runner]
    CI --> Test[Run Tests]
    CI --> Lint[Lint & Type Check]
    Test --> Build[Docker Build]
    Lint --> Build
    Build --> Registry[Container Registry]
    Registry --> Stage[Staging Deploy]
    Stage --> Manual{Manual Approval}
    Manual -->|Approved| Prod[Production Deploy]`,
  },
  {
    label: 'Auth Flow',
    code: `sequenceDiagram
    participant U as User
    participant F as Frontend
    participant A as Auth Service
    participant DB as Database
    U->>F: Login with credentials
    F->>A: POST /auth/login
    A->>DB: Verify user
    DB-->>A: User found
    A-->>F: JWT Token
    F->>F: Store token
    F-->>U: Redirect to dashboard`,
  },
  {
    label: 'System Design',
    code: `graph TD
    User[User] --> CDN[CDN / Edge]
    CDN --> LB[Load Balancer]
    LB --> API1[API Server 1]
    LB --> API2[API Server 2]
    API1 --> Cache[(Redis Cache)]
    API2 --> Cache
    API1 --> Primary[(Primary DB)]
    API2 --> Primary
    Primary --> Replica[(Read Replica)]
    API1 --> S3[(Object Storage)]`,
  },
  {
    label: 'User Journey',
    code: `graph LR
    A([Start]) --> B[Land on Homepage]
    B --> C{Has Account?}
    C -->|No| D[Register]
    C -->|Yes| E[Login]
    D --> F[Verify Email]
    F --> E
    E --> G[Dashboard]
    G --> H[Use Feature]
    H --> I([Complete])`,
  },
  {
    label: 'Database Schema',
    code: `erDiagram
    USER {
        string id PK
        string email
        string name
        datetime createdAt
    }
    POST {
        string id PK
        string title
        string content
        string userId FK
        datetime createdAt
    }
    COMMENT {
        string id PK
        string content
        string postId FK
        string userId FK
    }
    USER ||--o{ POST : "creates"
    POST ||--o{ COMMENT : "has"
    USER ||--o{ COMMENT : "writes"`,
  },
];

const QUICK_REFERENCE = [
  { type: 'Flowchart', syntax: 'graph TD / graph LR', note: 'Nodes, edges, and decisions' },
  { type: 'Sequence', syntax: 'sequenceDiagram', note: 'Participant interactions over time' },
  { type: 'ER Diagram', syntax: 'erDiagram', note: 'Entities, attributes, and keys' },
  { type: 'Gantt', syntax: 'gantt', note: 'Schedules and task milestones' },
  { type: 'Class', syntax: 'classDiagram', note: 'Types, properties, and relations' },
  { type: 'State', syntax: 'stateDiagram-v2', note: 'Transitions and lifecycle states' },
];

function readStoredDraft() {
  try {
    const saved = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (typeof saved !== 'string' || !saved.trim()) {
      return { code: '', title: '' };
    }
    try {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object' && typeof parsed.code === 'string' && parsed.code.trim()) {
        return {
          code: parsed.code,
          title: typeof parsed.title === 'string' ? parsed.title.trim() : '',
        };
      }
      return { code: '', title: '' };
    } catch {
      // Backward compatibility for legacy plain-string drafts.
      return { code: saved, title: '' };
    }
  } catch {
    // Ignore storage access errors (private browsing, quota, disabled storage).
  }
  return { code: '', title: '' };
}

function writeStoredDraft(draft) {
  try {
    const nextCode = typeof draft === 'string' ? draft : draft?.code;
    const nextTitle = typeof draft === 'object' && typeof draft?.title === 'string' ? draft.title.trim() : '';
    if (typeof nextCode === 'string' && nextCode.trim().length > 0) {
      window.localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({ code: nextCode, title: nextTitle })
      );
    } else {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage write errors.
  }
}

function extractSvgDimensions(svgEl) {
  if (!svgEl) return { width: 800, height: 600 };

  const viewBoxAttr = svgEl.getAttribute('viewBox');
  if (viewBoxAttr) {
    const parts = viewBoxAttr.trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && Number.isFinite(parts[2]) && Number.isFinite(parts[3]) && parts[2] > 0 && parts[3] > 0) {
      return { width: parts[2], height: parts[3] };
    }
  }

  const attrWidth = parseFloat(svgEl.getAttribute('width') || '');
  const attrHeight = parseFloat(svgEl.getAttribute('height') || '');
  if (Number.isFinite(attrWidth) && Number.isFinite(attrHeight) && attrWidth > 0 && attrHeight > 0) {
    return { width: attrWidth, height: attrHeight };
  }

  try {
    if (typeof svgEl.getBBox === 'function') {
      const box = svgEl.getBBox();
      if (box && Number.isFinite(box.width) && Number.isFinite(box.height) && box.width > 0 && box.height > 0) {
        return { width: box.width, height: box.height };
      }
    }
  } catch {
    // Ignore getBBox errors on detached or unmeasured SVG elements.
  }

  const rect = svgEl.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    return { width: rect.width, height: rect.height };
  }

  return { width: 800, height: 600 };
}

function parseAndSanitizeSvg(rawSvg) {
  if (typeof rawSvg !== 'string' || !rawSvg.trim()) {
    throw new Error('Diagram renderer returned an empty SVG.');
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawSvg, 'image/svg+xml');
  if (doc.querySelector('parsererror')) {
    throw new Error('Diagram renderer produced invalid SVG markup.');
  }
  const root = doc.documentElement;
  if (!root || (root.localName || root.tagName || '').toLowerCase() !== 'svg') {
    throw new Error('Diagram renderer did not produce a valid SVG element.');
  }
  if (root.namespaceURI && root.namespaceURI !== 'http://www.w3.org/2000/svg') {
    throw new Error('Diagram renderer produced an unexpected SVG namespace.');
  }
  const cleanEl = sanitizeSvgElement(root);
  if (!cleanEl) {
    throw new Error('Diagram renderer did not produce a valid SVG element.');
  }
  return document.importNode(cleanEl, true);
}

function getInitialEditorState(locationState) {
  const handoffCode = typeof locationState?.code === 'string' && locationState.code.trim()
    ? locationState.code
    : '';
  if (handoffCode) {
    return {
      code: handoffCode,
      title: typeof locationState?.title === 'string' ? locationState.title.trim() : '',
    };
  }
  const stored = readStoredDraft();
  if (stored.code) {
    return stored;
  }
  return { code: TEMPLATES[0].code, title: '' };
}

function getFocusableElements(container) {
  if (!container) return [];
  return Array.from(
    container.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  ).filter((el) => el instanceof HTMLElement && el.offsetParent !== null);
}

export default function DiagramEditor() {
  const location = useLocation();
  const navigate = useNavigate();
  const { isDark } = useTheme();
  const toast = useToast();
  const isStacked = useMediaQuery('(max-width: 1024px)');

  const [initialDraft] = useState(() => getInitialEditorState(location.state));
  const [code, setCode] = useState(initialDraft.code);
  const [diagramTitle, setDiagramTitle] = useState(initialDraft.title);
  const [isDirty, setIsDirty] = useState(false);
  const [hasSvg, setHasSvg] = useState(false);
  const [renderedTheme, setRenderedTheme] = useState(null);
  const [svgSize, setSvgSize] = useState({ width: 0, height: 0 });
  const [renderVersion, setRenderVersion] = useState(0);
  const [renderError, setRenderError] = useState('');
  const [rendering, setRendering] = useState(false);
  const [expandPreview, setExpandPreview] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [fitMode, setFitMode] = useState(true);
  const [refOpen, setRefOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState(null);

  const previewRef = useRef(null);
  const svgHostRef = useRef(null);
  const sanitizedSvgRef = useRef('');
  const textareaRef = useRef(null);
  const modalRef = useRef(null);
  const cancelModalBtnRef = useRef(null);
  const previouslyFocusedRef = useRef(null);
  const debounceTimerRef = useRef(null);
  const autosaveTimerRef = useRef(null);
  const renderSeqRef = useRef(0);
  const isMountedRef = useRef(true);
  const prevIsDarkRef = useRef(isDark);
  const codeRef = useRef(initialDraft.code);
  const titleRef = useRef(initialDraft.title);
  const isDirtyRef = useRef(false);
  const lastHandoffRef = useRef(
    typeof location.state?.code === 'string' && location.state.code.trim()
      ? `${typeof location.state?.title === 'string' ? location.state.title.trim() : ''}::${location.state.code}`
      : ''
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearTimeout(debounceTimerRef.current);
      clearTimeout(autosaveTimerRef.current);
    };
  }, []);

  useEffect(() => {
    codeRef.current = code;
    titleRef.current = diagramTitle;
    isDirtyRef.current = isDirty;
  }, [code, diagramTitle, isDirty]);

  const clearRenderedSvg = useCallback(() => {
    sanitizedSvgRef.current = '';
    svgHostRef.current?.replaceChildren();
    setHasSvg(false);
    setRenderedTheme(null);
    setSvgSize({ width: 0, height: 0 });
    setRenderError('');
  }, []);

  const invalidatePendingRender = useCallback(() => {
    renderSeqRef.current += 1;
    clearTimeout(debounceTimerRef.current);
    clearRenderedSvg();
    setRendering(false);
  }, [clearRenderedSvg]);

  const applyPendingAction = useCallback((action) => {
    if (!action) return;
    const nextTitle = typeof action.title === 'string' ? action.title.trim() : '';
    invalidatePendingRender();
    setCode(action.code);
    setDiagramTitle(nextTitle);
    setIsDirty(false);
    setFitMode(true);
    setZoom(1);
    setPendingAction(null);
    writeStoredDraft({ code: action.code, title: nextTitle });
  }, [invalidatePendingRender]);

  // Support initial and in-app router handoff state, clearing location.state after consuming
  useEffect(() => {
    const incomingCode = typeof location.state?.code === 'string' && location.state.code.trim()
      ? location.state.code
      : '';
    if (!incomingCode) {
      lastHandoffRef.current = '';
      return;
    }

    const incomingTitle = typeof location.state?.title === 'string' ? location.state.title.trim() : '';
    const key = `${incomingTitle}::${incomingCode}`;
    const alreadyLoadedInitial = key === lastHandoffRef.current;
    lastHandoffRef.current = key;

    // Clear location.state so refreshing (F5) preserves autosaved edits instead of reverting.
    navigate(location.pathname, { replace: true, state: null });

    if (alreadyLoadedInitial) {
      writeStoredDraft({ code: incomingCode, title: incomingTitle });
      return;
    }

    if (incomingCode === codeRef.current && incomingTitle === titleRef.current) {
      return;
    }

    if (isDirtyRef.current && codeRef.current.trim() && incomingCode !== codeRef.current) {
      setPendingAction({
        code: incomingCode,
        title: incomingTitle,
        label: incomingTitle ? `Open "${incomingTitle}"` : 'Load incoming diagram',
      });
      return;
    }

    applyPendingAction({ code: incomingCode, title: incomingTitle });
  }, [location.state, location.pathname, navigate, applyPendingAction]);

  // Debounced autosave of { code, title } to localStorage
  useEffect(() => {
    clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(() => {
      writeStoredDraft({ code, title: diagramTitle });
    }, 350);
    return () => clearTimeout(autosaveTimerRef.current);
  }, [code, diagramTitle]);

  // Derived visibility guards so stale SVGs/errors never flash on empty source or theme change
  const hasCode = Boolean(code.trim());
  const isThemeStale = renderedTheme !== null && renderedTheme !== isDark;
  const visibleHasSvg = hasSvg && !isThemeStale && hasCode;
  const visibleRenderError = isThemeStale || !hasCode ? '' : renderError;
  const isRenderingVisible = rendering && hasCode;

  // Safe Mermaid rendering with sequence guard against stale async races
  const renderDiagram = useCallback(async (src) => {
    const seq = ++renderSeqRef.current;
    const cleaned = sanitizeMermaidSource(src);
    const targetIsDark = isDark;

    if (!cleaned) {
      if (isMountedRef.current && seq === renderSeqRef.current) {
        clearRenderedSvg();
        setRendering(false);
      }
      return;
    }

    if (isMountedRef.current && seq === renderSeqRef.current) {
      setRendering(true);
    }

    try {
      const id = `editor-${seq}`;
      const rendered = await renderSafeMermaid(id, cleaned, targetIsDark ? 'dark' : 'light');
      const nextSvg = typeof rendered === 'string' ? rendered : rendered?.svg || '';

      if (!isMountedRef.current || seq !== renderSeqRef.current) return;

      if (!nextSvg) {
        throw new Error('Diagram renderer returned an empty SVG.');
      }

      const cleanNode = parseAndSanitizeSvg(nextSvg);
      sanitizedSvgRef.current = new XMLSerializer().serializeToString(cleanNode);

      const host = svgHostRef.current;
      if (host) {
        host.replaceChildren(cleanNode);
      }

      setSvgSize(extractSvgDimensions(cleanNode));
      setRenderError('');
      setRenderedTheme(targetIsDark);
      setHasSvg(true);
      setRenderVersion((v) => v + 1);
    } catch (err) {
      if (!isMountedRef.current || seq !== renderSeqRef.current) return;
      const rawMessage = err?.message ? String(err.message) : 'Syntax error in diagram';
      clearRenderedSvg();
      setRenderedTheme(targetIsDark);
      setRenderError(rawMessage.trim());
    } finally {
      if (isMountedRef.current && seq === renderSeqRef.current) {
        setRendering(false);
      }
    }
  }, [isDark, clearRenderedSvg]);

  useEffect(() => {
    clearTimeout(debounceTimerRef.current);
    const themeChanged = prevIsDarkRef.current !== isDark;
    prevIsDarkRef.current = isDark;

    if (!code.trim()) {
      renderSeqRef.current += 1;
      sanitizedSvgRef.current = '';
      svgHostRef.current?.replaceChildren();
      return undefined;
    }

    if (themeChanged) {
      renderSeqRef.current += 1;
      sanitizedSvgRef.current = '';
      svgHostRef.current?.replaceChildren();
      debounceTimerRef.current = setTimeout(() => {
        renderDiagram(code);
      }, 0);
      return () => clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      renderDiagram(code);
    }, 450);
    return () => clearTimeout(debounceTimerRef.current);
  }, [code, isDark, renderDiagram]);

  // Measure SVG dimensions after the container is visible (!visibleRenderError && visibleHasSvg)
  useEffect(() => {
    if (!visibleHasSvg || visibleRenderError || renderVersion === 0) return undefined;
    const frameId = window.requestAnimationFrame(() => {
      if (!isMountedRef.current) return;
      const svgEl = svgHostRef.current?.querySelector('svg');
      if (!svgEl) return;
      const dims = extractSvgDimensions(svgEl);
      setSvgSize((prev) =>
        prev.width === dims.width && prev.height === dims.height ? prev : dims
      );
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [visibleHasSvg, visibleRenderError, renderVersion]);

  // Apply zoom / fit sizing directly on rendered SVG without CSS transform clipping
  useEffect(() => {
    const svgEl = svgHostRef.current?.querySelector('svg');
    if (!svgEl || !visibleHasSvg) return;

    const dims = svgSize.width > 0 && svgSize.height > 0 ? svgSize : extractSvgDimensions(svgEl);
    svgEl.style.display = 'block';

    if (fitMode) {
      svgEl.style.width = `${dims.width}px`;
      svgEl.style.maxWidth = '100%';
      svgEl.style.height = 'auto';
    } else {
      svgEl.style.maxWidth = 'none';
      svgEl.style.width = `${Math.round(dims.width * zoom)}px`;
      svgEl.style.height = `${Math.round(dims.height * zoom)}px`;
    }
  }, [visibleHasSvg, svgSize, zoom, fitMode]);

  // Modal focus trap, Escape close, and focus restoration
  useEffect(() => {
    if (!pendingAction) return undefined;
    previouslyFocusedRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancelModalBtnRef.current?.focus();

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPendingAction(null);
        return;
      }
      if (e.key === 'Tab') {
        const focusables = getFocusableElements(modalRef.current);
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (e.shiftKey) {
          if (active === first || !modalRef.current?.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last || !modalRef.current?.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      const prev = previouslyFocusedRef.current;
      previouslyFocusedRef.current = null;
      if (prev && prev.isConnected) {
        prev.focus();
      }
    };
  }, [pendingAction]);

  const activeTemplate = TEMPLATES.find((t) => t.code === code);
  const exportBaseName = sanitizeFilename(diagramTitle || activeTemplate?.label || 'diagram', 'diagram');
  const displayFilename = `${exportBaseName}.mmd`;
  const lineCount = code ? code.split('\n').length : 0;
  const canExport = visibleHasSvg && !visibleRenderError;

  const requestCodeChange = (nextCode, nextTitle, label) => {
    if (nextCode === code) return;
    if (isDirty && code.trim()) {
      setPendingAction({ code: nextCode, title: nextTitle, label });
      return;
    }
    applyPendingAction({ code: nextCode, title: nextTitle, label });
  };

  const handleSelectTemplate = (template) => {
    requestCodeChange(template.code, '', `Load "${template.label}" template`);
  };

  const handleReset = () => {
    requestCodeChange(TEMPLATES[0].code, '', 'Reset to Microservices template');
  };

  const handleEditorChange = (e) => {
    const nextValue = e.target.value;
    setCode(nextValue);
    setIsDirty(true);
    if (!nextValue.trim()) {
      invalidatePendingRender();
    }
  };

  const handleEditorKeyDown = (e) => {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    const target = e.target;
    const start = target.selectionStart;
    const end = target.selectionEnd;
    const value = target.value;
    const nextValue = `${value.slice(0, start)}  ${value.slice(end)}`;
    setCode(nextValue);
    setIsDirty(true);
    window.requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.selectionStart = start + 2;
        textareaRef.current.selectionEnd = start + 2;
      }
    });
  };

  const handleZoomOut = () => {
    setFitMode(false);
    setZoom((prev) => Math.max(MIN_ZOOM, Math.round((prev - ZOOM_STEP) * 100) / 100));
  };

  const handleZoomIn = () => {
    setFitMode(false);
    setZoom((prev) => Math.min(MAX_ZOOM, Math.round((prev + ZOOM_STEP) * 100) / 100));
  };

  const handleZoomReset = () => {
    setFitMode(false);
    setZoom(1);
  };

  const handleZoomFit = () => {
    setFitMode(true);
    setZoom(1);
  };

  const buildExportSvg = ({ includeDarkBg = false } = {}) => {
    if (!sanitizedSvgRef.current) return null;
    const svgEl = svgHostRef.current?.querySelector('svg');
    const parser = new DOMParser();
    const doc = parser.parseFromString(sanitizedSvgRef.current, 'image/svg+xml');
    const exportSvg = doc.querySelector('svg') || svgEl?.cloneNode(true);
    if (!exportSvg) return null;

    const { width: rawW, height: rawH } = extractSvgDimensions(svgEl || exportSvg);
    exportSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    exportSvg.setAttribute('width', String(rawW));
    exportSvg.setAttribute('height', String(rawH));
    exportSvg.style.width = '';
    exportSvg.style.height = '';
    exportSvg.style.maxWidth = '';
    exportSvg.style.display = '';

    if (includeDarkBg && isDark && !exportSvg.querySelector('[data-export-bg="true"]')) {
      let bgX = 0;
      let bgY = 0;
      let bgW = rawW;
      let bgH = rawH;
      const viewBoxAttr = exportSvg.getAttribute('viewBox');
      if (viewBoxAttr) {
        const parts = viewBoxAttr.trim().split(/[\s,]+/).map(Number);
        if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) {
          [bgX, bgY, bgW, bgH] = parts;
        }
      }
      const bgRect = doc.createElementNS('http://www.w3.org/2000/svg', 'rect');
      bgRect.setAttribute('data-export-bg', 'true');
      bgRect.setAttribute('x', String(bgX));
      bgRect.setAttribute('y', String(bgY));
      bgRect.setAttribute('width', String(bgW));
      bgRect.setAttribute('height', String(bgH));
      bgRect.setAttribute('fill', '#262B33');
      exportSvg.insertBefore(bgRect, exportSvg.firstChild);
    }

    return {
      serialized: new XMLSerializer().serializeToString(exportSvg),
      width: rawW,
      height: rawH,
    };
  };

  const handleDownloadSVG = () => {
    if (!canExport || !sanitizedSvgRef.current) return;
    try {
      const exported = buildExportSvg({ includeDarkBg: true });
      const payload = exported?.serialized || sanitizedSvgRef.current;
      const blob = new Blob([payload], { type: 'image/svg+xml;charset=utf-8' });
      downloadBlob(blob, `${exportBaseName}.svg`);
      toast.success(`${exportBaseName}.svg`, { title: 'SVG exported' });
    } catch (err) {
      toast.error(err?.message || 'Failed to export SVG');
    }
  };

  const handleDownloadPNG = () => {
    if (!canExport || !sanitizedSvgRef.current) return;
    const svgEl = svgHostRef.current?.querySelector('svg');
    if (!svgEl) {
      toast.error('Diagram preview is not ready to export.');
      return;
    }

    let objectUrl = '';
    try {
      const exported = buildExportSvg({ includeDarkBg: false });
      if (!exported) {
        throw new Error('Diagram preview is not ready to export.');
      }

      const { width: rawW, height: rawH, serialized } = exported;
      const scale = Math.min(2, 4096 / Math.max(rawW, rawH, 1));
      const canvasW = Math.max(1, Math.round(rawW * scale));
      const canvasH = Math.max(1, Math.round(rawH * scale));

      const svgBlob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
      objectUrl = URL.createObjectURL(svgBlob);

      const canvas = document.createElement('canvas');
      canvas.width = canvasW;
      canvas.height = canvasH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Canvas 2D context is unavailable in this browser.');
      }

      ctx.fillStyle = isDark ? '#262B33' : '#FFFFFF';
      ctx.fillRect(0, 0, canvasW, canvasH);

      const img = new Image();
      img.crossOrigin = 'anonymous';
      const revokeLater = (urlToRevoke) => {
        if (!urlToRevoke) return;
        window.setTimeout(() => {
          URL.revokeObjectURL(urlToRevoke);
        }, 1000);
      };

      img.onload = () => {
        if (!isMountedRef.current) {
          revokeLater(objectUrl);
          return;
        }
        try {
          ctx.drawImage(img, 0, 0, canvasW, canvasH);
          canvas.toBlob(
            (pngBlob) => {
              if (!isMountedRef.current) return;
              if (!pngBlob) {
                toast.error('Unable to generate PNG image.');
                return;
              }
              downloadBlob(pngBlob, `${exportBaseName}.png`);
              toast.success(`${exportBaseName}.png`, { title: 'PNG exported' });
            },
            'image/png'
          );
        } catch (drawErr) {
          if (isMountedRef.current) {
            toast.error(drawErr?.message || 'PNG export failed.');
          }
        } finally {
          revokeLater(objectUrl);
        }
      };

      img.onerror = () => {
        revokeLater(objectUrl);
        if (isMountedRef.current) {
          toast.error('Could not rasterize diagram to PNG.');
        }
      };

      img.src = objectUrl;
    } catch (err) {
      if (objectUrl) {
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      }
      toast.error(err?.message || 'Failed to export PNG.');
    }
  };

  return (
    <div className="page" style={{ maxWidth: '100%' }}>
      <PageHeader
        eyebrow="Diagrams"
        icon={PenSquare}
        iconTone="teal"
        title="Diagram Editor"
        subtitle={
          diagramTitle
            ? `Editing "${diagramTitle}" — live Mermaid preview with SVG and PNG export.`
            : 'Write Mermaid syntax with live preview, zoom controls, and SVG or PNG export.'
        }
        actions={
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <CopyButton
              text={code}
              label="Copy Code"
              copiedLabel="Copied"
              className="btn-secondary"
              size={13}
              ariaLabel="Copy Mermaid diagram source"
            />
            <button
              type="button"
              onClick={handleDownloadSVG}
              disabled={!canExport}
              className="btn-secondary"
              style={{ opacity: !canExport ? 0.5 : 1, cursor: !canExport ? 'not-allowed' : 'pointer' }}
              aria-label="Download diagram as SVG"
            >
              <Download size={14} aria-hidden="true" />
              SVG
            </button>
            <button
              type="button"
              onClick={handleDownloadPNG}
              disabled={!canExport}
              className="btn-secondary"
              style={{ opacity: !canExport ? 0.5 : 1, cursor: !canExport ? 'not-allowed' : 'pointer' }}
              aria-label="Download diagram as PNG"
            >
              <Download size={14} aria-hidden="true" />
              PNG
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="btn-ghost"
              aria-label="Reset diagram to default template"
            >
              <RotateCcw size={14} aria-hidden="true" />
              Reset
            </button>
          </div>
        }
      />

      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>

      {/* Template Picker */}
      <div
        role="group"
        aria-label="Diagram templates"
        style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}
      >
        <span
          style={{
            fontSize: '0.6875rem',
            fontWeight: 600,
            color: 'var(--text-3)',
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            marginRight: '0.25rem',
          }}
        >
          Templates
        </span>
        {TEMPLATES.map((template) => {
          const isActive = activeTemplate?.label === template.label;
          return (
            <button
              key={template.label}
              type="button"
              onClick={() => handleSelectTemplate(template)}
              className={`chip${isActive ? ' active' : ''}`}
              aria-pressed={isActive}
              style={
                isActive
                  ? {
                      borderColor: 'var(--accent)',
                      background: 'var(--accent-soft)',
                      color: 'var(--accent)',
                      fontWeight: 600,
                    }
                  : undefined
              }
            >
              {template.label}
            </button>
          );
        })}
      </div>

      {/* Split Editor & Preview */}
      <div
        className="responsive-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: expandPreview || isStacked ? '1fr' : 'minmax(0, 1fr) minmax(0, 1.15fr)',
          gap: '1rem',
          alignItems: 'stretch',
        }}
      >
        {/* Source Editor */}
        {!expandPreview && (
          <section
            className="editor-card"
            aria-label="Mermaid source editor"
            style={{
              display: 'flex',
              flexDirection: 'column',
              minHeight: isStacked ? 360 : 540,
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
                gap: '0.5rem',
                flexWrap: 'wrap',
                padding: '0.625rem 0.875rem',
                background: 'var(--bg-muted)',
                borderBottom: '1px solid var(--border)',
              }}
            >
              <FileCode2 size={14} style={{ color: 'var(--text-3)', flexShrink: 0 }} aria-hidden="true" />
              <span
                style={{
                  fontSize: '0.75rem',
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--text-1)',
                  fontWeight: 600,
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={displayFilename}
              >
                {displayFilename}
              </span>
              {isDirty && (
                <span
                  title="Autosaved locally — differs from initial template or handoff"
                  style={{
                    fontSize: '0.6875rem',
                    fontWeight: 600,
                    color: 'var(--yellow)',
                    background: 'var(--yellow-soft)',
                    padding: '1px 7px',
                    borderRadius: 99,
                    border: '1px solid var(--yellow-border)',
                  }}
                >
                  Modified
                </span>
              )}
              <span
                style={{
                  marginLeft: 'auto',
                  fontSize: '0.6875rem',
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--text-3)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}
              >
                {isRenderingVisible && (
                  <>
                    <span className="spinner spinner-sm" aria-hidden="true" />
                    Rendering
                  </>
                )}
                {!isRenderingVisible && `${lineCount} ln · ${code.length.toLocaleString()} ch`}
              </span>
            </div>

            <label htmlFor="mermaid-source-input" className="sr-only">
              Mermaid diagram source code
            </label>
            <textarea
              id="mermaid-source-input"
              ref={textareaRef}
              value={code}
              onChange={handleEditorChange}
              onKeyDown={handleEditorKeyDown}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              placeholder="Write Mermaid syntax here (e.g. graph TD)..."
              style={{
                flex: 1,
                width: '100%',
                minHeight: isStacked ? 300 : 460,
                background: 'var(--bg-code)',
                color: 'var(--text-code)',
                border: 'none',
                outline: 'none',
                padding: '1rem',
                fontSize: '0.84rem',
                fontFamily: 'var(--font-mono)',
                lineHeight: 1.7,
                tabSize: 2,
                resize: 'vertical',
              }}
            />

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.5rem',
                flexWrap: 'wrap',
                padding: '0.5rem 0.875rem',
                background: 'var(--bg-muted)',
                borderTop: '1px solid var(--border)',
                fontSize: '0.6875rem',
                color: 'var(--text-3)',
              }}
            >
              <span>Tab inserts 2 spaces</span>
              <span>Draft autosaved locally</span>
            </div>
          </section>
        )}

        {/* Live Preview */}
        <section
          aria-label="Diagram live preview"
          style={{
            display: 'flex',
            flexDirection: 'column',
            minHeight: isStacked ? 420 : 540,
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
              gap: '0.5rem',
              padding: '0.5rem 0.75rem',
              background: 'var(--bg-muted)',
              borderBottom: '1px solid var(--border)',
              flexWrap: 'wrap',
            }}
          >
            <Eye size={14} style={{ color: 'var(--teal)', flexShrink: 0 }} aria-hidden="true" />
            <span style={{ fontSize: '0.75rem', color: 'var(--text-1)', fontWeight: 600 }}>
              Preview
            </span>

            {visibleHasSvg && !visibleRenderError && (
              <span
                style={{
                  fontSize: '0.6875rem',
                  fontWeight: 600,
                  color: 'var(--green)',
                  background: 'var(--green-soft)',
                  padding: '1px 7px',
                  borderRadius: 99,
                  border: '1px solid var(--green-border)',
                }}
              >
                Ready
              </span>
            )}
            {visibleRenderError && (
              <span
                style={{
                  fontSize: '0.6875rem',
                  fontWeight: 600,
                  color: 'var(--red)',
                  background: 'var(--red-soft)',
                  padding: '1px 7px',
                  borderRadius: 99,
                  border: '1px solid var(--red-border)',
                }}
              >
                Syntax error
              </span>
            )}

            <div
              role="toolbar"
              aria-label="Preview zoom and layout controls"
              style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '0.25rem', flexWrap: 'wrap' }}
            >
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={!visibleHasSvg || (!fitMode && zoom <= MIN_ZOOM)}
                className="icon-btn"
                title="Zoom out"
                aria-label="Zoom out"
                style={{ width: 28, height: 28, opacity: !visibleHasSvg || (!fitMode && zoom <= MIN_ZOOM) ? 0.45 : 1 }}
              >
                <ZoomOut size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleZoomReset}
                disabled={!visibleHasSvg}
                className="btn-ghost"
                title={
                  fitMode
                    ? 'Auto-fit active — click to zoom to 100%'
                    : `Current zoom ${Math.round(zoom * 100)}% — click to reset to 100%`
                }
                aria-label={
                  fitMode
                    ? 'Zoom mode auto-fit. Reset zoom to 100 percent'
                    : `Zoom level ${Math.round(zoom * 100)} percent. Reset zoom to 100 percent`
                }
                style={{
                  padding: '0.2rem 0.45rem',
                  fontSize: '0.7rem',
                  fontFamily: 'var(--font-mono)',
                  minWidth: 46,
                  justifyContent: 'center',
                }}
              >
                {fitMode ? 'Fit' : `${Math.round(zoom * 100)}%`}
              </button>
              <button
                type="button"
                onClick={handleZoomIn}
                disabled={!visibleHasSvg || (!fitMode && zoom >= MAX_ZOOM)}
                className="icon-btn"
                title="Zoom in"
                aria-label="Zoom in"
                style={{ width: 28, height: 28, opacity: !visibleHasSvg || (!fitMode && zoom >= MAX_ZOOM) ? 0.45 : 1 }}
              >
                <ZoomIn size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleZoomFit}
                disabled={!visibleHasSvg}
                className="icon-btn"
                title="Fit diagram to viewport"
                aria-label="Fit diagram to viewport"
                aria-pressed={fitMode}
                style={{
                  width: 28,
                  height: 28,
                  borderColor: fitMode && visibleHasSvg ? 'var(--accent-border)' : undefined,
                  color: fitMode && visibleHasSvg ? 'var(--accent)' : undefined,
                  opacity: !visibleHasSvg ? 0.45 : 1,
                }}
              >
                <Maximize size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setExpandPreview((prev) => !prev)}
                className="icon-btn"
                title={expandPreview ? 'Show source editor' : 'Expand preview'}
                aria-label={expandPreview ? 'Collapse preview and show editor' : 'Expand preview to full width'}
                aria-pressed={expandPreview}
                style={{ width: 28, height: 28, marginLeft: '0.125rem' }}
              >
                {expandPreview ? <Minimize2 size={13} aria-hidden="true" /> : <Maximize2 size={13} aria-hidden="true" />}
              </button>
            </div>
          </div>

          {/* Overflow-safe scroll canvas: margin:auto prevents top/left clipping */}
          <div
            ref={previewRef}
            style={{
              flex: 1,
              overflow: 'auto',
              display: 'flex',
              padding: '1.5rem',
              minHeight: isStacked ? 360 : 460,
              backgroundColor: 'var(--bg-surface)',
              backgroundImage: 'radial-gradient(var(--border) 1px, transparent 1px)',
              backgroundSize: '20px 20px',
            }}
          >
            {visibleRenderError ? (
              <div
                role="alert"
                style={{
                  margin: 'auto',
                  width: '100%',
                  maxWidth: 560,
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--red-border)',
                  borderRadius: 12,
                  padding: '1.25rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.625rem' }}>
                  <AlertCircle size={18} style={{ color: 'var(--red)', flexShrink: 0 }} aria-hidden="true" />
                  <p style={{ fontSize: '0.875rem', fontWeight: 700, color: 'var(--red)' }}>
                    Mermaid Parse Error
                  </p>
                </div>
                <pre
                  style={{
                    margin: 0,
                    padding: '0.875rem',
                    borderRadius: 8,
                    background: 'var(--red-soft)',
                    color: 'var(--text-1)',
                    fontSize: '0.78rem',
                    fontFamily: 'var(--font-mono)',
                    lineHeight: 1.6,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    overflowX: 'auto',
                    maxHeight: 280,
                    overflowY: 'auto',
                  }}
                >
                  {visibleRenderError}
                </pre>
              </div>
            ) : !hasCode ? (
              <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--text-3)', maxWidth: 320 }}>
                <PenSquare size={32} style={{ margin: '0 auto 0.75rem', opacity: 0.55 }} aria-hidden="true" />
                <p style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-2)', marginBottom: '0.25rem' }}>
                  Blank canvas
                </p>
                <p style={{ fontSize: '0.8rem' }}>
                  Type Mermaid syntax on the left or choose a template above to render a diagram.
                </p>
              </div>
            ) : !visibleHasSvg ? (
              <div style={{ margin: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem', color: 'var(--text-3)' }}>
                <span className="spinner" aria-hidden="true" />
                <span style={{ fontSize: '0.8rem' }}>Rendering diagram...</span>
              </div>
            ) : null}

            {/* Always mounted so async renders can safely replace children */}
            <div
              ref={svgHostRef}
              className="mermaid-container"
              style={{
                display: visibleHasSvg && !visibleRenderError ? 'block' : 'none',
                margin: 'auto',
                flexShrink: 0,
                width: fitMode ? '100%' : 'max-content',
                maxWidth: fitMode ? '100%' : 'none',
                overflow: 'visible',
                padding: '0.5rem',
              }}
            />
          </div>

          {visibleHasSvg && !visibleRenderError && svgSize.width > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.5rem',
                flexWrap: 'wrap',
                padding: '0.5rem 0.875rem',
                background: 'var(--bg-muted)',
                borderTop: '1px solid var(--border)',
                fontSize: '0.6875rem',
                fontFamily: 'var(--font-mono)',
                color: 'var(--text-3)',
              }}
            >
              <span>
                {Math.round(svgSize.width)} x {Math.round(svgSize.height)} px
              </span>
              <span>{fitMode ? 'Auto-fit' : `${Math.round(zoom * 100)}% zoom`}</span>
            </div>
          )}
        </section>
      </div>

      {/* Collapsible Quick Reference */}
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
          id="mermaid-ref-toggle"
          aria-expanded={refOpen}
          aria-controls="mermaid-ref-panel"
          onClick={() => setRefOpen((prev) => !prev)}
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0.875rem 1.125rem',
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            color: 'var(--text-1)',
            fontFamily: 'inherit',
            textAlign: 'left',
          }}
        >
          <span style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-2)' }}>
            Mermaid Quick Reference
          </span>
          {refOpen ? (
            <ChevronUp size={15} style={{ color: 'var(--text-3)' }} aria-hidden="true" />
          ) : (
            <ChevronDown size={15} style={{ color: 'var(--text-3)' }} aria-hidden="true" />
          )}
        </button>

        {refOpen && (
          <div
            id="mermaid-ref-panel"
            role="region"
            aria-labelledby="mermaid-ref-toggle"
            style={{
              padding: '1rem 1.125rem',
              borderTop: '1px solid var(--border)',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
              gap: '0.75rem',
            }}
          >
            {QUICK_REFERENCE.map(({ type, syntax, note }) => (
              <div
                key={type}
                style={{
                  background: 'var(--bg-muted)',
                  border: '1px solid var(--border-sub)',
                  borderRadius: 8,
                  padding: '0.625rem 0.75rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.25rem',
                }}
              >
                <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-1)' }}>{type}</span>
                <code
                  style={{
                    fontSize: '0.72rem',
                    fontFamily: 'var(--font-mono)',
                    color: 'var(--accent)',
                    background: 'var(--accent-soft)',
                    border: '1px solid var(--accent-border)',
                    padding: '2px 6px',
                    borderRadius: 5,
                    alignSelf: 'flex-start',
                  }}
                >
                  {syntax}
                </code>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-3)' }}>{note}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      </div>

      {/* Discard Changes Confirmation Modal */}
      {pendingAction && (
        <div
          className="modal-backdrop"
          onClick={() => setPendingAction(null)}
          role="presentation"
        >
          <div
            ref={modalRef}
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="discard-modal-title"
            aria-describedby="discard-modal-desc"
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 420, padding: '1.5rem' }}
          >
            <h2
              id="discard-modal-title"
              style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-1)', marginBottom: '0.5rem' }}
            >
              Discard modified edits?
            </h2>
            <p
              id="discard-modal-desc"
              style={{ fontSize: '0.85rem', color: 'var(--text-2)', lineHeight: 1.55, marginBottom: '1.25rem', overflowWrap: 'anywhere' }}
            >
              You have local changes in the editor. Continuing will replace the current diagram ({pendingAction.label}).
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                ref={cancelModalBtnRef}
                type="button"
                className="btn-secondary"
                onClick={() => setPendingAction(null)}
              >
                Keep editing
              </button>
              <button
                type="button"
                className="btn-danger"
                onClick={() => applyPendingAction(pendingAction)}
              >
                Discard &amp; continue
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
