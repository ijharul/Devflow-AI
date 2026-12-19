const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');

const History = require('../src/models/History');
const historyController = require('../src/controllers/historyController');

const createMockRes = () => {
  const res = {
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
  };
  return res;
};

describe('historyController', () => {
  const origDeleteMany = History.deleteMany;
  const origFind = History.find;
  const origCountDocuments = History.countDocuments;
  const origFindOne = History.findOne;

  afterEach(() => {
    History.deleteMany = origDeleteMany;
    History.find = origFind;
    History.countDocuments = origCountDocuments;
    History.findOne = origFindOne;
  });

  it('exports VALID_TYPES array', () => {
    assert.ok(Array.isArray(historyController.VALID_TYPES));
    assert.ok(historyController.VALID_TYPES.includes('system-design'));
    assert.ok(historyController.VALID_TYPES.includes('devops'));
    assert.ok(historyController.VALID_TYPES.includes('chat'));
  });

  it('clearAll rejects invalid type with 400 and does not call History.deleteMany', async () => {
    let deleteCalled = false;
    History.deleteMany = async () => {
      deleteCalled = true;
      return { deletedCount: 5 };
    };

    const req = { user: { id: '507f1f77bcf86cd799439011' }, query: { type: 'invalid-type' } };
    const res = createMockRes();
    let nextErr = null;

    await historyController.clearAll(req, res, (err) => { nextErr = err; });

    assert.equal(nextErr, null);
    assert.equal(deleteCalled, false);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.success, false);
  });

  it('clearAll with valid type passes { user, starred: false, type } to History.deleteMany', async () => {
    let capturedFilter = null;
    History.deleteMany = async (filter) => {
      capturedFilter = filter;
      return { deletedCount: 3 };
    };

    const userId = '507f1f77bcf86cd799439011';
    const req = { user: { id: userId }, query: { type: 'devops' } };
    const res = createMockRes();

    await historyController.clearAll(req, res, (err) => { throw err; });

    assert.equal(res.statusCode, 200);
    assert.deepEqual(capturedFilter, { user: userId, starred: false, type: 'devops' });
    assert.deepEqual(res.body, { success: true, data: { deletedCount: 3 } });
  });

  it('getAll rejects invalid type with 400 without querying DB', async () => {
    let queried = false;
    History.find = () => { queried = true; throw new Error('Should not query'); };
    History.countDocuments = async () => { queried = true; return 0; };

    const req = { user: { id: '507f1f77bcf86cd799439011' }, query: { type: 'bogus' } };
    const res = createMockRes();

    await historyController.getAll(req, res, (err) => { throw err; });

    assert.equal(queried, false);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.success, false);
  });

  it('getAll handles ?starred=true and ?starred=false properly', async () => {
    const capturedFilters = [];
    History.find = (filter) => {
      capturedFilters.push(filter);
      return {
        select() { return this; },
        sort() { return this; },
        skip() { return this; },
        limit() { return this; },
        async lean() { return []; },
      };
    };
    History.countDocuments = async () => 0;

    const userId = '507f1f77bcf86cd799439011';
    const resTrue = createMockRes();
    await historyController.getAll({ user: { id: userId }, query: { starred: 'true' } }, resTrue, (err) => { throw err; });
    assert.equal(resTrue.statusCode, 200);
    assert.equal(capturedFilters[0].starred, true);

    const resFalse = createMockRes();
    await historyController.getAll({ user: { id: userId }, query: { starred: 'false' } }, resFalse, (err) => { throw err; });
    assert.equal(resFalse.statusCode, 200);
    assert.equal(capturedFilters[1].starred, false);
  });

  it('toggleStar rejects invalid ObjectId with 400 without calling History.findOne', async () => {
    let findOneCalled = false;
    History.findOne = async () => {
      findOneCalled = true;
      return null;
    };

    const req = { user: { id: '507f1f77bcf86cd799439011' }, params: { id: 'not-an-object-id' } };
    const res = createMockRes();

    await historyController.toggleStar(req, res, (err) => { throw err; });

    assert.equal(findOneCalled, false);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.success, false);
  });

  it('getAll supports ?sort=recent and keeps starred-first default sort', async () => {
    const capturedSorts = [];
    History.find = () => ({
      select() { return this; },
      sort(spec) { capturedSorts.push(spec); return this; },
      skip() { return this; },
      limit() { return this; },
      async lean() { return []; },
    });
    History.countDocuments = async () => 0;

    const userId = '507f1f77bcf86cd799439011';
    const resRecent = createMockRes();
    await historyController.getAll({ user: { id: userId }, query: { sort: 'recent' } }, resRecent, (err) => { throw err; });
    assert.equal(resRecent.statusCode, 200);
    assert.deepEqual(capturedSorts[0], { createdAt: -1 });

    const resDefault = createMockRes();
    await historyController.getAll({ user: { id: userId }, query: {} }, resDefault, (err) => { throw err; });
    assert.equal(resDefault.statusCode, 200);
    assert.deepEqual(capturedSorts[1], { starred: -1, createdAt: -1 });
  });

  it('getAll caps pageNum at 10000 and clamps below 1', async () => {
    const capturedSkips = [];
    History.find = () => ({
      select() { return this; },
      sort() { return this; },
      skip(n) { capturedSkips.push(n); return this; },
      limit() { return this; },
      async lean() { return []; },
    });
    History.countDocuments = async () => 0;

    const userId = '507f1f77bcf86cd799439011';
    const resHigh = createMockRes();
    await historyController.getAll({ user: { id: userId }, query: { page: '999999', limit: '20' } }, resHigh, (err) => { throw err; });
    assert.equal(resHigh.statusCode, 200);
    assert.equal(resHigh.body.data.page, 10000);
    assert.equal(capturedSkips[0], 9999 * 20);

    const resLow = createMockRes();
    await historyController.getAll({ user: { id: userId }, query: { page: '-5', limit: '20' } }, resLow, (err) => { throw err; });
    assert.equal(resLow.statusCode, 200);
    assert.equal(resLow.body.data.page, 1);
    assert.equal(capturedSkips[1], 0);
  });
});
