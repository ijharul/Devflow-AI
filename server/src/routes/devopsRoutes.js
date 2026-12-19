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
    body('appType')
      .isString()
      .withMessage('App type must be a string')
      .bail()
      .trim()
      .notEmpty()
      .withMessage('App type is required')
      .isLength({ max: 100 })
      .withMessage('App type must be at most 100 characters'),
    body('framework')
      .optional({ values: 'null' })
      .isString()
      .withMessage('Framework must be a string')
      .bail()
      .trim()
      .isLength({ max: 500 })
      .withMessage('Framework must be at most 500 characters'),
  ],
  handleValidation,
  checkQuota,
  generate
);

module.exports = router;
