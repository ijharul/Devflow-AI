import axios from 'axios';
import { API_BASE_URL } from '../utils/apiBase';

const TOKEN_KEY = 'devflow_token';
const USER_KEY = 'devflow_user';
const CACHE_TTL = 60_000;
const MAX_CACHE_SIZE = 200;

const EXEMPT_PATH_EXACT = new Set(['/login', '/register', '/auth/callback', '/reset-password']);
const EXEMPT_REQUEST_PATHS = ['/auth/login', '/auth/register', '/auth/reset-password', '/auth/forgot-password'];

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 90000,
});

/* ── In-memory GET cache (TTL + insertion-order FIFO) ───────── */
const cache = new Map();
let cacheEpoch = 0;
let invalidationSeq = 0;
const invalidatedPrefixes = new Map();
const MAX_INVALIDATION_AGE = 120_000;

function normalizeCachePrefix(value = '') {
  return String(value || '').trim().replace(/^\/+/, '');
}

function pruneInvalidatedPrefixes(now) {
  if (invalidatedPrefixes.size <= 100) return;
  for (const [prefix, entry] of invalidatedPrefixes.entries()) {
    if (now - entry.ts > MAX_INVALIDATION_AGE) {
      invalidatedPrefixes.delete(prefix);
    }
  }
}

function isStaleCacheWrite(key, reqEpoch, reqSeq) {
  if (reqEpoch !== cacheEpoch) return true;
  const normalizedKey = normalizeCachePrefix(key);
  for (const [prefix, entry] of invalidatedPrefixes.entries()) {
    if (entry.seq > reqSeq && normalizedKey.startsWith(prefix)) {
      return true;
    }
  }
  return false;
}

function serializeParams(params) {
  if (!params) return '';
  if (typeof URLSearchParams !== 'undefined' && params instanceof URLSearchParams) {
    const pairs = [];
    for (const [key, value] of params.entries()) {
      pairs.push([key, value]);
    }
    pairs.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
    return new URLSearchParams(pairs).toString();
  }
  if (typeof params === 'string') return params;

  const sp = new URLSearchParams();
  const keys = Object.keys(params).sort();
  for (const key of keys) {
    const value = params[key];
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== undefined && item !== null) {
          sp.append(key, String(item));
        }
      }
    } else {
      sp.append(key, String(value));
    }
  }
  return sp.toString();
}

function cacheKey(url = '', params) {
  const query = serializeParams(params);
  return query ? `${url}?${query}` : String(url);
}

function getCache(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > CACHE_TTL) {
    cache.delete(key);
    return null;
  }
  return entry.data;
}

function setCache(key, data) {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, { data, ts: Date.now() });
  while (cache.size > MAX_CACHE_SIZE) {
    const oldestKey = cache.keys().next().value;
    cache.delete(oldestKey);
  }
}

export function invalidateCache(urlPrefix = '') {
  const prefix = normalizeCachePrefix(urlPrefix);
  if (!prefix) {
    clearCache();
    return;
  }
  const now = Date.now();
  pruneInvalidatedPrefixes(now);
  invalidatedPrefixes.set(prefix, { seq: ++invalidationSeq, ts: now });
  for (const key of cache.keys()) {
    if (normalizeCachePrefix(key).startsWith(prefix)) {
      cache.delete(key);
    }
  }
}

export function clearCache() {
  cacheEpoch += 1;
  invalidatedPrefixes.clear();
  cache.clear();
}

let unauthorizedHandler = null;
let unauthorizedFired = false;

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = typeof fn === 'function' ? fn : null;
  if (!unauthorizedHandler) {
    unauthorizedFired = false;
  }
}

export function resetUnauthorizedState() {
  unauthorizedFired = false;
}

export function clearChatThreadKeys() {
  try {
    if (typeof localStorage === 'undefined') return;
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith('devflow_chat_thread')) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

function safeGetToken() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_KEY) : null;
  } catch {
    return null;
  }
}

function safeClearSession() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
  clearChatThreadKeys();
}

function isNonEmptyAuthValue(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/^bearer$/i.test(trimmed)) return false;
  return true;
}

function hasAuthorizationHeader(headers) {
  if (!headers) return false;
  if (typeof headers.get === 'function') {
    const val = headers.get('Authorization') ?? headers.get('authorization');
    return isNonEmptyAuthValue(val);
  }
  return Object.keys(headers).some(
    (key) => key.toLowerCase() === 'authorization' && isNonEmptyAuthValue(headers[key])
  );
}

function normalizePathname(pathname = '') {
  if (!pathname) return '';
  const trimmed = String(pathname).trim();
  if (!trimmed) return '';
  if (trimmed === '/') return '/';
  return trimmed.replace(/\/+$/, '') || '/';
}

function isExemptLocation(pathname) {
  const normalized = normalizePathname(pathname);
  if (!normalized) return false;
  if (EXEMPT_PATH_EXACT.has(normalized)) return true;
  return normalized.startsWith('/reset-password/');
}

function isExemptRequestUrl(url) {
  if (!url || typeof url !== 'string') return false;
  let pathname = '';
  try {
    const parsed = new URL(url, 'http://placeholder');
    pathname = parsed.pathname || '';
  } catch {
    pathname = url.split(/[?#]/, 1)[0] || '';
  }
  pathname = normalizePathname(pathname);
  if (pathname.startsWith('/api/')) {
    pathname = pathname.slice(4);
  }
  return EXEMPT_REQUEST_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

function extractFirstFieldError(data) {
  const first = Array.isArray(data?.errors) ? data.errors[0] : null;
  if (typeof first === 'string' && first.trim()) return first.trim();
  if (first && typeof first === 'object') {
    const msg = first.msg || first.message;
    if (typeof msg === 'string' && msg.trim()) return msg.trim();
  }
  return '';
}

/* ── Request interceptor ────────────────────────────────────── */
apiClient.interceptors.request.use((config) => {
  if (config._cacheEpoch === undefined) {
    config._cacheEpoch = cacheEpoch;
    config._cacheSeq = invalidationSeq;
  }
  const token = safeGetToken();
  if (token && !hasAuthorizationHeader(config.headers)) {
    if (config.headers && typeof config.headers.set === 'function') {
      config.headers.set('Authorization', `Bearer ${token}`);
    } else {
      config.headers = { ...config.headers, Authorization: `Bearer ${token}` };
    }
  }
  return config;
});

/* ── Response interceptor ───────────────────────────────────── */
apiClient.interceptors.response.use(
  (res) => {
    const method = (res.config?.method || 'get').toLowerCase();
    if (method === 'get' && res.config?.cache !== false) {
      const key = cacheKey(res.config.url, res.config.params);
      const reqEpoch = res.config?._cacheEpoch;
      const reqSeq = res.config?._cacheSeq ?? 0;
      if (reqEpoch === undefined || !isStaleCacheWrite(key, reqEpoch, reqSeq)) {
        setCache(key, res);
      }
    }
    return res;
  },
  (err) => {
    const status = err?.response?.status;
    const data = err?.response?.data;
    const rawMessage = typeof data?.message === 'string' ? data.message.trim() : '';
    const firstFieldError = extractFirstFieldError(data);
    const message =
      (rawMessage === 'Validation failed' && firstFieldError) ||
      rawMessage ||
      firstFieldError ||
      (typeof data?.error === 'string' ? data.error.trim() : '') ||
      err?.message ||
      'Something went wrong';

    const apiError = new Error(message);
    if (err?.name) apiError.name = err.name;
    apiError.status = status;
    apiError.code = data?.code || err?.code;
    apiError.data = data;
    apiError.details = data?.errors || data?.details;
    apiError.response = err?.response;

    if (status === 401) {
      const reqUrl = err?.config?.url || '';
      const exemptReq = isExemptRequestUrl(reqUrl);
      const pathname = typeof window !== 'undefined' ? window.location.pathname : '';
      const exemptLoc = isExemptLocation(pathname);
      if (!exemptReq) {
        const hadToken = Boolean(safeGetToken());
        safeClearSession();
        clearCache();
        if (!exemptLoc && !unauthorizedFired) {
          if (typeof unauthorizedHandler === 'function') {
            unauthorizedFired = true;
            try {
              unauthorizedHandler(apiError);
            } catch {
              // Preserve apiError rejection even if handler throws
            }
          } else if (typeof window !== 'undefined' && hadToken) {
            unauthorizedFired = true;
            window.location.href = '/login';
          }
        }
      }
    }

    return Promise.reject(apiError);
  }
);

/* ── Short-circuit GET cache wrapper ────────────────────────── */
const _get = apiClient.get.bind(apiClient);
apiClient.get = (url, config = {}) => {
  const cfg = config || {};
  if (cfg.cache !== false) {
    const key = cacheKey(url, cfg.params);
    const cached = getCache(key);
    if (cached) return Promise.resolve(cached);
  }
  return _get(url, {
    ...cfg,
    _cacheEpoch: cfg._cacheEpoch ?? cacheEpoch,
    _cacheSeq: cfg._cacheSeq ?? invalidationSeq,
  });
};

export default apiClient;
