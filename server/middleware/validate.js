const { BadRequestError } = require('../utils/errors');

/**
 * Lightweight request body validator.
 * rules: { [field]: { required?: boolean, type?: 'string'|'number', enum?: any[], min?: number, max?: number } }
 */
function validateBody(rules) {
  return (req, res, next) => {
    const errors = [];
    const body = req.body || {};

    for (const [field, rule] of Object.entries(rules)) {
      const val = body[field];
      const isEmpty = val === undefined || val === null || (typeof val === 'string' && val.trim() === '');

      if (rule.required && isEmpty) {
        errors.push({ field, message: `${field} is required` });
        continue;
      }
      if (isEmpty) continue;

      if (rule.type === 'number' && (typeof val !== 'number' || Number.isNaN(val))) {
        errors.push({ field, message: `${field} must be a number` });
      } else if (rule.type === 'string' && typeof val !== 'string') {
        errors.push({ field, message: `${field} must be a string` });
      }

      if (typeof val === 'string') {
        const maxLen = rule.maxLength !== undefined ? rule.maxLength : 2000;
        if (val.length > maxLen) {
          errors.push({ field, message: `${field} must be at most ${maxLen} characters` });
        }
      }

      if (rule.enum && !rule.enum.includes(val)) {
        errors.push({ field, message: `${field} must be one of: ${rule.enum.join(', ')}` });
      }
      if (rule.min !== undefined && typeof val === 'number' && val < rule.min) {
        errors.push({ field, message: `${field} must be >= ${rule.min}` });
      }
      if (rule.max !== undefined && typeof val === 'number' && val > rule.max) {
        errors.push({ field, message: `${field} must be <= ${rule.max}` });
      }
    }

    if (errors.length) {
      return next(new BadRequestError('Validation failed', errors));
    }
    next();
  };
}

module.exports = { validateBody };
