const { Router } = require('express');
const { body, validationResult } = require('express-validator');
const { protect } = require('../middleware/authMiddleware');
const { checkQuota } = require('../middleware/quotaMiddleware');
const { analyze } = require('../controllers/errorDebuggerController');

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
    body('errorMessage')
      .isString()
      .withMessage('Error message must be a string')
      .bail()
      .trim()
      .notEmpty()
      .withMessage('Error message is required')
      .isLength({ max: 3000 })
      .withMessage('Error message must be at most 3000 characters'),
    body('code')
      .optional({ values: 'null' })
      .isString()
      .withMessage('Code must be a string')
      .bail()
      .isLength({ max: 8000 })
      .withMessage('Code must be at most 8000 characters'),
    body('language')
      .optional({ values: 'null' })
      .isString()
      .withMessage('Language must be a string')
      .bail()
      .trim()
      .isLength({ max: 100 })
      .withMessage('Language must be at most 100 characters'),
  ],
  handleValidation,
  checkQuota,
  analyze
);

module.exports = router;
