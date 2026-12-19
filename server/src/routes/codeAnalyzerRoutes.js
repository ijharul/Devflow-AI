const router = require('express').Router();
const { body, validationResult } = require('express-validator');
const { analyze } = require('../controllers/codeAnalyzerController');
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
  '/analyze',
  protect,
  [
    body('code').trim().notEmpty().withMessage('Code is required').isLength({ max: 10000 }),
    body('language').optional().trim(),
  ],
  handleValidation,
  checkQuota,
  analyze
);

module.exports = router;
