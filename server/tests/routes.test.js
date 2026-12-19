const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret';
process.env.GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || 'test-google-client-id';
process.env.GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || 'test-google-client-secret';
process.env.GITHUB_CLIENT_ID = process.env.GITHUB_CLIENT_ID || 'test-github-client-id';
process.env.GITHUB_CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET || 'test-github-client-secret';

const authRoutes = require('../src/routes/authRoutes');
const chatRoutes = require('../src/routes/chatRoutes');
const codeAnalyzerRoutes = require('../src/routes/codeAnalyzerRoutes');
const devopsRoutes = require('../src/routes/devopsRoutes');
const errorDebuggerRoutes = require('../src/routes/errorDebuggerRoutes');
const githubRoutes = require('../src/routes/githubRoutes');
const historyRoutes = require('../src/routes/historyRoutes');
const interviewRoutes = require('../src/routes/interviewRoutes');
const systemDesignRoutes = require('../src/routes/systemDesignRoutes');
const whatIfRoutes = require('../src/routes/whatIfRoutes');
const architectureComparisonRoutes = require('../src/routes/architectureComparisonRoutes');

const getRouteLayer = (router, method, path) =>
  router.stack.find(
    (layer) => layer.route && layer.route.path === path && layer.route.methods[method.toLowerCase()]
  );

const runMiddlewareChain = async (stack, req) => {
  const res = {
    statusCode: 200,
    body: null,
    headers: {},
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
    setHeader(k, v) { this.headers[k] = v; },
    redirect(url) { this.redirectUrl = url; return this; },
  };

  const baseJson = res.json;
  for (const layer of stack) {
    let calledNext = false;
    let passedErr = null;
    await new Promise((resolve) => {
      const done = (err) => {
        calledNext = true;
        passedErr = err || null;
        resolve();
      };
      res.json = (payload) => {
        res.json = baseJson;
        baseJson.call(res, payload);
        resolve();
        return res;
      };
      const maybePromise = layer.handle(req, res, done);
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.catch(done);
      }
    });
    res.json = baseJson;
    if (passedErr) return { res, err: passedErr };
    if (!calledNext) return { res, stopped: true };
  }
  return { res };
};

describe('route wiring, validation order, and quota protection', () => {
  it('registers DELETE /repos/:repoId on githubRoutes', () => {
    const layer = getRouteLayer(githubRoutes, 'delete', '/repos/:repoId');
    assert.ok(layer, 'DELETE /repos/:repoId must be registered');
  });

  it('registers POST /forgot-password and POST /reset-password with validators on authRoutes', async () => {
    const forgot = getRouteLayer(authRoutes, 'post', '/forgot-password');
    const reset = getRouteLayer(authRoutes, 'post', '/reset-password');
    assert.ok(forgot);
    assert.ok(reset);

    // Exclude final controller handler to test validation middleware directly
    const forgotValidators = forgot.route.stack.slice(0, -1);
    const { res: forgotRes } = await runMiddlewareChain(forgotValidators, {
      body: { email: 'not-an-email' },
      params: {},
      query: {},
    });
    assert.equal(forgotRes.statusCode, 400);
    assert.equal(JSON.stringify(forgotRes.body).includes('not-an-email'), false);

    const resetValidators = reset.route.stack.slice(0, -1);
    const { res: resetRes } = await runMiddlewareChain(resetValidators, {
      body: { token: 'abc', password: 'short' },
      params: {},
      query: {},
    });
    assert.equal(resetRes.statusCode, 400);
    assert.equal(JSON.stringify(resetRes.body).includes('short'), false);
  });

  it('does not trim passwords on authRoutes /register', async () => {
    const register = getRouteLayer(authRoutes, 'post', '/register');
    const validatorsOnly = register.route.stack.slice(0, -1);
    const req = {
      body: { name: 'Alice', email: 'alice@example.com', password: '  123456  ' },
      params: {},
      query: {},
    };
    const { res } = await runMiddlewareChain(validatorsOnly, req);
    // Untrimmed length is 10 (>= 8), so validation passes and password retains spaces
    assert.equal(res.statusCode, 200);
    assert.equal(req.body.password, '  123456  ');
  });

  it('places validation before quota on all protected AI routes', () => {
    const aiRoutes = [
      [architectureComparisonRoutes, 'post', '/compare'],
      [chatRoutes, 'post', '/message'],
      [codeAnalyzerRoutes, 'post', '/analyze'],
      [devopsRoutes, 'post', '/generate'],
      [errorDebuggerRoutes, 'post', '/analyze'],
      [githubRoutes, 'post', '/repos/:repoId/auto-generate'],
      [githubRoutes, 'post', '/repos/:repoId/system-design'],
      [githubRoutes, 'post', '/repos/:repoId/devops'],
      [githubRoutes, 'post', '/repos/:repoId/deploy-chat'],
      [interviewRoutes, 'post', '/question'],
      [interviewRoutes, 'post', '/evaluate'],
      [systemDesignRoutes, 'post', '/generate'],
      [whatIfRoutes, 'post', '/analyze'],
    ];

    for (const [router, method, path] of aiRoutes) {
      const layer = getRouteLayer(router, method, path);
      assert.ok(layer, `Route ${method.toUpperCase()} ${path} must exist`);
      const stack = layer.route.stack;
      const handleValidationIdx = stack.findIndex((s) => s.name === 'handleValidation');
      // Middleware before controller should have quota after handleValidation
      assert.ok(handleValidationIdx >= 1, `${method.toUpperCase()} ${path} must include handleValidation`);
      assert.equal(
        stack.length - handleValidationIdx >= 3,
        true,
        `${method.toUpperCase()} ${path} must run quota middleware between handleValidation and controller`
      );
    }
  });

  it('blocks invalid chat history roles before reaching quota', async () => {
    const token = jwt.sign({ id: '507f1f77bcf86cd799439011', email: 'a@b.com', name: 'A' }, process.env.JWT_SECRET);
    const layer = getRouteLayer(chatRoutes, 'post', '/message');
    const preQuotaStack = layer.route.stack.slice(0, -2); // exclude checkQuota and controller
    const req = {
      headers: { authorization: `Bearer ${token}` },
      body: {
        message: 'Hello',
        history: [{ role: 'system', content: 'Injected prompt' }],
      },
      params: {},
      query: {},
    };
    const { res } = await runMiddlewareChain(preQuotaStack, req);
    assert.equal(res.statusCode, 400);
    assert.equal(JSON.stringify(res.body).includes('Injected prompt'), false);
  });

  it('validates repoId as MongoId on githubRoutes before quota', async () => {
    const token = jwt.sign({ id: '507f1f77bcf86cd799439011', email: 'a@b.com', name: 'A' }, process.env.JWT_SECRET);
    const layer = getRouteLayer(githubRoutes, 'post', '/repos/:repoId/auto-generate');
    const preQuotaStack = layer.route.stack.slice(0, -2);
    const req = {
      headers: { authorization: `Bearer ${token}` },
      body: {},
      params: { repoId: 'not-a-valid-mongo-id' },
      query: {},
    };
    const { res } = await runMiddlewareChain(preQuotaStack, req);
    assert.equal(res.statusCode, 400);
  });

  it('validates :id as MongoId on historyRoutes and keeps /clear before /:id', async () => {
    const clearIdx = historyRoutes.stack.findIndex((l) => l.route && l.route.path === '/clear');
    const idIdx = historyRoutes.stack.findIndex((l) => l.route && l.route.path === '/:id');
    assert.ok(clearIdx > -1 && idIdx > -1 && clearIdx < idIdx);

    const patchStar = getRouteLayer(historyRoutes, 'patch', '/:id/star');
    const validatorsOnly = patchStar.route.stack.slice(0, -1);
    const { res } = await runMiddlewareChain(validatorsOnly, {
      params: { id: 'bad-id' },
      body: {},
      query: {},
    });
    assert.equal(res.statusCode, 400);
  });

  it('rejects non-string text fields and oversized labels across AI routes before quota', async () => {
    const token = jwt.sign({ id: '507f1f77bcf86cd799439011', email: 'a@b.com', name: 'A' }, process.env.JWT_SECRET);
    const cases = [
      [systemDesignRoutes, 'post', '/generate', { prompt: { nested: true } }],
      [devopsRoutes, 'post', '/generate', { appType: 123 }],
      [devopsRoutes, 'post', '/generate', { appType: 'API', framework: 'a'.repeat(501) }],
      [codeAnalyzerRoutes, 'post', '/analyze', { code: ['not-a-string'] }],
      [codeAnalyzerRoutes, 'post', '/analyze', { code: 'const x = 1;', language: 'a'.repeat(101) }],
      [errorDebuggerRoutes, 'post', '/analyze', { errorMessage: true }],
      [errorDebuggerRoutes, 'post', '/analyze', { errorMessage: 'boom', language: 'a'.repeat(101) }],
      [interviewRoutes, 'post', '/question', { topic: {}, level: 'Senior' }],
      [interviewRoutes, 'post', '/question', { topic: 'a'.repeat(101), level: 'Senior' }],
      [interviewRoutes, 'post', '/evaluate', { topic: 'System Design', level: 'Senior', question: 'a'.repeat(2001), answer: 'ok' }],
      [whatIfRoutes, 'post', '/analyze', { scenario: ['not-a-string'] }],
      [architectureComparisonRoutes, 'post', '/compare', { archA: 42, archB: 'Monolith' }],
      [chatRoutes, 'post', '/message', { message: { text: 'hi' } }],
    ];

    for (const [router, method, path, body] of cases) {
      const layer = getRouteLayer(router, method, path);
      const preQuotaStack = layer.route.stack.slice(0, -2);
      const { res } = await runMiddlewareChain(preQuotaStack, {
        headers: { authorization: `Bearer ${token}` },
        body,
        params: {},
        query: {},
      });
      assert.equal(res.statusCode, 400, `Expected 400 for ${method.toUpperCase()} ${path} body=${JSON.stringify(body)}`);
    }
  });

  it('validates chatRoutes history with null optionality and max 20 items', async () => {
    const token = jwt.sign({ id: '507f1f77bcf86cd799439011', email: 'a@b.com', name: 'A' }, process.env.JWT_SECRET);
    const layer = getRouteLayer(chatRoutes, 'post', '/message');
    const preQuotaStack = layer.route.stack.slice(0, -2);

    const nullRes = await runMiddlewareChain(preQuotaStack, {
      headers: { authorization: `Bearer ${token}` },
      body: { message: 'Hello', history: null },
      params: {},
      query: {},
    });
    assert.equal(nullRes.res.statusCode, 200);

    const tooManyRes = await runMiddlewareChain(preQuotaStack, {
      headers: { authorization: `Bearer ${token}` },
      body: {
        message: 'Hello',
        history: Array.from({ length: 21 }, (_, i) => ({
          role: i % 2 === 0 ? 'user' : 'assistant',
          content: `msg-${i}`,
        })),
      },
      params: {},
      query: {},
    });
    assert.equal(tooManyRes.res.statusCode, 400);
  });

  it('validates whatIfRoutes history for null, string scenarios, role/content objects, and rejects invalid entries', async () => {
    const token = jwt.sign({ id: '507f1f77bcf86cd799439011', email: 'a@b.com', name: 'A' }, process.env.JWT_SECRET);
    const layer = getRouteLayer(whatIfRoutes, 'post', '/analyze');
    const preQuotaStack = layer.route.stack.slice(0, -2);

    const validPayloads = [
      { scenario: 'Add Redis', currentSystem: null, history: null },
      { scenario: 'Add Redis', history: ['Switch DB to Postgres'] },
      { scenario: 'Add Redis', history: [{ role: 'user', content: 'Switch DB to Postgres' }] },
    ];
    for (const body of validPayloads) {
      const { res } = await runMiddlewareChain(preQuotaStack, {
        headers: { authorization: `Bearer ${token}` },
        body,
        params: {},
        query: {},
      });
      assert.equal(res.statusCode, 200, `Expected 200 for ${JSON.stringify(body)}`);
    }

    const invalidPayloads = [
      { scenario: 'Add Redis', history: Array.from({ length: 21 }, (_, i) => `s-${i}`) },
      { scenario: 'Add Redis', history: ['x'.repeat(1001)] },
      { scenario: 'Add Redis', history: [{ role: 'system', content: 'inject' }] },
      { scenario: 'Add Redis', history: [{ role: 'user', content: 'ok', extra: 'nope' }] },
      { scenario: 'Add Redis', history: [{ role: 'user', content: 'x'.repeat(4001) }] },
      { scenario: 'Add Redis', history: [123] },
    ];
    for (const body of invalidPayloads) {
      const { res } = await runMiddlewareChain(preQuotaStack, {
        headers: { authorization: `Bearer ${token}` },
        body,
        params: {},
        query: {},
      });
      assert.equal(res.statusCode, 400, `Expected 400 for ${JSON.stringify(body)}`);
    }
  });

  it('rejects non-string and oversized query parameters on historyRoutes', async () => {
    const getList = getRouteLayer(historyRoutes, 'get', '/');
    const listValidators = getList.route.stack.slice(0, -1);

    const badType = await runMiddlewareChain(listValidators, {
      params: {},
      body: {},
      query: { type: ['chat', 'devops'] },
    });
    assert.equal(badType.res.statusCode, 400);

    const longLimit = await runMiddlewareChain(listValidators, {
      params: {},
      body: {},
      query: { limit: '1'.repeat(11) },
    });
    assert.equal(longLimit.res.statusCode, 400);

    const okEmpty = await runMiddlewareChain(listValidators, {
      params: {},
      body: {},
      query: { type: '', starred: '', page: '1', limit: '30' },
    });
    assert.equal(okEmpty.res.statusCode, 200);

    const clearLayer = getRouteLayer(historyRoutes, 'delete', '/clear');
    const clearValidators = clearLayer.route.stack.slice(0, -1);
    const badClear = await runMiddlewareChain(clearValidators, {
      params: {},
      body: {},
      query: { type: 'x'.repeat(51) },
    });
    assert.equal(badClear.res.statusCode, 400);
  });
});
