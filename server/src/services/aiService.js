const Groq = require('groq-sdk');

const MODEL = (process.env.GROQ_MODEL || 'openai/gpt-oss-120b').trim() || 'openai/gpt-oss-120b';
const REQUEST_TIMEOUT_MS = 38_000;
const RETRY_BACKOFF_MS = 600;
const MAX_RETRY_DELAY_MS = 5_000;
const MAX_HISTORY_MESSAGES = 20;
const MAX_HISTORY_CONTENT_LENGTH = 4000;
const ALLOWED_ROLES = new Set(['user', 'assistant']);

let groqClient = null;
let groqClientKey = null;

const getGroqClient = () => {
  const key = process.env.GROQ_API_KEY;
  if (!key || key.startsWith('PASTE_YOUR') || key === 'your_groq_api_key') {
    throw Object.assign(
      new Error('Groq API key is not configured. Add your GROQ_API_KEY to server/.env'),
      { statusCode: 503, expose: true }
    );
  }

  if (!groqClient || groqClientKey !== key) {
    groqClient = new Groq({
      apiKey: key,
      timeout: REQUEST_TIMEOUT_MS,
      maxRetries: 0,
    });
    groqClientKey = key;
  }

  return groqClient;
};

const sanitizeHistory = (history) => {
  if (!Array.isArray(history)) return [];

  const sanitized = [];
  for (const entry of history) {
    if (!entry || typeof entry !== 'object') continue;
    if (!ALLOWED_ROLES.has(entry.role)) continue;
    if (entry.content === null || entry.content === undefined) continue;

    const content = String(entry.content).trim().slice(0, MAX_HISTORY_CONTENT_LENGTH);
    if (!content) continue;

    sanitized.push({ role: entry.role, content });
  }

  return sanitized.slice(-MAX_HISTORY_MESSAGES);
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const getErrorStatus = (err) => err?.status ?? err?.statusCode ?? null;

const isTransientError = (err) => {
  const status = getErrorStatus(err);
  return status === 429 || status === 503;
};

const sanitizeUpstreamMessage = (raw) =>
  String(raw || '')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/\bgsk_[A-Za-z0-9_-]+/gi, 'gsk_[REDACTED]')
    .replace(/\bsk-[A-Za-z0-9_-]+/gi, 'sk-[REDACTED]')
    .replace(/\bgh[pousr]_[A-Za-z0-9_]+/gi, 'gh_[REDACTED]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);

const parseRetryAfterMs = (err) => {
  const raw =
    err?.headers?.get?.('retry-after') ??
    err?.headers?.['retry-after'] ??
    err?.headers?.['Retry-After'] ??
    err?.response?.headers?.get?.('retry-after') ??
    err?.response?.headers?.['retry-after'] ??
    err?.response?.headers?.['Retry-After'];

  if (raw === undefined || raw === null || raw === '') {
    return RETRY_BACKOFF_MS;
  }

  const str = String(raw).trim();
  const seconds = Number(str);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(MAX_RETRY_DELAY_MS, Math.max(0, Math.round(seconds * 1000)));
  }

  const targetTime = Date.parse(str);
  if (Number.isFinite(targetTime)) {
    return Math.min(MAX_RETRY_DELAY_MS, Math.max(0, targetTime - Date.now()));
  }

  return RETRY_BACKOFF_MS;
};

const mapGroqError = (err) => {
  const status = getErrorStatus(err);
  const message = String(err?.message || '');
  const sanitized = sanitizeUpstreamMessage(message);

  console.warn(`[ai] Groq error (status=${status ?? 'unknown'}): ${sanitized || 'No message'}`);

  if (status === 401 || /invalid api key/i.test(message)) {
    return Object.assign(
      new Error('Invalid Groq API key. Get a free key at console.groq.com'),
      { statusCode: 401, expose: true }
    );
  }
  if (status === 429) {
    return Object.assign(
      new Error('Groq rate limit reached. Please wait a moment and try again.'),
      { statusCode: 429, expose: true }
    );
  }
  if (
    status === 503 ||
    err?.name === 'AbortError' ||
    err?.name === 'APIConnectionTimeoutError' ||
    /timed? ?out/i.test(message)
  ) {
    return Object.assign(
      new Error('AI service is temporarily unavailable. Please try again shortly.'),
      { statusCode: 503, expose: true }
    );
  }
  if (err?.statusCode === 502 || err?.statusCode === 503) {
    if (err.expose === true) {
      return err;
    }
    return Object.assign(
      new Error('AI service is temporarily unavailable. Please try again shortly.'),
      { statusCode: err.statusCode, expose: true }
    );
  }
  return Object.assign(
    new Error('AI provider request failed. Please try again.'),
    { statusCode: 502, expose: true }
  );
};

const callGroq = async (userMessage, systemPrompt, history = [], requireJson = false) => {
  const groq = getGroqClient();

  const messages = [
    { role: 'system', content: String(systemPrompt ?? '') },
    ...sanitizeHistory(history),
    { role: 'user', content: String(userMessage ?? '') },
  ];

  const options = {
    model: MODEL,
    messages,
    temperature: 0.4,
    max_tokens: 8192,
  };

  if (requireJson) {
    // Note: json_object mode removed - causes silent failures with large outputs.
    // Prompt instructions and safe linear-time JSON extraction in controllers handle parsing.
  }

  let response;
  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      response = await groq.chat.completions.create(options, { timeout: REQUEST_TIMEOUT_MS });
      lastError = null;
      break;
    } catch (err) {
      lastError = err;
      if (attempt === 0 && isTransientError(err)) {
        const retryDelayMs = parseRetryAfterMs(err);
        console.warn(`[ai] Transient Groq error (status=${getErrorStatus(err)}), retrying once in ${retryDelayMs}ms`);
        await sleep(retryDelayMs);
        continue;
      }
      throw mapGroqError(err);
    }
  }

  if (lastError) {
    throw mapGroqError(lastError);
  }

  const choice = response?.choices?.[0];
  const content = choice?.message?.content;
  if (!content) {
    throw Object.assign(new Error('Empty response from AI provider'), { statusCode: 502, expose: true });
  }

  if (choice.finish_reason === 'length') {
    console.warn(`[ai] Completion truncated (finish_reason=length, model=${MODEL}, chars=${content.length})`);
    if (requireJson) {
      throw Object.assign(
        new Error('AI response was truncated before completing JSON output. Please try a smaller or more focused request.'),
        { statusCode: 502, expose: true }
      );
    }
  }

  return content;
};

module.exports = { callGroq, sanitizeHistory, MODEL, mapGroqError, parseRetryAfterMs };
