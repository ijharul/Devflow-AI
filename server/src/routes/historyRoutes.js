const { Router } = require('express');
const { param, query, validationResult } = require('express-validator');
const { protect } = require('../middleware/authMiddleware');
const { getAll, getOne, deleteOne, toggleStar, clearAll } = require('../controllers/historyController');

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

const idValidation = [
  param('id').isString().bail().isMongoId().withMessage('Invalid history ID'),
];

const listQueryValidation = [
  query('type').optional({ values: 'null' }).isString().withMessage('Invalid history type').bail().isLength({ max: 50 }),
  query('starred').optional({ values: 'null' }).isString().withMessage('Invalid starred filter').bail().isLength({ max: 10 }),
  query('page').optional({ values: 'null' }).isString().withMessage('Invalid page parameter').bail().isLength({ max: 10 }),
  query('limit').optional({ values: 'null' }).isString().withMessage('Invalid limit parameter').bail().isLength({ max: 10 }),
];

const clearQueryValidation = [
  query('type').optional({ values: 'null' }).isString().withMessage('Invalid history type').bail().isLength({ max: 50 }),
];

router.use(protect);

// DELETE /clear must be registered before DELETE /:id to avoid route conflict
router.get('/', listQueryValidation, handleValidation, getAll);
router.delete('/clear', clearQueryValidation, handleValidation, clearAll);
router.get('/:id', idValidation, handleValidation, getOne);
router.delete('/:id', idValidation, handleValidation, deleteOne);
router.patch('/:id/star', idValidation, handleValidation, toggleStar);

module.exports = router;
