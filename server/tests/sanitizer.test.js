const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret';
process.env.GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || 'test-google-client-id';
process.env.GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || 'test-google-client-secret';
process.env.GITHUB_CLIENT_ID = process.env.GITHUB_CLIENT_ID || 'test-github-client-id';
process.env.GITHUB_CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET || 'test-github-client-secret';

const app = require('../src/app');

describe('app.sanitizeInput', () => {
  it('exports sanitizeInput on app', () => {
    assert.equal(typeof app.sanitizeInput, 'function');
  });

  it('preserves ${var} template syntax in code and prompt strings', () => {
    const input = {
      code: 'const msg = `Hello ${user.name}!`;',
      prompt: 'Explain ${process.env.PORT} usage in Express',
    };
    const result = app.sanitizeInput(input);
    assert.equal(result.code, 'const msg = `Hello ${user.name}!`;');
    assert.equal(result.prompt, 'Explain ${process.env.PORT} usage in Express');
  });

  it('preserves leading and trailing spaces in passwords and strings', () => {
    const input = {
      password: '  s3cr3t pass  ',
      currentPassword: ' leadingOnly',
      newPassword: 'trailingOnly ',
    };
    const result = app.sanitizeInput(input);
    assert.equal(result.password, '  s3cr3t pass  ');
    assert.equal(result.currentPassword, ' leadingOnly');
    assert.equal(result.newPassword, 'trailingOnly ');
  });

  it('strips null bytes recursively from strings and arrays', () => {
    const input = {
      name: 'alice\0bob',
      nested: {
        arr: ['one\0two', { deep: 'x\0\0y' }],
      },
    };
    const result = app.sanitizeInput(input);
    assert.equal(result.name, 'alicebob');
    assert.equal(result.nested.arr[0], 'onetwo');
    assert.equal(result.nested.arr[1].deep, 'xy');
  });

  it('strips __proto__, constructor, prototype, and $-prefixed keys recursively', () => {
    const payload = JSON.parse(
      '{"safe":"ok","__proto__":{"polluted":true},"constructor":{"bad":1},"prototype":{"bad":2},"$where":"1==1","nested":{"$gt":0,"$ne":null,"keep":"yes"}}'
    );
    const result = app.sanitizeInput(payload);

    assert.equal(result.safe, 'ok');
    assert.equal(result.nested.keep, 'yes');
    assert.equal(Object.prototype.hasOwnProperty.call(result, '__proto__'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(result, 'constructor'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(result, 'prototype'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(result, '$where'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(result.nested, '$gt'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(result.nested, '$ne'), false);
    assert.equal(({}).polluted, undefined);
  });

  it('enforces recursion depth cap of 12 without throwing or overflowing', () => {
    const root = { level: 0 };
    let cursor = root;
    for (let i = 1; i <= 25; i++) {
      cursor.next = { level: i, text: `val\0${i}` };
      cursor = cursor.next;
    }

    let result;
    assert.doesNotThrow(() => {
      result = app.sanitizeInput(root);
    });

    // Shallow nodes are sanitized
    assert.equal(result.next.text, 'val1');
    // Beyond depth 12, traversal stops safely (either truncated or left untouched)
    let depth = 0;
    let node = result;
    while (node && node.next && depth < 30) {
      node = node.next;
      depth++;
    }
    if (depth > 12) {
      assert.equal(node.text, `val\0${depth}`);
    } else {
      assert.ok(depth <= 12);
    }
  });
});
