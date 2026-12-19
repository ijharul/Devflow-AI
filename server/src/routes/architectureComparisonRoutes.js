const { Router } = require('express');
const { body, validationResult } = require('express-validator');
const { protect } = require('../middleware/authMiddleware');
const { checkQuota } = require('../middleware/quotaMiddleware');
const { compare } = require('../controllers/architectureComparisonController');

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
  '/compare',
  protect,
  [
    body('archA').trim().notEmpty().isLength({ max: 2000 }),
    body('archB').trim().notEmpty().isLength({ max: 2000 }),
    body('context').optional().isLength({ max: 1000 }),
  ],
  handleValidation,
  checkQuota,
  compare
);

module.exports = router;
