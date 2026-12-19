const mongoose = require('mongoose');
const History = require('../models/History');

const VALID_TYPES = ['system-design', 'devops', 'chat', 'code-analyzer', 'error-debug', 'interview', 'whatif', 'comparison'];

const isValidObjectId = (id) => typeof id === 'string' && mongoose.Types.ObjectId.isValid(id);

/**
 * GET /api/history
 * Query params: type, starred, sort, page, limit
 */
const getAll = async (req, res, next) => {
  try {
    const { type = 'all', starred, sort, page = 1, limit = 30 } = req.query;

    const filter = { user: req.user.id };

    if (type !== undefined && type !== '' && type !== 'all') {
      if (typeof type !== 'string' || !VALID_TYPES.includes(type)) {
        return res.status(400).json({
          success: false,
          message: `Invalid history type. Must be one of: all, ${VALID_TYPES.join(', ')}`,
        });
      }
      filter.type = type;
    }

    if (starred !== undefined && starred !== '') {
      if (starred === 'true') {
        filter.starred = true;
      } else if (starred === 'false') {
        filter.starred = false;
      } else {
        return res.status(400).json({
          success: false,
          message: 'Invalid starred filter. Must be true or false.',
        });
      }
    }

    const pageNum = Math.min(10000, Math.max(1, parseInt(page, 10) || 1));
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 30));
    const skip = (pageNum - 1) * limitNum;
    const sortSpec = sort === 'recent' ? { createdAt: -1 } : { starred: -1, createdAt: -1 };

    const [items, total] = await Promise.all([
      History.find(filter)
        .select('-result')
        .sort(sortSpec)
        .skip(skip)
        .limit(limitNum)
        .lean(),
      History.countDocuments(filter),
    ]);

    res.json({
      success: true,
      data: {
        items,
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/history/:id
 */
const getOne = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid history ID.' });
    }

    const item = await History.findOne({ _id: req.params.id, user: req.user.id });

    if (!item) {
      return res.status(404).json({ success: false, message: 'History item not found.' });
    }

    res.json({ success: true, data: item });
  } catch (err) {
    next(err);
  }
};

/**
 * DELETE /api/history/:id
 */
const deleteOne = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid history ID.' });
    }

    const item = await History.findOneAndDelete({ _id: req.params.id, user: req.user.id });

    if (!item) {
      return res.status(404).json({ success: false, message: 'History item not found.' });
    }

    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/history/:id/star
 */
const toggleStar = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid history ID.' });
    }

    const item = await History.findOneAndUpdate(
      { _id: req.params.id, user: req.user.id },
      [{ $set: { starred: { $not: '$starred' } } }],
      { returnDocument: 'after', updatePipeline: true }
    );

    if (!item) {
      return res.status(404).json({ success: false, message: 'History item not found.' });
    }

    res.json({ success: true, data: { starred: item.starred } });
  } catch (err) {
    next(err);
  }
};

/**
 * DELETE /api/history/clear
 * Query params: type (optional)
 * Deletes all non-starred items for the user, optionally filtered by type.
 */
const clearAll = async (req, res, next) => {
  try {
    const { type } = req.query;

    const filter = { user: req.user.id, starred: false };

    if (type !== undefined && type !== '' && type !== 'all') {
      if (typeof type !== 'string' || !VALID_TYPES.includes(type)) {
        return res.status(400).json({
          success: false,
          message: `Invalid history type. Must be one of: all, ${VALID_TYPES.join(', ')}`,
        });
      }
      filter.type = type;
    }

    const { deletedCount } = await History.deleteMany(filter);

    res.json({ success: true, data: { deletedCount } });
  } catch (err) {
    next(err);
  }
};

module.exports = { getAll, getOne, deleteOne, toggleStar, clearAll, VALID_TYPES };
