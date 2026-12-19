const { Router } = require('express');
const { param, validationResult } = require('express-validator');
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
  param('id').isMongoId().withMessage('Invalid history ID'),
];

router.use(protect);

// DELETE /clear must be registered before DELETE /:id to avoid route conflict
router.get('/', getAll);
router.delete('/clear', clearAll);
router.get('/:id', idValidation, handleValidation, getOne);
router.delete('/:id', idValidation, handleValidation, deleteOne);
router.patch('/:id/star', idValidation, handleValidation, toggleStar);

module.exports = router;
