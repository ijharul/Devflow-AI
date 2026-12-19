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
    body('topic')
      .isString()
      .withMessage('Topic must be a string')
      .bail()
      .trim()
      .notEmpty()
      .withMessage('Topic is required')
      .isLength({ max: 100 })
      .withMessage('Topic must be at most 100 characters'),
    body('level')
      .isString()
      .withMessage('Level must be a string')
      .bail()
      .trim()
      .notEmpty()
      .withMessage('Level is required')
      .isLength({ max: 100 })
      .withMessage('Level must be at most 100 characters'),
    body('previousQuestions')
      .optional({ values: 'null' })
      .isArray({ max: 50 })
      .withMessage('Previous questions must be an array with at most 50 items'),
    body('previousQuestions.*')
      .isString()
      .withMessage('Each previous question must be a string')
      .isLength({ max: 1000 })
      .withMessage('Each previous question must be at most 1000 characters'),
  ],
  handleValidation,
  checkQuota,
  getQuestion
);

router.post(
  '/evaluate',
  protect,
  [
    body('topic')
      .isString()
      .withMessage('Topic must be a string')
      .bail()
      .trim()
      .notEmpty()
      .withMessage('Topic is required')
      .isLength({ max: 100 })
      .withMessage('Topic must be at most 100 characters'),
    body('level')
      .isString()
      .withMessage('Level must be a string')
      .bail()
      .trim()
      .notEmpty()
      .withMessage('Level is required')
      .isLength({ max: 100 })
      .withMessage('Level must be at most 100 characters'),
    body('question')
      .isString()
      .withMessage('Question must be a string')
      .bail()
      .trim()
      .notEmpty()
      .withMessage('Question is required')
      .isLength({ max: 2000 })
      .withMessage('Question must be at most 2000 characters'),
    body('answer')
      .isString()
      .withMessage('Answer must be a string')
      .bail()
      .trim()
      .notEmpty()
      .withMessage('Answer is required')
      .isLength({ max: 5000 })
      .withMessage('Answer must be at most 5000 characters'),
  ],
  handleValidation,
  checkQuota,
  evaluateAnswer
);

module.exports = router;
