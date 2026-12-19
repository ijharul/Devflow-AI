const FORBIDDEN_TAGS = new Set([
  'script',
  'iframe',
  'object',
  'embed',
  'link',
  'meta',
  'base',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'animate',
  'set',
  'animatetransform',
  'animatemotion',
  'animatecolor',
  'handler',
  'listener',
  'mpath',
  'feimage',
]);

const URL_ATTRS = new Set([
  'href',
  'xlink:href',
  'src',
  'action',
  'formaction',
  'poster',
  'background',
  'data',
  'xml:base',
  'ping',
  'cite',
]);

const ALWAYS_STRIP_ATTRS = new Set(['srcdoc', 'formaction', 'srcset']);

const PAINT_URL_ATTRS = new Set([
  'fill',
  'stroke',
  'filter',
  'clip-path',
  'mask',
  'marker-start',
  'marker-mid',
  'marker-end',
  'cursor',
]);

const SVG_NS = 'http://www.w3.org/2000/svg';
const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpe?g|gif|webp);/;
const UNSAFE_SCHEME_PREFIX_RE = /^(?:javascript|vbscript|blob|file):/;
const UNSAFE_DATA_PREFIX_RE = /^data:(?:application\/xhtml\+xml|text\/xml|text\/html|image\/svg\+xml)/;
const ANY_SCHEME_BEFORE_PATH_RE = /^[^/?#]*:/;
const CLOSE_STYLE_RE = /<\/\s*style/i;
const UNSAFE_CSS_NORMALIZED_RE =
  /(url\(|@import|expression\(|javascript:|vbscript:|behavior:|-moz-binding)/;
const CSS_URL_FN_RE = /url\s*\(([^)]*)\)/gi;

function decodeBasicHtmlEntities(value) {
  return value.replace(/&(?:#x([0-9a-f]+)|#([0-9]+)|(colon|tab|newline|amp));?/gi, (match, hex, dec, named) => {
    if (hex) {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    if (dec) {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    switch (named.toLowerCase()) {
      case 'colon':
        return ':';
      case 'tab':
        return '\t';
      case 'newline':
        return '\n';
      case 'amp':
        return '&';
      default:
        return match;
    }
  });
}

function stripControlAndWhitespace(raw) {
  const str = String(raw ?? '');
  let out = '';
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code > 0x20 && code !== 0x7f) {
      out += str[i];
    }
  }
  return out.toLowerCase();
}

function hasUnsafeCss(rawCss) {
  const value = String(rawCss ?? '');
  if (!value) return false;
  if (value.includes('\\') || CLOSE_STYLE_RE.test(value)) return true;
  const normalized = stripControlAndWhitespace(decodeBasicHtmlEntities(value));
  return UNSAFE_CSS_NORMALIZED_RE.test(normalized);
}

function hasUnsafePaintUrl(rawValue) {
  const value = String(rawValue ?? '');
  const normalized = stripControlAndWhitespace(decodeBasicHtmlEntities(value));
  if (!normalized.includes('url(')) return false;

  CSS_URL_FN_RE.lastIndex = 0;
  let match = CSS_URL_FN_RE.exec(value);
  let found = false;
  while (match !== null) {
    found = true;
    const rawTarget = match[1].trim().replace(/^['"]|['"]$/g, '');
    const target = stripControlAndWhitespace(decodeBasicHtmlEntities(rawTarget));
    if (!target.startsWith('#')) {
      return true;
    }
    match = CSS_URL_FN_RE.exec(value);
  }
  return !found;
}

export function isUnsafeSvgUrl(value) {
  if (value == null) return false;
  if (typeof value !== 'string') return true;

  // Decode entities once more if nested (e.g. &amp;#58;) before normalizing.
  let decoded = value;
  for (let i = 0; i < 2; i += 1) {
    const next = decodeBasicHtmlEntities(decoded);
    if (next === decoded) break;
    decoded = next;
  }

  const normalized = stripControlAndWhitespace(decoded);
  if (!normalized || normalized.startsWith('#')) return false;
  if (UNSAFE_SCHEME_PREFIX_RE.test(normalized) || UNSAFE_DATA_PREFIX_RE.test(normalized)) {
    return true;
  }
  if (normalized.startsWith('http://') || normalized.startsWith('https://')) {
    return false;
  }
  if (SAFE_DATA_IMAGE_RE.test(normalized)) {
    return false;
  }
  if (normalized.startsWith('//') || normalized.startsWith('\\')) {
    return true;
  }
  if (ANY_SCHEME_BEFORE_PATH_RE.test(normalized)) {
    return true;
  }
  return false;
}

function sanitizeElementAttributes(el) {
  const attrs = Array.from(el.attributes);
  for (const attr of attrs) {
    const name = attr.name.toLowerCase();
    const localName = (attr.localName || '').toLowerCase();

    if (name.startsWith('on') || ALWAYS_STRIP_ATTRS.has(name) || ALWAYS_STRIP_ATTRS.has(localName)) {
      el.removeAttribute(attr.name);
      continue;
    }

    if (name === 'style' || localName === 'style') {
      if (hasUnsafeCss(attr.value)) {
        el.removeAttribute(attr.name);
      }
      continue;
    }

    if (URL_ATTRS.has(name) || URL_ATTRS.has(localName)) {
      if (isUnsafeSvgUrl(attr.value)) {
        el.removeAttribute(attr.name);
      }
      continue;
    }

    if (PAINT_URL_ATTRS.has(name) || PAINT_URL_ATTRS.has(localName)) {
      if (hasUnsafePaintUrl(attr.value)) {
        el.removeAttribute(attr.name);
      }
    }
  }
}

export function sanitizeSvgElement(svgEl) {
  if (
    !svgEl ||
    svgEl.nodeType !== 1 ||
    (svgEl.localName || svgEl.tagName || '').toLowerCase() !== 'svg'
  ) {
    return null;
  }

  sanitizeElementAttributes(svgEl);

  const descendants = Array.from(svgEl.querySelectorAll('*'));
  for (const el of descendants) {
    if (!el.parentNode) continue;

    const tagName = (el.localName || el.tagName || '').toLowerCase();
    if (FORBIDDEN_TAGS.has(tagName)) {
      el.remove();
      continue;
    }

    if (tagName === 'style') {
      if (el.children.length > 0 || hasUnsafeCss(el.textContent)) {
        el.remove();
        continue;
      }
      sanitizeElementAttributes(el);
      continue;
    }

    sanitizeElementAttributes(el);
  }

  if (!svgEl.getAttribute('xmlns')) {
    svgEl.setAttribute('xmlns', SVG_NS);
  }

  return svgEl;
}

export function sanitizeSvgMarkup(svgString) {
  if (typeof svgString !== 'string' || !svgString.trim()) return '';
  if (typeof DOMParser === 'undefined' || typeof XMLSerializer === 'undefined') return '';

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgString, 'image/svg+xml');
    if (doc.querySelector('parsererror')) return '';

    const root = doc.documentElement;
    if (!root || (root.localName || root.tagName || '').toLowerCase() !== 'svg') {
      return '';
    }
    if (root.namespaceURI && root.namespaceURI !== SVG_NS) {
      return '';
    }

    const sanitized = sanitizeSvgElement(root);
    if (!sanitized) return '';

    return new XMLSerializer().serializeToString(sanitized);
  } catch {
    return '';
  }
}
