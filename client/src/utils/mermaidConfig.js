const FONT_FAMILY = "'Inter', system-ui, sans-serif";

const LIGHT_VARS = {
  background: '#FFFFFF',
  primaryColor: '#EBF3FC',
  primaryBorderColor: '#0057B8',
  primaryTextColor: '#111317',
  secondaryColor: '#F1F3F5',
  secondaryBorderColor: '#5A616B',
  secondaryTextColor: '#111317',
  tertiaryColor: '#EAF6EE',
  tertiaryBorderColor: '#1A7F37',
  tertiaryTextColor: '#111317',
  lineColor: '#5A616B',
  textColor: '#111317',
  mainBkg: '#EBF3FC',
  nodeBorder: '#0057B8',
  clusterBkg: '#F8F9FA',
  clusterBorder: '#C4C9D0',
  defaultLinkColor: '#5A616B',
  edgeLabelBackground: '#FFFFFF',
  titleColor: '#111317',
  actorBkg: '#EBF3FC',
  actorBorder: '#0057B8',
  actorTextColor: '#111317',
  actorLineColor: '#8A93A0',
  signalColor: '#5A616B',
  signalTextColor: '#111317',
  labelBoxBkgColor: '#F8F9FA',
  labelBoxBorderColor: '#C4C9D0',
  labelTextColor: '#111317',
  loopTextColor: '#3A3F47',
  noteBkgColor: '#FDF6E3',
  noteBorderColor: '#C29327',
  noteTextColor: '#2E2208',
  activationBkgColor: '#D6E7FA',
  activationBorderColor: '#0057B8',
  sectionBkgColor: '#F8F9FA',
  altSectionBkgColor: '#EBF3FC',
  gridColor: '#E1E4E8',
  fontFamily: FONT_FAMILY,
  fontSize: '14px',
};

const DARK_VARS = {
  background: '#262B33',
  primaryColor: '#2E3845',
  primaryBorderColor: '#6C97C9',
  primaryTextColor: '#ECEFF4',
  secondaryColor: '#303640',
  secondaryBorderColor: '#6E7785',
  secondaryTextColor: '#ECEFF4',
  tertiaryColor: '#2C3A32',
  tertiaryBorderColor: '#66B882',
  tertiaryTextColor: '#ECEFF4',
  lineColor: '#9AA4B4',
  textColor: '#ECEFF4',
  mainBkg: '#2E3845',
  nodeBorder: '#6C97C9',
  clusterBkg: '#2C323B',
  clusterBorder: '#4E5766',
  defaultLinkColor: '#9AA4B4',
  edgeLabelBackground: '#262B33',
  titleColor: '#ECEFF4',
  actorBkg: '#2E3845',
  actorBorder: '#6C97C9',
  actorTextColor: '#ECEFF4',
  actorLineColor: '#6A7485',
  signalColor: '#9AA4B4',
  signalTextColor: '#ECEFF4',
  labelBoxBkgColor: '#2C323B',
  labelBoxBorderColor: '#4E5766',
  labelTextColor: '#ECEFF4',
  loopTextColor: '#C8D0DC',
  noteBkgColor: '#3A3528',
  noteBorderColor: '#B5954F',
  noteTextColor: '#F2E7CA',
  activationBkgColor: '#364456',
  activationBorderColor: '#6C97C9',
  sectionBkgColor: '#2C323B',
  altSectionBkgColor: '#2E3845',
  gridColor: '#3B424E',
  fontFamily: FONT_FAMILY,
  fontSize: '14px',
};

let renderQueue = Promise.resolve();
let renderSequence = 0;

function cleanupMermaidArtifacts(safeId) {
  if (typeof document === 'undefined') return;
  for (const elId of [safeId, `d${safeId}`]) {
    const stray = document.getElementById(elId);
    if (stray && stray.parentElement === document.body) {
      stray.remove();
    }
  }
}

export function getMermaidConfig(theme = 'light') {
  const isDark = theme === 'dark';
  return {
    startOnLoad: false,
    securityLevel: 'strict',
    suppressErrorRendering: true,
    htmlLabels: false,
    flowchart: { htmlLabels: false },
    theme: 'base',
    fontFamily: FONT_FAMILY,
    themeVariables: isDark ? { ...DARK_VARS } : { ...LIGHT_VARS },
  };
}

export function sanitizeMermaidSource(src) {
  if (src == null) return '';
  const normalized = String(src).replace(/\r\n?/g, '\n').trim();
  if (!normalized) return '';

  const fenceMatch = normalized.match(/^```(?:mermaid|mmd)?[ \t]*\n([\s\S]*?)\n?```$/i);
  if (fenceMatch) {
    return fenceMatch[1].trim();
  }

  const inlineFenceMatch = normalized.match(/^```(?:mermaid|mmd)?[ \t]+([\s\S]*?)```$/i);
  if (inlineFenceMatch) {
    return inlineFenceMatch[1].trim();
  }

  return normalized;
}

export function renderSafeMermaid(id, source, theme = 'light') {
  const cleaned = sanitizeMermaidSource(source);
  if (!cleaned) {
    return Promise.reject(new Error('Diagram source is empty.'));
  }

  const run = async () => {
    const { default: mermaid } = await import('mermaid');
    mermaid.initialize(getMermaidConfig(theme));

    const baseId = String(id || 'diagram').replace(/[^a-zA-Z0-9_-]/g, '-');
    renderSequence += 1;
    const safeId = `df-mermaid-${baseId}-${renderSequence}`;

    try {
      const result = await mermaid.render(safeId, cleaned);
      return { svg: result.svg, bindFunctions: result.bindFunctions };
    } finally {
      cleanupMermaidArtifacts(safeId);
    }
  };

  const next = renderQueue.then(run, run);
  renderQueue = next.catch(() => {});
  return next;
}
