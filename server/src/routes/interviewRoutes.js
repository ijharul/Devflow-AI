const { Router } = require('express');
const { body, validationResult } = require('express-validator');
const { protect } = require('../middleware/authMiddleware');
const { checkQuota } = require('../middleware/quotaMiddleware');
const { getQuestion, evaluateAnswer } = require('../controllers/interviewController');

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
  '/question',
  protect,
  [
    body('topic').trim().notEmpty(),
    body('level').trim().notEmpty(),
    body('previousQuestions').optional().isArray({ max: 50 }),
    body('previousQuestions.*').isString().isLength({ max: 1000 }),
  ],
  handleValidation,
  checkQuota,
  getQuestion
);

router.post(
  '/evaluate',
  protect,
  [
    body('topic').trim().notEmpty(),
    body('level').trim().notEmpty(),
    body('question').trim().notEmpty(),
    body('answer').trim().notEmpty().isLength({ max: 5000 }),
  ],
  handleValidation,
  checkQuota,
  evaluateAnswer
);

module.exports = router;
