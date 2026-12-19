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
  for (const key of cache.keys()) {
    if (key.startsWith(urlPrefix)) {
      cache.delete(key);
    }
  }
}

export function clearCache() {
  cache.clear();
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
}

function hasAuthorizationHeader(headers) {
  if (!headers) return false;
  if (typeof headers.has === 'function') {
    return headers.has('Authorization') || headers.has('authorization');
  }
  return Object.keys(headers).some(
    (key) => key.toLowerCase() === 'authorization' && headers[key] !== undefined && headers[key] !== null
  );
}

function isExemptLocation(pathname) {
  if (!pathname) return false;
  if (EXEMPT_PATH_EXACT.has(pathname)) return true;
  return pathname.startsWith('/reset-password/');
}

function isExemptRequestUrl(url) {
  if (!url) return false;
  return EXEMPT_REQUEST_PATHS.some((path) => url.includes(path));
}

/* ── Request interceptor ────────────────────────────────────── */
apiClient.interceptors.request.use((config) => {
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
      setCache(cacheKey(res.config.url, res.config.params), res);
    }
    return res;
  },
  (err) => {
    const status = err.response?.status;
    const data = err.response?.data;
    const message =
      data?.message ||
      data?.errors?.[0]?.msg ||
      data?.errors?.[0]?.message ||
      data?.error ||
      err.message ||
      'Something went wrong';

    if (status === 401) {
      safeClearSession();
      clearCache();
      if (typeof window !== 'undefined') {
        const pathname = window.location.pathname;
        const reqUrl = err.config?.url || '';
        if (!isExemptLocation(pathname) && !isExemptRequestUrl(reqUrl)) {
          window.location.href = '/login';
        }
      }
    }

    const apiError = new Error(message);
    apiError.status = status;
    apiError.code = data?.code || err.code;
    apiError.data = data;
    apiError.details = data?.errors || data?.details;
    apiError.response = err.response;

    return Promise.reject(apiError);
  }
);

/* ── Short-circuit GET cache wrapper ────────────────────────── */
const _get = apiClient.get.bind(apiClient);
apiClient.get = (url, config = {}) => {
  if (config.cache !== false) {
    const key = cacheKey(url, config.params);
    const cached = getCache(key);
    if (cached) return Promise.resolve(cached);
  }
  return _get(url, config);
};

export default apiClient;
