const router = require('express').Router();
const { body, validationResult } = require('express-validator');
const { generate } = require('../controllers/devopsController');
const { protect } = require('../middleware/authMiddleware');
const { checkQuota } = require('../middleware/quotaMiddleware');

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
  '/generate',
  protect,
  [
    body('appType').trim().notEmpty().withMessage('App type is required'),
    body('framework').optional().trim(),
  ],
  handleValidation,
  checkQuota,
  generate
);

module.exports = router;
