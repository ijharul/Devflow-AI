const User = require('../models/User');

const getDailyLimit = () => {
  const n = Number.parseInt(process.env.AI_DAILY_LIMIT, 10);
  return Number.isFinite(n) && n > 0 ? n : 20;
};

const AI_DAILY_LIMIT = getDailyLimit();

const getUtcDayString = (date = new Date()) => date.toISOString().slice(0, 10);

const getStartOfTodayUtc = (now = new Date()) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

/**
 * Creates middleware that atomically reserves `cost` units of daily AI quota
 * (UTC day window) using conditional User.findOneAndUpdate operations:
 *   1. Same UTC day: increment aiUsageCount by `cost` only if aiUsageCount <= limit - cost.
 *   2. New/missing/null UTC day: reset aiUsageCount to `cost` and set lastAiUsageDate to `now`.
 *   3. Retry step 1 once if a concurrent request reset the day between (1) and (2).
 */
const createQuotaMiddleware = (cost = 1) => {
  const safeCost = Number.isInteger(cost) && cost > 0 ? cost : 1;

  return async (req, res, next) => {
    try {
      if (!req.user || !req.user.id) {
        return res.status(401).json({ success: false, message: 'Not authorized' });
      }

      const now = new Date();
      const today = getUtcDayString(now);
      const startOfToday = getStartOfTodayUtc(now);
      const limit = getDailyLimit();

      if (safeCost > limit) {
        return res.status(429).json({
          success: false,
          message: `Daily AI quota reached (${limit}/day). Please try again tomorrow.`,
        });
      }

      // 1. Atomic same-day increment when remaining quota covers `safeCost`
      let updatedUser = await User.findOneAndUpdate(
        {
          _id: req.user.id,
          lastAiUsageDate: { $gte: startOfToday },
          aiUsageCount: { $lte: limit - safeCost },
        },
        {
          $inc: { aiUsageCount: safeCost },
        },
        { returnDocument: 'after' }
      );

      // 2. Atomic new-day reset (date before today UTC, missing, or null)
      if (!updatedUser) {
        updatedUser = await User.findOneAndUpdate(
          {
            _id: req.user.id,
            $or: [
              { lastAiUsageDate: { $lt: startOfToday } },
              { lastAiUsageDate: { $exists: false } },
              { lastAiUsageDate: null },
            ],
          },
          {
            $set: { aiUsageCount: safeCost, lastAiUsageDate: now },
          },
          { returnDocument: 'after' }
        );
      }

      // 3. Handle concurrent midnight-rollover race where another request just reset today's counter
      if (!updatedUser) {
        updatedUser = await User.findOneAndUpdate(
          {
            _id: req.user.id,
            lastAiUsageDate: { $gte: startOfToday },
            aiUsageCount: { $lte: limit - safeCost },
          },
          {
            $inc: { aiUsageCount: safeCost },
          },
          { returnDocument: 'after' }
        );
      }

      if (!updatedUser) {
        const exists = await User.exists({ _id: req.user.id });
        if (!exists) {
          return res.status(404).json({ success: false, message: 'User not found' });
        }
        return res.status(429).json({
          success: false,
          message: `Daily AI quota reached (${limit}/day). Please try again tomorrow.`,
        });
      }

      req.quotaCharge = { userId: req.user.id, cost: safeCost, day: today, refunded: 0 };
      return next();
    } catch (err) {
      console.error('[Quota Middleware] Error:', err.message);
      return res.status(500).json({ success: false, message: 'Server error checking quota' });
    }
  };
};

const checkQuota = createQuotaMiddleware(1);

/**
 * Best-effort atomic refund for a previously charged AI quota reservation on the
 * current UTC day. Never throws; logs warnings on error.
 */
const refundQuota = async (userId, cost = 1, day) => {
  if (!userId) return null;
  if (day !== undefined && day !== null && day !== getUtcDayString()) {
    return null;
  }
  const safeCost = Number.isInteger(cost) && cost > 0 ? cost : 1;
  const startOfToday = getStartOfTodayUtc();

  try {
    const updated = await User.findOneAndUpdate(
      {
        _id: userId,
        lastAiUsageDate: { $gte: startOfToday },
        aiUsageCount: { $gte: safeCost },
      },
      {
        $inc: { aiUsageCount: -safeCost },
      },
      { returnDocument: 'after' }
    );

    if (updated) return updated;

    // Clamp to 0 if current UTC day count is between 1 and safeCost - 1
    return await User.findOneAndUpdate(
      {
        _id: userId,
        lastAiUsageDate: { $gte: startOfToday },
        aiUsageCount: { $gt: 0, $lt: safeCost },
      },
      {
        $set: { aiUsageCount: 0 },
      },
      { returnDocument: 'after' }
    );
  } catch (err) {
    console.warn('[Quota Middleware] Failed to refund quota:', err.message);
    return null;
  }
};

/**
 * Request-scoped idempotent refund wrapper that guards against UTC day rollover
 * and ensures total refunded quota never exceeds req.quotaCharge.cost.
 */
const safeRefund = async (req, amount) => {
  const charge = req?.quotaCharge;
  if (!charge || !charge.userId) return null;
  if (charge.day !== getUtcDayString()) return null;

  const totalCost = Number.isInteger(charge.cost) && charge.cost > 0 ? charge.cost : 1;
  const alreadyRefunded = Number.isInteger(charge.refunded) && charge.refunded > 0 ? charge.refunded : 0;
  const remaining = totalCost - alreadyRefunded;
  if (remaining <= 0) return null;

  let toRefund = remaining;
  if (amount !== undefined) {
    if (!Number.isInteger(amount) || amount <= 0) return null;
    toRefund = Math.min(amount, remaining);
  }

  charge.refunded = alreadyRefunded + toRefund;
  try {
    return await refundQuota(charge.userId, toRefund, charge.day);
  } catch (err) {
    console.warn('[Quota Middleware] Failed to safely refund quota:', err.message);
    return null;
  }
};

module.exports = {
  checkQuota,
  createQuotaMiddleware,
  refundQuota,
  safeRefund,
  getUtcDayString,
  AI_DAILY_LIMIT,
};
