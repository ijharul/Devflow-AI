const { Router } = require('express');
const { body, validationResult } = require('express-validator');
const { protect } = require('../middleware/authMiddleware');
const { checkQuota } = require('../middleware/quotaMiddleware');
const { analyze } = require('../controllers/whatIfController');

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
    body('scenario')
      .isString()
      .withMessage('Scenario must be a string')
      .bail()
      .trim()
      .notEmpty()
      .withMessage('Scenario is required')
      .isLength({ max: 1000 })
      .withMessage('Scenario must be at most 1000 characters'),
    body('currentSystem')
      .optional({ values: 'null' })
      .isString()
      .withMessage('Current system must be a string')
      .bail()
      .isLength({ max: 3000 })
      .withMessage('Current system must be at most 3000 characters'),
    body('history')
      .optional({ values: 'null' })
      .isArray({ max: 20 })
      .withMessage('History must be an array with at most 20 items'),
    body('history.*').custom((entry) => {
      // WhatIfSimulator.jsx sends prior scenario strings (string[]), while API callers may send { role, content } turns.
      if (typeof entry === 'string') {
        if (entry.length > 1000) {
          throw new Error('History scenario must be at most 1000 characters');
        }
        return true;
      }
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        const keys = Object.keys(entry);
        if (keys.some((k) => k !== 'role' && k !== 'content')) {
          throw new Error('History message may only contain role and content fields');
        }
        if (!['user', 'assistant'].includes(entry.role)) {
          throw new Error('History message role must be user or assistant');
        }
        if (typeof entry.content !== 'string' || entry.content.length > 4000) {
          throw new Error('History message content must be a string up to 4000 characters');
        }
        return true;
      }
      throw new Error('Each history entry must be a scenario string or a { role, content } message');
    }),
  ],
  handleValidation,
  checkQuota,
  analyze
);

module.exports = router;
