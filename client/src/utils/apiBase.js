function normalizeBaseUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '/api';
  const withoutTrailing = trimmed.replace(/\/+$/, '');
  return withoutTrailing || '/';
}

const rawBaseUrl = import.meta.env.DEV
  ? '/api'
  : (import.meta.env.VITE_API_URL || '/api');

export const API_BASE_URL = normalizeBaseUrl(rawBaseUrl);

export function buildApiUrl(path = '') {
  const rawPath = String(path ?? '').trim();
  if (!rawPath) return API_BASE_URL;
  const cleanPath = rawPath.replace(/^\/+/, '');
  if (!cleanPath) return API_BASE_URL;
  const base = API_BASE_URL === '/' ? '' : API_BASE_URL;
  return `${base}/${cleanPath}`;
}
