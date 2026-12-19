const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');

const errorHandler = require('../src/middleware/errorHandler');

const createMockReq = () => ({ method: 'POST', originalUrl: '/api/test' });

const createMockRes = (headersSent = false) => ({
  headersSent,
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(payload) {
    this.body = payload;
    return this;
  },
});

describe('errorHandler middleware', () => {
  const originalEnv = process.env.NODE_ENV;
  const originalConsoleError = console.error;

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
    console.error = originalConsoleError;
  });

  it('respects err.statusCode (e.g. 403 CORS error -> 403)', () => {
    process.env.NODE_ENV = 'production';
    const err = Object.assign(new Error('Not allowed by CORS'), { statusCode: 403 });
    const res = createMockRes();

    errorHandler(err, createMockReq(), res, () => {});

    assert.equal(res.statusCode, 403);
    assert.equal(res.body.success, false);
    assert.equal(res.body.message, 'Not allowed by CORS');
    assert.equal('stack' in res.body, false);
  });

  it('delegates to next(err) when res.headersSent is true', () => {
    const err = new Error('late failure');
    const res = createMockRes(true);
    let delegated = null;

    errorHandler(err, createMockReq(), res, (e) => { delegated = e; });

    assert.equal(delegated, err);
    assert.equal(res.body, null);
  });

  it('hides stack and internal 500 message in production', () => {
    process.env.NODE_ENV = 'production';
    console.error = () => {};
    const err = new Error('Sensitive DB credentials failed');
    const res = createMockRes();

    errorHandler(err, createMockReq(), res, () => {});

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.message, 'Internal server error');
    assert.equal('stack' in res.body, false);
  });

  it('fails closed and hides stack and internal 500 message in test env', () => {
    process.env.NODE_ENV = 'test';
    console.error = () => {};
    const err = new Error('Internal secret detail');
    const res = createMockRes();

    errorHandler(err, createMockReq(), res, () => {});

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.message, 'Internal server error');
    assert.equal('stack' in res.body, false);
  });

  it('exposes stack and message only when NODE_ENV=development', () => {
    process.env.NODE_ENV = 'development';
    console.error = () => {};
    const err = new Error('Debuggable failure');
    const res = createMockRes();

    errorHandler(err, createMockReq(), res, () => {});

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.message, 'Debuggable failure');
    assert.equal(typeof res.body.stack, 'string');
  });

  it('does not echo raw value from express-validator errors', () => {
    const err = {
      errors: [
        { path: 'password', msg: 'Too short', value: 'super-secret-value' },
      ],
    };
    const res = createMockRes();

    errorHandler(err, createMockReq(), res, () => {});

    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.body.errors, [{ field: 'password', message: 'Too short' }]);
    assert.equal(JSON.stringify(res.body).includes('super-secret-value'), false);
  });

  it('does not misclassify AggregateError as validation error', () => {
    process.env.NODE_ENV = 'test';
    console.error = () => {};
    const err = new AggregateError([new Error('ECONNREFUSED')], 'All connections failed');
    const res = createMockRes();

    errorHandler(err, createMockReq(), res, () => {});

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.message, 'Internal server error');
  });

  it('exposes message without stack for 502/503 when err.expose is true', () => {
    process.env.NODE_ENV = 'production';
    console.error = () => {};

    const err502 = Object.assign(new Error('AI response was truncated'), { statusCode: 502, expose: true });
    const res502 = createMockRes();
    errorHandler(err502, createMockReq(), res502, () => {});
    assert.equal(res502.statusCode, 502);
    assert.equal(res502.body.message, 'AI response was truncated');
    assert.equal('stack' in res502.body, false);

    const err503 = Object.assign(new Error('AI service is temporarily unavailable.'), { statusCode: 503, expose: true });
    const res503 = createMockRes();
    errorHandler(err503, createMockReq(), res503, () => {});
    assert.equal(res503.statusCode, 503);
    assert.equal(res503.body.message, 'AI service is temporarily unavailable.');
    assert.equal('stack' in res503.body, false);
  });

  it('hides unexposed 502 message in production', () => {
    process.env.NODE_ENV = 'production';
    console.error = () => {};
    const err = Object.assign(new Error('Raw upstream gateway trace'), { statusCode: 502 });
    const res = createMockRes();

    errorHandler(err, createMockReq(), res, () => {});

    assert.equal(res.statusCode, 502);
    assert.equal(res.body.message, 'Internal server error');
    assert.equal('stack' in res.body, false);
  });

  it('returns friendly 409 messages for duplicate email and compound Repo indexes', () => {
    const repoErr = Object.assign(new Error('E11000 duplicate key error index: user_1_fullName_1'), {
      code: 11000,
      keyPattern: { user: 1, fullName: 1 },
      keyValue: { user: '507f1f77bcf86cd799439011', fullName: 'org/repo' },
    });
    const repoRes = createMockRes();
    errorHandler(repoErr, createMockReq(), repoRes, () => {});
    assert.equal(repoRes.statusCode, 409);
    assert.equal(repoRes.body.message, 'This repository is already imported');

    const emailErr = Object.assign(new Error('E11000 duplicate key error'), {
      code: 11000,
      keyPattern: { email: 1 },
      keyValue: { email: 'a@b.com' },
    });
    const emailRes = createMockRes();
    errorHandler(emailErr, createMockReq(), emailRes, () => {});
    assert.equal(emailRes.statusCode, 409);
    assert.equal(emailRes.body.message, 'An account with this email already exists');
  });
});
