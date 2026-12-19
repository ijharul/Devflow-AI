const FONT_FAMILY = "'Plus Jakarta Sans', system-ui, sans-serif";

const LIGHT_VARS = {
  background: '#FAF8F3',
  primaryColor: '#EFEAE0',
  primaryBorderColor: '#8C8577',
  primaryTextColor: '#1F1D19',
  secondaryColor: '#E6EFEA',
  secondaryBorderColor: '#4D6E5D',
  secondaryTextColor: '#1F1D19',
  tertiaryColor: '#F4ECE4',
  tertiaryBorderColor: '#B45F3E',
  tertiaryTextColor: '#1F1D19',
  lineColor: '#5E5A51',
  textColor: '#1F1D19',
  mainBkg: '#EFEAE0',
  nodeBorder: '#8C8577',
  clusterBkg: '#F5F2EB',
  clusterBorder: '#C9C3B6',
  defaultLinkColor: '#5E5A51',
  edgeLabelBackground: '#FAF8F3',
  titleColor: '#1F1D19',
  actorBkg: '#EFEAE0',
  actorBorder: '#8C8577',
  actorTextColor: '#1F1D19',
  actorLineColor: '#8C8577',
  signalColor: '#5E5A51',
  signalTextColor: '#1F1D19',
  labelBoxBkgColor: '#F5F2EB',
  labelBoxBorderColor: '#C9C3B6',
  labelTextColor: '#1F1D19',
  loopTextColor: '#3D3A34',
  noteBkgColor: '#F7EEDB',
  noteBorderColor: '#B89648',
  noteTextColor: '#2E2614',
  activationBkgColor: '#E8DDD0',
  activationBorderColor: '#B45F3E',
  sectionBkgColor: '#F5F2EB',
  altSectionBkgColor: '#EFEAE0',
  gridColor: '#DDD7CA',
  fontFamily: FONT_FAMILY,
  fontSize: '14px',
};

const DARK_VARS = {
  background: '#181715',
  primaryColor: '#262420',
  primaryBorderColor: '#706A5E',
  primaryTextColor: '#F0EDE6',
  secondaryColor: '#1F2A24',
  secondaryBorderColor: '#6B8F7A',
  secondaryTextColor: '#F0EDE6',
  tertiaryColor: '#2E221D',
  tertiaryBorderColor: '#C97856',
  tertiaryTextColor: '#F0EDE6',
  lineColor: '#A6A297',
  textColor: '#F0EDE6',
  mainBkg: '#262420',
  nodeBorder: '#706A5E',
  clusterBkg: '#1E1D1A',
  clusterBorder: '#434039',
  defaultLinkColor: '#A6A297',
  edgeLabelBackground: '#181715',
  titleColor: '#F0EDE6',
  actorBkg: '#262420',
  actorBorder: '#706A5E',
  actorTextColor: '#F0EDE6',
  actorLineColor: '#706A5E',
  signalColor: '#A6A297',
  signalTextColor: '#F0EDE6',
  labelBoxBkgColor: '#1E1D1A',
  labelBoxBorderColor: '#434039',
  labelTextColor: '#F0EDE6',
  loopTextColor: '#D4CFC4',
  noteBkgColor: '#332B1B',
  noteBorderColor: '#B59449',
  noteTextColor: '#F3E6C4',
  activationBkgColor: '#362821',
  activationBorderColor: '#C97856',
  sectionBkgColor: '#1E1D1A',
  altSectionBkgColor: '#262420',
  gridColor: '#3A3731',
  fontFamily: FONT_FAMILY,
  fontSize: '14px',
};

export function getMermaidConfig(theme = 'light') {
  const isDark = theme === 'dark';
  return {
    startOnLoad: false,
    securityLevel: 'strict',
    suppressErrorRendering: true,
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

export async function renderSafeMermaid(id, source, theme = 'light') {
  const cleaned = sanitizeMermaidSource(source);
  if (!cleaned) {
    throw new Error('Diagram source is empty.');
  }

  const { default: mermaid } = await import('mermaid');
  mermaid.initialize(getMermaidConfig(theme));

  const safeId = `df-mermaid-${String(id || 'diagram').replace(/[^a-zA-Z0-9_-]/g, '-')}`;

  try {
    const result = await mermaid.render(safeId, cleaned);
    return { svg: result.svg, bindFunctions: result.bindFunctions };
  } catch (err) {
    if (typeof document !== 'undefined') {
      for (const elId of [safeId, `d${safeId}`]) {
        const stray = document.getElementById(elId);
        if (stray && stray.parentElement === document.body) {
          stray.remove();
        }
      }
    }
    throw err;
  }
}
