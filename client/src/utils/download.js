const MAX_FILENAME_LENGTH = 120;
const WINDOWS_RESERVED_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

function stripControlChars(value) {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      out += value[i];
    }
  }
  return out;
}

export function sanitizeFilename(name, fallback = 'download') {
  const safeFallback = String(fallback || 'download').trim() || 'download';
  let cleaned = stripControlChars(String(name ?? ''));

  cleaned = cleaned
    .replace(/[\\/]+/g, '-')
    .replace(/\.\.+/g, '')
    .replace(/[<>:"|?*]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[\s.-]+|[\s.-]+$/g, '');

  if (cleaned.length > MAX_FILENAME_LENGTH) {
    const lastDot = cleaned.lastIndexOf('.');
    if (lastDot > 0 && cleaned.length - lastDot <= 12) {
      const ext = cleaned.slice(lastDot);
      const base = cleaned.slice(0, MAX_FILENAME_LENGTH - ext.length).replace(/[\s.-]+$/g, '');
      cleaned = `${base}${ext}`;
    } else {
      cleaned = cleaned.slice(0, MAX_FILENAME_LENGTH).replace(/[\s.-]+$/g, '');
    }
  }

  cleaned = cleaned.replace(/^[\s.-]+|[\s.-]+$/g, '');
  if (!cleaned) return safeFallback;
  if (WINDOWS_RESERVED_RE.test(cleaned)) return `_${cleaned}`;
  return cleaned;
}

export function downloadBlob(blob, filename) {
  if (!blob || typeof document === 'undefined' || typeof URL === 'undefined') return;
  const safeName = sanitizeFilename(filename);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeName;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 2000);
}

export function downloadTextFile(content, filename, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content ?? ''], { type: mimeType });
  downloadBlob(blob, filename);
}
