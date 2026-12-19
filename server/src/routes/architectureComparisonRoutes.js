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
    body('archA')
      .isString()
      .withMessage('Architecture A must be a string')
      .bail()
      .trim()
      .notEmpty()
      .withMessage('Architecture A is required')
      .isLength({ max: 2000 })
      .withMessage('Architecture A must be at most 2000 characters'),
    body('archB')
      .isString()
      .withMessage('Architecture B must be a string')
      .bail()
      .trim()
      .notEmpty()
      .withMessage('Architecture B is required')
      .isLength({ max: 2000 })
      .withMessage('Architecture B must be at most 2000 characters'),
    body('context')
      .optional({ values: 'null' })
      .isString()
      .withMessage('Context must be a string')
      .bail()
      .isLength({ max: 1000 })
      .withMessage('Context must be at most 1000 characters'),
  ],
  handleValidation,
  checkQuota,
  compare
);

module.exports = router;
