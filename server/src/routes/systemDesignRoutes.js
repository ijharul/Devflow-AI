const router = require('express').Router();
const { body, validationResult } = require('express-validator');
const { generate, getHistory } = require('../controllers/systemDesignController');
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
  [body('prompt').trim().notEmpty().withMessage('Prompt is required').isLength({ max: 500 })],
  handleValidation,
  checkQuota,
  generate
);

router.get('/history', protect, getHistory);

module.exports = router;
