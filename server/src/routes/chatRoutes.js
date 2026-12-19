const router = require('express').Router();
const { body, validationResult } = require('express-validator');
const { sendMessage } = require('../controllers/chatController');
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
  '/message',
  protect,
  [
    body('message')
      .isString()
      .withMessage('Message must be a string')
      .bail()
      .trim()
      .notEmpty()
      .withMessage('Message is required')
      .isLength({ max: 2000 })
      .withMessage('Message must be at most 2000 characters'),
    body('history')
      .optional({ values: 'null' })
      .isArray({ max: 20 })
      .withMessage('History must be an array with at most 20 messages'),
    body('history.*.role')
      .isIn(['user', 'assistant'])
      .withMessage('History message role must be user or assistant'),
    body('history.*.content')
      .isString()
      .withMessage('History message content must be a string')
      .isLength({ max: 4000 })
      .withMessage('History message content must be a string up to 4000 characters'),
  ],
  handleValidation,
  checkQuota,
  sendMessage
);

module.exports = router;
