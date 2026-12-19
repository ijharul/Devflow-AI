const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');

const User = require('../src/models/User');
const {
  checkQuota,
  createQuotaMiddleware,
  refundQuota,
  safeRefund,
  getUtcDayString,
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
    assert.equal(req.quotaCharge.day, getUtcDayString());
    assert.equal(req.quotaCharge.refunded, 0);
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

  it('refundQuota calls User.findOneAndUpdate with UTC day filter and $inc, guards day rollover, and swallows DB errors', async () => {
    const origWarn = console.warn;
    console.warn = () => {};
    try {
      let captured = null;
      User.findOneAndUpdate = async (filter, update, options) => {
        captured = { filter, update, options };
        return { _id: '507f1f77bcf86cd799439011', aiUsageCount: 0 };
      };

      const userId = '507f1f77bcf86cd799439011';
      const today = getUtcDayString();

      await refundQuota(userId, 2, today);
      assert.ok(captured);
      assert.equal(captured.filter._id, userId);
      assert.ok(captured.filter.lastAiUsageDate.$gte instanceof Date);
      assert.equal(captured.filter.aiUsageCount.$gte, 2);
      assert.deepEqual(captured.update, { $inc: { aiUsageCount: -2 } });

      // Stale UTC day must NOT refund today's quota
      captured = null;
      const staleResult = await refundQuota(userId, 1, '1999-01-01');
      assert.equal(staleResult, null);
      assert.equal(captured, null);

      User.findOneAndUpdate = async () => {
        throw new Error('DB temporarily unavailable');
      };
      await assert.doesNotReject(() => refundQuota(userId, 2, today));
    } finally {
      console.warn = origWarn;
    }
  });

  it('safeRefund guards day rollover and prevents double-refunding beyond charged cost', async () => {
    const calls = [];
    User.findOneAndUpdate = async (_filter, update) => {
      calls.push(update.$inc.aiUsageCount);
      return { _id: '507f1f77bcf86cd799439011' };
    };

    assert.equal(await safeRefund({}), null);
    assert.equal(
      await safeRefund({ quotaCharge: { userId: 'u1', cost: 2, day: '1999-01-01', refunded: 0 } }),
      null
    );
    assert.equal(calls.length, 0);

    const req = {
      quotaCharge: { userId: '507f1f77bcf86cd799439011', cost: 2, day: getUtcDayString(), refunded: 0 },
    };
    await safeRefund(req, 1);
    await safeRefund(req, 5);
    await safeRefund(req);
    assert.deepEqual(calls, [-1, -1]);
    assert.equal(req.quotaCharge.refunded, 2);
  });
});
