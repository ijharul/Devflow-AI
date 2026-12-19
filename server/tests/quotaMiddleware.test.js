const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');

const User = require('../src/models/User');
const {
  checkQuota,
  createQuotaMiddleware,
  refundQuota,
  AI_DAILY_LIMIT,
} = require('../src/middleware/quotaMiddleware');

const createMockRes = () => ({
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

const mockUserLookup = (result) => {
  User.exists = async () => result;
  User.findById = () => ({
    select() { return this; },
    lean: async () => result,
    then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); },
  });
};

describe('quotaMiddleware', () => {
  const origFindOneAndUpdate = User.findOneAndUpdate;
  const origExists = User.exists;
  const origFindById = User.findById;
  const origConsoleError = console.error;

  afterEach(() => {
    User.findOneAndUpdate = origFindOneAndUpdate;
    User.exists = origExists;
    User.findById = origFindById;
    console.error = origConsoleError;
  });

  it('exports AI_DAILY_LIMIT as a positive number', () => {
    assert.equal(typeof AI_DAILY_LIMIT, 'number');
    assert.ok(AI_DAILY_LIMIT > 0);
  });

  it('allows request when under quota and attaches req.quotaCharge', async () => {
    let capturedCall = null;
    User.findOneAndUpdate = async (filter, update, options) => {
      capturedCall = { filter, update, options };
      return { _id: '507f1f77bcf86cd799439011', aiUsageCount: 1 };
    };

    const req = { user: { id: '507f1f77bcf86cd799439011' } };
    const res = createMockRes();
    let nextCalled = false;

    await checkQuota(req, res, () => { nextCalled = true; });

    assert.equal(nextCalled, true);
    assert.ok(capturedCall);
    assert.ok(req.quotaCharge);
    assert.equal(req.quotaCharge.cost, 1);
  });

  it('supports createQuotaMiddleware(2) charging cost 2', async () => {
    let capturedUpdate = null;
    User.findOneAndUpdate = async (_filter, update) => {
      capturedUpdate = update;
      return { _id: '507f1f77bcf86cd799439011', aiUsageCount: 2 };
    };

    const middleware = createQuotaMiddleware(2);
    const req = { user: { id: '507f1f77bcf86cd799439011' } };
    const res = createMockRes();
    let nextCalled = false;

    await middleware(req, res, () => { nextCalled = true; });

    assert.equal(nextCalled, true);
    assert.ok(req.quotaCharge);
    assert.equal(req.quotaCharge.cost, 2);
    assert.ok(JSON.stringify(capturedUpdate).includes('2'));
  });

  it('returns 429 when quota is exceeded', async () => {
    User.findOneAndUpdate = async () => null;
    mockUserLookup({ _id: '507f1f77bcf86cd799439011' });

    const req = { user: { id: '507f1f77bcf86cd799439011' } };
    const res = createMockRes();
    let nextCalled = false;

    await checkQuota(req, res, () => { nextCalled = true; });

    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 429);
    assert.equal(res.body.success, false);
  });

  it('returns 404 when user does not exist', async () => {
    User.findOneAndUpdate = async () => null;
    mockUserLookup(null);

    const req = { user: { id: '507f1f77bcf86cd799439011' } };
    const res = createMockRes();
    let nextCalled = false;

    await checkQuota(req, res, () => { nextCalled = true; });

    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 404);
    assert.equal(res.body.success, false);
  });

  it('refundQuota calls User.findOneAndUpdate safely and swallows DB errors', async () => {
    let called = false;
    User.findOneAndUpdate = async () => {
      called = true;
      return { _id: '507f1f77bcf86cd799439011' };
    };

    const req = {
      user: { id: '507f1f77bcf86cd799439011' },
      quotaCharge: { userId: '507f1f77bcf86cd799439011', date: new Date().toISOString().split('T')[0], cost: 2 },
    };

    await refundQuota(req);
    assert.equal(called, true);

    console.error = () => {};
    User.findOneAndUpdate = async () => {
      throw new Error('DB temporarily unavailable');
    };
    await assert.doesNotReject(() => refundQuota(req));
  });
});
