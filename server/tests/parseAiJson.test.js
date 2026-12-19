const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  parseAiJson,
  extractJsonCandidates,
  escapeControlCharsInJsonStrings,
} = require('../src/utils/parseAiJson');

describe('parseAiJson utility', () => {
  it('extracts valid JSON object after prose containing braces', () => {
    const raw = 'Note: use {id} format in routes.\n{"overview": "ok", "count": 2}';
    const result = parseAiJson(raw);
    assert.deepEqual(result, { overview: 'ok', count: 2 });
  });

  it('recovers valid JSON object after an unclosed brace in prose', () => {
    const raw = 'See {foo: bar and then {"ok": true, "mode": "safe"}';
    const result = parseAiJson(raw);
    assert.deepEqual(result, { ok: true, mode: 'safe' });
  });

  it('parses markdown fenced JSON blocks with or without json tag', () => {
    const tagged = 'Here you go:\n```json\n{"title": "Design A"}\n```\nDone.';
    assert.deepEqual(parseAiJson(tagged), { title: 'Design A' });

    const untagged = 'Result:\n```\n{"title": "Design B"}\n```';
    assert.deepEqual(parseAiJson(untagged), { title: 'Design B' });
  });

  it('escapes raw control chars inside JSON strings without double-escaping existing escapes', () => {
    const input = '{"line":"first\nsecond\tthird\r\\n\\"quoted\\""}';
    const escaped = escapeControlCharsInJsonStrings(input);
    assert.equal(escaped, '{"line":"first\\nsecond\\tthird\\r\\n\\"quoted\\""}');
    assert.deepEqual(parseAiJson(input), { line: 'first\nsecond\tthird\r\n"quoted"' });
  });

  it('does not let nested markdown fences inside JSON strings starve balanced object extraction', () => {
    const fences = Array.from({ length: 12 }, (_, i) => `\`\`\`bash\necho ${i}\n\`\`\``).join('\n');
    const raw = `{"deploymentGuide": "${fences}", "ok": true}`;
    const result = parseAiJson(raw);
    assert.equal(result.ok, true);
    assert.ok(result.deploymentGuide.includes('echo 0'));
  });

  it('rejects top-level and standalone fenced arrays with 502 expose=true', () => {
    for (const input of ['[1, 2, 3]', '[{"a": 1}]', '```json\n[{"a": 1}]\n```']) {
      assert.throws(
        () => parseAiJson(input, 'test payload'),
        (err) => err.statusCode === 502 && err.expose === true && err.message.includes('test payload')
      );
    }
  });

  it('throws 502 with expose=true on non-string, empty, primitive, or garbage inputs', () => {
    for (const input of [null, undefined, 42, '', '   ', 'null', '123', '"hello"', 'not json at all']) {
      assert.throws(
        () => parseAiJson(input, 'mock AI'),
        (err) => err.statusCode === 502 && err.expose === true && err.message.includes('mock AI')
      );
    }
  });

  it('caps extracted candidates on adversarial repeated braces', () => {
    const many = Array.from({ length: 80 }, (_, i) => `{bad:${i}}`).join(' ');
    const candidates = extractJsonCandidates(many);
    assert.ok(candidates.length <= 30);
  });
});
