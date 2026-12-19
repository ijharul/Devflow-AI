const { Router } = require('express');
const { body, validationResult } = require('express-validator');
const { protect } = require('../middleware/authMiddleware');
const { checkQuota } = require('../middleware/quotaMiddleware');
const { analyze } = require('../controllers/whatIfController');

const router = Router();

const handleValidation = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: errors.array().map((e) => ({ field: e.path, message: e.msg })),
    });
  }
  next();
};

router.post(
  '/analyze',
  protect,
  [
    body('scenario').trim().notEmpty().isLength({ max: 1000 }),
    body('currentSystem').optional().isLength({ max: 3000 }),
    body('history').optional().isArray({ max: 50 }),
  ],
  handleValidation,
  checkQuota,
  analyze
);

module.exports = router;
