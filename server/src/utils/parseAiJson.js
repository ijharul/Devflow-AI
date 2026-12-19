const MAX_FENCED_CANDIDATES = 10;
const MAX_OBJECT_CANDIDATES = 30;

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const escapeControlCharsInJsonStrings = (str) => {
  if (typeof str !== 'string' || str.length === 0) return '';

  let inString = false;
  let escaped = false;
  let lastIndex = 0;
  let parts = null;

  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i];

    if (!inString) {
      if (ch === '"') {
        inString = true;
      }
      continue;
    }

    if (escaped) {
      escaped = false;
      continue;
    }

    if (ch === '\\') {
      escaped = true;
      continue;
    }

    if (ch === '"') {
      inString = false;
      continue;
    }

    const code = str.charCodeAt(i);
    if (code < 0x20) {
      if (!parts) parts = [];
      parts.push(str.slice(lastIndex, i));

      if (code === 0x0a) {
        parts.push('\\n');
      } else if (code === 0x0d) {
        parts.push('\\r');
      } else if (code === 0x09) {
        parts.push('\\t');
      } else {
        parts.push(`\\u${code.toString(16).padStart(4, '0')}`);
      }
      lastIndex = i + 1;
    }
  }

  if (!parts) return str;
  parts.push(str.slice(lastIndex));
  return parts.join('');
};

const findBalancedObjectEnd = (str, startIndex) => {
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = startIndex; i < str.length; i += 1) {
    const ch = str[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return i;
      }
    }
  }

  return -1;
};

const extractJsonCandidates = (text) => {
  if (typeof text !== 'string') return [];

  const candidates = [];
  const seen = new Set();
  const addCandidate = (value) => {
    const trimmed = value.trim();
    if (!trimmed || seen.has(trimmed)) return false;
    seen.add(trimmed);
    candidates.push(trimmed);
    return true;
  };

  // 1. Collect markdown fenced block bodies first (cap separately so nested fences inside JSON strings cannot starve object scanning)
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  let fencedCount = 0;
  let match;
  while ((match = fenceRegex.exec(text)) !== null && fencedCount < MAX_FENCED_CANDIDATES) {
    const body = match[1].trim();
    if (body && body.includes('{')) {
      if (addCandidate(body)) {
        fencedCount += 1;
      }
    }
  }

  // 2. Collect balanced {...} spans across the full text, advancing from start + 1 if unclosed or invalid
  let objectCount = 0;
  let searchFrom = 0;
  while (objectCount < MAX_OBJECT_CANDIDATES) {
    const start = text.indexOf('{', searchFrom);
    if (start === -1) break;

    const end = findBalancedObjectEnd(text, start);
    if (end !== -1) {
      if (addCandidate(text.slice(start, end + 1))) {
        objectCount += 1;
      }
    }
    searchFrom = start + 1;
  }

  return candidates;
};

const tryParseJson = (candidate) => {
  try {
    return { ok: true, value: JSON.parse(candidate) };
  } catch {
    try {
      return { ok: true, value: JSON.parse(escapeControlCharsInJsonStrings(candidate)) };
    } catch {
      return { ok: false, value: undefined };
    }
  }
};

const createParseError = (label) =>
  Object.assign(
    new Error(`Failed to parse valid JSON object from ${label}. Please try again.`),
    { statusCode: 502, expose: true }
  );

const parseAiJson = (raw, label = 'AI response') => {
  if (typeof raw !== 'string') {
    throw createParseError(label);
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    throw createParseError(label);
  }

  // Reject top-level JSON arrays directly so we never extract an inner element object
  if (trimmed.startsWith('[')) {
    const direct = tryParseJson(trimmed);
    if (direct.ok && Array.isArray(direct.value)) {
      throw createParseError(label);
    }
  }

  // Also reject a standalone fenced JSON array
  const soleFenceMatch = /^```(?:json)?\s*([\s\S]*?)```$/i.exec(trimmed);
  if (soleFenceMatch) {
    const fencedBody = soleFenceMatch[1].trim();
    if (fencedBody.startsWith('[')) {
      const fenced = tryParseJson(fencedBody);
      if (fenced.ok && Array.isArray(fenced.value)) {
        throw createParseError(label);
      }
    }
  }

  const candidates = extractJsonCandidates(trimmed);
  for (const candidate of candidates) {
    const parsed = tryParseJson(candidate);
    if (parsed.ok && isPlainObject(parsed.value)) {
      return parsed.value;
    }
  }

  throw createParseError(label);
};

module.exports = { parseAiJson, extractJsonCandidates, escapeControlCharsInJsonStrings };
