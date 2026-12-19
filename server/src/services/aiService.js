const Groq = require('groq-sdk');

const MODEL = 'llama-3.3-70b-versatile';
const REQUEST_TIMEOUT_MS = 60000;
const RETRY_BACKOFF_MS = 600;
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
      { statusCode: 503 }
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

const mapGroqError = (err) => {
  const status = getErrorStatus(err);
  const message = String(err?.message || '');

  if (status === 401 || /invalid api key/i.test(message)) {
    return Object.assign(
      new Error('Invalid Groq API key. Get a free key at console.groq.com'),
      { statusCode: 401 }
    );
  }
  if (status === 429) {
    return Object.assign(
      new Error('Groq rate limit reached. Please wait a moment and try again.'),
      { statusCode: 429 }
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
      { statusCode: 503 }
    );
  }
  if (err?.statusCode === 502 || err?.statusCode === 503) {
    return err;
  }
  return Object.assign(
    new Error('AI provider request failed. Please try again.'),
    { statusCode: 502 }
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
        console.warn(`[ai] Transient Groq error (status=${getErrorStatus(err)}), retrying once in ${RETRY_BACKOFF_MS}ms`);
        await sleep(RETRY_BACKOFF_MS);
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
    throw Object.assign(new Error('Empty response from AI provider'), { statusCode: 502 });
  }

  if (choice.finish_reason === 'length') {
    console.warn(`[ai] Completion truncated (finish_reason=length, model=${MODEL}, chars=${content.length})`);
  }

  return content;
};

module.exports = { callGroq, sanitizeHistory };
