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
});
